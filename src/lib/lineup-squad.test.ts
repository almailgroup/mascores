import { describe, expect, it } from "vitest";
import { lineupSquad } from "./lineup-squad";

describe("lineupSquad", () => {
  it("shows temporary starters and bench players for their match side", () => {
    const players = [{ id: "starter", team_id: null }, { id: "bench", team_id: null }];
    const rows = players.map((player) => ({ player_id: player.id, team_id: "home" }));
    expect(lineupSquad(players, rows, "home")).toEqual(players);
    expect(lineupSquad(players, rows, "away")).toEqual([]);
  });

  it("includes borrowed players without changing their real club", () => {
    const borrowed = { id: "borrowed", team_id: "another-club" };
    expect(lineupSquad([borrowed], [{ player_id: "borrowed", team_id: "home" }], "home")).toEqual([borrowed]);
    expect(borrowed.team_id).toBe("another-club");
  });

  it("keeps unselected squad players and does not duplicate selected ones", () => {
    const players = [{ id: "selected", team_id: "home" }, { id: "available", team_id: "home" }, { id: "unrelated", team_id: null }];
    expect(lineupSquad(players, [{ player_id: "selected", team_id: "home" }], "home")).toEqual(players.slice(0, 2));
  });
});