import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Json } from "@/integrations/supabase/types";
import { mapSourceStats, scoreThroughEvent } from "./saudi-super-cup-sync";
import { claimLink, fetchSourceStats, finishLink, stateObject, updateMatch } from "./saudi-super-cup-sync.server";
import {
  KUWAIT_COMPETITIONS,
  KUWAIT_PROVIDER,
  announcedFeedFixtures,
  sameAnnouncedFixture,
  buildFeedLineup,
  missingBenchRows,
  eventSignature,
  feedScore,
  findFeedFixture,
  mapFeedEvents,
  mapFeedState,
  normalizeClub,
  matchRank,
  parseFeed,
  pickStatsGame,
  planEventChanges,
  playerLinkKey,
  statsClubId,
  statsCompetitionId,
  type EventRow,
  type Feed,
  type FeedEvent,
  type SyncedEvents,
} from "./kuwait-live-sync";

const SEASON_DOC = "2026-2027";
const FEED_URL = `https://mfsoccer.com/api/doc/${SEASON_DOC}`;
const STAMP_URL = `https://mfsoccer.com/api/doc/stamp~${SEASON_DOC}`;
const LINEUP_AFTER_FINAL_MS = 3 * 60 * 60_000;
const MATCH_COLUMNS = "id,competition_id,home_team_id,away_team_id,status,home_score,away_score,home_pen,away_pen,live_minute,kickoff_at,kickoff_date,timer_elapsed_seconds,timer_running,timer_started_at,period,completed_at,lineups_published,home_formation,away_formation,half_minutes,alerts_muted,lineup_mode";

type Db = SupabaseClient<Database>;
type LinkRow = Database["public"]["Tables"]["match_sync_links"]["Row"];
type MatchRow = Pick<Database["public"]["Tables"]["matches"]["Row"],
  "id" | "competition_id" | "home_team_id" | "away_team_id" | "status" | "home_score" | "away_score" | "home_pen" | "away_pen" |
  "live_minute" | "kickoff_at" | "kickoff_date" | "timer_elapsed_seconds" | "timer_running" | "timer_started_at" | "period" |
  "completed_at" | "lineups_published" | "home_formation" | "away_formation" | "half_minutes" | "alerts_muted" | "lineup_mode"
>;

export type KuwaitSyncSummary = {
  fixtures: number;
  candidates: number;
  checked: number;
  updated: number;
  events: number;
  lineups: number;
  stats: number;
  unlinked: number;
  skipped: number;
  errors: number;
};

/** Calendar day in Kuwait (UTC+3, no daylight saving). */
function kuwaitDay(date: Date, offsetDays = 0): string {
  return new Date(date.getTime() + 3 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

async function fetchJson(url: string, now: Date): Promise<unknown> {
  // The source's own pages bust its cache in 15-second steps.
  const response = await fetch(`${url}?v=${Math.floor(now.getTime() / 15_000)}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Match data request failed (${response.status})`);
  return response.json();
}

function syncedEvents(state: Record<string, unknown>): SyncedEvents {
  const events = state["events"];
  if (!events || typeof events !== "object" || Array.isArray(events)) return {};
  const result: SyncedEvents = {};
  for (const [key, value] of Object.entries(events as Record<string, unknown>)) {
    if (value && typeof value === "object" && "id" in value && "sig" in value) {
      result[key] = { id: String((value as { id: unknown }).id), sig: String((value as { sig: unknown }).sig) };
    }
  }
  return result;
}

function eventColumns(event: FeedEvent) {
  return {
    team_id: event.team_id,
    player_id: event.player_id,
    assist_player_id: event.assist_player_id,
    sub_out_player_id: event.sub_out_player_id,
    type: event.type,
    minute: event.minute,
    extra: event.extra,
    description: event.description,
  };
}

type Context = { db: Db; feed: Feed; now: Date; slug: string; clubs: Map<string, string | null> };

async function saveLineup(ctx: Context, match: MatchRow, lineup: ReturnType<typeof buildFeedLineup>, allowUnpositioned: boolean): Promise<boolean> {
  if (!lineup.announced || lineup.unmatched.length) return false;
  if (match.lineups_published) {
    const { data: existing, error: readError } = await ctx.db.from("match_lineups")
      .select("team_id,player_id").eq("match_id", match.id);
    if (readError) throw new Error("Could not check the current lineup");
    const additions = missingBenchRows(lineup.rows, existing ?? []);
    if (!additions.length) return false;
    const { error } = await ctx.db.from("match_lineups")
      .insert(additions.map((row) => ({ ...row, match_id: match.id })));
    if (error) throw new Error("Could not update the bench");
    return true;
  }
  if (!lineup.positioned && !allowUnpositioned) return false;
  if (lineup.rows.filter((row) => row.is_starting).length !== 22) return false;
  const { count, error: countError } = await ctx.db.from("match_lineups")
    .select("id", { count: "exact", head: true })
    .eq("match_id", match.id);
  if (countError) throw new Error("Could not check the current lineup");
  if (count !== 0) return false;
  const rows = lineup.rows.map((row) => ({ ...row, position_code: lineup.positioned ? row.position_code : null, match_id: match.id }));
  const { error } = await ctx.db.from("match_lineups").insert(rows);
  if (error) throw new Error("Could not save the lineup");
  const patch: Record<string, unknown> = { lineups_published: true };
  if (lineup.positioned) {
    // A lineup with pitch positions is shown on the pitch.
    patch["home_formation"] = lineup.homeFormation;
    patch["away_formation"] = lineup.awayFormation;
    patch["lineup_mode"] = "formation";
  }
  await updateMatch(ctx.db, match, patch);
  return true;
}

async function syncOne(ctx: Context, link: LinkRow, match: MatchRow, located: NonNullable<ReturnType<typeof findFeedFixture>>): Promise<{ updated: boolean; events: number; lineup: boolean }> {
  const { db, feed, now } = ctx;
  const { fixture, swapped } = located;
  const homeTeamId = match.home_team_id;
  const awayTeamId = match.away_team_id;
  if (!homeTeamId || !awayTeamId) throw new Error("Match teams are incomplete");
  const state = stateObject(link);
  const base = { ...state, feed_updated: feed.updated };

  const homeClub = swapped ? fixture.away : fixture.home;
  const awayClub = swapped ? fixture.home : fixture.away;
  const { data: playerLinks, error: playerError } = await db.from("player_sync_links")
    .select("external_id,player_id")
    .eq("provider", KUWAIT_PROVIDER)
    .in("team_id", [homeTeamId, awayTeamId]);
  if (playerError) throw new Error("Could not read player identities");
  const playerByKey = new Map((playerLinks ?? []).map((row) => [row.external_id, row.player_id]));
  const resolve = (teamId: string, name: string) => playerByKey.get(playerLinkKey(teamId, name)) ?? null;
  const sides = [{ club: homeClub, teamId: homeTeamId }, { club: awayClub, teamId: awayTeamId }];
  let lineup = buildFeedLineup(feed, fixture, sides, resolve);
  // A lineup is never held back for a name we do not know yet (a new signing): that player joins as a
  // temporary player, so the eleven still appears; an admin can merge or complete the profile later.
  if (lineup.announced && lineup.unknown.length) {
    let added = false;
    for (const member of lineup.unknown) {
      const key = playerLinkKey(member.teamId, member.name);
      if (playerByKey.has(key)) continue;
      const { data: created, error: createError } = await db.from("players")
        .insert({ name: member.name, name_ar: member.name, team_id: member.teamId, shirt_number: member.shirt, is_temporary: true })
        .select("id")
        .single();
      if (createError) throw new Error("Could not add a temporary lineup player");
      const { error: linkError } = await db.from("player_sync_links")
        .insert({ provider: KUWAIT_PROVIDER, external_id: key, player_id: created.id, team_id: member.teamId });
      if (linkError) {
        // Another run linked this name first: drop our copy and use theirs on the next pass.
        await db.from("players").delete().eq("id", created.id);
        continue;
      }
      playerByKey.set(key, created.id);
      added = true;
    }
    if (added) lineup = buildFeedLineup(feed, fixture, sides, resolve);
  }
  const lineupState = { lineup_unmatched: lineup.unmatched, lineup_skipped_bench: lineup.skippedBench };

  const mapped = mapFeedState(fixture, { period: match.period, halfMinutes: match.half_minutes, swapped, now });
  const ourRank = matchRank(match.status, match.period);

  if (state["final"] === true || (ourRank === 9 && !mapped?.finished)) {
    // Finished on our side: only a late lineup may still be filled in; score, clock and events stay as they are.
    const saved = await saveLineup(ctx, match, lineup, true);
    await finishLink(db, link, now, { state: { ...base, ...lineupState }, synced: true });
    return { updated: saved, events: 0, lineup: saved };
  }
  if (!mapped) {
    // Not started in the source yet; a pre-match lineup may already be there.
    const saved = await saveLineup(ctx, match, lineup, false);
    await finishLink(db, link, now, { state: { ...base, ...lineupState }, synced: true });
    return { updated: saved, events: 0, lineup: saved };
  }

  // A match first seen when it is already over is imported quietly instead of replaying every alert.
  const quiet = mapped.finished && ourRank === 0 && state["previous_status"] == null && !match.alerts_muted;
  if (quiet) await updateMatch(db, match, { alerts_muted: true });
  let inserted = 0;
  let lineupSaved = false;
  let nextEvents: SyncedEvents = syncedEvents(state);
  let unmatched: string[] = [];
  try {
    lineupSaved = await saveLineup(ctx, match, lineup, mapped.finished);

    if (!mapped.finished && mapped.rank > ourRank) {
      await updateMatch(db, match, {
        status: mapped.status,
        period: mapped.period,
        timer_elapsed_seconds: mapped.timerSeconds,
        timer_running: mapped.timerRunning,
        timer_started_at: mapped.timerStartedAt,
        live_minute: Math.floor(mapped.timerSeconds / 60),
      });
    }

    const teamByClub = new Map<string, string>();
    for (const [club, teamId] of ctx.clubs) if (teamId === homeTeamId || teamId === awayTeamId) teamByClub.set(club, teamId);
    const events = mapFeedEvents(feed, fixture, teamByClub, resolve);
    unmatched = [...new Set(events.flatMap((event) => event.unmatched))];
    const { data: existing, error: existingError } = await db.from("match_events")
      .select("id,type,minute,extra,team_id,player_id,assist_player_id,sub_out_player_id")
      .eq("match_id", match.id);
    if (existingError) throw new Error("Could not read existing match events");
    const plan = planEventChanges(events, nextEvents, (existing ?? []) as EventRow[]);
    nextEvents = { ...plan.synced };

    for (const id of plan.deletes) {
      const { error } = await db.from("match_events").delete().eq("id", id);
      if (error) throw new Error("Could not remove a withdrawn match event");
    }
    for (const { id, event } of plan.updates) {
      const { error } = await db.from("match_events").update(eventColumns(event)).eq("id", id);
      if (error) throw new Error("Could not correct a match event");
    }
    for (const event of plan.inserts) {
      delete nextEvents[event.key];
      if (["goal", "penalty_goal", "own_goal"].includes(event.type)) {
        // The score must already include this goal when its alert is queued.
        const score = scoreThroughEvent(events, event.order, homeTeamId, awayTeamId);
        await updateMatch(db, match, { home_score: score.home, away_score: score.away });
      }
      const { data, error } = await db.from("match_events")
        .insert({ ...eventColumns(event), match_id: match.id })
        .select("id")
        .single();
      if (error) throw new Error("Could not save a match event");
      nextEvents[event.key] = { id: data.id, sig: eventSignature(event) };
      inserted += 1;
    }

    const score = feedScore(fixture, swapped);
    const patch: Record<string, unknown> = { home_score: score.home, away_score: score.away };
    if (mapped.finished) {
      Object.assign(patch, {
        status: mapped.status,
        period: mapped.period,
        timer_elapsed_seconds: mapped.timerSeconds,
        timer_running: false,
        timer_started_at: null,
        live_minute: Math.floor(mapped.timerSeconds / 60),
        home_pen: mapped.shootout?.home ?? null,
        away_pen: mapped.shootout?.away ?? null,
      });
      if (!match.completed_at) patch["completed_at"] = now.toISOString();
    }
    await updateMatch(db, match, patch);
  } catch (error) {
    // Keep what was already written linked, so the next run continues instead of duplicating.
    await finishLink(db, link, now, {
      state: { ...state, events: nextEvents },
      error: (error instanceof Error ? error.message : "Automatic match sync failed").slice(0, 500),
    });
    throw error;
  } finally {
    if (quiet) await updateMatch(db, match, { alerts_muted: false });
  }

  await finishLink(db, link, now, {
    state: { ...base, ...lineupState, events: nextEvents, final: mapped.finished, previous_status: mapped.status, event_unmatched: unmatched },
    synced: true,
  });
  return {
    updated: inserted > 0 || lineupSaved || mapped.status !== (state["previous_status"] as string | undefined),
    events: inserted,
    lineup: lineupSaved,
  };
}

function ddmmyyyy(day: string): string {
  const [year, month, date] = day.split("-");
  return `${date}/${month}/${year}`;
}

/**
 * Team statistics for every competition the live source feeds come from 365Scores (the live source has none).
 * They change every minute, so this runs on its own, whether or not the live source changed.
 */
async function syncLeagueStats(db: Db, match: MatchRow, competitionId: number, homeAr: string | null, awayAr: string | null): Promise<boolean> {
  const homeId = statsClubId(homeAr);
  const awayId = statsClubId(awayAr);
  if (homeId == null || awayId == null) return false;
  const { data: link, error: linkError } = await db.from("match_sync_links").select("*").eq("match_id", match.id).maybeSingle();
  if (linkError || !link || link.provider !== KUWAIT_PROVIDER) return false;
  let gameId = typeof stateObject(link)["stats_game"] === "number" ? stateObject(link)["stats_game"] as number : null;
  if (gameId == null) {
    const day = match.kickoff_at ? kuwaitDay(new Date(match.kickoff_at)) : match.kickoff_date;
    if (!day) return false;
    const response = await fetch(`https://webws.365scores.com/web/games/?appTypeId=5&langId=1&timezoneName=Asia/Kuwait&competitions=${competitionId}&startDate=${ddmmyyyy(day)}&endDate=${ddmmyyyy(day)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`Statistics fixture request failed (${response.status})`);
    gameId = pickStatsGame(await response.json(), competitionId, homeId, awayId);
    if (gameId == null) return false;
    // Re-read so a state saved by the live pass in the meantime is not overwritten.
    const { data: fresh } = await db.from("match_sync_links").select("state").eq("match_id", match.id).maybeSingle();
    const state = fresh?.state && typeof fresh.state === "object" && !Array.isArray(fresh.state) ? fresh.state as Record<string, Json | undefined> : {};
    const { error } = await db.from("match_sync_links").update({ state: { ...state, stats_game: gameId } as NonNullable<Json> }).eq("match_id", match.id);
    if (error) throw new Error("Could not remember the statistics fixture");
  }
  const stats = mapSourceStats(await fetchSourceStats(String(gameId)), homeId, awayId);
  if (!stats.length) return false;
  const { error } = await db.rpc("sync_source_match_stats", { _match: match.id, _stats: stats as unknown as Json });
  if (error) throw new Error("Could not save match statistics");
  return true;
}

async function discoverFixtures(db: Db, competitions: { id: string; slug: string }[], feed: Feed, today: string) {
  const clubs = new Map<string, string>();
  for (let offset = 0; ; ) {
    const { data, error } = await db.from("teams").select("id,name_ar").not("name_ar", "is", null).order("id").range(offset, offset + 249);
    if (error) throw new Error("Could not read fixture clubs");
    if (!data.length) break;
    for (const team of data) {
      const name = normalizeClub(team.name_ar);
      // Ambiguous identities are not guessed.
      clubs.set(name, clubs.has(name) ? "" : team.id);
    }
    offset += data.length;
  }
  let added = 0;
  for (const competition of competitions) {
    const incoming = announcedFeedFixtures(feed, competition.slug, SEASON_DOC.replace("-", "/"), today, clubs);
    if (!incoming.length) continue;
    const existing: { id: string; season: string | null; home_team_id: string | null; away_team_id: string | null; kickoff_at: string | null; kickoff_date: string | null; round: string | null }[] = [];
    for (let offset = 0; ; ) {
      const { data, error } = await db.from("matches").select("id,season,home_team_id,away_team_id,kickoff_at,kickoff_date,round")
        .eq("competition_id", competition.id).eq("is_test", false).in("season", [...new Set(incoming.map((row) => row.season))])
        .order("id").range(offset, offset + 249);
      if (error) throw new Error("Could not check announced fixtures");
      if (!data.length) break;
      existing.push(...data);
      offset += data.length;
    }
    for (const row of incoming) {
      if (existing.some((match) => sameAnnouncedFixture(match, row))) continue;
      const key = [competition.id, row.season, row.home_team_id, row.away_team_id, row.round, row.kickoff_date].join(":");
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
      const { error } = await db.from("matches").upsert({ id, competition_id: competition.id,
        season: row.season, home_team_id: row.home_team_id, away_team_id: row.away_team_id,
        kickoff_date: row.kickoff_date, kickoff_at: row.kickoff_at, round: row.round, round_number: row.round_number,
        venue: row.fixture.venue || null, status: "scheduled", lineup_mode: "formation",
      }, { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error("Could not add the announced fixture");
      existing.push({ id, ...row });
      added += 1;
      // The live pass links it by competition, clubs and date when its update window opens.
    }
  }
  return added;
}

export async function runKuwaitLiveSync(db: Db, options: { now?: Date; force?: boolean; matchId?: string } = {}): Promise<KuwaitSyncSummary> {
  const now = options.now ?? new Date();
  const force = options.force ?? false;
  const summary: KuwaitSyncSummary = { fixtures: 0, candidates: 0, checked: 0, updated: 0, events: 0, lineups: 0, stats: 0, unlinked: 0, skipped: 0, errors: 0 };

  const { data: competitions, error: competitionError } = await db.from("competitions")
    .select("id,slug")
    .in("slug", Object.keys(KUWAIT_COMPETITIONS));
  if (competitionError) throw new Error("Could not read the linked competitions");
  const slugById = new Map((competitions ?? []).map((row) => [row.id, row.slug]));
  if (!slugById.size) return summary;

  // Discovery happens before the live-match window, even on days with no existing candidates.
  const stamp = await fetchJson(STAMP_URL, now) as { updated?: unknown };
  const stampUpdated = typeof stamp?.updated === "string" ? stamp.updated : "";
  let feed: Feed | undefined;
  if (!options.matchId) {
    const { data: anchor, error: anchorError } = await db.from("match_sync_links").select("match_id,state")
      .eq("provider", KUWAIT_PROVIDER).order("match_id").limit(1).maybeSingle();
    if (anchorError) throw new Error("Could not check the fixture discovery stamp");
    const anchorState = anchor?.state && typeof anchor.state === "object" && !Array.isArray(anchor.state) ? anchor.state : {};
    if (force || !stampUpdated || anchorState["fixtures_updated"] !== stampUpdated) {
      feed = parseFeed(await fetchJson(FEED_URL, now));
      summary.fixtures = await discoverFixtures(db, competitions ?? [], feed, kuwaitDay(now));
      if (anchor && stampUpdated) {
        const { data: fresh, error: freshError } = await db.from("match_sync_links").select("state").eq("match_id", anchor.match_id).single();
        if (freshError) throw new Error("Could not read the fixture discovery stamp");
        const state = fresh.state && typeof fresh.state === "object" && !Array.isArray(fresh.state) ? fresh.state : {};
        const { error } = await db.from("match_sync_links").update({ state: { ...state, fixtures_updated: stampUpdated } }).eq("match_id", anchor.match_id);
        if (error) throw new Error("Could not save the fixture discovery stamp");
      }
    }
  }

  // Live now, kicking off within 90 minutes (or today when only the date is known), or finished in the last three hours.
  const iso = (ms: number) => `"${new Date(now.getTime() + ms).toISOString()}"`;
  const windows = [
    "status.in.(live,ht,etwait)",
    `and(kickoff_at.gte.${iso(-6 * 3_600_000)},kickoff_at.lte.${iso(force ? 14 * 86_400_000 : 90 * 60_000)})`,
    `and(kickoff_at.is.null,kickoff_date.gte.${kuwaitDay(now)},kickoff_date.lte.${kuwaitDay(now, force ? 14 : 0)})`,
    `completed_at.gte.${iso(-LINEUP_AFTER_FINAL_MS)}`,
  ];
  // A single named match is re-read on request whatever its date (used to re-check one fixture).
  const query = db.from("matches").select(MATCH_COLUMNS).in("competition_id", [...slugById.keys()]);
  const { data: matches, error: matchError } = options.matchId
    ? await query.eq("id", options.matchId)
    : await query.eq("is_test", false).not("status", "in", "(cancelled,awarded)").or(windows.join(",")).order("id").limit(60);
  if (matchError) throw new Error("Could not read the matches to follow");
  const candidates = (matches ?? []) as MatchRow[];
  summary.candidates = candidates.length;
  if (!candidates.length) return summary;

  const { data: linkRows, error: linkError } = await db.from("match_sync_links").select("*").in("match_id", candidates.map((match) => match.id));
  if (linkError) throw new Error("Could not read automatic match links");
  const linkByMatch = new Map((linkRows ?? []).map((link) => [link.match_id, link]));
  const ours = candidates.filter((match) => {
    const link = linkByMatch.get(match.id);
    return !link || (link.provider === KUWAIT_PROVIDER && link.enabled);
  });
  summary.skipped += candidates.length - ours.length;
  if (!ours.length) return summary;

  // A tiny stamp says whether the source changed at all since each fixture was last read.
  const due = ours.filter((match) => {
    const link = linkByMatch.get(match.id);
    return force || options.matchId != null || !link || !stampUpdated || stateObject(link)["feed_updated"] !== stampUpdated;
  });
  summary.skipped += ours.length - due.length;

  const teamIds = [...new Set(ours.flatMap((match) => [match.home_team_id, match.away_team_id]).filter((id): id is string => id != null))];
  const { data: teams, error: teamError } = await db.from("teams").select("id,name_ar").in("id", teamIds);
  if (teamError) throw new Error("Could not read the clubs");
  const arabic = new Map((teams ?? []).map((team) => [team.id, team.name_ar]));
  const statsPass = async () => {
    for (const match of ours) {
      const competitionId = statsCompetitionId(slugById.get(match.competition_id ?? ""));
      if (competitionId == null) continue;
      const playing = ["live", "ht", "etwait"].includes(match.status);
      const settling = match.completed_at != null && now.getTime() - Date.parse(match.completed_at) <= LINEUP_AFTER_FINAL_MS;
      if (!playing && !settling && !(options.matchId && force)) continue;
      try {
        if (await syncLeagueStats(db, match, competitionId, arabic.get(match.home_team_id ?? "") ?? null, arabic.get(match.away_team_id ?? "") ?? null)) summary.stats += 1;
      } catch (error) {
        // Statistics are an extra: a failure there never holds back goals or the score.
        console.error(`[kuwait-sync] statistics ${match.id}: ${error instanceof Error ? error.message : error}`);
      }
    }
  };
  if (!due.length) { await statsPass(); return summary; }

  feed ??= parseFeed(await fetchJson(FEED_URL, now));


  for (const match of due) {
    const slug = slugById.get(match.competition_id ?? "") ?? "";
    let link = linkByMatch.get(match.id);
    const state = link ? stateObject(link) : {};
    // Never step back to an older copy of the source than the one already applied.
    if (link && typeof state["feed_updated"] === "string" && feed.updated && feed.updated < state["feed_updated"]) { summary.skipped += 1; continue; }
    const homeAr = arabic.get(match.home_team_id ?? "") ?? null;
    const awayAr = arabic.get(match.away_team_id ?? "") ?? null;
    const located = findFeedFixture(feed, {
      slug, homeAr, awayAr,
      date: match.kickoff_at ? kuwaitDay(new Date(match.kickoff_at)) : match.kickoff_date,
      externalId: link && !link.external_id.startsWith("unlinked:") ? link.external_id : null,
    });
    const external = located
      ? { external_id: String(located.fixture.n), home_external_id: located.swapped ? located.fixture.away : located.fixture.home, away_external_id: located.swapped ? located.fixture.home : located.fixture.away }
      : { external_id: `unlinked:${match.id}`, home_external_id: homeAr ?? "", away_external_id: awayAr ?? "" };
    try {
      if (!link) {
        const { data, error } = await db.from("match_sync_links")
          .insert({ match_id: match.id, competition_id: match.competition_id as string, provider: KUWAIT_PROVIDER, ...external, state: { events: {} } })
          .select("*")
          .single();
        if (error) throw new Error("Could not create the automatic match link");
        link = data;
      } else if (link.external_id !== external.external_id && located) {
        // The source can renumber or swap fixtures: free the number from whichever link still holds it,
        // so that link finds its own fixture again by clubs and date on its next pass.
        const { data: holders, error: holderError } = await db.from("match_sync_links")
          .select("match_id")
          .eq("provider", KUWAIT_PROVIDER)
          .eq("external_id", external.external_id)
          .neq("match_id", match.id);
        if (holderError) throw new Error("Could not check the automatic match link");
        for (const holder of holders ?? []) {
          const freed = `unlinked:${holder.match_id}`;
          const { error: freeError } = await db.from("match_sync_links").update({ external_id: freed }).eq("match_id", holder.match_id);
          if (freeError) throw new Error("Could not free the automatic match link");
          const held = linkByMatch.get(holder.match_id);
          if (held) linkByMatch.set(holder.match_id, { ...held, external_id: freed });
        }
        const { error } = await db.from("match_sync_links").update(external).eq("match_id", match.id);
        if (error) throw new Error("Could not update the automatic match link");
        link = { ...link, ...external };
      }
      if (!located) {
        summary.unlinked += 1;
        await finishLink(db, link, now, { state: { ...stateObject(link), feed_updated: feed.updated }, synced: true });
        continue;
      }
      if (!(await claimLink(db, link, now))) { summary.skipped += 1; continue; }
      summary.checked += 1;
      const clubs = new Map<string, string | null>([
        [normalizeClub(located.swapped ? located.fixture.away : located.fixture.home), match.home_team_id],
        [normalizeClub(located.swapped ? located.fixture.home : located.fixture.away), match.away_team_id],
      ]);
      const result = await syncOne({ db, feed, now, slug, clubs }, link, match, located);
      if (result.updated) summary.updated += 1;
      summary.events += result.events;
      if (result.lineup) summary.lineups += 1;
    } catch (error) {
      summary.errors += 1;
      const message = error instanceof Error ? error.message : "Automatic match sync failed";
      if (link) await finishLink(db, link, now, { error: message.slice(0, 500) });
      console.error(`[kuwait-sync] ${match.id}: ${message}`);
    }
  }
  await statsPass();
  return summary;
}
