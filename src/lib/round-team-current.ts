import { currentCompetitionRound } from "./competition-match-order";

type Fixture = { round_number: number | null; round: string | null; status: string; kickoff_at: string | null; kickoff_date?: string | null };

/** An early-played later fixture must not replace the current scheduled round. */
export function currentRoundTeamOption(fixtures: Fixture[], season: string | null, now = Date.now()) {
  const groups = new Map<string, { number: number | null; label: string | null; matches: Fixture[] }>();
  for (const fixture of fixtures) {
    const key = fixture.round_number != null ? `number:${fixture.round_number}` : fixture.round ? `label:${fixture.round.trim()}` : null;
    if (!key) continue;
    const group = groups.get(key) ?? { number: fixture.round_number, label: fixture.round, matches: [] };
    group.matches.push(fixture);
    groups.set(key, group);
  }
  const ordered = [...groups.entries()].sort(([, a], [, b]) =>
    a.number != null && b.number != null ? a.number - b.number :
      (a.matches[0]?.kickoff_at ?? "").localeCompare(b.matches[0]?.kickoff_at ?? ""));
  const current = currentCompetitionRound(ordered.map(([key, group]) => ({ ...group, key })), now);
  if (!current || !current.matches.some(m => ["scheduled", "live", "ht"].includes(m.status))) return null;
  return { key: `${season ?? ""}:${current.key}`, round_number: current.number, round_label: current.label,
    available_at: null, ready: false, formation: null, players: [] };
}

/** A later round with a few early-played fixtures stays out of the picker until the season reaches it. */
export function roundTeamHistory<T extends { round_number: number | null }>(history: T[], current: { round_number: number | null } | null): T[] {
  const limit = current?.round_number;
  if (limit == null) return history;
  return history.filter((round) => round.round_number == null || round.round_number <= limit);
}
