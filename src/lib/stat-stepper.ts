/** Possession is one number shared by two teams: whatever one side has, the other has the rest. */
export function possessionPair(home: number): { home: string; away: string } {
  const value = Math.min(100, Math.max(0, Math.round(Number.isFinite(home) ? home : 50)));
  return { home: `${value}%`, away: `${100 - value}%` };
}

export function isPossessionStat(label: string): boolean {
  return /possession|استحواذ/i.test(label);
}

/** The whole-number percentage stored for a possession side; 50 when nothing usable is stored. */
export function possessionValue(value: string | null | undefined): number {
  const parsed = Number.parseFloat(String(value ?? "").replace("%", ""));
  return Number.isFinite(parsed) ? Math.min(100, Math.max(0, Math.round(parsed))) : 50;
}

/**
 * One tap on plus or minus: moves a stored statistic by `step`, never below zero or above
 * `max`, and keeps its unit ("%"). Returns null for text that is not a number.
 */
export function stepStat(value: string | null | undefined, direction: 1 | -1, step = 1, max = Number.POSITIVE_INFINITY): string | null {
  const raw = String(value ?? "").trim();
  const match = raw === "" ? ["0", "0", ""] : raw.match(/^(-?\d+(?:\.\d+)?)\s*(%?)$/);
  if (!match) return null;
  const decimals = (String(step).split(".")[1] ?? "").length;
  const next = Math.min(max, Math.max(0, Number(match[1]) + direction * step));
  return `${decimals ? next.toFixed(decimals) : Math.round(next)}${match[2] ?? ""}`;
}
