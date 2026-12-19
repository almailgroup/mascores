ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS round_team_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS season_team_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS possible_lineups_enabled boolean NOT NULL DEFAULT true;

UPDATE public.competitions SET round_team_enabled = false WHERE 'round team' = ANY(hidden_tabs);
UPDATE public.competitions SET round_team_enabled = false, season_team_enabled = false WHERE slug = 'khaleeji-27';