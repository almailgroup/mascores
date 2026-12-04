import { describe, expect, it } from "vitest";
import { currentCompetitionRound, compareCompetitionRounds, compareTeamFixtures, estimatedFixtureDate, fixtureTime, sortTeamFixtures } from "./competition-match-order";

const bucket = (round: number, kickoff: string | null) => ({ round: `#${round}`, matches: [{ kickoff_at: kickoff }], order: 0 });

describe("competition round placement", () => {
  it("opens upcoming Round 9 rather than a postponed Round 6", () => {
    const rounds = [{ round: 6, matches: [{ kickoff_at: null, status: "postponed" }] }, { round: 9, matches: [{ kickoff_at: null, status: "scheduled" }] }];
    expect(currentCompetitionRound(rounds)?.round).toBe(9);
  });
  it("prioritises a round still being played over scheduled rounds", () => {
    const rounds = [{ round: 6, matches: [{ kickoff_at: null, status: "scheduled" }] }, { round: 8, matches: [{ kickoff_at: null, status: "live" }] }];
    expect(currentCompetitionRound(rounds)?.round).toBe(8);
  });
  it("picks the upcoming round over an earlier round with stale past scheduled fixtures", () => {
    const now = Date.parse("2026-12-04T12:35:00Z");
    const rounds = [
      { round: 9, matches: [{ kickoff_at: "2026-11-29T14:20:00Z", status: "ft" }, { kickoff_at: "2026-12-01T14:20:00Z", status: "scheduled" }] },
      { round: 10, matches: [{ kickoff_at: "2026-12-04T14:20:00Z", status: "scheduled" }] },
    ];
    expect(currentCompetitionRound(rounds, now)?.round).toBe(10);
  });
  it("keeps a partially played round whose remaining scheduled match is still upcoming", () => {
    const now = Date.parse("2026-12-01T10:00:00Z");
    const rounds = [
      { round: 9, matches: [{ kickoff_at: "2026-11-29T14:20:00Z", status: "ft" }, { kickoff_at: "2026-12-01T14:20:00Z", status: "scheduled" }] },
      { round: 10, matches: [{ kickoff_at: "2026-12-04T14:20:00Z", status: "scheduled" }] },
    ];
    expect(currentCompetitionRound(rounds, now)?.round).toBe(9);
  });
  it("orders the admin Round labels numerically with postponed fixtures last within their own round", () => {
    const rounds = [
      { round: "Round 5", matches: [{ kickoff_at: null }], order: 0 },
      { round: "Round 10", matches: [{ kickoff_at: "2026-11-29T14:00:00Z" }], order: 1 },
      { round: "Round 1", matches: [{ kickoff_at: "2026-08-25T15:45:00Z" }], order: 2 },
      { round: "Round 7", matches: [{ kickoff_at: null }], order: 3 },
    ].sort(compareCompetitionRounds);
    expect(rounds.map((r) => r.round)).toEqual(["Round 1", "Round 5", "Round 7", "Round 10"]);
  });
  it("keeps Round 5 after Round 1 when Round 5 contains a TBD fixture", () => {
    const rounds = [bucket(5, null), bucket(1, "2026-08-25T17:00:00Z")].sort(compareCompetitionRounds);
    expect(rounds.map((r) => r.round)).toEqual(["#1", "#5"]);
  });
  it("keeps every fully TBD round in its numbered position", () => {
    const rounds = [bucket(6, null), bucket(5, null), bucket(2, null), bucket(1, null)].sort(compareCompetitionRounds);
    expect(rounds.map((r) => r.round)).toEqual(["#1", "#2", "#5", "#6"]);
  });
  it("keeps a rescheduled Round 5 before Round 6", () => {
    const rounds = [bucket(6, "2026-10-24T17:00:00Z"), bucket(5, "2026-12-17T17:00:00Z")].sort(compareCompetitionRounds);
    expect(rounds.map((r) => r.round)).toEqual(["#5", "#6"]);
  });
  it("does not turn a missing kickoff into the first date in a round", () => {
    expect(fixtureTime({ kickoff_at: null })).toBe(Infinity);
    expect(fixtureTime({ kickoff_at: "2026-10-18T17:00:00Z" })).toBe(Date.parse("2026-10-18T17:00:00Z"));
  });
});

describe("club fixture ordering", () => {
  const fx = (round: number, kickoff: string | null, date: string | null = null) =>
    ({ competition_id: "league", round_number: round, kickoff_at: kickoff, kickoff_date: date });
  it("keeps a TBD round 7 after round 6 and before round 8 in a newest-first club list", () => {
    const list = sortTeamFixtures([fx(6, null, "2026-11-30"), fx(8, "2026-12-14T17:00:00Z"), fx(7, null), fx(5, "2026-11-20T17:00:00Z")]);
    expect(list.map((m) => m.round_number)).toEqual([8, 7, 6, 5]);
  });
  it("keeps a postponed fixture in its own round instead of sinking to the bottom", () => {
    const list = sortTeamFixtures([fx(7, null), fx(6, "2026-11-30T17:00:00Z"), fx(1, "2026-08-25T15:45:00Z")]);
    expect(list.map((m) => m.round_number)).toEqual([7, 6, 1]);
  });
  it("still orders different competitions by date with undated fixtures last", () => {
    const list = [
      { competition_id: "cup", round_number: null, kickoff_at: null },
      { competition_id: "league", round_number: 6, kickoff_at: "2026-11-30T17:00:00Z" },
    ].sort(compareTeamFixtures);
    expect(list[0].competition_id).toBe("league");
  });
  it("places October 19 Sulaibikhat above October 14 Khaldiya regardless of input order", () => {
    const fixtures = [
      { ...fx(2, "2026-10-14T18:15:00Z"), competition_id: "afc", opponent: "Khaldiya" },
      { ...fx(5, "2026-10-19T14:40:00Z"), opponent: "Sulaibikhat" },
      { ...fx(6, "2026-10-23T16:50:00Z"), opponent: "Tadamon" },
      { ...fx(7, null), opponent: "Kazma" },
      { ...fx(8, "2026-11-08T16:40:00Z"), opponent: "Sahel" },
      { ...fx(3, "2026-10-28T13:45:00Z"), competition_id: "afc", opponent: "Nasaf" },
    ];
    const expected = ["Sahel", "Kazma", "Nasaf", "Tadamon", "Sulaibikhat", "Khaldiya"];
    expect(sortTeamFixtures(fixtures).map((m) => m.opponent)).toEqual(expected);
    expect(sortTeamFixtures([...fixtures].reverse()).map((m) => m.opponent)).toEqual(expected);
    expect(fixtures.find((m) => m.opponent === "Kazma")?.kickoff_at).toBeNull();
  });
  it("does not let round numbers override actual dates for dated fixtures", () => {
    expect(sortTeamFixtures([fx(7, "2026-12-20T17:00:00Z"), fx(8, "2026-11-08T17:00:00Z")])
      .map((m) => m.round_number)).toEqual([7, 8]);
  });
  it("estimates a missing date from adjacent rounds without changing the fixture", () => {
    const target = fx(7, null);
    const fixtures = [fx(6, null, "2026-11-30"), target, fx(8, "2026-12-14T17:00:00Z")];
    expect(estimatedFixtureDate(fixtures, target)).toBe("2026-12-07");
    expect(target.kickoff_at).toBeNull();
    expect(target.kickoff_date).toBeNull();
  });
  it("never estimates across competitions or seasons", () => {
    const target = { ...fx(7, null), season: "26/27" };
    const other = { ...fx(6, "2026-11-30T17:00:00Z"), competition_id: "cup", season: "26/27" };
    expect(estimatedFixtureDate([target, other], target)).toBeNull();
  });
});