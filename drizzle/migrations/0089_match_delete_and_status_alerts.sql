CREATE OR REPLACE FUNCTION public.sync_card_stats()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; m uuid := COALESCE(NEW.match_id, OLD.match_id); hy int; ay int; hr int; ar int; nxt int;
BEGIN
  IF COALESCE(NEW.type, OLD.type) NOT IN ('yellow','second_yellow','red') THEN RETURN NULL; END IF;
  SELECT * INTO r FROM matches WHERE id = m;
  -- The match itself is being deleted: its events go with it and there are no statistics left to keep in step.
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT count(*) FILTER (WHERE team_id=r.home_team_id AND type IN ('yellow','second_yellow')),
         count(*) FILTER (WHERE team_id=r.away_team_id AND type IN ('yellow','second_yellow')),
         count(*) FILTER (WHERE team_id=r.home_team_id AND type IN ('red','second_yellow')),
         count(*) FILTER (WHERE team_id=r.away_team_id AND type IN ('red','second_yellow'))
    INTO hy, ay, hr, ar FROM match_events WHERE match_id = m;
  SELECT COALESCE(max(sort_order)+1,0) INTO nxt FROM match_stats WHERE match_id = m;
  UPDATE match_stats SET home_value=hy::text, away_value=ay::text WHERE match_id=m AND label='Yellow cards';
  IF NOT FOUND THEN INSERT INTO match_stats(match_id,label,home_value,away_value,sort_order) VALUES (m,'Yellow cards',hy::text,ay::text,nxt); nxt := nxt+1; END IF;
  UPDATE match_stats SET home_value=hr::text, away_value=ar::text WHERE match_id=m AND label='Red cards';
  IF NOT FOUND THEN INSERT INTO match_stats(match_id,label,home_value,away_value,sort_order) VALUES (m,'Red cards',hr::text,ar::text,nxt); END IF;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.match_event_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m matches; t teams; p players; po players; cat text := 'other'; te text; ta text; mn text; pe text; pa text; d text; oe text; oa text;
  ty text := NEW.type; scorer uuid := NULL; pens boolean := false; be text; ba text;
BEGIN
  SELECT * INTO m FROM matches WHERE id = NEW.match_id;
  IF m.status NOT IN ('live','1h','ht','2h','et') THEN RETURN NEW; END IF;
  IF ty = 'penalty' THEN ty := 'penalty_goal'; ELSIF ty = 'missed_penalty' THEN ty := 'penalty_miss'; ELSIF ty = 'sub' THEN ty := 'substitution'; END IF;
  SELECT * INTO t FROM teams WHERE id = NEW.team_id;
  SELECT * INTO p FROM players WHERE id = NEW.player_id;
  SELECT * INTO po FROM players WHERE id = NEW.sub_out_player_id;

  mn := coalesce(NEW.minute::text || '''', '');
  IF m.events_ordered THEN
    mn := '';
    SELECT (ordered.n::text || CASE WHEN ordered.n % 100 BETWEEN 11 AND 13 THEN 'th' WHEN ordered.n % 10=1 THEN 'st' WHEN ordered.n % 10=2 THEN 'nd' WHEN ordered.n % 10=3 THEN 'rd' ELSE 'th' END)
    INTO mn FROM (
      SELECT e.id, row_number() OVER (PARTITION BY CASE WHEN e.type IN ('goal','penalty_goal','penalty','own_goal') THEN 'goal' ELSE e.type END ORDER BY e.minute NULLS LAST,e.extra NULLS LAST,e.id) AS n
      FROM public.match_events e WHERE e.match_id=NEW.match_id
    ) ordered WHERE ordered.id=NEW.id;
    mn := coalesce(mn,'');
  END IF;

  pe := coalesce(p.short_name, p.name, ''); pa := coalesce(p.name_ar, p.short_name, p.name, '');
  d := nullif(trim(coalesce(NEW.description, '')), '');
  IF ty IN ('goal','penalty_goal','own_goal') THEN
    cat := 'goals'; te := 'Goal'; ta := 'هدف'; scorer := NEW.team_id;
    IF ty='penalty_goal' THEN te := 'Penalty scored'; ta := 'هدف من ركلة جزاء';
      IF pe <> '' THEN pe := pe || ' (pen)'; pa := pa || ' (ركلة جزاء)'; END IF; END IF;
    IF ty='own_goal' THEN te := 'Own goal'; ta := 'هدف عكسي';
      scorer := CASE WHEN NEW.team_id = m.home_team_id THEN m.away_team_id ELSE m.home_team_id END;
      IF pe <> '' THEN pe := pe || ' (OG)'; pa := pa || ' (هدف عكسي)'; END IF; END IF;
  ELSIF ty='shootout_goal' THEN cat:='goals'; te:='Penalty scored'; ta:='ركلة ترجيح ناجحة'; scorer := NEW.team_id; pens := true; mn := '';
  ELSIF ty='shootout_miss' THEN cat:='goals'; te:='Penalty missed'; ta:='ركلة ترجيح ضائعة'; pens := true; mn := '';
  ELSIF ty='penalty_miss' THEN cat:='goals'; te:='Penalty missed'; ta:='ركلة جزاء ضائعة';
  ELSIF ty='penalty_awarded' THEN cat:='goals'; te:='Penalty awarded'; ta:='ركلة جزاء';
  ELSIF ty='penalty_cancelled' THEN te:='Penalty cancelled'; ta:='إلغاء ركلة الجزاء';
  ELSIF ty='goal_disallowed' THEN cat:='goals'; te:='Goal disallowed'; ta:='هدف ملغى';
  ELSIF ty='yellow' THEN cat:='cards'; te:='Yellow card'; ta:='بطاقة صفراء';
  ELSIF ty='second_yellow' THEN cat:='cards'; te:='Second yellow card'; ta:='بطاقة صفراء ثانية';
  ELSIF ty='red' THEN cat:='cards'; te:='Red card'; ta:='بطاقة حمراء';
  ELSIF ty='yellow_cancelled' THEN cat:='cards'; te:='Yellow card cancelled'; ta:='إلغاء البطاقة الصفراء';
  ELSIF ty='red_cancelled' THEN cat:='cards'; te:='Red card cancelled'; ta:='إلغاء البطاقة الحمراء';
  ELSIF ty='assist' THEN te:='Assist'; ta:='تمريرة حاسمة';
  ELSIF ty IN ('substitution','injury_sub') THEN
    IF ty='injury_sub' THEN te:='Injury substitution'; ta:='تبديل بسبب إصابة'; ELSE te:='Substitution'; ta:='تبديل'; END IF;
    oe := coalesce(po.short_name, po.name, ''); oa := coalesce(po.name_ar, po.short_name, po.name, '');
    IF pe <> '' AND oe <> '' THEN pe := pe || ' in, ' || oe || ' out'; pa := 'دخول ' || pa || '، خروج ' || oa;
    ELSIF pe <> '' THEN pe := pe || ' in'; pa := 'دخول ' || pa;
    ELSIF oe <> '' THEN pe := oe || ' out'; pa := 'خروج ' || oa; END IF;
  ELSIF ty='var' THEN
    IF d = 'Goal VAR' THEN te:='Goal VAR'; ta:='مراجعة هدف (VAR)';
    ELSIF d = 'Penalty VAR' THEN te:='Penalty VAR'; ta:='مراجعة ركلة جزاء (VAR)';
    ELSIF d = 'Red card VAR' THEN te:='Red card VAR'; ta:='مراجعة بطاقة حمراء (VAR)';
    ELSE te:='VAR check'; ta:='مراجعة الفيديو (VAR)'; END IF;
    IF d IS NOT NULL AND te = 'VAR check' AND t.id IS NULL THEN pe := d; pa := d; ELSE pe := ''; pa := ''; END IF;
  ELSIF ty IN ('note','notes') THEN
    te:='Match update'; ta:='تحديث المباراة';
    IF d IS NOT NULL THEN pe := d; pa := d; END IF;
  ELSE
    te := initcap(replace(ty, '_', ' ')); ta := 'تحديث المباراة';
    IF d IS NOT NULL AND pe = '' THEN pe := d; pa := d; END IF;
  END IF;
  -- A goal already brackets the scoring side in the score line, so the club name is not repeated in front of it.
  IF pe = '' AND scorer IS NULL THEN pe := coalesce(t.name, ''); pa := coalesce(t.name_ar, t.name, ''); END IF;

  be := trim(mn || ' ' || pe); ba := trim(mn || ' ' || pa);
  be := CASE WHEN be = '' THEN '' ELSE be || ' · ' END || public.match_push_score(m.id, scorer, false, pens);
  ba := CASE WHEN ba = '' THEN '' ELSE ba || ' · ' END || public.match_push_score(m.id, scorer, true, pens);
  PERFORM enqueue_match_push(m.id, cat, NEW.team_id, NEW.player_id, te, be, ta, ba);
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.match_status_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE h teams; a teams; te text; ta text; cat text := 'kickoff'; sc text; t int := coalesce(NEW.timer_elapsed_seconds,0); ot int;
  hs int := coalesce(NEW.half_minutes,45) * 60; fs int; recent boolean;
BEGIN
  fs := hs * 2;
  recent := coalesce(NEW.kickoff_at, NEW.kickoff_date::timestamptz, now()) > now() - interval '2 days';
  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('ft','aet','pen') AND NEW.home_score IS NOT NULL AND NEW.away_score IS NOT NULL AND recent THEN
      cat:='final'; te := CASE NEW.status WHEN 'aet' THEN 'Full time after extra time' WHEN 'pen' THEN 'Full time after penalties' ELSE 'Full time' END;
      ta := CASE NEW.status WHEN 'aet' THEN 'نهاية المباراة بعد الوقت الإضافي' WHEN 'pen' THEN 'نهاية المباراة بركلات الترجيح' ELSE 'نهاية المباراة' END;
    ELSE RETURN NEW; END IF;
  ELSE
    ot := coalesce(OLD.timer_elapsed_seconds,0);
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND t = ot AND NEW.home_pen IS NOT DISTINCT FROM OLD.home_pen
       AND NOT (OLD.home_score IS NULL AND NEW.home_score IS NOT NULL) THEN RETURN NEW; END IF;
    IF NEW.status = 'live' AND OLD.home_pen IS NULL AND NEW.home_pen IS NOT NULL THEN te:='Penalty shootout'; ta:='ركلات الترجيح';
    ELSIF NEW.status = 'live' AND NEW.home_pen IS NULL AND OLD.status IN ('scheduled','postponed','interrupted') AND t < hs THEN te:='Kick-off'; ta:='انطلاق المباراة';
    ELSIF NEW.status = 'live' AND OLD.status = 'ht' AND ot < fs AND t >= hs AND t < fs THEN te:='Second half'; ta:='انطلاق الشوط الثاني';
    ELSIF NEW.status = 'live' AND t = fs AND ((ot <> fs AND OLD.status = 'live') OR OLD.status IN ('ft','etwait')) THEN te:='Extra time started'; ta:='انطلاق الوقت الإضافي';
    ELSIF NEW.status = 'live' AND OLD.status = 'ht' AND ot >= fs AND t >= fs + 900 THEN te:='Extra time second half'; ta:='الشوط الثاني من الوقت الإضافي';
    ELSIF NEW.status = 'ht' AND NEW.status IS DISTINCT FROM OLD.status AND t >= fs THEN te:='Extra time break'; ta:='استراحة الوقت الإضافي';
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
