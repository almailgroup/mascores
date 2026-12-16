import { describe, expect, it } from "vitest";
import { fillPossibleSlots, possibleLineupWindow } from "./possible-lineup";
it("shows possible lineups exactly seven days before kickoff, not earlier", () => {
  const now = Date.parse("2026-10-24T12:00:00Z");
  expect(possibleLineupWindow("scheduled", "2026-10-31T12:00:00Z", null, now)).toBe(true);
  expect(possibleLineupWindow("scheduled", "2026-10-31T12:00:01Z", null, now)).toBe(false);
  expect(possibleLineupWindow("ft", "2026-10-25T12:00:00Z", null, now)).toBe(false);
});
describe("possible lineup formation", () => {
  it("keeps slots that already exist and places unslotted starters on their line", () => {
    const rows = [
      { is_starting: true, position_code: "GK", player: { position: "Goalkeeper" } },
      { is_starting: true, position_code: null, player: { position: "Defender" } },
      { is_starting: true, position_code: null, player: { position: "Forward" } },
      { is_starting: true, position_code: null, player: { position: "Midfielder" } },
      { is_starting: false, position_code: null, player: { position: "Defender" } },
    ];
    expect(fillPossibleSlots(rows, "4-3-3").map((row) => row.position_code)).toEqual(["GK", "L1-1", "L3-1", "L2-1", null]);
  });
});
