import { z } from "zod";
import { formationSlots } from "./possible-lineup";
import { eventFingerprint, pickSourceGame, type MappedEvent } from "./saudi-super-cup-sync";

/** Private source key stored on sync links; never shown in the app. */
export const KUWAIT_PROVIDER = "mfsoccer";

/** Our competition slug → the competition labels the source uses (prefix match). */
export const KUWAIT_COMPETITIONS: Record<string, string[]> = {
  "zain-premier-league": ["الدوري"],
  "emir-cup": ["كأس الأمير"],
  "crown-prince-cup": ["كأس سمو ولي العهد"],
};

const text = z.preprocess((value) => (value == null ? "" : String(value)), z.string());
const num = z.preprocess((value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}, z.number());

/** Keeps the valid items of a source list; one malformed entry never discards a whole match. */
function list<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess(
    (value) => (Array.isArray(value) ? value : []),
    z.array(z.unknown()).transform((items) => items.flatMap((item): z.infer<T>[] => {
      const parsed = schema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    })),
  );
}

const fixtureSchema = z.object({
  n: num, comp: text, round: num, home: text, away: text, date: text, time: text, status: text,
  hg: num, ag: num, pst: num, stage: text, venue: text,
  et: z.unknown().optional(),
  pso: z.object({ h: num, a: num }).nullish().catch(null),
});
const goalSchema = z.object({ comp: text, r: num, sc: text, cd: text, p: text, a: text, m: num, x: num, og: text, det: text, bp: text, cat: text, uid: text });
const cardSchema = z.object({ comp: text, r: num, club: text, p: text, type: text, m: num, x: num, uid: text });
const subSchema = z.object({ comp: text, r: num, club: text, in: text, out: text, m: num, x: num, uid: text });
const penSchema = z.object({ comp: text, r: num, by: text, vs: text, p: text, res: text, m: num, uid: text });
const noteSchema = z.object({ comp: text, r: num, k: text, note: text, club: text, p: text, m: num, x: num, home: text, away: text, uid: text });
const starterSchema = z.object({ comp: text, r: num, club: text, p: text });
const shapeSchema = z.object({
  comp: text, r: num, club: text, f: text,
  pos: z.record(z.string(), z.object({ x: num, y: num })).catch({}),
  b: list(z.string()),
});
const squadSchema = z.record(z.string(), list(z.object({ n: text, s: num }))).catch({});

export const feedSchema = z.object({
  updated: text,
  matches: list(fixtureSchema), goals: list(goalSchema), cards: list(cardSchema), subs: list(subSchema),
  pens: list(penSchema), mev: list(noteSchema), lineups: list(starterSchema), shapes: list(shapeSchema),
  squads: squadSchema,
});
export type Feed = z.infer<typeof feedSchema>;
export type FeedFixture = Feed["matches"][number];

export function parseFeed(value: unknown): Feed {
  return feedSchema.parse(value);
}

/** Must stay in step with key() in scripts/mfsoccer_player_links.py: identity links are stored under it. */
export function normalizeFeedName(name: string | null | undefined): string {
  return (name ?? "")
    .replace(/[\u064b-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/\s+/g, "");
}

export function normalizeClub(name: string | null | undefined): string {
  return (name ?? "")
    .replace(/[\u064b-\u0652\u0640]/g, "").trim()
    .replace(/^(نادي|النادي)\s+/, "")
    .replace(/\s+إف سي$/, "")
    .replace("الصليبيخات", "الصليبخات")
    .replace(/\s+/g, " ");
}

export function playerLinkKey(teamId: string, name: string): string {
  return `${teamId}:${normalizeFeedName(name)}`;
}

function inCompetition(slug: string, comp: string): boolean {
  return (KUWAIT_COMPETITIONS[slug] ?? []).some((label) => comp === label || comp.startsWith(`${label} `));
}

/** Only announced future fixtures with two known clubs; never invent placeholder clubs or times. */
export function announcedFeedFixtures(feed: Feed, slug: string, season: string, today: string, clubs: Map<string, string>) {
  const stages: Record<string, string> = {
    "النهائي": "Final", "نصف النهائي": "Semi-finals", "ربع النهائي": "Quarter-finals",
    "دور الـ16": "Round of 16",
  };
  return feed.matches.flatMap((fixture) => {
    if (!inCompetition(slug, fixture.comp) || !/^\d{4}-\d{2}-\d{2}$/.test(fixture.date) || fixture.date < today) return [];
    const home = clubs.get(normalizeClub(fixture.home));
    const away = clubs.get(normalizeClub(fixture.away));
    if (!home || !away || home === away) return [];
    const sourceSeason = fixture.comp.match(/(\d{4}\/\d{4})$/)?.[1] ?? season;
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(fixture.time) ? fixture.time : null;
    const kickoff = time ? new Date(`${fixture.date}T${time}:00+03:00`).toISOString() : null;
    if (!Number.isFinite(Date.parse(`${fixture.date}T00:00:00Z`))) return [];
    const league = slug === "zain-premier-league";
    return [{ fixture, season: sourceSeason, home_team_id: home, away_team_id: away,
      kickoff_date: fixture.date, kickoff_at: kickoff,
      round: stages[fixture.stage] ?? (league ? `Round ${fixture.round}` : fixture.stage || `Round ${fixture.round}`),
      round_number: league ? fixture.round : null,
    }];
  });
}

export function sameAnnouncedFixture(existing: { season: string | null; home_team_id: string | null; away_team_id: string | null; kickoff_at: string | null; kickoff_date: string | null; round: string | null }, incoming: ReturnType<typeof announcedFeedFixtures>[number]) {
  if (existing.season !== incoming.season || existing.home_team_id !== incoming.home_team_id || existing.away_team_id !== incoming.away_team_id) return false;
  const day = existing.kickoff_at ? new Date(Date.parse(existing.kickoff_at) + 3 * 3_600_000).toISOString().slice(0, 10) : existing.kickoff_date;
  return day ? Math.abs(Date.parse(day) - Date.parse(incoming.kickoff_date)) <= 3 * 86_400_000 : existing.round === incoming.round;
}

export type FixtureQuery = {
  slug: string;
  homeAr: string | null;
  awayAr: string | null;
  /** Kuwait calendar day of our fixture, when known. */
  date: string | null;
  /** Source match number from an existing link. */
  externalId?: string | null;
};

/**
 * Finds the source fixture for one of our matches. League pairs meet home and away, so the same
 * orientation is required first; a swapped pair is accepted only when no such fixture exists (neutral cup ties).
 */
export function findFeedFixture(feed: Feed, query: FixtureQuery): { fixture: FeedFixture; swapped: boolean } | null {
  const home = normalizeClub(query.homeAr);
  const away = normalizeClub(query.awayAr);
  if (!home || !away) return null;
  const pool = feed.matches.filter((fixture) => inCompetition(query.slug, fixture.comp));
  const pick = (swapped: boolean) => {
    const matches = pool.filter((fixture) => {
      const h = normalizeClub(fixture.home);
      const a = normalizeClub(fixture.away);
      return swapped ? h === away && a === home : h === home && a === away;
    });
    if (!matches.length) return null;
    const linked = query.externalId ? matches.find((fixture) => String(fixture.n) === query.externalId) : undefined;
    if (linked) return { fixture: linked, swapped };
    const dayGap = (fixture: FeedFixture) => {
      if (!query.date || !fixture.date) return Number.POSITIVE_INFINITY;
      return Math.abs(Date.parse(`${fixture.date}T00:00:00Z`) - Date.parse(`${query.date}T00:00:00Z`)) / 86_400_000;
    };
    const ranked = [...matches].sort((a, b) => dayGap(a) - dayGap(b) || Number(a.status === "ft") - Number(b.status === "ft") || a.n - b.n);
    const best = ranked[0];
    if (!best) return null;
    // A dated fixture more than three days away is a different leg or a replay, not this match.
    if (query.date && best.date && dayGap(best) > 3) return null;
    return { fixture: best, swapped };
  };
  return pick(false) ?? pick(true);
}

export type FeedState = {
  /** 0 not started, 1 first half, 2 half-time, 3 second half, 4 waiting for extra time, 5 and 6 extra-time halves, 7 after extra time, 9 finished. */
  rank: number;
  status: string;
  period: string;
  timerSeconds: number;
  timerRunning: boolean;
  timerStartedAt: string | null;
  finished: boolean;
  shootout: { home: number; away: number } | null;
};

/** Where one of our matches currently stands, on the same scale as FeedState.rank. */
export function matchRank(status: string, period: string | null | undefined): number {
  if (["ft", "aet", "pen", "awarded", "cancelled"].includes(status)) return 9;
  if (status === "etwait") return 4;
  if (status === "ht") return period === "et2" ? 6 : period === "et1" ? 5 : period === "2h" ? 4 : 2;
  if (status === "live") return period === "et2" ? 6 : period === "et1" ? 5 : period === "2h" ? 3 : 1;
  return 0;
}

/**
 * Maps the source phase to our match state. Extra time is never guessed from elapsed minutes:
 * it starts only when the source itself moves the match into extra time (or the administrator does).
 */
export function mapFeedState(
  fixture: FeedFixture,
  options: { period: string | null | undefined; halfMinutes: number | null | undefined; swapped: boolean; now: Date },
): FeedState | null {
  const half = Math.max(1, Math.round(Number(options.halfMinutes) || 45)) * 60;
  const full = half * 2;
  const extraSelected = options.period === "et1" || options.period === "et2";
  const started = fixture.pst > 0 ? new Date(fixture.pst).toISOString() : options.now.toISOString();
  const running = (rank: number, period: string, base: number): FeedState => ({
    rank, status: "live", period, timerSeconds: base, timerRunning: true, timerStartedAt: started, finished: false, shootout: null,
  });
  const paused = (rank: number, status: string, period: string, seconds: number): FeedState => ({
    rank, status, period, timerSeconds: seconds, timerRunning: false, timerStartedAt: null, finished: false, shootout: null,
  });
  switch (fixture.status) {
    case "h1": return running(1, "1h", 0);
    case "ht": return paused(2, "ht", "1h", half);
    case "h2": return running(3, "2h", half);
    case "et": return paused(4, "etwait", "2h", full);
    case "e1": return running(5, "et1", full);
    case "e2": return running(6, "et2", full + 900);
    case "etb": case "pso": return paused(7, "live", "et2", full + 1800);
    case "ft": {
      const extra = extraSelected || fixture.et === true || fixture.pso != null;
      const pens = fixture.pso ? { home: options.swapped ? fixture.pso.a : fixture.pso.h, away: options.swapped ? fixture.pso.h : fixture.pso.a } : null;
      return {
        rank: 9,
        status: pens ? "pen" : extra ? "aet" : "ft",
        period: extraSelected ? options.period ?? "et2" : extra ? "et2" : "2h",
        timerSeconds: extra ? full + 1800 : full,
        timerRunning: false, timerStartedAt: null, finished: true, shootout: pens,
      };
    }
    default: return null;
  }
}

export function feedScore(fixture: FeedFixture, swapped: boolean): { home: number; away: number } {
  const home = Math.max(0, Math.floor(swapped ? fixture.ag : fixture.hg));
  const away = Math.max(0, Math.floor(swapped ? fixture.hg : fixture.ag));
  return { home, away };
}

const GOAL_WORDS: Record<string, string> = {
  "لعب مفتوح": "Open play", "كرات ثابتة": "Set pieces", "اختراق فردي": "Solo run", "بناء من الخلف": "Build-up from the back",
  "تسديدة من خارج المنطقة": "Shot from outside the box", "تمريرة بينية": "Through ball",
  "خطأ دفاعي / استخلاص ضغط": "Defensive error / pressing turnover", "ركلة جزاء": "Penalty",
  "ركلة حرة غير مباشرة": "Indirect free kick", "ركلة حرة مباشرة": "Direct free kick",
  "ركلة حرة مرتدة من الحائط": "Free kick rebound off the wall", "ركلة حرة مرتدة من الحارس": "Free kick rebound off the goalkeeper",
  "ركنية": "Corner", "رمية تماس": "Throw-in", "عرضية من اللعب المفتوح": "Cross from open play",
  "متابعة كرة مرتدة": "Rebound follow-up", "هجمة مرتدة": "Counter-attack", "الرأس": "Header",
  "القدم اليسرى": "Left foot", "القدم اليمنى": "Right foot",
};

function goalDescription(goal: Feed["goals"][number]): string | null {
  const parts = [GOAL_WORDS[goal.cat], GOAL_WORDS[goal.det], GOAL_WORDS[goal.bp]].filter((part): part is string => Boolean(part));
  return parts.length ? parts.join(" · ") : null;
}

const CARD_TYPES: Record<string, string> = { "إنذار": "yellow", "إنذار ثانٍ": "second_yellow", "طرد مباشر": "red" };
const DISALLOWED = /^(إلغاء|الغاء)\s+(ال)?هدف/;

export type FeedEvent = MappedEvent & { assistName?: string };
export type ResolvePlayer = (teamId: string, name: string) => string | null;

/** Goals, cards, substitutions, missed penalties and disallowed goals of one fixture, oldest first. */
export function mapFeedEvents(
  feed: Feed,
  fixture: FeedFixture,
  teamByClub: Map<string, string>,
  resolve: ResolvePlayer,
): FeedEvent[] {
  const clubs = new Set(teamByClub.keys());
  const mine = (item: { comp: string; r: number }, ...names: string[]) =>
    item.comp === fixture.comp && item.r === fixture.round && names.every((name) => clubs.has(normalizeClub(name)));
  const extraTime = fixture.et === true || fixture.pso != null || ["et", "e1", "e2", "etb", "pso"].includes(fixture.status);
  const clock = (m: number, x: number) => {
    let minute = Math.max(0, Math.floor(m));
    let extra = Math.max(0, Math.floor(x));
    if (!extraTime && minute > 90 && !extra) { extra = minute - 90; minute = 90; }
    return { minute, extra };
  };
  const drafts: (Omit<FeedEvent, "key" | "order"> & { base: string; sort: number })[] = [];
  const add = (
    kind: string, uid: string, club: string, m: number, x: number, sort: number,
    fields: { type: string; player?: string; assist?: string; out?: string; description?: string | null },
  ) => {
    const teamId = teamByClub.get(normalizeClub(club)) ?? null;
    const { minute, extra } = clock(m, x);
    const lookup = (name: string | undefined) => (teamId && name?.trim() ? resolve(teamId, name) : null);
    const player = lookup(fields.player);
    const assist = lookup(fields.assist);
    const out = lookup(fields.out);
    const unmatched = [fields.player, fields.assist, fields.out]
      .filter((name, index): name is string => Boolean(name?.trim()) && [player, assist, out][index] == null)
      .map((name) => name.trim());
    drafts.push({
      base: uid ? `u:${kind}:${uid}` : [kind, normalizeClub(club), normalizeFeedName(fields.player), minute, extra].join(":"),
      sort,
      team_id: teamId,
      player_id: player,
      assist_player_id: assist,
      sub_out_player_id: out,
      type: fields.type,
      minute,
      extra,
      description: fields.description ?? (!player && fields.player?.trim() ? fields.player.trim() : null),
      unmatched,
    });
  };

  for (const goal of feed.goals) {
    if (!mine(goal, goal.sc, goal.cd)) continue;
    const own = Boolean(goal.og.trim()) || goal.bp === "هدف عكسي";
    // An own goal belongs to the conceding club and the player who put it in.
    if (own) add("g", goal.uid, goal.cd, goal.m, goal.x, 0, { type: "own_goal", player: goal.og.trim() || goal.p });
    else add("g", goal.uid, goal.sc, goal.m, goal.x, 0, {
      type: goal.det === "ركلة جزاء" ? "penalty_goal" : "goal", player: goal.p, assist: goal.a,
      description: resolve(teamByClub.get(normalizeClub(goal.sc)) ?? "", goal.p) ? goalDescription(goal) : null,
    });
  }
  for (const pen of feed.pens) {
    if (!mine(pen, pen.by, pen.vs) || pen.res === "سجلت") continue;
    add("p", pen.uid, pen.by, pen.m, 0, 1, { type: "penalty_miss", player: pen.p, description: "Penalty missed" });
  }
  for (const note of feed.mev) {
    if (note.k !== "var" || !mine(note, note.club) || !DISALLOWED.test(note.note.trim())) continue;
    add("d", note.uid, note.club, note.m, note.x, 2, { type: "goal_disallowed", player: note.p });
  }
  for (const card of feed.cards) {
    const type = CARD_TYPES[card.type];
    if (!type || !mine(card, card.club)) continue;
    add("c", card.uid, card.club, card.m, card.x, 3, { type, player: card.p });
  }
  for (const sub of feed.subs) {
    if (!mine(sub, sub.club)) continue;
    add("s", sub.uid, sub.club, sub.m, sub.x, 4, { type: "substitution", player: sub.in, out: sub.out });
  }

  drafts.sort((a, b) => (a.minute ?? 0) - (b.minute ?? 0) || (a.extra ?? 0) - (b.extra ?? 0) || a.sort - b.sort);
  const seen = new Map<string, number>();
  return drafts.map(({ base, sort: _sort, ...event }, index) => {
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { ...event, key: count ? `${base}#${count}` : base, order: index + 1 };
  });
}

export type EventRow = {
  id: string;
  type: string;
  minute: number | null;
  extra: number | null;
  team_id: string | null;
  player_id: string | null;
  assist_player_id: string | null;
  sub_out_player_id: string | null;
};
export type SyncedEvents = Record<string, { id: string; sig: string }>;

export function eventSignature(event: Omit<EventRow, "id">): string {
  return `${eventFingerprint(event)}|${event.assist_player_id ?? ""}`;
}

export type EventPlan = {
  inserts: FeedEvent[];
  updates: { id: string; event: FeedEvent }[];
  deletes: string[];
  synced: SyncedEvents;
};

/**
 * Reconciles the source's current events with what this sync wrote before.
 * - A source correction (new scorer, new minute) updates the same event instead of adding a second one.
 * - An event the source removed is deleted, but only if nobody edited it since this sync wrote it.
 * - An event the administrator already entered by hand is adopted, never duplicated.
 */
export function planEventChanges(events: FeedEvent[], previous: SyncedEvents, rows: EventRow[]): EventPlan {
  const rowById = new Map(rows.map((row) => [row.id, row]));
  const untouched = (entry: { id: string; sig: string }) => {
    const row = rowById.get(entry.id);
    return row != null && eventSignature(row) === entry.sig;
  };
  const synced: SyncedEvents = {};
  const plan: EventPlan = { inserts: [], updates: [], deletes: [], synced };
  const claimed = new Set(Object.values(previous).map((entry) => entry.id));
  const pending: FeedEvent[] = [];
  const keys = new Set(events.map((event) => event.key));

  for (const event of events) {
    const entry = previous[event.key];
    if (!entry) { pending.push(event); continue; }
    const sig = eventSignature(event);
    if (sig !== entry.sig && untouched(entry)) {
      plan.updates.push({ id: entry.id, event });
      synced[event.key] = { id: entry.id, sig };
    } else synced[event.key] = entry;
  }

  const vanished = Object.entries(previous).filter(([key]) => !keys.has(key));
  const free = new Map<string, string[]>();
  for (const row of rows) {
    if (claimed.has(row.id)) continue;
    const fingerprint = eventFingerprint(row);
    free.set(fingerprint, [...free.get(fingerprint) ?? [], row.id]);
  }
  for (const event of pending) {
    const adopted = free.get(eventFingerprint(event))?.shift();
    if (adopted) { synced[event.key] = { id: adopted, sig: eventSignature(event) }; continue; }
    const replaced = vanished.findIndex(([, entry]) => {
      const row = rowById.get(entry.id);
      return row != null && untouched(entry) && row.type.replace("penalty_goal", "goal") === event.type.replace("penalty_goal", "goal") && row.team_id === event.team_id;
    });
    if (replaced >= 0) {
      const [[, entry]] = vanished.splice(replaced, 1) as [[string, { id: string; sig: string }]];
      plan.updates.push({ id: entry.id, event });
      synced[event.key] = { id: entry.id, sig: eventSignature(event) };
    } else plan.inserts.push(event);
  }
  for (const [, entry] of vanished) if (untouched(entry)) plan.deletes.push(entry.id);
  return plan;
}

export type FeedLineup = {
  /** Both elevens are complete in the source. */
  announced: boolean;
  /** Every starter has a pitch position. */
  positioned: boolean;
  rows: { team_id: string; player_id: string; is_starting: boolean; position_code: string | null; shirt_number: number | null }[];
  homeFormation: string | null;
  awayFormation: string | null;
  unmatched: string[];
  skippedBench: string[];
  /** Lineup members with no identity yet, so the caller can add them as temporary players. */
  unknown: { teamId: string; name: string; shirt: number | null; starting: boolean }[];
};

/** Late source bench additions must not replace an administrator's existing selections. */
export function missingBenchRows<T extends { team_id: string; player_id: string; is_starting: boolean }>(
  incoming: T[], existing: { team_id: string; player_id: string }[],
): T[] {
  const keys = new Set(existing.map((row) => `${row.team_id}:${row.player_id}`));
  return incoming.filter((row) => !row.is_starting && !keys.has(`${row.team_id}:${row.player_id}`));
}

export function buildFeedLineup(
  feed: Feed,
  fixture: FeedFixture,
  sides: { club: string; teamId: string }[],
  resolve: ResolvePlayer,
): FeedLineup {
  const result: FeedLineup = { announced: true, positioned: true, rows: [], homeFormation: null, awayFormation: null, unmatched: [], skippedBench: [], unknown: [] };
  sides.forEach((side, sideIndex) => {
    const club = normalizeClub(side.club);
    const here = (item: { comp: string; r: number; club: string }) => item.comp === fixture.comp && item.r === fixture.round && normalizeClub(item.club) === club;
    const starters = [...new Set(feed.lineups.filter(here).map((item) => item.p.trim()).filter(Boolean))];
    if (starters.length !== 11) { result.announced = false; return; }
    const starterKeys = new Set(starters.map(normalizeFeedName));
    const shape = feed.shapes.find((item) => here(item) && Object.keys(item.pos).length === 11 && Object.keys(item.pos).every((name) => starterKeys.has(normalizeFeedName(name))));
    const codes = new Map<string, string>();
    const lines = shape ? shape.f.split("-").map(Number).filter((count) => count > 0) : [];
    if (shape && lines.reduce((sum, count) => sum + count, 0) === 10) {
      const slots = formationSlots(shape.f);
      const byDepth = Object.entries(shape.pos).sort((a, b) => b[1].y - a[1].y);
      const keeper = byDepth[0];
      if (keeper) codes.set(normalizeFeedName(keeper[0]), "GK");
      let offset = 1;
      lines.forEach((count, line) => {
        byDepth.slice(offset, offset + count).sort((a, b) => a[1].x - b[1].x).forEach(([name], index) => {
          const slot = slots[line + 1]?.[index];
          if (slot) codes.set(normalizeFeedName(name), slot);
        });
        offset += count;
      });
      if (sideIndex === 0) result.homeFormation = shape.f; else result.awayFormation = shape.f;
    }
    if (codes.size !== 11) result.positioned = false;
    const shirts = new Map<string, number>();
    for (const [squadClub, players] of Object.entries(feed.squads)) {
      if (normalizeClub(squadClub) !== club) continue;
      for (const player of players) if (player.s > 0) shirts.set(normalizeFeedName(player.n), Math.floor(player.s));
    }
    const used = new Set<string>();
    const push = (name: string, starting: boolean) => {
      const playerId = resolve(side.teamId, name);
      if (!playerId) {
        (starting ? result.unmatched : result.skippedBench).push(name);
        result.unknown.push({ teamId: side.teamId, name, shirt: shirts.get(normalizeFeedName(name)) ?? null, starting });
        return;
      }
      if (used.has(playerId)) return;
      used.add(playerId);
      result.rows.push({
        team_id: side.teamId, player_id: playerId, is_starting: starting,
        position_code: starting ? codes.get(normalizeFeedName(name)) ?? null : null,
        shirt_number: shirts.get(normalizeFeedName(name)) ?? null,
      });
    };
    starters.forEach((name) => push(name, true));
    const bench = [...(shape?.b ?? []), ...feed.subs.filter(here).map((sub) => sub.in)];
    for (const name of bench) if (name.trim() && !starterKeys.has(normalizeFeedName(name))) push(name.trim(), false);
  });
  return result;
}

/** 365Scores club numbers, keyed by the club name the app stores (statistics only). Clubs the source does not list get no statistics. */
const STATS_CLUBS: Record<string, number> = {
  "الكويت": 10290, "كاظمة": 10293, "القادسية": 10292, "الساحل": 10833, "العربي": 10297, "السالمية": 10291,
  "الجهراء": 10294, "الفحيحيل": 10552, "النصر": 10296, "الصليبخات": 10295, "التضامن": 14242, "الشباب": 10835,
  "خيطان": 10834, "اليرموك": 10836, "الجزيرة": 87125, "برقان": 24013,
};
/** The 365Scores competition that carries statistics for each competition the live source feeds. */
const STATS_COMPETITIONS: Record<string, number> = {
  "zain-premier-league": 5473, "emir-cup": 6344, "crown-prince-cup": 6005,
};

export function statsCompetitionId(slug: string | null | undefined): number | null {
  return STATS_COMPETITIONS[slug ?? ""] ?? null;
}

export function statsClubId(nameAr: string | null | undefined): number | null {
  return STATS_CLUBS[normalizeClub(nameAr)] ?? null;
}

/** The statistics provider's game for one of our fixtures: same competition and the same two clubs on the same sides. */
export function pickStatsGame(payload: unknown, competitionId: number, homeId: number, awayId: number): number | null {
  return pickSourceGame(payload, competitionId, homeId, awayId);
}
