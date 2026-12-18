ALTER TABLE public.voice_direct_messages ADD COLUMN message_origin text CHECK (message_origin IS NULL OR message_origin = 'admin_note');
CREATE OR REPLACE FUNCTION public.forward_admin_note(_note uuid, _photo_paths text[] DEFAULT '{}')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := (SELECT auth.uid());
  _body text;
  _owner uuid;
  _path text;
  _sent boolean := false;
BEGIN
  IF _uid IS NULL OR NOT public.has_grant(_uid, 'notes', NULL) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF public.is_main_admin(_uid) THEN RAISE EXCEPTION 'This note is already yours'; END IF;
  SELECT btrim(body) INTO _body FROM public.admin_notes WHERE id = _note AND created_by = _uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Note not found'; END IF;
  IF COALESCE(array_length(_photo_paths, 1), 0) > 8 THEN RAISE EXCEPTION 'Too many photos'; END IF;
  FOREACH _path IN ARRAY COALESCE(_photo_paths, '{}') LOOP
    IF split_part(_path, '/', 1) <> _uid::text THEN RAISE EXCEPTION 'Invalid photo'; END IF;
  END LOOP;
  FOR _owner IN SELECT id FROM public.main_admin_ids() AS id WHERE id <> _uid LOOP
    IF _body <> '' THEN
      INSERT INTO public.voice_direct_messages (sender_id, recipient_id, body, message_origin) VALUES (_uid, _owner, left(_body, 2000), 'admin_note');
    END IF;
    FOREACH _path IN ARRAY COALESCE(_photo_paths, '{}') LOOP
      INSERT INTO public.voice_direct_messages (sender_id, recipient_id, body, attachment_path, attachment_kind, message_origin) VALUES (_uid, _owner, '', _path, 'image', 'admin_note');
    END LOOP;
    _sent := true;
  END LOOP;
  IF NOT _sent THEN RAISE EXCEPTION 'No main admin to send to'; END IF;
  UPDATE public.admin_notes SET forwarded_at = now() WHERE id = _note;
END $$;
REVOKE EXECUTE ON FUNCTION public.forward_admin_note(uuid,text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.forward_admin_note(uuid,text[]) TO authenticated, service_role;