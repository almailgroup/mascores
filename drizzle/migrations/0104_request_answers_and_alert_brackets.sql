ALTER TABLE public.admin_messages
  ADD COLUMN note_id uuid,
  ADD COLUMN response text CHECK (response IN ('completed','declined')),
  ADD COLUMN responded_at timestamptz;
ALTER TABLE public.admin_notes
  ADD COLUMN request_status text CHECK (request_status IN ('completed','declined')),
  ADD COLUMN request_answered_at timestamptz;

CREATE OR REPLACE FUNCTION public.forward_admin_note(_note uuid, _photo_paths text[] DEFAULT '{}'::text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 _uid uuid := (SELECT auth.uid());
 _body text;
 _owner uuid;
 _path text;
 _name text;
 _username text;
 _avatar text;
 _sent boolean := false;
BEGIN
 IF _uid IS NULL OR NOT public.has_grant(_uid, 'notes', NULL) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF public.is_main_admin(_uid) THEN RAISE EXCEPTION 'This note is already yours'; END IF;
 SELECT body INTO _body FROM public.admin_notes WHERE id = _note AND created_by = _uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Note not found'; END IF;
 IF COALESCE(array_length(_photo_paths, 1), 0) > 8 THEN RAISE EXCEPTION 'Too many photos'; END IF;
 FOREACH _path IN ARRAY COALESCE(_photo_paths, '{}') LOOP
  IF _path IS NULL OR _path NOT LIKE _uid::text || '/forwarded/%' OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='admin-notes' AND name=_path) THEN RAISE EXCEPTION 'Invalid photo'; END IF;
 END LOOP;
 IF btrim(_body) = '' AND COALESCE(array_length(_photo_paths, 1), 0) = 0 THEN RAISE EXCEPTION 'The note is empty'; END IF;
 SELECT COALESCE(NULLIF(display_name,''),NULLIF(username,''),'Admin'), username, avatar_url INTO _name,_username,_avatar FROM public.profiles WHERE id=_uid;
 FOR _owner IN SELECT id FROM public.main_admin_ids() AS id WHERE id <> _uid LOOP
  INSERT INTO public.admin_messages (note_id,sender_id,recipient_id,sender_name,sender_username,sender_avatar,body,photo_paths) VALUES (_note,_uid,_owner,COALESCE(_name,'Admin'),_username,_avatar,_body,COALESCE(_photo_paths,'{}'));
  _sent := true;
 END LOOP;
 IF NOT _sent THEN RAISE EXCEPTION 'No main admin to send to'; END IF;
 UPDATE public.admin_notes SET forwarded_at=now(), request_status=NULL, request_answered_at=NULL WHERE id=_note;
END $function$;

-- The main admin answers a forwarded note: the sender sees the answer on his own note and gets a phone alert.
CREATE FUNCTION public.respond_admin_message(_message uuid, _response text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','extensions' AS $fn$
DECLARE _uid uuid := (SELECT auth.uid()); msg public.admin_messages; push_id uuid; preview text;
BEGIN
  IF _uid IS NULL OR NOT public.is_main_admin(_uid) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _response IS NULL OR _response NOT IN ('completed','declined') THEN RAISE EXCEPTION 'Invalid answer'; END IF;
  SELECT * INTO msg FROM public.admin_messages WHERE id = _message AND recipient_id = _uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Message not found'; END IF;
  UPDATE public.admin_messages SET response = _response, responded_at = now(), read_at = coalesce(read_at, now()) WHERE id = _message;
  IF msg.note_id IS NOT NULL THEN
    UPDATE public.admin_notes SET request_status = _response, request_answered_at = now() WHERE id = msg.note_id AND created_by = msg.sender_id;
  ELSIF btrim(msg.body) <> '' THEN
    UPDATE public.admin_notes SET request_status = _response, request_answered_at = now()
    WHERE created_by = msg.sender_id AND forwarded_at IS NOT NULL AND btrim(body) = btrim(msg.body);
  END IF;
  BEGIN
    preview := left(coalesce(nullif(btrim(msg.body),''), '📷'), 160);
    INSERT INTO public.push_broadcasts(kind,title_en,body_en,title_ar,body_ar,path,audience_type,audience_user_id,created_by)
    VALUES ('admin_message',
      CASE WHEN _response = 'completed' THEN 'Request complete' ELSE 'Request declined' END, preview,
      CASE WHEN _response = 'completed' THEN 'تم تنفيذ الطلب' ELSE 'تم رفض الطلب' END, preview,
      '/admin?tab=notes', 'user', msg.sender_id, _uid)
    RETURNING id INTO push_id;
    PERFORM net.http_post(url := 'https://ontmfbptthwipfzlywwh.supabase.co/functions/v1/send-match-alert',
      body := jsonb_build_object('broadcastId', push_id), headers := '{"Content-Type":"application/json"}'::jsonb);
  EXCEPTION WHEN others THEN NULL; END;
END $fn$;
REVOKE ALL ON FUNCTION public.respond_admin_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_admin_message(uuid, text) TO authenticated, service_role;

DROP FUNCTION public.match_push_score(uuid, uuid, boolean, boolean);
CREATE OR REPLACE FUNCTION public.match_push_score(_match uuid, _scoring_team uuid, _ar boolean, _pens boolean DEFAULT false, _mark_team uuid DEFAULT NULL)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- An event with no player marks its club in brackets instead of repeating the club name in front of the score.
  IF _mark_team IS NOT NULL AND _mark_team = m.home_team_id THEN hn := '[' || hn || ']';
  ELSIF _mark_team IS NOT NULL AND _mark_team = m.away_team_id THEN an := '[' || an || ']'; END IF;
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
END $function$;
REVOKE ALL ON FUNCTION public.match_push_score(uuid, uuid, boolean, boolean, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_push_score(uuid, uuid, boolean, boolean, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.match_event_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m matches; t teams; p players; po players; cat text := 'other'; te text; ta text; mn text; pe text; pa text; d text; oe text; oa text;
  ty text := NEW.type; scorer uuid := NULL; pens boolean := false; be text; ba text; mark uuid := NULL;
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
  -- Any other event with no player brackets its club inside the score line, so the club is never written twice.
  IF pe = '' AND scorer IS NULL AND t.id IS NOT NULL AND t.id IN (m.home_team_id, m.away_team_id) THEN mark := t.id;
  ELSIF pe = '' AND scorer IS NULL THEN pe := coalesce(t.name, ''); pa := coalesce(t.name_ar, t.name, ''); END IF;

  be := trim(mn || ' ' || pe); ba := trim(mn || ' ' || pa);
  be := CASE WHEN be = '' THEN '' ELSE be || ' · ' END || public.match_push_score(m.id, scorer, false, pens, mark);
  ba := CASE WHEN ba = '' THEN '' ELSE ba || ' · ' END || public.match_push_score(m.id, scorer, true, pens, mark);
  PERFORM enqueue_match_push(m.id, cat, NEW.team_id, NEW.player_id, te, be, ta, ba);
  RETURN NEW;
END $function$;
