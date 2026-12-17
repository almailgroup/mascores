CREATE TABLE IF NOT EXISTS public.user_activity (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_active_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_activity FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS user_activity_last_active_idx ON public.user_activity (last_active_at DESC);

CREATE OR REPLACE FUNCTION public.touch_last_active()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN; END IF;
  INSERT INTO public.user_activity (user_id, last_active_at) VALUES (auth.uid(), now())
  ON CONFLICT (user_id) DO UPDATE SET last_active_at = now()
  WHERE public.user_activity.last_active_at < now() - interval '1 minute';
END $$;
REVOKE ALL ON FUNCTION public.touch_last_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_last_active() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_last_active(_search text DEFAULT NULL, _limit int DEFAULT 100)
RETURNS TABLE(user_id uuid, display_name text, username text, avatar_url text, email text, last_active_at timestamptz, total bigint, active_now bigint, active_today bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_main_admin(auth.uid()) THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY
  WITH counts AS (
    SELECT count(*) AS total,
           count(*) FILTER (WHERE a.last_active_at > now() - interval '5 minutes') AS active_now,
           count(*) FILTER (WHERE a.last_active_at > now() - interval '24 hours') AS active_today
    FROM public.user_activity a
  )
  SELECT a.user_id, p.display_name, p.username, p.avatar_url, u.email::text, a.last_active_at, c.total, c.active_now, c.active_today
  FROM public.user_activity a
  JOIN auth.users u ON u.id = a.user_id
  LEFT JOIN public.profiles p ON p.id = a.user_id
  CROSS JOIN counts c
  WHERE _search IS NULL OR btrim(_search) = ''
     OR p.display_name ILIKE '%' || btrim(_search) || '%' OR p.username ILIKE '%' || btrim(_search) || '%' OR u.email ILIKE '%' || btrim(_search) || '%'
  ORDER BY a.last_active_at DESC
  LIMIT least(greatest(coalesce(_limit, 100), 1), 300);
END $$;
REVOKE ALL ON FUNCTION public.admin_last_active(text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_last_active(text, int) TO authenticated;