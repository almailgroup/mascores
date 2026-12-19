type Side = { id: string; is_national?: boolean | null } | null;
type MoveRow = { id: string; home_team_id: string | null; away_team_id: string | null; home: Side; away: Side };

export type ClubMove = { from: string; to: string };

/**
 * Club changes in a newest-first match list, keyed by the first match of the older club's block.
 * National-team matches are skipped, so a call-up between two club games is never read as a transfer.
 */
export function playerClubMoves(rows: MoveRow[], lineups: Record<string, { team_id: string | null } | undefined>): Map<string, ClubMove> {
  const moves = new Map<string, ClubMove>();
  let newer: string | null = null;
  for (const match of rows) {
    const teamId = lineups[match.id]?.team_id;
    if (!teamId) continue;
    const side = match.home_team_id === teamId ? match.home : match.away_team_id === teamId ? match.away : null;
    if (!side || side.is_national) continue;
    if (newer && newer !== teamId) moves.set(match.id, { from: teamId, to: newer });
    newer = teamId;
  }
  return moves;
}
