CREATE OR REPLACE FUNCTION public.match_status_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE h teams; a teams; te text; ta text; cat text := 'kickoff'; sc text; recent boolean;
BEGIN
  recent := coalesce(NEW.kickoff_at, NEW.kickoff_date::timestamptz, now()) > now() - interval '2 days';
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('ft','aet','pen') AND NEW.home_score IS NOT NULL AND NEW.away_score IS NOT NULL AND recent THEN
      cat:='final'; te := CASE NEW.status WHEN 'aet' THEN 'Full time after extra time' WHEN 'pen' THEN 'Full time after penalties' ELSE 'Full time' END;
      ta := CASE NEW.status WHEN 'aet' THEN 'نهاية المباراة بعد الوقت الإضافي' WHEN 'pen' THEN 'نهاية المباراة بركلات الترجيح' ELSE 'نهاية المباراة' END;
    ELSE RETURN NEW; END IF;
  ELSE
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.period IS NOT DISTINCT FROM OLD.period
       AND NEW.home_pen IS NOT DISTINCT FROM OLD.home_pen
       AND NOT (OLD.home_score IS NULL AND NEW.home_score IS NOT NULL) THEN RETURN NEW; END IF;
    IF NEW.status = 'live' AND OLD.home_pen IS NULL AND NEW.home_pen IS NOT NULL THEN te:='Penalty shootout'; ta:='ركلات الترجيح';
    ELSIF NEW.status = 'live' AND NEW.home_pen IS NULL AND coalesce(NEW.period,'1h') = '1h' AND OLD.status IN ('scheduled','postponed','interrupted') THEN te:='Kick-off'; ta:='انطلاق المباراة';
    ELSIF NEW.status = 'live' AND NEW.home_pen IS NULL AND NEW.period = '2h' AND (OLD.period IS DISTINCT FROM NEW.period OR OLD.status = 'ht') THEN te:='Second half'; ta:='انطلاق الشوط الثاني';
    ELSIF NEW.status = 'live' AND NEW.home_pen IS NULL AND NEW.period = 'et1' AND (OLD.period IS DISTINCT FROM NEW.period OR OLD.status IN ('ft','etwait')) THEN te:='Extra time started'; ta:='انطلاق الوقت الإضافي';
    ELSIF NEW.status = 'live' AND NEW.home_pen IS NULL AND NEW.period = 'et2' AND (OLD.period IS DISTINCT FROM NEW.period OR OLD.status = 'ht') THEN te:='Extra time second half'; ta:='الشوط الثاني من الوقت الإضافي';
    ELSIF NEW.status = 'ht' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.period IN ('et1','et2') THEN te:='Extra time break'; ta:='استراحة الوقت الإضافي';
    ELSIF NEW.status = 'ht' AND NEW.status IS DISTINCT FROM OLD.status THEN te:='Half time'; ta:='نهاية الشوط الأول';
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'etwait' THEN te:='Waiting for extra time'; ta:='بانتظار الوقت الإضافي';
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'ft' THEN cat:='final'; te:='Full time'; ta:='نهاية المباراة';
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'aet' THEN cat:='final'; te:='Full time after extra time'; ta:='نهاية المباراة بعد الوقت الإضافي';
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'pen' THEN cat:='final'; te:='Full time after penalties'; ta:='نهاية المباراة بركلات الترجيح';
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'postponed' AND recent THEN te:='Match postponed'; ta:='تأجيل المباراة';
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'cancelled' AND recent THEN te:='Match cancelled'; ta:='إلغاء المباراة';
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'interrupted' AND recent THEN te:='Match interrupted'; ta:='توقف المباراة';
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'awarded' AND recent THEN cat:='final'; te:='Result awarded'; ta:='اعتماد نتيجة المباراة';
    ELSIF NEW.status = 'live' AND OLD.status IN ('ft','aet','pen','interrupted','awarded') THEN te:='Match resumed'; ta:='استئناف المباراة';
    ELSIF NEW.status IN ('ft','aet','pen') AND OLD.home_score IS NULL AND NEW.home_score IS NOT NULL AND recent
      AND NOT EXISTS (SELECT 1 FROM push_queue q WHERE q.match_id = NEW.id AND q.category = 'final') THEN
      cat:='final'; te := CASE NEW.status WHEN 'aet' THEN 'Full time after extra time' WHEN 'pen' THEN 'Full time after penalties' ELSE 'Full time' END;
      ta := CASE NEW.status WHEN 'aet' THEN 'نهاية المباراة بعد الوقت الإضافي' WHEN 'pen' THEN 'نهاية المباراة بركلات الترجيح' ELSE 'نهاية المباراة' END;
    ELSE RETURN NEW; END IF;
  END IF;
  SELECT * INTO h FROM teams WHERE id = NEW.home_team_id;
  SELECT * INTO a FROM teams WHERE id = NEW.away_team_id;
  sc := coalesce(NEW.home_score,0) || ' - ' || coalesce(NEW.away_score,0);
  IF NEW.home_pen IS NOT NULL AND NEW.status = 'pen' THEN
    sc := sc || ' (' || NEW.home_pen || '-' || coalesce(NEW.away_pen,0) || ' pens)';
  END IF;
  IF NEW.status IN ('postponed','cancelled') THEN
    -- No score to show for a match that is not being played.
    PERFORM enqueue_match_push(NEW.id, cat, NULL, NULL,
      te, coalesce(h.name,'Home') || ' vs ' || coalesce(a.name,'Away'),
      ta, coalesce(h.name_ar,h.name,'') || ' ضد ' || coalesce(a.name_ar,a.name,''));
    RETURN NEW;
  END IF;
  PERFORM enqueue_match_push(NEW.id, cat, NULL, NULL,
    te, coalesce(h.name,'Home') || ' ' || sc || ' ' || coalesce(a.name,'Away'),
    ta, coalesce(h.name_ar,h.name,'') || ' ' || replace(sc,' pens)',' ترجيح)') || ' ' || coalesce(a.name_ar,a.name,''));
  RETURN NEW;
END $function$;

CREATE OR REPLACE TRIGGER match_status_push AFTER UPDATE OF status, period, timer_elapsed_seconds, home_pen, home_score ON public.matches FOR EACH ROW EXECUTE FUNCTION public.match_status_push();

-- Actual trigger regression checks; successful positive checks roll back their
-- subtransaction, including the queue row and the transactional HTTP request.
CREATE TEMP TABLE period_alert_regression (id uuid, status text, period text, timer_elapsed_seconds int, home_pen int, home_score int, away_score int, half_minutes int, kickoff_at timestamptz, kickoff_date date, home_team_id uuid, away_team_id uuid) ON COMMIT DROP;
CREATE TRIGGER period_alert_regression AFTER UPDATE ON period_alert_regression FOR EACH ROW EXECUTE FUNCTION public.match_status_push();
DO $test$
DECLARE fixture uuid := gen_random_uuid(); seconds int; expected text; chosen text;
BEGIN
  INSERT INTO period_alert_regression(id,status,period,timer_elapsed_seconds,home_score,away_score,half_minutes) VALUES(fixture,'live','2h',5399,0,0,45);
  FOREACH seconds IN ARRAY ARRAY[5400,5401,6300,7800,10800] LOOP
    UPDATE period_alert_regression SET timer_elapsed_seconds=seconds WHERE id=fixture;
  END LOOP;
  UPDATE period_alert_regression SET timer_elapsed_seconds=5400 WHERE id=fixture;
  UPDATE period_alert_regression SET half_minutes=20,timer_elapsed_seconds=4800 WHERE id=fixture;
  IF EXISTS(SELECT 1 FROM public.push_queue WHERE match_id=fixture) THEN RAISE EXCEPTION 'Clock-only updates sent an alert'; END IF;
  FOREACH chosen IN ARRAY ARRAY['et1','et2','ft'] LOOP
    expected := CASE chosen WHEN 'et1' THEN 'Extra time started' WHEN 'et2' THEN 'Extra time second half' ELSE 'Full time' END;
    BEGIN
      IF chosen = 'ft' THEN UPDATE period_alert_regression SET status='ft' WHERE id=fixture;
      ELSE UPDATE period_alert_regression SET period=chosen WHERE id=fixture; END IF;
      IF NOT EXISTS(SELECT 1 FROM public.push_queue WHERE match_id=fixture AND title_en=expected) THEN
        RAISE EXCEPTION 'Expected explicit transition alert: %',expected;
      END IF;
      RAISE EXCEPTION USING ERRCODE='PT001', MESSAGE='Rollback verified alert';
    EXCEPTION WHEN SQLSTATE 'PT001' THEN NULL; END;
  END LOOP;
  IF EXISTS(SELECT 1 FROM public.push_queue WHERE match_id=fixture) THEN RAISE EXCEPTION 'Regression checks left a queue row'; END IF;
END $test$;
