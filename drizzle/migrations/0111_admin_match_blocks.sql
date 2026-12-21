CREATE TABLE public.admin_match_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, competition_id)
);
CREATE INDEX admin_match_blocks_competition_idx ON public.admin_match_blocks (competition_id);
GRANT SELECT ON public.admin_match_blocks TO authenticated;
GRANT ALL ON public.admin_match_blocks TO service_role;
ALTER TABLE public.admin_match_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "See my own match blocks" ON public.admin_match_blocks FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_main_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.admin_match_blocked(_uid uuid, _competition uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND _competition IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.admin_match_blocks b WHERE b.user_id = _uid AND b.competition_id = _competition)
$$;
CREATE OR REPLACE FUNCTION public.admin_match_blocked_for_match(_uid uuid, _match uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT public.admin_match_blocked(_uid, m.competition_id) FROM public.matches m WHERE m.id = _match), false)
$$;
REVOKE ALL ON FUNCTION public.admin_match_blocked(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_match_blocked_for_match(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_match_blocked(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_match_blocked_for_match(uuid, uuid) TO authenticated, service_role;

CREATE POLICY "match block insert" ON public.matches AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT public.admin_match_blocked(auth.uid(), competition_id));
CREATE POLICY "match block update" ON public.matches AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (NOT public.admin_match_blocked(auth.uid(), competition_id))
  WITH CHECK (NOT public.admin_match_blocked(auth.uid(), competition_id));
CREATE POLICY "match block delete" ON public.matches AS RESTRICTIVE FOR DELETE TO authenticated
  USING (NOT public.admin_match_blocked(auth.uid(), competition_id));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['match_events','match_lineups','match_stats','match_missing_players'] LOOP
    EXECUTE format('CREATE POLICY "match block insert" ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.admin_match_blocked_for_match(auth.uid(), match_id))', t);
    EXECUTE format('CREATE POLICY "match block update" ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.admin_match_blocked_for_match(auth.uid(), match_id)) WITH CHECK (NOT public.admin_match_blocked_for_match(auth.uid(), match_id))', t);
    EXECUTE format('CREATE POLICY "match block delete" ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT public.admin_match_blocked_for_match(auth.uid(), match_id))', t);
  END LOOP;
END $$;