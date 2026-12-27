CREATE OR REPLACE FUNCTION public.guard_national_team_logo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Server jobs and imports have no signed-in user; the main admin is always allowed.
  IF auth.uid() IS NULL OR public.is_main_admin(auth.uid()) THEN
    RETURN NEW;
  END IF;
  IF COALESCE(OLD.is_national, false) IS DISTINCT FROM COALESCE(NEW.is_national, false) THEN
    RAISE EXCEPTION 'Only the main admin can switch a team between national team and club';
  END IF;
  IF COALESCE(NEW.is_national, false) AND NEW.logo_url IS DISTINCT FROM OLD.logo_url THEN
    RAISE EXCEPTION 'Only the main admin can change a national team logo';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_national_team_logo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_national_team_logo ON public.teams;
CREATE TRIGGER guard_national_team_logo
  BEFORE UPDATE OF logo_url, is_national ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.guard_national_team_logo();