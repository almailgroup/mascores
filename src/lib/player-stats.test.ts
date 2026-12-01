import { describe, expect, it } from "vitest";
import { computePlayerStats, isGoalkeeperPosition, playerRecentForm, type PlayerEventLite, type PlayerLineupLite, type PlayerMatchLite } from "./player-stats";

describe("player-stats", () => {
  const matches: PlayerMatchLite[] = [
    { id: "m1", season: "2026/2027", status: "ft", kickoff_at: "2026-11-20T16:00:00Z", home_team_id: "t1", away_team_id: "t2", home_score: 2, away_score: 0, home: { id: "t1", name: "Kuwait SC", logo_url: null }, away: { id: "t2", name: "Al Arabi SC", logo_url: null } },
    { id: "m2", season: "2026/2027", status: "ft", kickoff_at: "2026-11-10T16:00:00Z", home_team_id: "t3", away_team_id: "t1", home_score: 1, away_score: 1, home: { id: "t3", name: "Al Qadsia SC", logo_url: null }, away: { id: "t1", name: "Kuwait SC", logo_url: null } },
    { id: "m3", season: "2025/2026", status: "ft", kickoff_at: "2026-04-01T16:00:00Z", home_team_id: "t1", away_team_id: "t2", home_score: 0, away_score: 1 },
  ];
  const lineups: Record<string, PlayerLineupLite> = {
    m1: { match_id: "m1", team_id: "t1", is_starting: true },
    m2: { match_id: "m2", team_id: "t1", is_starting: false },
    m3: { match_id: "m3", team_id: "t1", is_starting: true },
  };
  const events: PlayerEventLite[] = [
    { match_id: "m1", type: "goal", minute: 22, player_id: "p1", assist_player_id: null, sub_out_player_id: null },
    { match_id: "m1", type: "substitution", minute: 75, player_id: "p9", assist_player_id: null, sub_out_player_id: "p1" },
    { match_id: "m2", type: "substitution", minute: 60, player_id: "p1", assist_player_id: null, sub_out_player_id: "p8" },
    { match_id: "m2", type: "goal", minute: 80, player_id: "p7", assist_player_id: "p1", sub_out_player_id: null },
  ];
  const ratings = { m1: 8.2, m2: 7.4, m3: 6.5 };

  it("computes season appearances, starts, goals, assists, minutes, clean sheets and average rating", () => {
    const stats = computePlayerStats({ playerId: "p1", matches, lineups, events, ratings, seasonFilter: "2026/2027" });
    expect(stats.appearances).toBe(2);
    expect(stats.starts).toBe(1);
    expect(stats.goals).toBe(1);
    expect(stats.assists).toBe(1);
    expect(stats.minutes).toBe(105);
    expect(stats.cleanSheets).toBe(1);
    expect(stats.averageRating).toBeCloseTo(7.8, 2);
  });

  it("detects goalkeeper positions in English and Arabic", () => {
    expect(isGoalkeeperPosition("Goalkeeper")).toBe(true);
    expect(isGoalkeeperPosition("حارس مرمى")).toBe(true);
    expect(isGoalkeeperPosition("Forward")).toBe(false);
  });

  it("builds recent form entries with opponent and W/D/L outcome", () => {
    const form = playerRecentForm({ playerId: "p1", matches, lineups, events, ratings, limit: 5 });
    expect(form).toHaveLength(3);
    expect(form[0]?.outcome).toBe("W");
    expect(form[0]?.opponent?.name).toBe("Al Arabi SC");
    expect(form[1]?.outcome).toBe("D");
    expect(form[2]?.outcome).toBe("L");
  });
});