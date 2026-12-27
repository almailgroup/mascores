import { describe, expect, it } from "vitest";
import {
  buildFeedLineup, missingBenchRows, eventSignature, findFeedFixture, mapFeedEvents, mapFeedState, matchRank, normalizeClub,
  parseFeed, announcedFeedFixtures, sameAnnouncedFixture, pickStatsGame, planEventChanges, playerLinkKey, statsClubId, statsCompetitionId, type EventRow, type SyncedEvents,
} from "./kuwait-live-sync";

const HOME = "team-kuwait";
const AWAY = "team-arabi";
const fixture = (extra: Record<string, unknown> = {}) => ({ n: 7, comp: "الدوري", round: 3, home: "الكويت", away: "العربي", date: "2026-12-20", time: "18:45", status: "h1", hg: 0, ag: 0, ...extra });
const teams = new Map([["الكويت", HOME], ["العربي", AWAY]]);
const known = new Map([[playerLinkKey(HOME, "يوسف ناصر"), "p-yousef"], [playerLinkKey(AWAY, "بندر السلامة"), "p-bandar"], [playerLinkKey(HOME, "عموري"), "p-amoory"]]);
const resolve = (teamId: string, name: string) => known.get(playerLinkKey(teamId, name)) ?? null;
const now = new Date("2026-12-20T16:30:00Z");

describe("announced fixtures", () => {
  const plan = (extra: Record<string, unknown> = {}) => announcedFeedFixtures(parseFeed({ matches: [fixture({ comp: "كأس الأمير 2025/2026", stage: "النهائي", date: "2027-01-05", time: "19:15", ...extra })] }), "emir-cup", "2026/2027", "2026-12-27", teams);
  it("keeps the interrupted cup season and converts 7:15 PM Kuwait correctly", () => {
    expect(plan()[0]).toMatchObject({ season: "2025/2026", round: "Final", round_number: null, kickoff_at: "2027-01-05T16:15:00.000Z" });
  });
  it("keeps unannounced times date-only", () => {
    expect(plan({ time: "" })[0]).toMatchObject({ kickoff_date: "2027-01-05", kickoff_at: null });
  });
  it("never creates clubs for unresolved knockout placeholders", () => {
    expect(plan({ away: "الفائز من المباراة 10" })).toEqual([]);
  });
  it("does not replay old fixtures", () => {
    expect(plan({ date: "2026-12-24" })).toEqual([]);
  });
  it("avoids duplicates after source numbers change or an admin supplies the time", () => {
    const row = plan()[0]!;
    expect(sameAnnouncedFixture({ ...row, kickoff_at: "2027-01-05T16:15:00Z" }, plan({ n: 99, time: "" })[0]!)).toBe(true);
    expect(sameAnnouncedFixture({ ...row, season: "2026/2027" }, row)).toBe(false);
    expect(sameAnnouncedFixture({ ...row, kickoff_date: "2027-02-05", kickoff_at: null }, row)).toBe(false);
  });
});

describe("late bench updates", () => {
  const starter = { team_id: HOME, player_id: "starter", is_starting: true };
  const bench = { team_id: HOME, player_id: "bench", is_starting: false };
  it("adds a later bench member after the starting lineup is published", () => {
    expect(missingBenchRows([starter, bench], [starter])).toEqual([bench]);
  });
  it("does not duplicate a bench member on repeated source checks", () => {
    expect(missingBenchRows([starter, bench], [starter, bench])).toEqual([]);
  });
  it("never overwrites an existing manually selected player", () => {
    expect(missingBenchRows([{ ...starter, is_starting: false }, bench], [starter])).toEqual([bench]);
  });
});

describe("source fixture lookup", () => {
  const feed = parseFeed({ matches: [fixture({ n: 7, status: "ft" }), fixture({ n: 90, round: 14, home: "العربي", away: "الكويت", date: "2027-02-01", status: "" })] });
  it("keeps the home and away legs of a league pair apart", () => {
    const first = findFeedFixture(feed, { slug: "zain-premier-league", homeAr: "نادي الكويت", awayAr: "النادي العربي", date: "2026-12-20" });
    const second = findFeedFixture(feed, { slug: "zain-premier-league", homeAr: "النادي العربي", awayAr: "نادي الكويت", date: "2027-02-01" });
    expect(first?.fixture.n).toBe(7);
    expect(second).toMatchObject({ fixture: { n: 90 }, swapped: false });
  });
  it("does not borrow another competition's fixture or a different date", () => {
    expect(findFeedFixture(feed, { slug: "emir-cup", homeAr: "نادي الكويت", awayAr: "النادي العربي", date: "2026-12-20" })).toBeNull();
    expect(findFeedFixture(feed, { slug: "zain-premier-league", homeAr: "نادي الكويت", awayAr: "النادي العربي", date: "2027-03-30" })).toBeNull();
  });
  it("reads the club spellings the app stores", () => {
    expect(normalizeClub("نادي الصليبيخات")).toBe("الصليبخات");
    expect(normalizeClub("سبورتي إف سي")).toBe("سبورتي");
  });
});

describe("match phase", () => {
  const state = (status: string, period: string | null, extra: Record<string, unknown> = {}) =>
    mapFeedState(parseFeed({ matches: [fixture({ status, ...extra })] }).matches[0]!, { period, halfMinutes: 45, swapped: false, now });
  it("starts each half from the moment the source started it", () => {
    const pst = Date.parse("2026-12-20T15:45:10Z");
    expect(state("h1", null, { pst })).toMatchObject({ status: "live", period: "1h", timerSeconds: 0, timerStartedAt: "2026-12-20T15:45:10.000Z" });
    expect(state("h2", "1h", { pst })).toMatchObject({ status: "live", period: "2h", timerSeconds: 2700 });
    expect(state("ht", "1h")).toMatchObject({ status: "ht", timerRunning: false, timerSeconds: 2700 });
  });
  it("follows the source into extra time, and never invents it from a long second half", () => {
    expect(state("h2", "2h", { add2: 40 })).toMatchObject({ status: "live", period: "2h" });
    expect(state("et", "2h")).toMatchObject({ status: "etwait", timerRunning: false, timerSeconds: 5400 });
    expect(state("e1", "2h")).toMatchObject({ status: "live", period: "et1", timerSeconds: 5400, timerRunning: true });
    expect(state("e2", "et1")).toMatchObject({ status: "live", period: "et2", timerSeconds: 6300 });
    expect(state("ft", "2h")).toMatchObject({ status: "ft", period: "2h", timerSeconds: 5400 });
    expect(state("ft", "2h", { et: true })).toMatchObject({ status: "aet", period: "et2", timerSeconds: 7200 });
    expect(state("ft", "et2")).toMatchObject({ status: "aet", period: "et2" });
  });
  it("reports a shootout result for the right sides", () => {
    expect(state("ft", "2h", { pso: { h: 3, a: 4 } })).toMatchObject({ status: "pen", shootout: { home: 3, away: 4 } });
    expect(state("", null)).toBeNull();
  });
  it("ranks our own match so a source that is behind never moves it back", () => {
    expect(matchRank("scheduled", null)).toBe(0);
    expect(matchRank("live", "2h")).toBeGreaterThan(matchRank("ht", "1h"));
    expect(matchRank("ft", "2h")).toBe(9);
    expect(matchRank("live", "et1")).toBeGreaterThan(matchRank("etwait", "2h"));
    expect(matchRank("live", "et2")).toBeGreaterThan(matchRank("live", "et1"));
  });
});

describe("match events", () => {
  const feed = parseFeed({
    matches: [fixture()],
    goals: [
      { comp: "الدوري", r: 3, sc: "الكويت", cd: "العربي", p: "يوسف ناصر", a: "عموري", m: 12, x: 0, og: "", det: "تمريرة بينية", bp: "القدم اليمنى", cat: "لعب مفتوح", uid: "g1" },
      { comp: "الدوري", r: 3, sc: "الكويت", cd: "العربي", p: "يوسف ناصر", a: "", m: 30, x: 0, og: "بندر السلامة", det: "", bp: "هدف عكسي", cat: "" },
      { comp: "الدوري", r: 3, sc: "العربي", cd: "الكويت", p: "لاعب مجهول", a: "", m: 94, x: 0, og: "", det: "ركلة جزاء", bp: "", cat: "" },
      { comp: "الدوري", r: 4, sc: "الكويت", cd: "العربي", p: "يوسف ناصر", a: "", m: 5, x: 0, og: "", det: "", bp: "", cat: "" },
    ],
    cards: [{ comp: "الدوري", r: 3, club: "العربي", p: "بندر السلامة", type: "إنذار ثانٍ", m: 60, x: 0 }],
    subs: [{ comp: "الدوري", r: 3, club: "الكويت", in: "عموري", out: "يوسف ناصر", m: 70, x: 0 }],
    pens: [{ comp: "الدوري", r: 3, by: "الكويت", vs: "العربي", p: "عموري", res: "تصدى لها الحارس", m: 80 }],
    mev: [{ comp: "الدوري", r: 3, k: "var", note: "إلغاء هدف", club: "العربي", p: "بندر السلامة", m: 85, x: 0 }, { comp: "الدوري", r: 3, k: "chance", note: "تسديدة", club: "العربي", p: "", m: 86, x: 0 }],
  });
  const events = mapFeedEvents(feed, feed.matches[0]!, teams, resolve);
  it("maps goals, own goals and penalties to the right club and player", () => {
    expect(events.map((event) => event.type)).toEqual(["goal", "own_goal", "second_yellow", "substitution", "penalty_miss", "goal_disallowed", "penalty_goal"]);
    expect(events[0]).toMatchObject({ team_id: HOME, player_id: "p-yousef", assist_player_id: "p-amoory", minute: 12, description: "Open play · Through ball · Right foot" });
    expect(events[1]).toMatchObject({ type: "own_goal", team_id: AWAY, player_id: "p-bandar" });
    expect(events[4]).toMatchObject({ description: "Penalty missed", player_id: "p-amoory" });
  });
  it("keeps a goal whose scorer is unknown, with the club and stoppage minute", () => {
    expect(events[6]).toMatchObject({ type: "penalty_goal", team_id: AWAY, player_id: null, minute: 90, extra: 4, unmatched: ["لاعب مجهول"] });
  });
});

describe("event corrections", () => {
  const goal = (key: string, player: string | null, minute = 12) => ({ key, order: 1, team_id: HOME, player_id: player, assist_player_id: null, sub_out_player_id: null, type: "goal", minute, extra: 0, description: null, unmatched: [] });
  const row = (id: string, player: string | null, minute = 12): EventRow => ({ id, type: "goal", minute, extra: 0, team_id: HOME, player_id: player, assist_player_id: null, sub_out_player_id: null });
  const linked = (key: string, id: string, player: string | null, minute = 12): SyncedEvents => ({ [key]: { id, sig: eventSignature(row(id, player, minute)) } });

  it("adds a new goal once and adopts one the administrator already entered", () => {
    expect(planEventChanges([goal("a", "p1")], {}, []).inserts).toHaveLength(1);
    const adopted = planEventChanges([goal("a", "p1")], {}, [row("manual", "p1")]);
    expect(adopted.inserts).toHaveLength(0);
    expect(adopted.synced["a"]?.id).toBe("manual");
  });
  it("corrects the scorer on the same event instead of adding a second goal", () => {
    const sameKey = planEventChanges([goal("u:g:1", "p2")], linked("u:g:1", "e1", "p1"), [row("e1", "p1")]);
    expect(sameKey).toMatchObject({ inserts: [], deletes: [], updates: [{ id: "e1" }] });
    const newKey = planEventChanges([goal("b", "p2", 14)], linked("a", "e1", "p1"), [row("e1", "p1")]);
    expect(newKey).toMatchObject({ inserts: [], deletes: [], updates: [{ id: "e1" }] });
    expect(newKey.synced["b"]?.id).toBe("e1");
  });
  it("removes a goal the source withdrew, but never one the administrator edited", () => {
    expect(planEventChanges([], linked("a", "e1", "p1"), [row("e1", "p1")]).deletes).toEqual(["e1"]);
    const edited = planEventChanges([], linked("a", "e1", "p1"), [row("e1", "p9")]);
    expect(edited).toMatchObject({ deletes: [], updates: [], inserts: [] });
    const kept = planEventChanges([goal("a", "p2")], linked("a", "e1", "p1"), [row("e1", "p9")]);
    expect(kept).toMatchObject({ deletes: [], updates: [], inserts: [] });
  });
});

describe("lineups", () => {
  const names = (prefix: string) => Array.from({ length: 11 }, (_, i) => `${prefix}${i + 1}`);
  const pos = (prefix: string) => Object.fromEntries(names(prefix).map((name, i) => [name, i === 0 ? { x: 50, y: 90 } : { x: (i % 4) * 20 + 10, y: 80 - Math.ceil(i / 4) * 20 - (i > 8 ? 5 : 0) }]));
  const build = (missing: string[] = [], bench: string[] = []) => {
    const all = new Map<string, string>();
    for (const [team, prefix] of [[HOME, "ك"], [AWAY, "ع"]] as const) for (const name of names(prefix)) all.set(playerLinkKey(team, name), `${team}-${name}`);
    all.set(playerLinkKey(HOME, "بديل"), "sub-known");
    for (const name of missing) all.delete(playerLinkKey(HOME, name));
    const feed = parseFeed({
      matches: [fixture()],
      lineups: [...names("ك").map((p) => ({ comp: "الدوري", r: 3, club: "الكويت", p })), ...names("ع").map((p) => ({ comp: "الدوري", r: 3, club: "العربي", p }))],
      shapes: [{ comp: "الدوري", r: 3, club: "الكويت", f: "4-4-2", pos: pos("ك"), b: bench }, { comp: "الدوري", r: 3, club: "العربي", f: "4-4-2", pos: pos("ع") }],
      squads: { "الكويت": [{ n: "ك1", s: 22 }] },
    });
    return buildFeedLineup(feed, feed.matches[0]!, [{ club: "الكويت", teamId: HOME }, { club: "العربي", teamId: AWAY }], (team, name) => all.get(playerLinkKey(team, name)) ?? null);
  };
  it("places both elevens on the pitch with the goalkeeper in goal", () => {
    const lineup = build();
    expect(lineup).toMatchObject({ announced: true, positioned: true, homeFormation: "4-4-2", unmatched: [] });
    expect(lineup.rows.filter((row) => row.is_starting)).toHaveLength(22);
    expect(lineup.rows[0]).toMatchObject({ position_code: "GK", shirt_number: 22 });
    expect(new Set(lineup.rows.filter((row) => row.team_id === HOME).map((row) => row.position_code)).size).toBe(11);
  });
  it("holds the lineup back for an unknown starter but only skips an unknown bench player", () => {
    expect(build(["ك5"]).unmatched).toEqual(["ك5"]);
    const bench = build([], ["بديل", "غريب"]);
    expect(bench.unmatched).toEqual([]);
    expect(bench.skippedBench).toEqual(["غريب"]);
    expect(bench.rows.filter((row) => !row.is_starting).map((row) => row.player_id)).toEqual(["sub-known"]);
  });
  it("names every unknown lineup member with club and shirt so each can join as a temporary player", () => {
    expect(build(["ك1"], ["غريب"]).unknown).toEqual([
      { teamId: HOME, name: "ك1", shirt: 22, starting: true },
      { teamId: HOME, name: "غريب", shirt: null, starting: false },
    ]);
    expect(build().unknown).toEqual([]);
  });
});

describe("league statistics fixture", () => {
  const game = (id: number, home: number, away: number, competitionId = 5473) => ({ id, competitionId, homeCompetitor: { id: home }, awayCompetitor: { id: away } });
  it("finds the same two clubs on the same sides in the matching competition only", () => {
    expect(statsClubId("نادي الكويت")).toBe(10290);
    expect(statsClubId("نادي الصليبيخات")).toBe(10295);
    expect(statsClubId("نادي خيطان")).toBe(10834);
    expect(statsClubId("نادي الشامية")).toBeNull();
    expect(statsCompetitionId("zain-premier-league")).toBe(5473);
    expect(statsCompetitionId("emir-cup")).toBe(6344);
    expect(statsCompetitionId("crown-prince-cup")).toBe(6005);
    expect(statsCompetitionId("kuwait-first-division")).toBeNull();
    const payload = { games: [game(1, 10290, 10552), game(2, 10552, 10290), game(3, 10290, 10552, 6344)] };
    expect(pickStatsGame(payload, 5473, 10290, 10552)).toBe(1);
    expect(pickStatsGame(payload, 5473, 10293, 10552)).toBeNull();
    expect(pickStatsGame({ games: [game(1, 10290, 10552), game(4, 10290, 10552)] }, 5473, 10290, 10552)).toBeNull();
    expect(pickStatsGame(payload, 6344, 10290, 10552)).toBe(3);
    expect(pickStatsGame({}, 5473, 10290, 10552)).toBeNull();
  });
});
