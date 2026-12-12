export type CompetitionTitleHistoryEntry = {
  team_id: string | null;
};

/** Calculate all-time totals only for teams already linked to the competition. */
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
