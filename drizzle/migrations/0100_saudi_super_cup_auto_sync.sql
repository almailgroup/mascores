CREATE TABLE public.match_sync_links (
  match_id uuid PRIMARY KEY REFERENCES public.matches(id) ON DELETE CASCADE,
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  provider text NOT NULL,
  external_id text NOT NULL,
  home_external_id text NOT NULL,
  away_external_id text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  state jsonb NOT NULL DEFAULT '{"events":{}}'::jsonb,
  last_started_at timestamp with time zone,
  last_synced_at timestamp with time zone,
  last_error text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (provider, external_id)
);
CREATE INDEX match_sync_links_competition_idx ON public.match_sync_links(competition_id);
CREATE INDEX match_sync_links_due_idx ON public.match_sync_links(enabled, last_synced_at);
GRANT ALL ON public.match_sync_links TO service_role;
ALTER TABLE public.match_sync_links ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER match_sync_links_updated BEFORE UPDATE ON public.match_sync_links FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.player_sync_links (
  provider text NOT NULL,
  external_id text NOT NULL,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, external_id),
  UNIQUE (provider, player_id)
);
CREATE INDEX player_sync_links_team_idx ON public.player_sync_links(team_id);
GRANT ALL ON public.player_sync_links TO service_role;
ALTER TABLE public.player_sync_links ENABLE ROW LEVEL SECURITY;

INSERT INTO public.match_sync_links (match_id, competition_id, provider, external_id, home_external_id, away_external_id) VALUES
  ('43ca03a5-4c68-4010-a5b9-ab25b22d35f3', 'd022ffc3-8618-475b-9b0a-f3022653ab7e', '365scores', '4876356', '8947', '8946'),
  ('be68bad9-f828-40b4-a706-fb3a5b4c24aa', 'd022ffc3-8618-475b-9b0a-f3022653ab7e', '365scores', '4876357', '7549', '55800');

COMMENT ON TABLE public.match_sync_links IS 'Private automatic-match-sync configuration and event deduplication state. Service role only.';
COMMENT ON TABLE public.player_sync_links IS 'Private source-athlete to existing-player identity links. Service role only; never creates players.';