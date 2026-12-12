export type MatchEventSaveInput = {
  type?: string;
  team_id?: string | null;
  player_id?: string | null;
};

/** Goals must identify both the scoring side and the player shown in the timeline. */
export function matchEventSaveError(event: MatchEventSaveInput): "team" | "player" | null {
  if (!["goal", "penalty_goal", "own_goal"].includes(event.type ?? "")) return null;
  if (!event.team_id) return "team";
  if (!event.player_id) return "player";
  return null;
}
