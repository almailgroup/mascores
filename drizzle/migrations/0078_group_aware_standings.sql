CREATE OR REPLACE FUNCTION public.recompute_standings(_comp uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.standings_rows SET played = 0, won = 0, drawn = 0, lost = 0, gf = 0, ga = 0, points = 0
   WHERE competition_id = _comp AND NOT is_final;
  WITH finished AS (
    SELECT * FROM public.matches
     WHERE competition_id = _comp AND status IN ('ft','aet','pen','awarded')
       AND home_team_id IS NOT NULL AND away_team_id IS NOT NULL
       AND home_score IS NOT NULL AND away_score IS NOT NULL
  ), sides AS (
    SELECT id AS match_id, home_team_id AS team_id, away_team_id AS opp_id, season, round, home_score AS gf, away_score AS ga FROM finished
    UNION ALL
    SELECT id, away_team_id, home_team_id, season, round, away_score, home_score FROM finished
  ), eligible AS (
    SELECT sr.id AS row_id, s.*
      FROM public.standings_rows sr
      JOIN sides s ON s.team_id = sr.team_id
       AND (sr.season IS NOT DISTINCT FROM s.season OR sr.season IS NULL OR s.season IS NULL)
     WHERE sr.competition_id = _comp AND NOT sr.is_final
       AND (
         sr.group_label IS NULL
         OR (
           COALESCE(s.round, '') !~* '(semi[ -]?final|quarter[ -]?final|^final$|round of [0-9]+|qualif|knockout|play[ -]?off|نهائي|إقصائي|تأهيل)'
           AND EXISTS (
             SELECT 1 FROM public.standings_rows o
              WHERE o.competition_id = _comp AND o.team_id = s.opp_id
                AND o.group_label = sr.group_label
                AND o.season IS NOT DISTINCT FROM sr.season
           )
         )
       )
  ), agg AS (
    SELECT row_id, COUNT(*) AS played,
      COUNT(*) FILTER (WHERE gf > ga) AS won, COUNT(*) FILTER (WHERE gf = ga) AS drawn,
      COUNT(*) FILTER (WHERE gf < ga) AS lost, COALESCE(SUM(gf),0) AS gf, COALESCE(SUM(ga),0) AS ga
    FROM eligible GROUP BY row_id
  )
  UPDATE public.standings_rows sr SET played = a.played, won = a.won, drawn = a.drawn, lost = a.lost,
    gf = a.gf, ga = a.ga, points = a.won * 3 + a.drawn
  FROM agg a
  WHERE sr.id = a.row_id;
  WITH ranked AS (
    SELECT id, ROW_NUMBER() OVER (
      PARTITION BY competition_id, COALESCE(group_label,''), COALESCE(season,'')
      ORDER BY (points + points_adjust) DESC, (gf - ga) DESC, gf DESC, played ASC) AS rn
    FROM public.standings_rows WHERE competition_id = _comp AND NOT is_final
  )
  UPDATE public.standings_rows sr SET sort_order = r.rn FROM ranked r WHERE sr.id = r.id;
END;
$function$;