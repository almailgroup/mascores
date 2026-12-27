ALTER TABLE public.competitions ADD COLUMN is_hidden boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.hidden_competition_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN public.is_admin(auth.uid()) THEN '{}'::uuid[]
    ELSE coalesce((SELECT array_agg(id) FROM public.competitions WHERE is_hidden), '{}'::uuid[]) END;
$$;

CREATE POLICY "hide hidden competitions" ON public.competitions AS RESTRICTIVE FOR SELECT TO public
  USING ((NOT is_hidden) OR (id <> ALL ((SELECT public.hidden_competition_ids())::uuid[])));

CREATE POLICY "hide matches of hidden competitions" ON public.matches AS RESTRICTIVE FOR SELECT TO public
  USING ((competition_id IS NULL) OR (competition_id <> ALL ((SELECT public.hidden_competition_ids())::uuid[])));

CREATE OR REPLACE FUNCTION public.enqueue_match_push(_match uuid, _cat text, _team uuid, _player uuid, _te text, _be text, _ta text, _ba text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE _id uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM matches WHERE id = _match AND alerts_muted) THEN RETURN; END IF;
  -- A hidden tournament is not public, so its matches never send alerts.
  IF EXISTS (SELECT 1 FROM matches m JOIN competitions c ON c.id = m.competition_id WHERE m.id = _match AND c.is_hidden) THEN RETURN; END IF;
  INSERT INTO push_queue(match_id, category, team_id, player_id, title_en, body_en, title_ar, body_ar)
  VALUES (_match, _cat, _team, _player, _te, _be, _ta, _ba) RETURNING id INTO _id;
  BEGIN
    PERFORM net.http_post(url := 'https://ontmfbptthwipfzlywwh.supabase.co/functions/v1/send-match-alert',
      body := jsonb_build_object('queueId', _id), headers := '{"Content-Type":"application/json"}'::jsonb);
  EXCEPTION WHEN others THEN NULL; END;
END $function$;