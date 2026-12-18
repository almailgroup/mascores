import { describe, expect, it } from "vitest";
import { qualifiesForRatingList, roundsPlayed } from "./stats-eligibility";

describe("player statistics minimum matches", () => {
  it("lets a player with 1-2 matches appear while the competition is at round 5", () => {
    expect(qualifiesForRatingList(1, 5)).toBe(true);
    expect(qualifiesForRatingList(2, 5)).toBe(true);
  });
  it("needs at least 3 matches once round 6 is played", () => {
    expect(qualifiesForRatingList(2, 6)).toBe(false);
    expect(qualifiesForRatingList(3, 6)).toBe(true);
    expect(qualifiesForRatingList(1, 11)).toBe(false);
  });
  it("reads the furthest round from finished matches", () => {
    expect(roundsPlayed([{ round: "Round 4" }, { round: "Group 1 - Round 6" }, { round: "Final" }])).toBe(6);
    expect(roundsPlayed([{ round: null, round_number: 9 }])).toBe(9);
    expect(roundsPlayed([])).toBe(0);
  });
});
