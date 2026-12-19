import { describe, expect, it } from "vitest";
import { canShowPossibleLineup, fillPossibleSlots, formationSlots, possibleLineupWindow, readPossibleSnapshot } from "./possible-lineup";
it("allows possible lineups without a signed-in user or admin role", () => {
  const match = { status: "scheduled", kickoff_at: "2026-12-19T16:00:00Z", kickoff_date: null, lineups_published: false };
  const now = Date.parse("2026-12-19T14:08:00Z");
  expect(canShowPossibleLineup(match, now)).toBe(true);
  expect(canShowPossibleLineup({ ...match, lineups_published: true }, now)).toBe(false);
  // The competition switch turns possible lineups off for every fixture in it.
  expect(canShowPossibleLineup(match, now, { possible_lineups_enabled: false })).toBe(false);
  expect(canShowPossibleLineup(match, now, { possible_lineups_enabled: true })).toBe(true);
});
it("shows possible lineups exactly seven days before kickoff, not earlier", () => {
  const now = Date.parse("2026-10-24T12:00:00Z");
  expect(possibleLineupWindow("scheduled", "2026-10-31T12:00:00Z", null, now)).toBe(true);
  expect(possibleLineupWindow("scheduled", "2026-10-31T12:00:01Z", null, now)).toBe(false);
  expect(possibleLineupWindow("ft", "2026-10-25T12:00:00Z", null, now)).toBe(false);
});
describe("possible lineup formation", () => {
  const side = (team: number) => ({
    team_id: `00000000-0000-4000-8000-${String(team).padStart(12, "0")}`,
    formation: "4-2-3-1",
    players: formationSlots("4-2-3-1").flat().map((slot, i) => ({
      player_id: `00000000-0000-4000-8000-${String(team * 100 + i).padStart(12, "0")}`,
      position_code: slot, shirt_number: i + 1,
    })),
  });
  it("accepts a sourced possible eleven for each team without creating confirmed rows", () => {
    const value = { source: "365Scores", fetched_at: "2026-12-19T11:44:00Z", sides: [side(1), side(2)] };
    expect(readPossibleSnapshot(value)?.sides.map(s => s.players.length)).toEqual([11, 11]);
    expect(readPossibleSnapshot(null)).toBeNull();
  });
  it("leaves an unmatched player slot empty rather than inventing a participant", () => {
    const incomplete = side(1); incomplete.players.pop();
    expect(readPossibleSnapshot({source: "365Scores", fetched_at: "now", sides: [incomplete, side(2)]})?.sides[0]?.players).toHaveLength(10);
  });
  it("rejects repeated pitch slots", () => {
    const repeated = side(1); repeated.players[1]!.position_code = "GK";
    expect(readPossibleSnapshot({source: "365Scores", fetched_at: "now", sides: [repeated, side(2)]})).toBeNull();
  });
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
