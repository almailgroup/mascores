export type CompetitionTitleHistoryEntry = {
  team_id: string | null;
};

export type CompetitionTitleTeam = {
  id: string;
  name: string;
  logo_url: string | null;
};

export type CompetitionTitleTotal<T extends CompetitionTitleTeam = CompetitionTitleTeam> = {
  team_id: string;
  titles: number;
  team: T | null;
};

/** Resolve the leading club even when it is not linked to the selected season. */
export function mostCompetitionTitle<T extends CompetitionTitleTeam>(
  titles: CompetitionTitleTotal<T>[],
  seasonTeams: T[],
): { team: T | null; titles: number } | null {
  const best = titles.find((row) => row.titles > 0);
  if (!best) return null;
  return {
    team: best.team ?? seasonTeams.find((team) => team.id === best.team_id) ?? null,
    titles: best.titles,
  };
}

/** Include saved totals, every recorded winner and any team chosen manually. */
export function collectCompetitionTitleTeamIds(
  history: CompetitionTitleHistoryEntry[],
  totals: { team_id: string }[],
  pickedTeamIds: string[] = [],
): string[] {
  return [...new Set([
    ...totals.map((row) => row.team_id),
    ...history.flatMap((row) => row.team_id ? [row.team_id] : []),
    ...pickedTeamIds,
  ])];
}

/** Calculate all-time totals for the supplied teams. */
export function calculateCompetitionTitles(
  history: CompetitionTitleHistoryEntry[],
  teamIds: string[],
): Record<string, number> {
  const totals = Object.fromEntries(teamIds.map((teamId) => [teamId, 0])) as Record<string, number>;
  for (const row of history) {
    if (!row.team_id || !Object.hasOwn(totals, row.team_id)) continue;
    totals[row.team_id] = (totals[row.team_id] ?? 0) + 1;
  }
  return totals;
}
