import { z } from "zod";

const snapshotSchema = z.object({
  source: z.string(),
  fetched_at: z.string(),
  sides: z.array(z.object({
    team_id: z.string().uuid(),
    formation: z.string().regex(/^\d+(?:-\d+)+$/),
    players: z.array(z.object({
      player_id: z.string().uuid(),
      position_code: z.string().regex(/^(GK|L\d+-\d+)$/),
      shirt_number: z.number().int().positive().nullable(),
    })).min(1).max(11),
  })).length(2),
});

/** An imported prediction is separate from confirmed match_lineups. */
export function readPossibleSnapshot(value: unknown) {
  const result = snapshotSchema.safeParse(value);
  if (!result.success) return null;
  for (const side of result.data.sides) {
    const slots = formationSlots(side.formation).flat();
    if (slots.length !== 11 || new Set(side.players.map(p => p.player_id)).size !== side.players.length
      || new Set(side.players.map(p => p.position_code)).size !== side.players.length
      || side.players.some(p => !slots.includes(p.position_code))) return null;
  }
  if (result.data.sides[0]?.team_id === result.data.sides[1]?.team_id) return null;
  return result.data;
}

export function possibleLineupWindow(status: string, kickoff: string | null, date: string | null, now = Date.now()) {
  if (status !== "scheduled") return false;
  const at = kickoff ? Date.parse(kickoff) : date ? Date.parse(`${date}T00:00:00Z`) : NaN;
  return Number.isFinite(at) && at > now && at - now <= 7 * 24 * 60 * 60 * 1000;
}

/** Public eligibility depends only on the fixture, never the viewer's account. */
export function canShowPossibleLineup(match: {
  status: string;
  kickoff_at: string | null;
  kickoff_date: string | null;
  lineups_published: boolean;
}, now = Date.now(), competition?: { possible_lineups_enabled?: boolean | null } | null) {
  // The competition's own switch wins: when possible lineups are off there, no fixture shows one.
  if (competition?.possible_lineups_enabled === false) return false;
  return !match.lineups_published && possibleLineupWindow(match.status, match.kickoff_at, match.kickoff_date, now);
}
type SlotRow = { is_starting: boolean; position_code: string | null; player?: { position?: string | null } | null };

/** Formation slot keys the pitch draws: GK, then L<line>-<index> from defence forward. */
export function formationSlots(formation: string | null | undefined): string[][] {
  const lines = (formation ?? "4-3-3").split("-").map(Number).filter((n) => n > 0);
  return [["GK"], ...lines.map((count, line) => Array.from({ length: count }, (_, i) => `L${line + 1}-${i + 1}`))];
}

/**
 * A possible lineup is always drawn on the pitch. Starters copied from a list-only
 * match have no pitch slot, so each takes a free slot on the line of his position.
 */
export function fillPossibleSlots<T extends SlotRow>(rows: T[], formation: string | null | undefined): T[] {
  const lines = formationSlots(formation);
  const all = lines.flat();
  const taken = new Set<string>();
  const starters = rows.filter((row) => row.is_starting);
  for (const row of starters) if (row.position_code && all.includes(row.position_code) && !taken.has(row.position_code)) taken.add(row.position_code);
  const kept = new Set<T>();
  const seen = new Set<string>();
  for (const row of starters) if (row.position_code && taken.has(row.position_code) && !seen.has(row.position_code)) { kept.add(row); seen.add(row.position_code); }
  const outfield = lines.slice(1);
  const lineFor = (position: string | null | undefined): string[][] => {
    const p = (position ?? "").toLowerCase();
    if (p.startsWith("goal") || p === "gk") return [lines[0] ?? []];
    if (p.startsWith("def")) return outfield.slice(0, 1);
    if (p.startsWith("for") || p.startsWith("att") || p.startsWith("str")) return outfield.slice(-1);
    if (p.startsWith("mid")) return outfield.length > 2 ? outfield.slice(1, -1) : outfield.slice(-1);
    return [];
  };
  return rows.map((row) => {
    if (!row.is_starting || kept.has(row)) return row;
    const free = [...lineFor(row.player?.position).flat(), ...outfield.flat(), "GK"].find((slot) => !taken.has(slot));
    if (!free) return row;
    taken.add(free);
    return { ...row, position_code: free };
  });
}
