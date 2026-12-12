import { describe, expect, it } from "vitest";
import { mergeKnockoutMatches, type KnockoutMatchSource, type KnockoutTieSource } from "./knockout-ties";

const match: KnockoutMatchSource = {
  id: "match-1",
  competition_id: "competition-1",
  season: "26/27",
  round: "Quarter-finals",
  home_team_id: "arabi",
  away_team_id: "qadsia",
  home_score: 2,
  away_score: 1,
};

const manualTie: KnockoutTieSource = {
  id: "tie-1",
  competition_id: "competition-1",
  season: "26/27",
  round_label: "Semi-finals",
  sort_order: 0,
  home_team_id: null,
  away_team_id: null,
  home_placeholder: "Winner of tie 1",
  away_placeholder: "Winner of tie 2",
  home_score: null,
  away_score: null,
  note: null,
  match_id: null,
};

describe("knockout fixture synchronisation", () => {
  it("adds a knockout fixture immediately without duplicating manual placeholders", () => {
    expect(mergeKnockoutMatches([manualTie], [match])).toEqual([
      { ...manualTie, automatic: false },
      expect.objectContaining({
        id: "match:match-1",
        match_id: "match-1",
        round_label: "Quarter-finals",
        home_team_id: "arabi",
        away_team_id: "qadsia",
        home_score: 2,
        away_score: 1,
        automatic: true,
      }),
    ]);
  });

  it("updates a linked tie from its fixture and removes it if the fixture becomes a league round", () => {
    const linked = { ...manualTie, round_label: "Quarter-finals", match_id: match.id };
    expect(mergeKnockoutMatches([linked], [match])).toEqual([
      expect.objectContaining({ id: "tie-1", home_score: 2, away_score: 1, automatic: true }),
    ]);
    expect(mergeKnockoutMatches([linked], [{ ...match, round: "Round 4" }])).toEqual([]);
  });

  it("ignores league fixtures and reuses an identical manually entered tie", () => {
    expect(mergeKnockoutMatches([], [{ ...match, round: "Round 4" }])).toEqual([]);
    const identical = { ...manualTie, round_label: "Quarter-finals", home_team_id: "arabi", away_team_id: "qadsia" };
    const result = mergeKnockoutMatches([identical], [match]);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(expect.objectContaining({ id: "tie-1", match_id: "match-1", home_score: 2, automatic: true }));
  });
});
