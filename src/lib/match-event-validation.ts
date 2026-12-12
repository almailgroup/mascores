export type MatchEventSaveInput = {
  type?: string;
  team_id?: string | null;
  player_id?: string | null;
};

/** Goals require a team; the scorer may be supplied later. */
export function matchEventSaveError(event: MatchEventSaveInput): "team" | null {
  if (!["goal", "penalty_goal", "own_goal"].includes(event.type ?? "")) return null;
  if (!event.team_id) return "team";
  return null;
}
