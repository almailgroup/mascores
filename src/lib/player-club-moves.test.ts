import { describe, expect, it } from "vitest";
import { playerClubMoves } from "./player-club-moves";

const club = (id: string) => ({ id, is_national: false });
const row = (id: string, home: string, away: string, national = false) => ({ id, home_team_id: home, away_team_id: away, home: { id: home, is_national: national }, away: club(away) });

describe("playerClubMoves", () => {
  it("marks the first older match after the player changed club", () => {
    const rows = [row("m4", "team2", "x"), row("m3", "y", "team2"), row("m2", "team1", "z"), row("m1", "team1", "w")];
    rows[1]!.away = club("team2");
    const lineups = { m4: { team_id: "team2" }, m3: { team_id: "team2" }, m2: { team_id: "team1" }, m1: { team_id: "team1" } };
    expect([...playerClubMoves(rows, lineups)]).toEqual([["m2", { from: "team1", to: "team2" }]]);
  });
  it("ignores national-team matches between club matches", () => {
    const rows = [row("m3", "team1", "x"), row("m2", "kuwait", "y", true), row("m1", "team1", "z")];
    const lineups = { m3: { team_id: "team1" }, m2: { team_id: "kuwait" }, m1: { team_id: "team1" } };
    expect(playerClubMoves(rows, lineups).size).toBe(0);
  });
  it("shows nothing for a player who stayed at one club", () => {
    const rows = [row("m2", "team1", "x"), row("m1", "y", "team1")];
    rows[1]!.away = club("team1");
    expect(playerClubMoves(rows, { m2: { team_id: "team1" }, m1: { team_id: "team1" } }).size).toBe(0);
  });
});
