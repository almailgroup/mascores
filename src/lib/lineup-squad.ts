/** Match participants belong to their lineup side without changing their club. */
export function lineupSquad<T extends { id: string; team_id: string | null }>(
  players: T[],
  lineups: { player_id: string; team_id: string }[],
  teamId: string,
): T[] {
  const participantIds = new Set(lineups.filter((row) => row.team_id === teamId).map((row) => row.player_id));
  return players.filter((player) => player.team_id === teamId || participantIds.has(player.id));
}