CREATE OR REPLACE FUNCTION public.lineups_published_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE h text; a text;
BEGIN
  IF NOT NEW.lineups_published OR OLD.lineups_published THEN RETURN NEW; END IF;
  IF NEW.status IN ('ft','aet','pen','awarded','cancelled','postponed') THEN RETURN NEW; END IF;
  IF coalesce(NEW.kickoff_at, NEW.kickoff_date::timestamptz, now()) < now() - interval '2 days' THEN RETURN NEW; END IF;
  SELECT th.name, ta.name INTO h, a
  FROM matches m
  LEFT JOIN teams th ON th.id = m.home_team_id
  LEFT JOIN teams ta ON ta.id = m.away_team_id
  WHERE m.id = NEW.id;
  PERFORM public.enqueue_match_push(NEW.id, 'other', NULL, NULL,
    'Confirmed lineups', coalesce(h,'') || ' vs ' || coalesce(a,'') || ' — the starting elevens are out.',
    'التشكيلة الرسمية', 'تم إعلان التشكيلة الأساسية لمباراة ' || coalesce(h,'') || ' و ' || coalesce(a,''));
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS lineups_published_push ON public.matches;
CREATE TRIGGER lineups_published_push
AFTER UPDATE OF lineups_published ON public.matches
FOR EACH ROW EXECUTE FUNCTION public.lineups_published_push();

-- Regression checks use temporary fixture rows and roll the successful alert
-- check back, so no real match or follower receives a test notification.
CREATE TEMP TABLE lineup_alert_regression (
  id uuid,
  lineups_published boolean,
  status text,
  kickoff_at timestamptz,
  kickoff_date date,
  home_team_id uuid,
  away_team_id uuid
) ON COMMIT DROP;
CREATE TRIGGER lineup_alert_regression
AFTER UPDATE OF lineups_published ON lineup_alert_regression
FOR EACH ROW EXECUTE FUNCTION public.lineups_published_push();
DO $test$
DECLARE fixture uuid := gen_random_uuid(); finished uuid := gen_random_uuid();
BEGIN
  INSERT INTO lineup_alert_regression(id,lineups_published,status,kickoff_at)
  VALUES(fixture,false,'scheduled',now() + interval '1 hour');
  BEGIN
    UPDATE lineup_alert_regression SET lineups_published=true WHERE id=fixture;
    IF NOT EXISTS(SELECT 1 FROM public.push_queue WHERE match_id=fixture AND title_en='Confirmed lineups') THEN
      RAISE EXCEPTION 'Publishing a lineup did not queue its notification';
    END IF;
    UPDATE lineup_alert_regression SET lineups_published=true WHERE id=fixture;
    IF (SELECT count(*) FROM public.push_queue WHERE match_id=fixture AND title_en='Confirmed lineups') <> 1 THEN
      RAISE EXCEPTION 'A repeated lineup save duplicated its notification';
    END IF;
    RAISE EXCEPTION USING ERRCODE='PT001', MESSAGE='Rollback verified lineup alert';
  EXCEPTION WHEN SQLSTATE 'PT001' THEN NULL; END;
  IF EXISTS(SELECT 1 FROM public.push_queue WHERE match_id=fixture) THEN
    RAISE EXCEPTION 'The lineup regression check left a queue row';
  END IF;
  INSERT INTO lineup_alert_regression(id,lineups_published,status,kickoff_at)
  VALUES(finished,false,'ft',now() + interval '1 hour');
  UPDATE lineup_alert_regression SET lineups_published=true WHERE id=finished;
  IF EXISTS(SELECT 1 FROM public.push_queue WHERE match_id=finished) THEN
    RAISE EXCEPTION 'A finished match queued a lineup notification';
  END IF;
END $test$;