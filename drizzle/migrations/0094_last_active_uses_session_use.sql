CREATE OR REPLACE FUNCTION public.admin_last_active(_search text DEFAULT NULL::text, _limit integer DEFAULT 100)
 RETURNS TABLE(user_id uuid, display_name text, username text, avatar_url text, email text, last_active_at timestamp with time zone, total bigint, active_now bigint, active_today bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_main_admin(auth.uid()) THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY
  WITH sess AS (
    -- A signed-in session is renewed while the app is in use, so its newest renewal is real activity.
    SELECT s.user_id AS uid, max(greatest(s.updated_at, s.refreshed_at AT TIME ZONE 'utc', s.created_at)) AS at
    FROM auth.sessions s GROUP BY s.user_id
  ), seen AS (
    -- Everyone with an account: the newest of the tracked time, session use, last sign-in and the day they joined.
    SELECT u.id, u.email::text AS email, greatest(a.last_active_at, sess.at, u.last_sign_in_at, u.created_at) AS at
    FROM auth.users u
    LEFT JOIN public.user_activity a ON a.user_id = u.id
    LEFT JOIN sess ON sess.uid = u.id
  ), counts AS (
    SELECT count(*) AS total,
           count(*) FILTER (WHERE s.at > now() - interval '5 minutes') AS active_now,
           count(*) FILTER (WHERE s.at > now() - interval '24 hours') AS active_today
    FROM seen s
  )
  SELECT s.id, p.display_name, p.username, p.avatar_url, s.email, s.at, c.total, c.active_now, c.active_today
  FROM seen s
  LEFT JOIN public.profiles p ON p.id = s.id
  CROSS JOIN counts c
  WHERE _search IS NULL OR btrim(_search) = ''
     OR p.display_name ILIKE '%' || btrim(_search) || '%' OR p.username ILIKE '%' || btrim(_search) || '%' OR s.email ILIKE '%' || btrim(_search) || '%'
  ORDER BY s.at DESC NULLS LAST
  LIMIT least(greatest(coalesce(_limit, 100), 1), 1000);
END $function$;