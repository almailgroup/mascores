export function grantTeam(scope: string, teamId: string | null): string | null {
  return scope === "club_news" || scope === "rabta" ? teamId : null;
}

export function isSelectedGrant(row: { scope: string; team_id: string | null }, scopes: readonly string[], teamId: string | null): boolean {
  return scopes.includes(row.scope) && row.team_id === grantTeam(row.scope, teamId);
}

/**
 * Sections opened from /admin need the account recognised as an admin there, so the
 * helper gets in with their own password. Rabta posting and ticket scanning have
 * their own pages and never need it.
 */
export function needsAdminEntry(scopes: readonly string[]): boolean {
  return scopes.some((scope) => scope !== "rabta" && scope !== "scanner");
}
