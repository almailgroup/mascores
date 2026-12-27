CREATE OR REPLACE FUNCTION public.hidden_competition_ids()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN public.is_admin(auth.uid())
      AND coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-mas-view', '') <> 'public'
    THEN '{}'::uuid[]
    ELSE coalesce((SELECT array_agg(id) FROM public.competitions WHERE is_hidden), '{}'::uuid[]) END;
$function$;