/** From this round on, a player needs MIN_MATCHES matches played to appear in the average-rating list. */
export const MIN_ROUNDS = 6;
export const MIN_MATCHES = 3;

/** The furthest round a competition has reached, read from its finished matches ("Round 7", "Group 1 - Round 5", or a stored number). */
export function roundsPlayed(finished: { round?: string | null; round_number?: number | null }[]): number {
  let max = 0;
  for (const match of finished) {
    const fromLabel = /round\s+(\d+)\s*$/i.exec(match.round ?? "")?.[1];
    const value = match.round_number ?? (fromLabel ? Number(fromLabel) : 0);
    if (Number.isFinite(value) && value > max) max = value;
  }
  return max;
}

/** Before round 6 everyone counts; from round 6 a player needs at least 3 matches played. */
export function qualifiesForRatingList(matchesPlayed: number, rounds: number): boolean {
  return rounds < MIN_ROUNDS || matchesPlayed >= MIN_MATCHES;
}
