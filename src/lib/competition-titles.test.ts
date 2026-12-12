import { describe, expect, it } from "vitest";
import { calculateCompetitionTitles } from "./competition-titles";

describe("competition title totals", () => {
  it("counts each linked team's recorded season wins", () => {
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

  it("does not add historical winners who are not linked to the competition", () => {
    expect(calculateCompetitionTitles([
      { team_id: "linked" },
      { team_id: "unlinked" },
      { team_id: null },
    ], ["linked"])).toEqual({ linked: 1 });
  });
});
