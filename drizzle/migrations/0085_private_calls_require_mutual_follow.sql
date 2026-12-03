CREATE OR REPLACE FUNCTION public.are_mutual_followers(_a uuid, _b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _a IS NOT NULL
    AND _b IS NOT NULL
    AND _a <> _b
    AND EXISTS (
      SELECT 1 FROM public.profile_follows
      WHERE follower_id = _a AND following_id = _b
    )
    AND EXISTS (
      SELECT 1 FROM public.profile_follows
      WHERE follower_id = _b AND following_id = _a
    );
$$;

REVOKE EXECUTE ON FUNCTION public.are_mutual_followers(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.are_mutual_followers(uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users create their own voice rooms" ON public.voice_rooms;
CREATE POLICY "Users create their own voice rooms"
ON public.voice_rooms
FOR INSERT
TO authenticated
WITH CHECK (
  host_id = (SELECT auth.uid())
  AND NOT (SELECT public.is_suspended((SELECT auth.uid())))
  AND (
    room_kind <> 'private_call'
    OR (
      direct_peer_id IS NOT NULL
      AND NOT public.is_blocked_between(host_id, direct_peer_id)
      AND public.are_mutual_followers(host_id, direct_peer_id)
    )
  )
);

DROP POLICY IF EXISTS "Users join rooms themselves" ON public.voice_room_participants;
CREATE POLICY "Users join rooms themselves"
ON public.voice_room_participants
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND NOT (SELECT public.is_suspended((SELECT auth.uid())))
  AND (
    NOT EXISTS (
      SELECT 1 FROM public.voice_rooms r
      WHERE r.id = room_id AND r.room_kind = 'private_call'
    )
    OR EXISTS (
      SELECT 1 FROM public.voice_rooms r
      WHERE r.id = room_id
        AND r.room_kind = 'private_call'
        AND ((SELECT auth.uid()) = r.host_id OR (SELECT auth.uid()) = r.direct_peer_id)
        AND NOT public.is_blocked_between(r.host_id, r.direct_peer_id)
        AND public.are_mutual_followers(r.host_id, r.direct_peer_id)
    )
  )
);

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

  -- Direct 1-on-1 private call: ring the recipient directly when both follow each other
  IF NEW.room_kind = 'private_call' AND NEW.direct_peer_id IS NOT NULL THEN
    IF public.is_blocked_between(NEW.host_id, NEW.direct_peer_id)
       OR NOT public.are_mutual_followers(NEW.host_id, NEW.direct_peer_id) THEN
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
      '/voice/' || NEW.id || '?answer=1',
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