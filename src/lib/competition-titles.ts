export type CompetitionTitleHistoryEntry = {
  team_id: string | null;
};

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
