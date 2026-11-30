CREATE OR REPLACE FUNCTION public.track_match_completion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  default_done timestamptz;
BEGIN
  IF NEW.status IN ('ft','aet','pen','awarded') THEN
    default_done := CASE
      WHEN NEW.kickoff_at IS NOT NULL AND NEW.kickoff_at < now() - interval '3 hours'
        THEN NEW.kickoff_at + interval '2 hours'
      ELSE now()
    END;
    IF TG_OP = 'INSERT' THEN
      NEW.completed_at := COALESCE(NEW.completed_at, default_done);
    ELSIF OLD.status NOT IN ('ft','aet','pen','awarded') THEN
      NEW.completed_at := COALESCE(NEW.completed_at, default_done);
    ELSE
      NEW.completed_at := COALESCE(NEW.completed_at, OLD.completed_at, default_done);
    END IF;
  ELSE
    NEW.completed_at := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

UPDATE public.matches
SET completed_at = kickoff_at + interval '2 hours'
WHERE status IN ('ft','aet','pen','awarded')
  AND kickoff_at IS NOT NULL
  AND kickoff_at < now() - interval '3 hours'
  AND (completed_at IS NULL OR completed_at > kickoff_at + interval '6 hours');