ALTER TABLE public.transfers ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false;

ALTER TABLE public.matches ALTER COLUMN lineup_mode SET DEFAULT 'formation';

CREATE OR REPLACE FUNCTION public.admin_recent_pushes(_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, kind text, title_en text, body_en text, audience_type text, created_at timestamp with time zone, sent_at timestamp with time zone, result jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_main_admin(auth.uid()) THEN RAISE EXCEPTION 'Owner access only'; END IF;
  RETURN QUERY SELECT b.id, b.kind, b.title_en, b.body_en, b.audience_type, b.created_at, b.sent_at, b.result
    FROM public.push_broadcasts b
    WHERE b.kind = 'custom' AND b.social_kind IS NULL AND b.audience_type IN ('all','team')
    ORDER BY b.created_at DESC LIMIT greatest(1, least(coalesce(_limit,20), 50));
END $function$;