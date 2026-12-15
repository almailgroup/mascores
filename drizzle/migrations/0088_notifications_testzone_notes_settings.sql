-- ===== settings columns =====
ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS half_minutes smallint NOT NULL DEFAULT 45,
  ADD COLUMN IF NOT EXISTS hidden_sections text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS half_minutes smallint NOT NULL DEFAULT 45,
  ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
ALTER TABLE public.app_feedback ADD COLUMN IF NOT EXISTS photo_paths text[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION public.match_inherit_half() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE hm smallint;
BEGIN
  IF NEW.competition_id IS NOT NULL AND NEW.half_minutes = 45 THEN
    SELECT half_minutes INTO hm FROM competitions WHERE id = NEW.competition_id;
    IF hm IS NOT NULL THEN NEW.half_minutes := hm; END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS match_inherit_half ON public.matches;
CREATE TRIGGER match_inherit_half BEFORE INSERT ON public.matches FOR EACH ROW EXECUTE FUNCTION public.match_inherit_half();

CREATE OR REPLACE FUNCTION public.competition_half_to_matches() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.half_minutes IS DISTINCT FROM OLD.half_minutes THEN
    UPDATE matches SET half_minutes = NEW.half_minutes
     WHERE competition_id = NEW.id AND status IN ('scheduled','postponed') AND half_minutes IS DISTINCT FROM NEW.half_minutes;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS competition_half_to_matches ON public.competitions;
CREATE TRIGGER competition_half_to_matches AFTER UPDATE OF half_minutes ON public.competitions FOR EACH ROW EXECUTE FUNCTION public.competition_half_to_matches();

-- ===== test zone =====
CREATE OR REPLACE FUNCTION public.hidden_test_match_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN public.is_main_admin(auth.uid()) THEN '{}'::uuid[]
    ELSE coalesce((SELECT array_agg(id) FROM public.matches WHERE is_test), '{}'::uuid[]) END;
$$;
REVOKE EXECUTE ON FUNCTION public.hidden_test_match_ids() FROM public;
GRANT EXECUTE ON FUNCTION public.hidden_test_match_ids() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.main_admin_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT u.id FROM auth.users u WHERE public.is_main_admin(u.id);
$$;
REVOKE EXECUTE ON FUNCTION public.main_admin_ids() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.main_admin_ids() TO service_role;

CREATE INDEX IF NOT EXISTS matches_is_test_idx ON public.matches (id) WHERE is_test;

DROP POLICY IF EXISTS "hide test matches" ON public.matches;
CREATE POLICY "hide test matches" ON public.matches AS RESTRICTIVE FOR SELECT TO public
  USING (NOT is_test OR id <> ALL ((SELECT public.hidden_test_match_ids())::uuid[]));
DROP POLICY IF EXISTS "hide test rows" ON public.match_events;
CREATE POLICY "hide test rows" ON public.match_events AS RESTRICTIVE FOR SELECT TO public
  USING (match_id <> ALL ((SELECT public.hidden_test_match_ids())::uuid[]));
DROP POLICY IF EXISTS "hide test rows" ON public.match_lineups;
CREATE POLICY "hide test rows" ON public.match_lineups AS RESTRICTIVE FOR SELECT TO public
  USING (match_id <> ALL ((SELECT public.hidden_test_match_ids())::uuid[]));
DROP POLICY IF EXISTS "hide test rows" ON public.match_stats;
CREATE POLICY "hide test rows" ON public.match_stats AS RESTRICTIVE FOR SELECT TO public
  USING (match_id <> ALL ((SELECT public.hidden_test_match_ids())::uuid[]));
DROP POLICY IF EXISTS "hide test rows" ON public.player_ratings;
CREATE POLICY "hide test rows" ON public.player_ratings AS RESTRICTIVE FOR SELECT TO public
  USING (match_id IS NULL OR match_id <> ALL ((SELECT public.hidden_test_match_ids())::uuid[]));

DO $do$
DECLARE def text;
BEGIN
  def := pg_get_functiondef('public.recompute_standings(uuid)'::regprocedure);
  IF position('NOT is_test' IN def) = 0 THEN
    def := replace(def, 'AND status IN (''ft'',''aet'',''pen'',''awarded'')', 'AND status IN (''ft'',''aet'',''pen'',''awarded'') AND NOT is_test');
    EXECUTE def;
  END IF;
END $do$;

-- ===== notes =====
CREATE TABLE IF NOT EXISTS public.admin_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  body text NOT NULL DEFAULT '',
  photo_paths text[] NOT NULL DEFAULT '{}',
  done boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_notes TO authenticated;
GRANT ALL ON public.admin_notes TO service_role;
ALTER TABLE public.admin_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "main admin notes" ON public.admin_notes;
CREATE POLICY "main admin notes" ON public.admin_notes FOR ALL TO authenticated
  USING ((SELECT public.is_main_admin((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_main_admin((SELECT auth.uid()))));
DROP TRIGGER IF EXISTS admin_notes_updated ON public.admin_notes;
CREATE TRIGGER admin_notes_updated BEFORE UPDATE ON public.admin_notes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP POLICY IF EXISTS "main admin notes photos" ON storage.objects;
CREATE POLICY "main admin notes photos" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'admin-notes' AND (SELECT public.is_main_admin((SELECT auth.uid()))))
  WITH CHECK (bucket_id = 'admin-notes' AND (SELECT public.is_main_admin((SELECT auth.uid()))));
DROP POLICY IF EXISTS "feedback photos upload own" ON storage.objects;
CREATE POLICY "feedback photos upload own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'feedback-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
DROP POLICY IF EXISTS "feedback photos read" ON storage.objects;
CREATE POLICY "feedback photos read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'feedback-photos' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT public.is_admin((SELECT auth.uid())))));

-- ===== votes lock at kickoff =====
CREATE OR REPLACE FUNCTION public.match_voting_open(_match uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.matches m WHERE m.id = _match AND m.status IN ('scheduled','postponed'));
$$;
REVOKE EXECUTE ON FUNCTION public.match_voting_open(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.match_voting_open(uuid) TO authenticated, service_role;
DROP POLICY IF EXISTS "prediction votes insert own" ON public.match_prediction_votes;
CREATE POLICY "prediction votes insert own" ON public.match_prediction_votes FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND choice = ANY (ARRAY['home','draw','away']) AND public.match_voting_open(match_id));
DROP POLICY IF EXISTS "prediction votes update own" ON public.match_prediction_votes;
CREATE POLICY "prediction votes update own" ON public.match_prediction_votes FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id AND public.match_voting_open(match_id))
  WITH CHECK ((SELECT auth.uid()) = user_id AND choice = ANY (ARRAY['home','draw','away']) AND public.match_voting_open(match_id));
DROP POLICY IF EXISTS "prediction votes delete own" ON public.match_prediction_votes;
CREATE POLICY "prediction votes delete own" ON public.match_prediction_votes FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id AND public.match_voting_open(match_id));

-- ===== manual Arabic names win over machine translation =====
CREATE OR REPLACE FUNCTION public.sync_manual_arabic_name() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF nullif(trim(coalesce(NEW.name_ar,'')),'') IS NOT NULL AND nullif(trim(coalesce(NEW.name,'')),'') IS NOT NULL THEN
    INSERT INTO translations(locale, source_text, translated_text) VALUES ('ar', trim(NEW.name), trim(NEW.name_ar))
    ON CONFLICT (locale, source_text) DO UPDATE SET translated_text = EXCLUDED.translated_text;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_manual_arabic_name ON public.competitions;
CREATE TRIGGER sync_manual_arabic_name AFTER INSERT OR UPDATE OF name, name_ar ON public.competitions FOR EACH ROW EXECUTE FUNCTION public.sync_manual_arabic_name();
DROP TRIGGER IF EXISTS sync_manual_arabic_name ON public.teams;
CREATE TRIGGER sync_manual_arabic_name AFTER INSERT OR UPDATE OF name, name_ar ON public.teams FOR EACH ROW EXECUTE FUNCTION public.sync_manual_arabic_name();
DROP TRIGGER IF EXISTS sync_manual_arabic_name ON public.players;
CREATE TRIGGER sync_manual_arabic_name AFTER INSERT OR UPDATE OF name, name_ar ON public.players FOR EACH ROW EXECUTE FUNCTION public.sync_manual_arabic_name();

-- ===== push helpers =====
CREATE OR REPLACE FUNCTION public.match_push_score(_match uuid, _scoring_team uuid, _ar boolean, _pens boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m matches; h teams; a teams; hs int; aw int; n int; hp int; ap int; hn text; an text; ht text; at text; line text;
BEGIN
  SELECT * INTO m FROM matches WHERE id = _match;
  SELECT * INTO h FROM teams WHERE id = m.home_team_id;
  SELECT * INTO a FROM teams WHERE id = m.away_team_id;
  SELECT count(*) FILTER (WHERE (type IN ('goal','penalty_goal','penalty') AND team_id = m.home_team_id) OR (type = 'own_goal' AND team_id IS DISTINCT FROM m.home_team_id)),
         count(*) FILTER (WHERE (type IN ('goal','penalty_goal','penalty') AND team_id IS DISTINCT FROM m.home_team_id) OR (type = 'own_goal' AND team_id = m.home_team_id)),
         count(*) FILTER (WHERE type IN ('goal','penalty_goal','penalty','own_goal')),
         count(*) FILTER (WHERE type = 'shootout_goal' AND team_id = m.home_team_id),
         count(*) FILTER (WHERE type = 'shootout_goal' AND team_id IS DISTINCT FROM m.home_team_id)
    INTO hs, aw, n, hp, ap FROM match_events WHERE match_id = _match;
  IF n = 0 OR m.result_only THEN hs := coalesce(m.home_score, 0); aw := coalesce(m.away_score, 0); END IF;
  IF _ar THEN hn := coalesce(h.name_ar, h.name, ''); an := coalesce(a.name_ar, a.name, '');
  ELSE hn := coalesce(h.name, 'Home'); an := coalesce(a.name, 'Away'); END IF;
  IF _pens THEN
    ht := hp::text; at := ap::text;
    IF _scoring_team IS NOT NULL AND _scoring_team = m.home_team_id THEN ht := '[' || ht || ']';
    ELSIF _scoring_team IS NOT NULL THEN at := '[' || at || ']'; END IF;
    line := hn || ' ' || hs || ' - ' || aw || ' ' || an || ' (' || CASE WHEN _ar THEN 'ترجيح ' ELSE 'pens ' END || ht || ' - ' || at || ')';
  ELSE
    ht := hs::text; at := aw::text;
    IF _scoring_team IS NOT NULL AND _scoring_team = m.home_team_id THEN ht := '[' || ht || ']';
    ELSIF _scoring_team IS NOT NULL THEN at := '[' || at || ']'; END IF;
    line := hn || ' ' || ht || ' - ' || at || ' ' || an;
  END IF;
  RETURN line;
END $$;
REVOKE EXECUTE ON FUNCTION public.match_push_score(uuid, uuid, boolean, boolean) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.match_event_push()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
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
  IF pe = '' THEN pe := coalesce(t.name, ''); pa := coalesce(t.name_ar, t.name, ''); END IF;

  be := trim(mn || ' ' || pe); ba := trim(mn || ' ' || pa);
  be := CASE WHEN be = '' THEN '' ELSE be || ' · ' END || public.match_push_score(m.id, scorer, false, pens);
  ba := CASE WHEN ba = '' THEN '' ELSE ba || ' · ' END || public.match_push_score(m.id, scorer, true, pens);
  PERFORM enqueue_match_push(m.id, cat, NEW.team_id, NEW.player_id, te, be, ta, ba);
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.match_event_scorer_push()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE m matches; p players; te text; ta text; mn text; pe text; pa text; scorer uuid; pens boolean := false;
BEGIN
  IF NEW.type NOT IN ('goal','penalty_goal','penalty','own_goal','shootout_goal') THEN RETURN NEW; END IF;
  IF NEW.player_id IS NULL OR NEW.player_id IS NOT DISTINCT FROM OLD.player_id THEN RETURN NEW; END IF;
  SELECT * INTO m FROM matches WHERE id = NEW.match_id;
  IF m.status NOT IN ('live','1h','ht','2h','et') THEN RETURN NEW; END IF;
  SELECT * INTO p FROM players WHERE id = NEW.player_id;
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
  te := 'Goal scorer'; ta := 'مسجل الهدف'; scorer := NEW.team_id;
  IF NEW.type IN ('penalty_goal','penalty') THEN pe := pe || ' (pen)'; pa := pa || ' (ركلة جزاء)'; END IF;
  IF NEW.type='own_goal' THEN pe := pe || ' (OG)'; pa := pa || ' (هدف عكسي)';
    scorer := CASE WHEN NEW.team_id = m.home_team_id THEN m.away_team_id ELSE m.home_team_id END; END IF;
  IF NEW.type='shootout_goal' THEN pens := true; mn := ''; pe := pe || ' (pen)'; pa := pa || ' (ركلة ترجيح)'; END IF;
  PERFORM enqueue_match_push(m.id, 'scorer', NEW.team_id, NEW.player_id,
    te, trim(mn || ' ' || pe) || ' · ' || public.match_push_score(m.id, scorer, false, pens),
    ta, trim(mn || ' ' || pa) || ' · ' || public.match_push_score(m.id, scorer, true, pens));
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.match_status_push()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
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
  PERFORM enqueue_match_push(NEW.id, cat, NULL, NULL,
    te, coalesce(h.name,'Home') || ' ' || sc || ' ' || coalesce(a.name,'Away'),
    ta, coalesce(h.name_ar,h.name,'') || ' ' || replace(sc,' pens)',' ترجيح)') || ' ' || coalesce(a.name_ar,a.name,''));
  RETURN NEW;
END $function$;
DROP TRIGGER IF EXISTS match_status_push ON public.matches;
CREATE TRIGGER match_status_push AFTER UPDATE OF status, timer_elapsed_seconds, home_pen, home_score ON public.matches FOR EACH ROW EXECUTE FUNCTION public.match_status_push();
DROP TRIGGER IF EXISTS match_status_push_insert ON public.matches;
CREATE TRIGGER match_status_push_insert AFTER INSERT ON public.matches FOR EACH ROW EXECUTE FUNCTION public.match_status_push();

-- ===== shootout kicks keep the shootout score in sync =====
CREATE OR REPLACE FUNCTION public.sync_shootout_score() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE mid uuid := COALESCE(NEW.match_id, OLD.match_id); m matches; hp int; ap int;
BEGIN
  IF COALESCE(NEW.type, '') NOT IN ('shootout_goal','shootout_miss') AND COALESCE(OLD.type, '') NOT IN ('shootout_goal','shootout_miss') THEN RETURN NULL; END IF;
  SELECT * INTO m FROM matches WHERE id = mid;
  IF m.id IS NULL THEN RETURN NULL; END IF;
  SELECT count(*) FILTER (WHERE type='shootout_goal' AND team_id = m.home_team_id),
         count(*) FILTER (WHERE type='shootout_goal' AND team_id = m.away_team_id)
    INTO hp, ap FROM match_events WHERE match_id = mid;
  UPDATE matches SET home_pen = hp, away_pen = ap WHERE id = mid AND (home_pen IS DISTINCT FROM hp OR away_pen IS DISTINCT FROM ap);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sync_shootout_score ON public.match_events;
CREATE TRIGGER sync_shootout_score AFTER INSERT OR UPDATE OR DELETE ON public.match_events FOR EACH ROW EXECUTE FUNCTION public.sync_shootout_score();
