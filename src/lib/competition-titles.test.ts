import { describe, expect, it } from "vitest";
import { calculateCompetitionTitles, collectCompetitionTitleTeamIds, mostCompetitionTitle } from "./competition-titles";

describe("competition title totals", () => {
  it("counts each selected team's recorded season wins", () => {
    expect(calculateCompetitionTitles([
      { team_id: "arabi" },
      { team_id: "qadsia" },
      { team_id: "arabi" },
      { team_id: "arabi" },
    ], ["arabi", "qadsia", "kuwait"])).toEqual({
      arabi: 3,
      qadsia: 1,
      kuwait: 0,
    });
  });

  it("counts a historical winner even when it has no saved total row", () => {
    expect(calculateCompetitionTitles([
      { team_id: "linked" },
      { team_id: "history-only" },
      { team_id: null },
    ], ["linked", "history-only"])).toEqual({ linked: 1, "history-only": 1 });
  });

  it("shows the leading historical club even when it is not in the selected season", () => {
    const hilal = { id: "hilal", name: "Al Hilal", logo_url: null };
    expect(mostCompetitionTitle([
      { team_id: "hilal", titles: 5, team: hilal },
      { team_id: "ahli", titles: 2, team: null },
    ], [])).toEqual({ team: hilal, titles: 5 });
  });

  it("includes every winner, saved total and manually picked team once", () => {
    expect(collectCompetitionTitleTeamIds([
      { team_id: "history-only" },
      { team_id: "linked" },
      { team_id: "history-only" },
      { team_id: null },
    ], [{ team_id: "linked" }, { team_id: "saved-only" }], ["picked", "history-only"])).toEqual([
      "linked",
      "saved-only",
      "history-only",
      "picked",
    ]);
  });
});
