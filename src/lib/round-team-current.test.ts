import { describe, expect, it } from "vitest";
import { currentRoundTeamOption } from "./round-team-current";

const fixture = (round: number, status: string, kickoff: string) => ({ round_number: round, round: `Round ${round}`, status, kickoff_at: kickoff });
const now = Date.parse("2026-12-27T20:00:00Z");
describe("Team of the Round default", () => {
  it("opens round 18 rather than early-played round 23", () => {
    expect(currentRoundTeamOption([
      fixture(17, "ft", "2026-12-21T20:00:00Z"),
      fixture(23, "ft", "2026-12-02T18:00:00Z"),
      fixture(23, "scheduled", "2027-02-07T17:00:00Z"),
      fixture(18, "scheduled", "2027-01-02T13:00:00Z"),
    ], "2026/2027", now)?.round_number).toBe(18);
  });
  it("keeps a live round ahead of upcoming rounds", () => {
    expect(currentRoundTeamOption([fixture(18, "live", "2026-12-27T19:00:00Z"), fixture(19, "scheduled", "2027-01-08T20:00:00Z")], "2026/2027", now)?.round_number).toBe(18);
  });
  it("leaves published history as the fallback when the season is finished", () => {
    expect(currentRoundTeamOption([fixture(38, "ft", "2026-12-21T20:00:00Z")], "2026/2027", now)).toBeNull();
  });
});