CREATE FUNCTION public.ticketing_audit_actors(_ids uuid[])
RETURNS TABLE(id uuid, display_name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT p.id, coalesce(nullif(btrim(p.display_name), ''), p.username)
  FROM public.profiles p
  WHERE p.id = ANY(_ids) AND public.has_ticketing_permission((SELECT auth.uid()), 'view_audit');
$fn$;
REVOKE ALL ON FUNCTION public.ticketing_audit_actors(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ticketing_audit_actors(uuid[]) TO authenticated, service_role;