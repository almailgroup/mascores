import { describe, expect, it } from "vitest";
import {
  buildConfirmedLineup,
  isNamelessAthlete,
  pickExistingPlayer,
  mapSourceRatings,
  planRatingChanges,
  eventFingerprint,
  mapSourceEvents,
  mapSourceMatchState,
  mapSourceStats,
  parseSourceGame,
  parseSourceStats,
  scoreThroughEvent,
  shootoutScore,
  type PlayerByMember,
  type SourceGame,
} from "./saudi-super-cup-sync";

const HOME = "home-team";
const AWAY = "away-team";

function game(overrides: Record<string, unknown> = {}): SourceGame {
  return parseSourceGame({
    id: 4876356,
    competitionId: 6164,
    startTime: "2026-12-19T16:00:00+00:00",
    statusText: "Scheduled",
    gameTime: -1,
    homeCompetitor: { id: 1, name: "Home", score: -1 },
    awayCompetitor: { id: 2, name: "Away", score: -1 },
    members: [],
    events: [],
    ...overrides,
  });
}

function identities(entries: [number, string, string][]): PlayerByMember {
  return new Map(entries.map(([memberId, playerId, teamId]) => [memberId, { playerId, teamId, name: `Player ${memberId}` }]));
}

describe("Saudi Super Cup source mapping", () => {
  it("maps complete team statistics and calculates pass accuracy", () => {
    const source = parseSourceStats({ statistics: [
      { id: 10, competitorId: 1, value: "62%" }, { id: 10, competitorId: 2, value: "38%" },
      { id: 3, competitorId: 1, value: "12" }, { id: 3, competitorId: 2, value: "8" },
      { id: 19, competitorId: 1, value: "291" }, { id: 19, competitorId: 2, value: "153" },
      { id: 21, competitorId: 1, value: "354" }, { id: 21, competitorId: 2, value: "209" },
      { id: 12, competitorId: 1, value: "9" },
    ] });
    expect(mapSourceStats(source, 1, 2)).toEqual([
      { label: "Ball possession", home_value: "62%", away_value: "38%", sort_order: 0 },
      { label: "Total shots", home_value: "12", away_value: "8", sort_order: 1 },
      { label: "Passes", home_value: "354", away_value: "209", sort_order: 9 },
      { label: "Pass accuracy", home_value: "82%", away_value: "73%", sort_order: 10 },
    ]);
  });

  it("accepts an incomplete non-playing member without weakening player links", () => {
    const source = game({ members: [{ athleteId: 38192, competitorId: 2, name: "Incomplete member" }] });
    expect(source.members[0]?.id).toBeUndefined();
    expect(mapSourceEvents(source, new Map([[1, HOME], [2, AWAY]]), identities([]))).toEqual([]);
  });

  it("keeps scheduled matches stopped and maps full time and penalties", () => {
    expect(mapSourceMatchState(game())).toMatchObject({ status: "scheduled", timerRunning: false, liveMinute: null });
    expect(mapSourceMatchState(game({ statusText: "Second Half", gameTime: 67 }))).toMatchObject({ status: "live", period: "2h", timerSeconds: 4020, timerRunning: true });
    expect(mapSourceMatchState(game({ statusText: "Halftime", gameTime: 45 }))).toMatchObject({ status: "ht", period: "1h", timerSeconds: 2700, timerRunning: false });
    expect(mapSourceMatchState(game({ statusText: "Ended", gameTime: 90 }))).toMatchObject({ status: "ft", finished: true, timerSeconds: 5400 });
    expect(mapSourceMatchState(game({ statusText: "After Penalties", gameTime: 125 }), "2h")).toMatchObject({ status: "pen", period: "2h", finished: true, timerSeconds: 7200 });
  });

  it.each([90, 91, 105, 130, 180])("never promotes second-half stoppage time at minute %s", (minute) => {
    expect(mapSourceMatchState(game({ statusText: "Second Half", gameTime: minute }), "2h"))
      .toMatchObject({ status: "live", period: "2h", timerSeconds: minute * 60 });
  });

  it("keeps a late regular-time finish as full time", () => {
    expect(mapSourceMatchState(game({ statusText: "Ended", gameTime: 130 }), "2h"))
      .toMatchObject({ status: "ft", period: "2h", finished: true });
  });

  it("requires an administrator to select each extra-time period", () => {
    expect(mapSourceMatchState(game({ statusText: "Extra Time First Half", gameTime: 100 }), "2h").period).toBe("2h");
    expect(mapSourceMatchState(game({ statusText: "Extra Time Second Half", gameTime: 115 }), "et1").period).toBe("et1");
    expect(mapSourceMatchState(game({ statusText: "Extra Time Second Half", gameTime: 115 }), "et2").period).toBe("et2");
    expect(mapSourceMatchState(game({ statusText: "Ended", gameTime: 130 }), "et2").status).toBe("aet");
  });

  it("does not advance long first-half stoppage time or a short-half clock", () => {
    expect(mapSourceMatchState(game({ statusText: "First Half", gameTime: 135 }), "1h").period).toBe("1h");
    expect(mapSourceMatchState(game({ statusText: "Halftime", gameTime: 135 }), "1h").period).toBe("1h");
  });

  it("links scorers and assists and puts substitutes in the correct direction", () => {
    const source = game({
      statusText: "Second Half",
      gameTime: 70,
      homeCompetitor: { id: 1, name: "Home", score: 2 },
      awayCompetitor: { id: 2, name: "Away", score: 0 },
      members: [
        { id: 10, athleteId: 100, competitorId: 1, name: "Home striker" },
        { id: 11, athleteId: 101, competitorId: 1, name: "Home midfielder" },
        { id: 20, athleteId: 200, competitorId: 2, name: "Away defender" },
      ],
      events: [
        { order: 1, competitorId: 1, gameTime: 10, addedTime: 0, playerId: 10, extraPlayers: [11], eventType: { id: 1, name: "Goal", subTypeName: "Field Goal" } },
        { order: 2, competitorId: 1, gameTime: 60, addedTime: 0, playerId: 11, extraPlayers: [10], eventType: { id: 1000, name: "Substitution" } },
        { order: 3, competitorId: 1, gameTime: 70, addedTime: 0, playerId: 20, extraPlayers: null, eventType: { id: 1, name: "Goal", subTypeName: "Own Goal" } },
      ],
    });
    const players = identities([[10, "striker", HOME], [11, "midfielder", HOME], [20, "defender", AWAY]]);
    const events = mapSourceEvents(source, new Map([[1, HOME], [2, AWAY]]), players);
    expect(events[0]).toMatchObject({ type: "goal", player_id: "striker", assist_player_id: "midfielder" });
    expect(events[1]).toMatchObject({ type: "substitution", player_id: "midfielder", sub_out_player_id: "striker", assist_player_id: null });
    expect(events[2]).toMatchObject({ type: "own_goal", player_id: "defender", team_id: AWAY });
    expect(scoreThroughEvent(events, 3, HOME, AWAY)).toEqual({ home: 2, away: 0 });
  });

  it("keeps the same goal key when the source inserts an earlier event", () => {
    const penalty = (order: number) => ({
      order, num: 3, competitorId: 2, gameTime: 72, addedTime: 0, playerId: 20,
      eventType: { id: 1, name: "Goal", subTypeName: "Penalty" },
    });
    const before = game({ members: [{ id: 20, athleteId: 200, competitorId: 2, name: "Ronaldo" }], events: [penalty(8)] });
    const after = game({
      members: [{ id: 20, athleteId: 200, competitorId: 2, name: "Ronaldo" }],
      events: [
        { order: 8, num: 3, competitorId: 1, gameTime: 72, playerId: 10, eventType: { id: 1000, name: "Substitution" } },
        penalty(9),
      ],
    });
    const teams = new Map([[1, HOME], [2, AWAY]]);
    const players = identities([[20, "ronaldo", AWAY]]);
    expect(mapSourceEvents(before, teams, players)[0]?.key).toBe("n:1:3");
    expect(mapSourceEvents(after, teams, players).find((event) => event.type === "penalty_goal")?.key).toBe("n:1:3");
    expect(mapSourceEvents(after, teams, players).find((event) => event.type === "substitution")?.key).toBe("n:1000:3");
  });

  it("does not merge two genuinely separate events with identical details", () => {
    const source = game({
      members: [{ id: 20, athleteId: 200, competitorId: 2, name: "Ronaldo" }],
      events: [
        { order: 8, num: 3, competitorId: 2, gameTime: 72, playerId: 20, eventType: { id: 1, name: "Goal", subTypeName: "Penalty" } },
        { order: 9, num: 4, competitorId: 2, gameTime: 72, playerId: 20, eventType: { id: 1, name: "Goal", subTypeName: "Penalty" } },
      ],
    });
    expect(mapSourceEvents(source, new Map([[2, AWAY]]), identities([[20, "ronaldo", AWAY]])).map((event) => event.key)).toEqual(["n:1:3", "n:1:4"]);
  });

  it("separates shootout kicks from regulation penalties and derives their score", () => {
    const source = game({
      statusText: "After Penalties",
      gameTime: 124,
      homeCompetitor: { id: 1, name: "Home", score: 1 },
      awayCompetitor: { id: 2, name: "Away", score: 1 },
      members: [{ id: 10, athleteId: 100, competitorId: 1, name: "Taker" }],
      events: [
        { order: 1, competitorId: 1, gameTime: 20, playerId: 10, eventType: { id: 1, name: "Goal", subTypeName: "Penalty" } },
        { order: 2, competitorId: 1, gameTime: 121, playerId: 10, eventType: { id: 1, name: "Goal", subTypeName: "Penalty" } },
        { order: 3, competitorId: 2, gameTime: 122, playerId: 20, eventType: { id: 6, name: "Penalty Miss" } },
      ],
    });
    const events = mapSourceEvents(source, new Map([[1, HOME], [2, AWAY]]), identities([[10, "taker", HOME]]));
    expect(events.map((event) => event.type)).toEqual(["penalty_goal", "shootout_goal", "shootout_miss"]);
    expect(scoreThroughEvent(events, 3, HOME, AWAY)).toEqual({ home: 1, away: 0 });
    expect(shootoutScore(source, events, HOME, AWAY)).toEqual({ home: 1, away: 0 });
    expect(events[1]?.minute).toBeNull();
  });

  it("uses stable event fingerprints for retry deduplication", () => {
    expect(eventFingerprint({ type: "goal", minute: 10, extra: null, team_id: HOME, player_id: "p" })).toBe(
      eventFingerprint({ type: "goal", minute: 10, extra: 0, team_id: HOME, player_id: "p" }),
    );
  });
});

describe("confirmed lineup construction", () => {
  it("builds every starter and bench player with valid formation slots", () => {
    const members: { id: number; athleteId: number; competitorId: number; name: string; jerseyNumber: number }[] = [];
    const lineupMembers: { id: number; status: number; yardFormation: { line: number; fieldPosition: number } }[] = [];
    const identityEntries: [number, string, string][] = [];
    for (const side of [1, 2]) {
      const lines = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 5];
      for (let index = 0; index < 13; index += 1) {
        const id = side * 100 + index;
        members.push({ id, athleteId: id + 1000, competitorId: side, name: `Player ${id}`, jerseyNumber: index + 1 });
        lineupMembers.push({ id, status: index < 11 ? 1 : 2, yardFormation: { line: index < 11 ? lines[index]! : 5, fieldPosition: index + 1 } });
        identityEntries.push([id, `player-${id}`, side === 1 ? HOME : AWAY]);
      }
    }
    const source = game({
      homeCompetitor: { id: 1, name: "Home", score: -1, lineups: { status: "Confirmed", formation: "4-4-1-1", members: lineupMembers.filter((m) => m.id < 200) } },
      awayCompetitor: { id: 2, name: "Away", score: -1, lineups: { status: "Confirmed", formation: "4-4-1-1", members: lineupMembers.filter((m) => m.id >= 200) } },
      members,
    });
    const result = buildConfirmedLineup(source, HOME, AWAY, identities(identityEntries));
    expect(result.confirmed).toBe(true);
    expect(result.unmatched).toEqual([]);
    expect(result.rows).toHaveLength(26);
    expect(result.rows.filter((row) => row.team_id === HOME && row.is_starting).map((row) => row.position_code)).toEqual([
      "GK", "L1-1", "L1-2", "L1-3", "L1-4", "L2-1", "L2-2", "L2-3", "L2-4", "L3-1", "L4-1",
    ]);
    expect(result.rows.filter((row) => !row.is_starting).every((row) => row.position_code === null)).toBe(true);
  });

  it("reports missing player identities instead of producing a complete lineup", () => {
    const lines = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 5];
    const homeLineup = lines.map((line, index) => ({ id: index + 1, status: 1, yardFormation: { line, fieldPosition: index + 1 } }));
    const awayLineup = lines.map((line, index) => ({ id: index + 101, status: 1, yardFormation: { line, fieldPosition: index + 1 } }));
    const members = [
      ...homeLineup.map((row) => ({ id: row.id, athleteId: row.id + 50, competitorId: 1, name: `Home ${row.id}` })),
      ...awayLineup.map((row) => ({ id: row.id, athleteId: row.id + 50, competitorId: 2, name: `Away ${row.id}` })),
    ];
    const source = game({
      homeCompetitor: { id: 1, name: "Home", score: -1, lineups: { status: "Confirmed", formation: "4-4-1-1", members: homeLineup } },
      awayCompetitor: { id: 2, name: "Away", score: -1, lineups: { status: "Confirmed", formation: "4-4-1-1", members: awayLineup } },
      members,
    });
    const known = homeLineup.slice(0, 10).map((row) => [row.id, `player-${row.id}`, HOME] as [number, string, string]);
    const result = buildConfirmedLineup(source, HOME, AWAY, identities(known));
    expect(result.confirmed).toBe(true);
    expect(result.rows).toHaveLength(10);
    expect(result.unmatched).toHaveLength(12);
  });

  it("leaves an unknown bench player out instead of holding the whole lineup back", () => {
    const lines = [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 5];
    const members: { id: number; athleteId: number; competitorId: number; name: string }[] = [];
    const known: [number, string, string][] = [];
    const lineup = (side: number) => [...lines, 5].map((line, index) => {
      const id = side * 100 + index;
      members.push({ id, athleteId: id + 1000, competitorId: side, name: `Player ${id}` });
      if (index < 11) known.push([id, `player-${id}`, side === 1 ? HOME : AWAY]);
      return { id, status: index < 11 ? 1 : 2, yardFormation: { line, fieldPosition: index + 1 } };
    });
    const source = game({
      homeCompetitor: { id: 1, name: "Home", score: -1, lineups: { status: "Confirmed", formation: "4-4-1-1", members: lineup(1) } },
      awayCompetitor: { id: 2, name: "Away", score: -1, lineups: { status: "Confirmed", formation: "4-4-1-1", members: lineup(2) } },
      members,
    });
    const result = buildConfirmedLineup(source, HOME, AWAY, identities(known));
    expect(result.unmatched).toEqual([]);
    expect(result.skippedBench).toEqual(["Player 111", "Player 211"]);
    expect(result.rows).toHaveLength(22);
  });
});

describe("source player ratings", () => {
  it("keeps real ratings and drops unrated or unknown players", () => {
    const source = game({
      homeCompetitor: { id: 1, name: "Home", score: 1, lineups: { status: "Confirmed", formation: "4-4-2", members: [
        { id: 1, status: 1, ranking: 8.94 },
        { id: 2, status: 2, ranking: -1 },
        { id: 3, status: 2 },
        { id: 4, status: 1, ranking: 7.1 },
        { id: 5, status: 3, ranking: 6 },
      ] } },
      awayCompetitor: { id: 2, name: "Away", score: 0 },
      members: [],
    });
    expect(mapSourceRatings(source, identities([[1, "a", HOME], [2, "b", HOME], [3, "c", HOME], [5, "e", HOME]]))).toEqual([
      { playerId: "a", rating: 8.9 },
    ]);
  });

  it("never overwrites a rating the administrator entered or changed", () => {
    const lineup = new Set(["new", "ours", "manual", "edited", "removed"]);
    const changes = planRatingChanges(
      [
        { playerId: "new", rating: 7 },
        { playerId: "ours", rating: 7.4 },
        { playerId: "manual", rating: 6 },
        { playerId: "edited", rating: 6.5 },
        { playerId: "removed", rating: 6.5 },
        { playerId: "not-in-lineup", rating: 9 },
      ],
      [
        { id: "r1", player_id: "ours", rating: 7.1 },
        { id: "r2", player_id: "manual", rating: 9 },
        { id: "r3", player_id: "edited", rating: 8 },
      ],
      { ours: 7.1, edited: 6.2, removed: 6.2 },
      lineup,
    );
    expect(changes).toEqual([
      { kind: "insert", playerId: "new", rating: 7 },
      { kind: "update", id: "r1", playerId: "ours", rating: 7.4 },
    ]);
  });
});

describe("AFC Champions League Two links", () => {
  it("picks only the competition's game with the same clubs on the same sides", async () => {
    const { pickSourceGame } = await import("./saudi-super-cup-sync");
    const game = (id: number, home: number, away: number, competitionId = 568) => ({ id, competitionId, homeCompetitor: { id: home }, awayCompetitor: { id: away } });
    expect(pickSourceGame({ games: [game(1, 10, 20), game(2, 20, 10), game(3, 10, 20, 7)] }, 568, 10, 20)).toBe(1);
    expect(pickSourceGame({ games: [game(1, 10, 20), game(4, 10, 20)] }, 568, 10, 20)).toBeNull();
    expect(pickSourceGame(null, 568, 10, 20)).toBeNull();
  });
  it("ties a lineup member to the squad player he already is instead of adding him twice", async () => {
    const { pickExistingPlayer, formatSourceName } = await import("./saudi-super-cup-sync");
    const squad = [
      { id: "a", name: "Mohsen Falah", shirt_number: 12 },
      { id: "b", name: "Yousef Nasser", shirt_number: 9 },
      { id: "c", name: "Yousef Al Khaled", shirt_number: 20 },
    ];
    expect(pickExistingPlayer({ name: "Yousef Nasser", jerseyNumber: null }, squad)).toBe("b");
    expect(pickExistingPlayer({ name: "Mohsen Falah Al-Ghareeb", jerseyNumber: 12 }, squad)).toBe("a");
    expect(pickExistingPlayer({ name: "Yousef Saleh", jerseyNumber: 7 }, squad)).toBeNull();
    expect(pickExistingPlayer({ name: "Someone New", jerseyNumber: 12 }, squad)).toBeNull();
    expect(formatSourceName("Saud  Al-Samhan")).toBe("Saud Al Samhan");
  });
});

describe("source members", () => {
  it("never rejects the whole match over members without a player identity", async () => {
    const { parseSourceGame } = await import("./saudi-super-cup-sync");
    const side = (id: number) => ({ id, name: `Club ${id}`, score: 0 });
    const game = parseSourceGame({
      id: 1, competitionId: 568, startTime: "2026-12-09T16:00:00+00:00", statusText: "Ended",
      homeCompetitor: side(10), awayCompetitor: side(20),
      members: [{ competitorId: 10, id: 5, athleteId: 77, name: "Known Player" }, { competitorId: 10, id: 6, name: "Team official" }, { competitorId: 10, name: "No entry number" }],
    });
    // A named entry without a profile is kept under a negative number: it only matters if it is in a lineup.
    expect(game.members.map((member) => [member.name, member.athleteId])).toEqual([["Known Player", 77], ["Team official", -6]]);
  });
});

describe("LaLiga kick-off changes", () => {
  it("moves only linked, still-scheduled fixtures the source still lists as scheduled", async () => {
    const { plannedKickoffChanges } = await import("./saudi-super-cup-sync");
    const game = (id: number, startTime: string, statusText = "Scheduled", competitionId = 11) => ({ id, competitionId, startTime, statusText });
    const payload = { games: [
      game(1, "2027-01-10T20:00:00+00:00"),
      game(2, "2027-01-11T15:15:00+00:00"),
      game(3, "2027-01-12T20:00:00+00:00", "Postponed"),
      game(4, "2027-01-12T20:00:00+00:00", "Scheduled", 568),
      game(5, "2027-01-13T20:00:00+00:00"),
    ] };
    const linked = [
      { matchId: "a", externalId: "1", status: "scheduled", kickoffAt: "2027-01-10T20:00:00.000Z" },
      { matchId: "b", externalId: "2", status: "scheduled", kickoffAt: "2027-01-10T17:00:00+00:00" },
      { matchId: "c", externalId: "3", status: "scheduled", kickoffAt: "2027-01-10T17:00:00+00:00" },
      { matchId: "d", externalId: "4", status: "scheduled", kickoffAt: "2027-01-10T17:00:00+00:00" },
      { matchId: "e", externalId: "5", status: "live", kickoffAt: "2027-01-10T17:00:00+00:00" },
    ];
    expect(plannedKickoffChanges(payload, 11, linked)).toEqual([{ matchId: "b", kickoffAt: "2027-01-11T15:15:00.000Z" }]);
    expect(plannedKickoffChanges(null, 11, linked)).toEqual([]);
  });
});

describe("source lineup quirks", () => {
  // Luxembourg v Iceland, 16 Nov 2026: a 3-1-4-2 whose source lines are 3, 3, 2, 2.
  const shape: [line: number, fieldPosition: number, fieldSide: number][] = [
    [1, 1, 50], [2, 2, 25], [2, 3, 50], [2, 4, 75], [3, 5, 50], [3, 6, 0], [3, 7, 100], [4, 8, 20], [4, 9, 80], [5, 10, 25], [5, 11, 75],
  ];
  const side = (competitorId: number, base: number, formation: string) => ({
    members: shape.map((_, i) => ({ id: base + i, athleteId: base + i + 1000, competitorId, name: `Player ${base + i}` })),
    lineups: { status: "Confirmed", formation, members: shape.map(([line, fieldPosition, fieldSide], i) => ({ id: base + i, status: 1, yardFormation: { line, fieldPosition, fieldSide } })) },
  });

  it("places a formation whose source lines disagree with it by its 1–11 numbering, left to right", () => {
    const home = side(1, 100, "3-1-4-2");
    const away = side(2, 200, "3-1-4-2");
    const source = game({
      homeCompetitor: { id: 1, name: "Home", score: -1, lineups: home.lineups },
      awayCompetitor: { id: 2, name: "Away", score: -1, lineups: away.lineups },
      members: [...home.members, ...away.members],
    });
    const known = [...home.members.map((m): [number, string, string] => [m.id, `p${m.id}`, HOME]), ...away.members.map((m): [number, string, string] => [m.id, `p${m.id}`, AWAY])];
    const result = buildConfirmedLineup(source, HOME, AWAY, identities(known));
    expect(result.unmatched).toEqual([]);
    const code = (id: number) => result.rows.find((row) => row.player_id === `p${id}`)?.position_code;
    expect([100, 101, 102, 103, 104].map(code)).toEqual(["GK", "L1-1", "L1-2", "L1-3", "L2-1"]);
    // The wide players are numbered 6 and 7 but stand at the two ends of the line of four.
    expect([105, 107, 108, 106].map(code)).toEqual(["L3-1", "L3-2", "L3-3", "L3-4"]);
    expect([109, 110].map(code)).toEqual(["L4-1", "L4-2"]);
  });

  it("keeps a lineup player the source lists by name and shirt only", () => {
    const source = game({ members: [
      { id: 81606970, competitorId: 2, name: "D. Ballard", jerseyNumber: 4 },
      { competitorId: 2, name: "No number at all" },
      { id: 5, competitorId: 2, name: " " },
    ] });
    expect(source.members.map((member) => [member.name, member.athleteId])).toEqual([["D. Ballard", -81606970]]);
    expect(isNamelessAthlete(source.members[0]!.athleteId)).toBe(true);
    expect(isNamelessAthlete(65720)).toBe(false);
    expect(pickExistingPlayer({ name: "D. Ballard", jerseyNumber: 4 }, [
      { id: "ballard", name: "Daniel Ballard", shirt_number: 4 },
      { id: "other", name: "Shea Charles", shirt_number: 19 },
    ])).toBe("ballard");
  });
});
