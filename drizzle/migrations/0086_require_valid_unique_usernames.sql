CREATE UNIQUE INDEX profiles_username_lower_unique_idx
ON public.profiles (lower(username))
WHERE username IS NOT NULL AND btrim(username) <> '';

CREATE OR REPLACE FUNCTION public.validate_profile_username()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.username IS NULL OR btrim(NEW.username) = '' THEN
    RAISE EXCEPTION 'USERNAME_REQUIRED:Choose a username to continue';
  END IF;

  IF NEW.username !~ '^[A-Za-z0-9][A-Za-z0-9._]{1,18}[A-Za-z0-9]$' THEN
    RAISE EXCEPTION 'USERNAME_INVALID:Use 3-20 letters, numbers, dots or underscores, starting and ending with a letter or number';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_validate_username ON public.profiles;
CREATE TRIGGER profiles_validate_username
BEFORE INSERT OR UPDATE OF username ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.validate_profile_username();