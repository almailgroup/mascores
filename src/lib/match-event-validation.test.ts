import { describe, expect, it } from "vitest";
import { matchEventSaveError } from "./match-event-validation";

describe("match event saving", () => {
  it("requires a team but allows every kind of goal without a scorer", () => {
    for (const type of ["goal", "penalty_goal", "own_goal"]) {
      expect(matchEventSaveError({ type })).toBe("team");
      expect(matchEventSaveError({ type, team_id: "team" })).toBeNull();
      expect(matchEventSaveError({ type, team_id: "team", player_id: null })).toBeNull();
      expect(matchEventSaveError({ type, team_id: "team", player_id: "player" })).toBeNull();
    }
  });

  it("still allows non-goal events without a player", () => {
    expect(matchEventSaveError({ type: "var" })).toBeNull();
    expect(matchEventSaveError({ type: "note" })).toBeNull();
  });
});
