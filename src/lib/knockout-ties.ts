export const KNOCKOUT_ROUNDS = ["Round of 64", "Round of 32", "Round of 16", "Quarter-finals", "Semi-finals", "Third place", "Final"] as const;

export function isKnockoutRound(round: string | null | undefined): round is string {
  return !!round && (KNOCKOUT_ROUNDS as readonly string[]).includes(round);
}

export type KnockoutTieSource = {
  id: string;
  competition_id: string;
  season: string | null;
  round_label: string;
  sort_order: number;
  home_team_id: string | null;
  away_team_id: string | null;
  home_placeholder: string | null;
  away_placeholder: string | null;
  home_score: number | null;
  away_score: number | null;
  note: string | null;
  match_id: string | null;
};

export type KnockoutMatchSource = {
  id: string;
  competition_id: string;
  season: string | null;
  round: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  home_score: number | null;
  away_score: number | null;
};

/** Match fixtures are the source of truth once linked; manual placeholder ties stay independent. */
export function mergeKnockoutMatches<T extends KnockoutTieSource>(
  ties: T[],
  matches: KnockoutMatchSource[],
): (T & { automatic: boolean })[] {
  const matchesById = new Map(matches.map((match) => [match.id, match]));
  const linkedMatchIds = new Set<string>();

  const fromMatch = (tie: T, match: KnockoutMatchSource): T & { automatic: boolean } => ({
    ...tie,
    season: match.season,
    round_label: match.round ?? tie.round_label,
    home_team_id: match.home_team_id,
    away_team_id: match.away_team_id,
    home_score: match.home_score,
    away_score: match.away_score,
    match_id: match.id,
    automatic: true,
  });

  const merged = ties.flatMap((tie) => {
    if (tie.match_id) {
      const match = matchesById.get(tie.match_id);
      if (!match) return [{ ...tie, automatic: false }];
      linkedMatchIds.add(match.id);
      return isKnockoutRound(match.round) ? [fromMatch(tie, match)] : [];
    }

    // Reuse an existing manually entered tie when it exactly matches the fixture.
    const match = matches.find((candidate) => !linkedMatchIds.has(candidate.id)
      && candidate.round === tie.round_label
      && candidate.home_team_id === tie.home_team_id
      && candidate.away_team_id === tie.away_team_id
      && candidate.home_team_id != null
      && candidate.away_team_id != null
      && isKnockoutRound(candidate.round));
    if (!match) return [{ ...tie, automatic: false }];
    linkedMatchIds.add(match.id);
    return [fromMatch(tie, match)];
  });

  const additions = matches.flatMap((match, index) => {
    if (linkedMatchIds.has(match.id) || !isKnockoutRound(match.round)) return [];
    linkedMatchIds.add(match.id);
    return [{
      id: `match:${match.id}`,
      competition_id: match.competition_id,
      season: match.season,
      round_label: match.round,
      sort_order: ties.length + index,
      home_team_id: match.home_team_id,
      away_team_id: match.away_team_id,
      home_placeholder: null,
      away_placeholder: null,
      home_score: match.home_score,
      away_score: match.away_score,
      note: null,
      match_id: match.id,
      automatic: true,
    } as T & { automatic: boolean }];
  });

  return [...merged, ...additions];
}
