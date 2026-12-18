CREATE TABLE public.admin_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sender_id uuid NOT NULL,
 recipient_id uuid NOT NULL,
 sender_name text NOT NULL,
 sender_username text,
 sender_avatar text,
 body text NOT NULL DEFAULT '',
 photo_paths text[] NOT NULL DEFAULT '{}',
 source text NOT NULL DEFAULT 'notes' CHECK (source = 'notes'),
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz
);
CREATE INDEX admin_messages_inbox_idx ON public.admin_messages (recipient_id, created_at DESC, id DESC);
CREATE INDEX admin_messages_sender_idx ON public.admin_messages (sender_id);
GRANT SELECT ON public.admin_messages TO authenticated;
GRANT UPDATE (read_at) ON public.admin_messages TO authenticated;
GRANT ALL ON public.admin_messages TO service_role;
ALTER TABLE public.admin_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "recipient reads admin messages" ON public.admin_messages FOR SELECT TO authenticated USING (recipient_id = (SELECT auth.uid()) AND (SELECT public.is_main_admin((SELECT auth.uid()))));
CREATE POLICY "recipient marks admin messages read" ON public.admin_messages FOR UPDATE TO authenticated USING (recipient_id = (SELECT auth.uid()) AND (SELECT public.is_main_admin((SELECT auth.uid())))) WITH CHECK (recipient_id = (SELECT auth.uid()) AND (SELECT public.is_main_admin((SELECT auth.uid()))));
CREATE POLICY "recipient reads forwarded note photos" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'admin-notes' AND EXISTS (SELECT 1 FROM public.admin_messages m WHERE m.recipient_id = (SELECT auth.uid()) AND storage.objects.name = ANY(m.photo_paths)));
CREATE OR REPLACE FUNCTION public.forward_admin_note(_note uuid, _photo_paths text[] DEFAULT '{}')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 _uid uuid := (SELECT auth.uid());
 _body text;
 _owner uuid;
 _path text;
 _name text;
 _username text;
 _avatar text;
 _sent boolean := false;
BEGIN
 IF _uid IS NULL OR NOT public.has_grant(_uid, 'notes', NULL) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF public.is_main_admin(_uid) THEN RAISE EXCEPTION 'This note is already yours'; END IF;
 SELECT body INTO _body FROM public.admin_notes WHERE id = _note AND created_by = _uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Note not found'; END IF;
 IF COALESCE(array_length(_photo_paths, 1), 0) > 8 THEN RAISE EXCEPTION 'Too many photos'; END IF;
 FOREACH _path IN ARRAY COALESCE(_photo_paths, '{}') LOOP
  IF _path IS NULL OR _path NOT LIKE _uid::text || '/forwarded/%' OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='admin-notes' AND name=_path) THEN RAISE EXCEPTION 'Invalid photo'; END IF;
 END LOOP;
 IF btrim(_body) = '' AND COALESCE(array_length(_photo_paths, 1), 0) = 0 THEN RAISE EXCEPTION 'The note is empty'; END IF;
 SELECT COALESCE(NULLIF(display_name,''),NULLIF(username,''),'Admin'), username, avatar_url INTO _name,_username,_avatar FROM public.profiles WHERE id=_uid;
 FOR _owner IN SELECT id FROM public.main_admin_ids() AS id WHERE id <> _uid LOOP
  INSERT INTO public.admin_messages (sender_id,recipient_id,sender_name,sender_username,sender_avatar,body,photo_paths) VALUES (_uid,_owner,COALESCE(_name,'Admin'),_username,_avatar,_body,COALESCE(_photo_paths,'{}'));
  _sent := true;
 END LOOP;
 IF NOT _sent THEN RAISE EXCEPTION 'No main admin to send to'; END IF;
 UPDATE public.admin_notes SET forwarded_at=now() WHERE id=_note;
END $$;
REVOKE EXECUTE ON FUNCTION public.forward_admin_note(uuid,text[]) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.forward_admin_note(uuid,text[]) TO authenticated,service_role;