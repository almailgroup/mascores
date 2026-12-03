ALTER TABLE public.voice_direct_messages
  ADD COLUMN attachment_path text,
  ADD COLUMN attachment_kind text,
  ADD COLUMN attachment_duration_seconds integer;

ALTER TABLE public.voice_direct_messages DROP CONSTRAINT IF EXISTS voice_direct_messages_body_check;
ALTER TABLE public.voice_direct_messages
  ADD CONSTRAINT voice_direct_messages_body_check CHECK (char_length(btrim(body)) <= 2000 AND (char_length(btrim(body)) > 0 OR attachment_path IS NOT NULL)),
  ADD CONSTRAINT voice_direct_messages_attachment_kind_check CHECK (attachment_kind IS NULL OR attachment_kind IN ('image','audio')),
  ADD CONSTRAINT voice_direct_messages_attachment_shape_check CHECK ((attachment_path IS NULL AND attachment_kind IS NULL AND attachment_duration_seconds IS NULL) OR (attachment_path IS NOT NULL AND attachment_kind IS NOT NULL)),
  ADD CONSTRAINT voice_direct_messages_attachment_duration_check CHECK (attachment_duration_seconds IS NULL OR attachment_duration_seconds BETWEEN 1 AND 300);

CREATE INDEX voice_dm_attachment_path_idx ON public.voice_direct_messages(attachment_path) WHERE attachment_path IS NOT NULL;

CREATE OR REPLACE FUNCTION public.guard_voice_direct_message() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  NEW.body:=btrim(NEW.body); NEW.created_at:=now(); NEW.read_at:=NULL;
  IF public.is_blocked_between(NEW.sender_id,NEW.recipient_id) OR public.is_suspended(NEW.sender_id) THEN RAISE EXCEPTION 'Messaging unavailable'; END IF;
  IF NEW.attachment_path IS NOT NULL AND split_part(NEW.attachment_path,'/',1)<>NEW.sender_id::text THEN RAISE EXCEPTION 'Invalid message attachment'; END IF;
 ELSE
  IF NEW.id<>OLD.id OR NEW.sender_id<>OLD.sender_id OR NEW.recipient_id<>OLD.recipient_id OR NEW.body<>OLD.body OR NEW.created_at<>OLD.created_at OR NEW.attachment_path IS DISTINCT FROM OLD.attachment_path OR NEW.attachment_kind IS DISTINCT FROM OLD.attachment_kind OR NEW.attachment_duration_seconds IS DISTINCT FROM OLD.attachment_duration_seconds THEN RAISE EXCEPTION 'Messages cannot be edited'; END IF;
  NEW.read_at:=now();
 END IF;
 RETURN NEW;
END $$;

ALTER TABLE public.voice_rooms
  ADD COLUMN room_kind text NOT NULL DEFAULT 'room',
  ADD COLUMN direct_peer_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.voice_rooms
  ADD CONSTRAINT voice_rooms_kind_check CHECK (room_kind IN ('room','private_call')),
  ADD CONSTRAINT voice_rooms_private_call_shape_check CHECK (room_kind<>'private_call' OR (visibility='private' AND direct_peer_id IS NOT NULL AND direct_peer_id<>host_id));
CREATE INDEX voice_private_call_recipient_idx ON public.voice_rooms(direct_peer_id,status) WHERE room_kind='private_call';

DROP POLICY IF EXISTS "Voice rooms are viewable by members" ON public.voice_rooms;
CREATE POLICY "Voice rooms are viewable by members" ON public.voice_rooms FOR SELECT TO authenticated USING (
 visibility='public' OR host_id=(select auth.uid()) OR direct_peer_id=(select auth.uid()) OR (select public.is_admin((select auth.uid()))) OR id IN (SELECT public.user_voice_room_ids())
);

DROP POLICY IF EXISTS "Users join rooms themselves" ON public.voice_room_participants;
CREATE POLICY "Users join rooms themselves" ON public.voice_room_participants FOR INSERT TO authenticated WITH CHECK (
 user_id=(select auth.uid()) AND NOT (select public.is_suspended((select auth.uid()))) AND (
  NOT EXISTS (SELECT 1 FROM public.voice_rooms r WHERE r.id=room_id AND r.room_kind='private_call')
  OR EXISTS (SELECT 1 FROM public.voice_rooms r WHERE r.id=room_id AND r.room_kind='private_call' AND ((select auth.uid())=r.host_id OR (select auth.uid())=r.direct_peer_id) AND NOT public.is_blocked_between(r.host_id,r.direct_peer_id))
 )
);

CREATE OR REPLACE FUNCTION public.voice_end_private_call(_room_id uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 UPDATE public.voice_rooms r SET status='ended',ended_at=now(),updated_at=now()
 WHERE r.id=_room_id AND r.room_kind='private_call' AND ((select auth.uid())=r.host_id OR (select auth.uid())=r.direct_peer_id);
 UPDATE public.voice_room_participants p SET left_at=now(),updated_at=now() WHERE p.room_id=_room_id AND p.left_at IS NULL AND (p.user_id=(select auth.uid()) OR EXISTS(SELECT 1 FROM public.voice_rooms r WHERE r.id=_room_id AND r.status='ended'));
END $$;
GRANT EXECUTE ON FUNCTION public.voice_end_private_call(uuid) TO authenticated,service_role;
REVOKE EXECUTE ON FUNCTION public.voice_end_private_call(uuid) FROM PUBLIC,anon;

CREATE POLICY voice_message_media_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (
 bucket_id='voice-message-media' AND (storage.foldername(name))[1]=(select auth.uid())::text AND NOT (select public.is_suspended((select auth.uid())))
);
CREATE POLICY voice_message_media_read ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='voice-message-media' AND (
  (storage.foldername(name))[1]=(select auth.uid())::text
  OR EXISTS(SELECT 1 FROM public.voice_direct_messages m WHERE m.attachment_path=objects.name AND ((select auth.uid())=m.sender_id OR (select auth.uid())=m.recipient_id) AND NOT public.is_blocked_between(m.sender_id,m.recipient_id))
 )
);
CREATE POLICY voice_message_media_delete ON storage.objects FOR DELETE TO authenticated USING (
 bucket_id='voice-message-media' AND (storage.foldername(name))[1]=(select auth.uid())::text
);

COMMENT ON COLUMN public.voice_rooms.room_kind IS 'room = standard voice room; private_call = invitation-only two-person audio call.';
COMMENT ON COLUMN public.voice_rooms.direct_peer_id IS 'The only invited participant when room_kind is private_call.';