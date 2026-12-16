export function possibleLineupWindow(status: string, kickoff: string | null, date: string | null, now = Date.now()) {
  if (status !== "scheduled") return false;
  const at = kickoff ? Date.parse(kickoff) : date ? Date.parse(`${date}T00:00:00Z`) : NaN;
  return Number.isFinite(at) && at > now && at - now <= 7 * 24 * 60 * 60 * 1000;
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
