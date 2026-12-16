type Grant = { scope: string; team_id: string | null; requires_approval: boolean };

/**
 * What one account may do on the Rabta desk, from the access the main admin handed out:
 * which clubs it posts for (every club when a grant names none) and whether posts wait for approval.
 */
export function rabtaClubIds(grants: Grant[], isMainAdmin = false): { allowed: boolean; every: boolean; teamIds: string[]; needsApproval: boolean } {
  if (isMainAdmin) return { allowed: true, every: true, teamIds: [], needsApproval: false };
  const own = grants.filter((grant) => grant.scope === "rabta" || grant.scope === "all");
  if (own.length === 0) return { allowed: false, every: false, teamIds: [], needsApproval: true };
  const every = own.some((grant) => !grant.team_id);
  return {
    allowed: true,
    every,
    teamIds: every ? [] : [...new Set(own.map((grant) => grant.team_id).filter((id): id is string => Boolean(id)))],
    // Posting is free only when every grant held is free; one that needs approval keeps the review.
    needsApproval: own.some((grant) => grant.requires_approval),
  };
}
