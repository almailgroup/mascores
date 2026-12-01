import { describe, expect, it } from "vitest";
import { estimateReadingMinutes, rankRelatedNews } from "./news-helpers";

describe("news-helpers", () => {
  it("estimates at least 1 minute and scales by ~180 words per minute", () => {
    expect(estimateReadingMinutes("")).toBe(1);
    expect(estimateReadingMinutes("Short headline")).toBe(1);
    expect(estimateReadingMinutes(Array.from({ length: 400 }, () => "word").join(" "))).toBe(2);
  });

  it("ranks related stories by shared player, team, competition, then recency", () => {
    const current = { id: "a", team_id: "t1", competition_id: "c1", player_id: null };
    const list = [
      { id: "a", team_id: "t1", competition_id: "c1", player_id: null, published_at: "2026-12-01" },
      { id: "b", team_id: null, competition_id: null, player_id: null, published_at: "2026-12-01" },
      { id: "c", team_id: null, competition_id: "c1", player_id: null, published_at: "2026-11-28" },
      { id: "d", team_id: "t1", competition_id: null, player_id: null, published_at: "2026-11-20" },
    ];
    expect(rankRelatedNews(current, list, 3).map((x) => x.id)).toEqual(["d", "c", "b"]);
  });
});