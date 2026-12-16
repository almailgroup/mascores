import { describe, expect, it } from "vitest";
import { rabtaClubIds } from "./rabta-access";

describe("Rabta desk access", () => {
  it("refuses an account without Rabta access", () => {
    expect(rabtaClubIds([{ scope: "news", team_id: null, requires_approval: true }]).allowed).toBe(false);
  });
  it("limits a poster to the clubs picked for them, waiting for approval", () => {
    expect(rabtaClubIds([
      { scope: "rabta", team_id: "a", requires_approval: true },
      { scope: "rabta", team_id: "b", requires_approval: true },
    ])).toEqual({ allowed: true, every: false, teamIds: ["a", "b"], needsApproval: true });
  });
  it("opens every club when the access names none", () => {
    expect(rabtaClubIds([{ scope: "rabta", team_id: null, requires_approval: false }])).toEqual({ allowed: true, every: true, teamIds: [], needsApproval: false });
  });
});
