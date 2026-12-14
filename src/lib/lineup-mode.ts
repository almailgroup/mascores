/**
 * A match can publish its lineup as a formation pitch or as a plain list.
 * "list" is the list-only mode: no pitch is drawn anywhere in the app.
 */
export type LineupMode = "formation" | "list";

export function isListOnlyLineup(mode: string | null | undefined): boolean {
  return mode === "list";
}
