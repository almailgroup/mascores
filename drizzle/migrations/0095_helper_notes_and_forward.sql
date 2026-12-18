ALTER TABLE public.admin_grants DROP CONSTRAINT admin_grants_scope_check;
ALTER TABLE public.admin_grants ADD CONSTRAINT admin_grants_scope_check CHECK (scope = ANY (ARRAY['all','news','club_news','rabta','tickets','matches','voice','teams','players','standings','transfers','venues','competitions','channels','ai','chat','scanner','notes']));

ALTER TABLE public.admin_notes ADD COLUMN IF NOT EXISTS forwarded_at timestamptz;
CREATE INDEX IF NOT EXISTS admin_notes_owner_idx ON public.admin_notes (created_by, created_at DESC);

DROP POLICY "main admin notes" ON public.admin_notes;
CREATE POLICY "own notes" ON public.admin_notes FOR ALL TO authenticated
  USING (created_by = (select auth.uid()) AND (select public.has_grant((select auth.uid()), 'notes', NULL)))
  WITH CHECK (created_by = (select auth.uid()) AND (select public.has_grant((select auth.uid()), 'notes', NULL)));

DROP POLICY "main admin notes photos" ON storage.objects;
CREATE POLICY "own notes photos" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'admin-notes' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.has_grant((select auth.uid()), 'notes', NULL)))
  WITH CHECK (bucket_id = 'admin-notes' AND (storage.foldername(name))[1] = (select auth.uid())::text AND (select public.has_grant((select auth.uid()), 'notes', NULL)));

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
      INSERT INTO public.voice_direct_messages (sender_id, recipient_id, body) VALUES (_uid, _owner, left(_body, 2000));
    END IF;
    FOREACH _path IN ARRAY COALESCE(_photo_paths, '{}') LOOP
      INSERT INTO public.voice_direct_messages (sender_id, recipient_id, body, attachment_path, attachment_kind) VALUES (_uid, _owner, '', _path, 'image');
    END LOOP;
    _sent := true;
  END LOOP;
  IF NOT _sent THEN RAISE EXCEPTION 'No main admin to send to'; END IF;
  UPDATE public.admin_notes SET forwarded_at = now() WHERE id = _note;
END $$;
REVOKE EXECUTE ON FUNCTION public.forward_admin_note(uuid, text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.forward_admin_note(uuid, text[]) TO authenticated, service_role;