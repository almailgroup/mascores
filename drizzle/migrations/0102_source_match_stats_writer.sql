CREATE OR REPLACE FUNCTION public.sync_source_match_stats(_match uuid, _stats jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  item jsonb;
BEGIN
  IF jsonb_typeof(_stats) <> 'array' THEN
    RAISE EXCEPTION 'Statistics must be an array';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(_stats)
  LOOP
    UPDATE public.match_stats
    SET home_value = item->>'home_value',
        away_value = item->>'away_value',
        sort_order = (item->>'sort_order')::integer
    WHERE match_id = _match AND label = item->>'label';
    IF NOT FOUND THEN
      INSERT INTO public.match_stats (match_id, label, home_value, away_value, sort_order)
      VALUES (_match, item->>'label', item->>'home_value', item->>'away_value', (item->>'sort_order')::integer);
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_source_match_stats(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_source_match_stats(uuid, jsonb) TO service_role;