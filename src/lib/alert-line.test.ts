import { describe, expect, it } from "vitest";
import { alertScoreLine } from "./alert-line";

describe("alertScoreLine", () => {
  it("brackets the club for an event with no goal instead of repeating its name", () => {
    expect(alertScoreLine({ home: "Kuwait SC", away: "Kazma SC", homeScore: 2, awayScore: 2, side: "home", goal: false })).toBe("[Kuwait SC] 2 - 2 Kazma SC");
    expect(alertScoreLine({ home: "Kuwait SC", away: "Kazma SC", homeScore: 2, awayScore: 2, side: "away", goal: false })).toBe("Kuwait SC 2 - 2 [Kazma SC]");
  });
  it("brackets the scoring side's score for a goal", () => {
    expect(alertScoreLine({ home: "Kuwait SC", away: "Fahaheel SC", homeScore: 3, awayScore: 0, side: "home", goal: true })).toBe("Kuwait SC [3] - 0 Fahaheel SC");
  });
  it("leaves the line plain when the event belongs to no club", () => {
    expect(alertScoreLine({ home: "Kuwait SC", away: "Kazma SC", homeScore: 1, awayScore: 0, side: null, goal: false })).toBe("Kuwait SC 1 - 0 Kazma SC");
  });
});
