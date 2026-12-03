-- 1. Direct message edit, unsend, and realtime support
ALTER TABLE public.voice_direct_messages
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

ALTER TABLE public.voice_direct_messages REPLICA IDENTITY FULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.voice_direct_messages TO authenticated;
GRANT ALL ON public.voice_direct_messages TO service_role;

CREATE OR REPLACE FUNCTION public.guard_voice_direct_message()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := (SELECT auth.uid());
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.body := btrim(NEW.body);
    NEW.created_at := now();
    NEW.read_at := NULL;
    NEW.edited_at := NULL;
    IF public.is_blocked_between(NEW.sender_id, NEW.recipient_id) OR public.is_suspended(NEW.sender_id) THEN
      RAISE EXCEPTION 'Messaging unavailable';
    END IF;
    IF NEW.attachment_path IS NOT NULL AND split_part(NEW.attachment_path, '/', 1) <> NEW.sender_id::text THEN
      RAISE EXCEPTION 'Invalid message attachment';
    END IF;
    RETURN NEW;
  END IF;

  -- Immutable fields on UPDATE
  IF NEW.id <> OLD.id
    OR NEW.sender_id <> OLD.sender_id
    OR NEW.recipient_id <> OLD.recipient_id
    OR NEW.created_at <> OLD.created_at
    OR NEW.attachment_path IS DISTINCT FROM OLD.attachment_path
    OR NEW.attachment_kind IS DISTINCT FROM OLD.attachment_kind
    OR NEW.attachment_duration_seconds IS DISTINCT FROM OLD.attachment_duration_seconds THEN
    RAISE EXCEPTION 'Message metadata cannot be changed';
  END IF;

  IF _uid = OLD.sender_id THEN
    IF public.is_blocked_between(OLD.sender_id, OLD.recipient_id) OR public.is_suspended(OLD.sender_id) THEN
      RAISE EXCEPTION 'Messaging unavailable';
    END IF;
    IF OLD.attachment_path IS NOT NULL THEN
      RAISE EXCEPTION 'Attachments cannot be edited';
    END IF;
    NEW.body := btrim(NEW.body);
    IF char_length(NEW.body) = 0 OR char_length(NEW.body) > 2000 THEN
      RAISE EXCEPTION 'Invalid message text';
    END IF;
    NEW.read_at := OLD.read_at;
    IF NEW.body IS DISTINCT FROM OLD.body THEN
      NEW.edited_at := now();
    ELSE
      NEW.edited_at := OLD.edited_at;
    END IF;
    RETURN NEW;
  ELSIF _uid = OLD.recipient_id THEN
    IF NEW.body IS DISTINCT FROM OLD.body OR NEW.edited_at IS DISTINCT FROM OLD.edited_at THEN
      RAISE EXCEPTION 'Recipients cannot edit messages';
    END IF;
    NEW.read_at := now();
    RETURN NEW;
  ELSE
    RAISE EXCEPTION 'Messages cannot be edited';
  END IF;
END
$function$;

DROP POLICY IF EXISTS voice_dm_mark_read ON public.voice_direct_messages;
DROP POLICY IF EXISTS voice_dm_update ON public.voice_direct_messages;
CREATE POLICY voice_dm_update
ON public.voice_direct_messages
FOR UPDATE
TO authenticated
USING (
  ((recipient_id = (SELECT auth.uid())) OR (sender_id = (SELECT auth.uid())))
  AND NOT public.is_blocked_between(sender_id, recipient_id)
)
WITH CHECK (
  (
    (recipient_id = (SELECT auth.uid()))
    OR (sender_id = (SELECT auth.uid()) AND NOT (SELECT public.is_suspended((SELECT auth.uid()))))
  )
  AND NOT public.is_blocked_between(sender_id, recipient_id)
);

DROP POLICY IF EXISTS voice_dm_unsend ON public.voice_direct_messages;
CREATE POLICY voice_dm_unsend
ON public.voice_direct_messages
FOR DELETE
TO authenticated
USING (sender_id = (SELECT auth.uid()));

-- 2. Per-user conversation deletion (delete chat from outside)
CREATE TABLE IF NOT EXISTS public.voice_dm_deletions (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  peer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, peer_id),
  CHECK (user_id <> peer_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.voice_dm_deletions TO authenticated;
GRANT ALL ON public.voice_dm_deletions TO service_role;

ALTER TABLE public.voice_dm_deletions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS voice_dm_deletions_select ON public.voice_dm_deletions;
CREATE POLICY voice_dm_deletions_select
ON public.voice_dm_deletions
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS voice_dm_deletions_insert ON public.voice_dm_deletions;
CREATE POLICY voice_dm_deletions_insert
ON public.voice_dm_deletions
FOR INSERT
TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS voice_dm_deletions_update ON public.voice_dm_deletions;
CREATE POLICY voice_dm_deletions_update
ON public.voice_dm_deletions
FOR UPDATE
TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS voice_dm_deletions_delete ON public.voice_dm_deletions;
CREATE POLICY voice_dm_deletions_delete
ON public.voice_dm_deletions
FOR DELETE
TO authenticated
USING (user_id = (SELECT auth.uid()));

-- 3. Private call push alert and full realtime updates on voice_rooms
ALTER TABLE public.voice_rooms REPLICA IDENTITY FULL;

CREATE OR REPLACE FUNCTION public.voice_room_live_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  _name text;
  _id uuid;
BEGIN
  IF NEW.status <> 'live' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'live' THEN
    RETURN NEW;
  END IF;

  -- Direct 1-on-1 private call: ring the recipient directly
  IF NEW.room_kind = 'private_call' AND NEW.direct_peer_id IS NOT NULL THEN
    IF public.is_blocked_between(NEW.host_id, NEW.direct_peer_id) THEN
      RETURN NEW;
    END IF;
    SELECT coalesce(nullif(trim(display_name), ''), nullif(trim(username), ''), 'MaScores user')
      INTO _name
      FROM public.profiles WHERE id = NEW.host_id;
    _name := coalesce(_name, 'MaScores user');
    INSERT INTO public.push_broadcasts(kind, title_en, body_en, title_ar, body_ar, path, audience_type, audience_user_id, created_by)
    VALUES (
      'voice',
      left(_name || ' is calling…', 120),
      'Incoming private audio call on MaScores Voice',
      left(_name || ' يتصل بك…', 120),
      'مكالمة صوتية خاصة واردة في صوت MaScores',
      '/voice/' || NEW.id,
      'user',
      NEW.direct_peer_id,
      NEW.host_id
    )
    RETURNING id INTO _id;
    BEGIN
      PERFORM net.http_post(
        url := 'https://ontmfbptthwipfzlywwh.supabase.co/functions/v1/send-match-alert',
        body := jsonb_build_object('broadcastId', _id),
        headers := '{"Content-Type":"application/json"}'::jsonb
      );
    EXCEPTION WHEN others THEN NULL;
    END;
    RETURN NEW;
  END IF;

  -- Public voice room: notify followers
  IF NEW.visibility <> 'public' THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profile_follows WHERE following_id = NEW.host_id) THEN
    RETURN NEW;
  END IF;
  SELECT coalesce(nullif(trim(display_name), ''), nullif(trim(username), ''), 'Someone you follow')
    INTO _name
    FROM public.profiles WHERE id = NEW.host_id;
  _name := coalesce(_name, 'Someone you follow');
  INSERT INTO public.push_broadcasts(kind, title_en, body_en, title_ar, body_ar, path, audience_type, audience_user_id, created_by)
  VALUES (
    'voice',
    left(_name || ' is live now', 120),
    left('Join the voice room: ' || NEW.title, 400),
    left(_name || ' في بث مباشر الآن', 120),
    left('انضم إلى الغرفة الصوتية: ' || NEW.title, 400),
    '/voice/' || NEW.id,
    'followers',
    NEW.host_id,
    NEW.host_id
  )
  RETURNING id INTO _id;
  BEGIN
    PERFORM net.http_post(
      url := 'https://ontmfbptthwipfzlywwh.supabase.co/functions/v1/send-match-alert',
      body := jsonb_build_object('broadcastId', _id),
      headers := '{"Content-Type":"application/json"}'::jsonb
    );
  EXCEPTION WHEN others THEN NULL;
  END;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RETURN NEW;
END
$function$;