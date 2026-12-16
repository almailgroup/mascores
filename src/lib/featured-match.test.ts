import { describe, expect, it } from "vitest";
import { featuredMatch } from "./featured-match";

const now = new Date("2026-12-16T12:00:00Z").getTime();

describe("featuredMatch", () => {
  it("never features a match from an old season", () => {
    const fixtures = [
      { id: "old", status: "ft", kickoff_at: null, season: "1986/1987" },
      { id: "last", status: "ft", kickoff_at: "2026-12-10T15:00:00Z", season: "2026/2027" },
      { id: "earlier", status: "ft", kickoff_at: "2026-11-01T15:00:00Z", season: "2026/2027" },
    ];
    expect(featuredMatch(fixtures, now)?.id).toBe("last");
  });

  it("prefers a live match, then the next scheduled one", () => {
    const fixtures = [
      { id: "old", status: "ft", kickoff_at: null, season: "1986/1987" },
      { id: "next", status: "scheduled", kickoff_at: "2026-12-20T15:00:00Z", season: "2026/2027" },
      { id: "later", status: "scheduled", kickoff_at: "2027-01-20T15:00:00Z", season: "2026/2027" },
    ];
    expect(featuredMatch(fixtures, now)?.id).toBe("next");
    expect(featuredMatch([...fixtures, { id: "live", status: "live", kickoff_at: "2026-12-16T11:00:00Z", season: "2026/2027" }], now)?.id).toBe("live");
  });

  it("shows nothing when only old seasons have no result in the newest one", () => {
    expect(featuredMatch([{ id: "p", status: "postponed", kickoff_at: null, season: "2026/2027" }], now)).toBeNull();
  });
});
