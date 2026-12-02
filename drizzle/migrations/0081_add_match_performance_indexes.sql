CREATE INDEX IF NOT EXISTS matches_status_kickoff_idx ON public.matches (status, kickoff_at);
CREATE INDEX IF NOT EXISTS matches_kickoff_date_idx ON public.matches (kickoff_date) WHERE kickoff_at IS NULL;
CREATE INDEX IF NOT EXISTS matches_home_team_idx ON public.matches (home_team_id, kickoff_at DESC);
CREATE INDEX IF NOT EXISTS matches_away_team_idx ON public.matches (away_team_id, kickoff_at DESC);
CREATE INDEX IF NOT EXISTS match_stats_match_idx ON public.match_stats (match_id, sort_order);
CREATE INDEX IF NOT EXISTS player_ratings_match_idx ON public.player_ratings (match_id);
CREATE INDEX IF NOT EXISTS match_lineups_player_idx ON public.match_lineups (player_id);