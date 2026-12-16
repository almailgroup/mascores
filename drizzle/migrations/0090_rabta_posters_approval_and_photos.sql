CREATE OR REPLACE FUNCTION public.guard_rabta_post_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  -- Server jobs and the main admin publish freely.
  IF uid IS NULL OR public.is_main_admin(uid) THEN RETURN NEW; END IF;
  -- So does a poster whose access does not need approval for this club.
  IF EXISTS (
    SELECT 1 FROM public.admin_grants g
    WHERE g.user_id = uid AND g.scope IN ('rabta', 'all')
      AND (g.team_id IS NULL OR g.team_id = NEW.team_id)
      AND NOT g.requires_approval
  ) THEN RETURN NEW; END IF;
  -- Everyone else: new posts and edited posts wait for the main admin.
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'pending';
  ELSIF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.body IS DISTINCT FROM OLD.body
     OR NEW.photo_url IS DISTINCT FROM OLD.photo_url
     OR NEW.meeting_place IS DISTINCT FROM OLD.meeting_place
     OR NEW.team_id IS DISTINCT FROM OLD.team_id THEN
    NEW.status := 'pending';
    NEW.review_note := NULL;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.guard_rabta_post_status() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_rabta_post_status ON public.ultras_posts;
CREATE TRIGGER guard_rabta_post_status
BEFORE INSERT OR UPDATE ON public.ultras_posts
FOR EACH ROW EXECUTE FUNCTION public.guard_rabta_post_status();

DROP POLICY IF EXISTS "Rabta posters upload own post photos" ON storage.objects;
CREATE POLICY "Rabta posters upload own post photos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'news-covers'
  AND (storage.foldername(name))[1] = (auth.uid())::text
  AND NOT public.is_suspended(auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.admin_grants g
    WHERE g.user_id = auth.uid() AND g.scope IN ('rabta', 'all')
  )
);