CREATE OR REPLACE FUNCTION public.restore_deleted_batch(_batch_id bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE r record; n integer := 0; _rel regclass;
BEGIN
  IF current_user NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  FOR r IN SELECT * FROM public.deleted_records WHERE batch_id = _batch_id AND restored_at IS NULL ORDER BY id LOOP
    SELECT c.oid::regclass INTO _rel
      FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
     WHERE ns.nspname = 'public' AND c.relkind = 'r' AND c.relname = r.table_name
       AND EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
                    WHERE t.tgrelid = c.oid AND NOT t.tgisinternal AND p.proname = 'archive_deleted_row');
    IF _rel IS NULL THEN RAISE EXCEPTION 'table not restorable'; END IF;
    EXECUTE format('INSERT INTO %s SELECT * FROM jsonb_populate_record(NULL::%s, $1) ON CONFLICT DO NOTHING', _rel, _rel) USING r.data;
    UPDATE public.deleted_records SET restored_at = now() WHERE id = r.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;

REVOKE ALL ON FUNCTION public.restore_deleted_batch(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_deleted_batch(bigint) TO service_role;
COMMENT ON FUNCTION public.restore_deleted_batch(bigint) IS 'Server-only (service_role) SECURITY INVOKER function called after main-admin verification in owner-records server functions.';

CREATE OR REPLACE FUNCTION public.merge_records(_kind text, _keep uuid, _drop uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE r record; tbl text;
BEGIN
  IF current_user NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Owner access only';
  END IF;
  IF _keep = _drop THEN RAISE EXCEPTION 'Pick two different records'; END IF;
  tbl := CASE _kind WHEN 'player' THEN 'players' WHEN 'team' THEN 'teams' ELSE NULL END;
  IF tbl IS NULL THEN RAISE EXCEPTION 'Unknown kind'; END IF;
  FOR r IN
    SELECT c.conrelid::regclass AS rel, a.attname AS col
    FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f' AND c.confrelid = ('public.' || tbl)::regclass AND array_length(c.conkey,1) = 1
  LOOP
    BEGIN
      EXECUTE format('UPDATE %s SET %I = $1 WHERE %I = $2', r.rel, r.col, r.col) USING _keep, _drop;
    EXCEPTION WHEN unique_violation THEN
      EXECUTE format('DELETE FROM %s WHERE %I = $1', r.rel, r.col) USING _drop;
    END;
  END LOOP;
  UPDATE public.media_items SET owner_id = _keep WHERE owner_id = _drop;
  IF _kind = 'player' THEN
    UPDATE public.transfers SET person_id = _keep WHERE person_type = 'player' AND person_id = _drop;
    UPDATE public.profiles SET favorite_player_ids = array(SELECT DISTINCT unnest(array_replace(favorite_player_ids, _drop::text, _keep::text))) WHERE _drop::text = ANY(favorite_player_ids);
    UPDATE public.players k SET photo_url = coalesce(k.photo_url, d.photo_url), name_ar = coalesce(k.name_ar, d.name_ar), dob = coalesce(k.dob, d.dob),
      nationality = coalesce(k.nationality, d.nationality), nationality_code = coalesce(k.nationality_code, d.nationality_code), team_id = coalesce(k.team_id, d.team_id),
      position = coalesce(k.position, d.position), shirt_number = coalesce(k.shirt_number, d.shirt_number), height_cm = coalesce(k.height_cm, d.height_cm)
      FROM public.players d WHERE k.id = _keep AND d.id = _drop;
    DELETE FROM public.players WHERE id = _drop;
  ELSE
    UPDATE public.profiles SET favorite_team_ids = array(SELECT DISTINCT unnest(array_replace(favorite_team_ids, _drop::text, _keep::text))) WHERE _drop::text = ANY(favorite_team_ids);
    UPDATE public.teams k SET logo_url = coalesce(k.logo_url, d.logo_url), name_ar = coalesce(k.name_ar, d.name_ar), short_name = coalesce(k.short_name, d.short_name),
      country = coalesce(k.country, d.country), country_code = coalesce(k.country_code, d.country_code), competition_id = coalesce(k.competition_id, d.competition_id)
      FROM public.teams d WHERE k.id = _keep AND d.id = _drop;
    DELETE FROM public.teams WHERE id = _drop;
  END IF;
END $function$;

REVOKE ALL ON FUNCTION public.merge_records(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.merge_records(text, uuid, uuid) TO service_role;
COMMENT ON FUNCTION public.merge_records(text, uuid, uuid) IS 'Server-only (service_role) SECURITY INVOKER function called after main-admin verification in owner-records server functions.';