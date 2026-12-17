import { describe, expect, it } from "vitest";
import { grantTeam, isSelectedGrant, needsAdminEntry } from "./grant-selection";

describe("managed access reconciliation", () => {
  it("site-wide access has one null club target", () => { expect(grantTeam("all", "club-a")).toBeNull(); });
  it("changing club removes old club access rather than retaining both", () => { expect(isSelectedGrant({ scope: "rabta", team_id: "old-club" }, ["rabta"], "new-club")).toBe(false); });
  it("keeps the requested club access", () => { expect(isSelectedGrant({ scope: "club_news", team_id: "new-club" }, ["club_news"], "new-club")).toBe(true); });
  it("lets a helper with admin sections into the control centre with their own password", () => {
    expect(needsAdminEntry(["news"])).toBe(true);
    expect(needsAdminEntry(["rabta", "matches"])).toBe(true);
  });
  it("does not make Rabta posters or ticket scanners admins", () => {
    expect(needsAdminEntry(["rabta"])).toBe(false);
    expect(needsAdminEntry(["scanner", "rabta"])).toBe(false);
    expect(needsAdminEntry([])).toBe(false);
  });
});
