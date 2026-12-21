import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  buildConfirmedLineup,
  eventFingerprint,
  mapSourceEvents,
  mapSourceMatchState,
  mapSourceRatings,
  mapSourceStats,
  parseSourceGame,
  parseSourceStats,
  planRatingChanges,
  scoreThroughEvent,
  shootoutScore,
  type PlayerByMember,
  type SourceGame,
} from "./saudi-super-cup-sync";

const PROVIDER = "365scores";
const COMPETITION_EXTERNAL_ID = 6164;
const API = "https://webws.365scores.com/web/game/?appTypeId=5&langId=1&gameId=";
const STATS_API = "https://webws.365scores.com/web/game/stats/?langId=1&games=";

const RATINGS_AFTER_FINAL_MS = 3 * 60 * 60_000;

type Db = SupabaseClient<Database>;
type LinkRow = Database["public"]["Tables"]["match_sync_links"]["Row"];
type MatchRow = Pick<Database["public"]["Tables"]["matches"]["Row"],
  "id" | "competition_id" | "home_team_id" | "away_team_id" | "status" | "home_score" | "away_score" |
  "home_pen" | "away_pen" | "live_minute" | "kickoff_at" | "timer_elapsed_seconds" | "timer_running" |
  "timer_started_at" | "period" | "completed_at" | "lineups_published" | "home_formation" | "away_formation"
>;

export type SaudiSyncSummary = {
  checked: number;
  updated: number;
  events: number;
  lineups: number;
  skipped: number;
  errors: number;
};

export function stateObject(link: LinkRow): Record<string, unknown> {
  return link.state && typeof link.state === "object" && !Array.isArray(link.state)
    ? link.state as Record<string, unknown>
    : {};
}

function linkedEvents(link: LinkRow): Record<string, string> {
  const events = stateObject(link)["events"];
  return events && typeof events === "object" && !Array.isArray(events)
    ? { ...events as Record<string, string> }
    : {};
}

function isDue(link: LinkRow, match: MatchRow, now: Date, force: boolean): boolean {
  if (stateObject(link)["final"] === true) {
    // The source keeps refining ratings after the whistle: keep a lineup-and-ratings-only pass going for a while.
    const completed = match.completed_at ? Date.parse(match.completed_at) : NaN;
    return force || (Number.isFinite(completed) && now.getTime() - completed <= RATINGS_AFTER_FINAL_MS);
  }
  if (force) return true;
  if (["live", "ht", "etwait"].includes(match.status)) return true;
  const kickoff = match.kickoff_at ? Date.parse(match.kickoff_at) : NaN;
  if (!Number.isFinite(kickoff)) return false;
  const untilKickoff = kickoff - now.getTime();
  return untilKickoff <= 90 * 60_000 && untilKickoff >= -6 * 60 * 60_000;
}

async function fetchSourceGame(externalId: string): Promise<SourceGame> {
  const response = await fetch(`${API}${encodeURIComponent(externalId)}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Match data request failed (${response.status})`);
  const payload = await response.json() as { game?: unknown };
  return parseSourceGame(payload.game);
}

export async function fetchSourceStats(externalId: string) {
  const response = await fetch(`${STATS_API}${encodeURIComponent(externalId)}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Match statistics request failed (${response.status})`);
  return parseSourceStats(await response.json());
}

function sourceScore(value: number): number | null {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

function changedPatch(match: { id: string }, patch: Record<string, unknown>): Record<string, unknown> {
  const current = match as unknown as Record<string, unknown>;
  return Object.fromEntries(Object.entries(patch).filter(([key, value]) => !Object.is(current[key], value)));
}

export async function updateMatch(db: Db, match: { id: string }, patch: Record<string, unknown>): Promise<void> {
  const changed = changedPatch(match, patch);
  if (!Object.keys(changed).length) return;
  const { error } = await db.from("matches").update(changed as never).eq("id", match.id);
  if (error) throw new Error("Could not save the match update");
  Object.assign(match, changed);
}

export async function claimLink(db: Db, link: LinkRow, now: Date): Promise<boolean> {
  const staleBefore = new Date(now.getTime() - 55_000).toISOString();
  const { data, error } = await db.from("match_sync_links")
    .update({ last_started_at: now.toISOString() })
    .eq("match_id", link.match_id)
    .or(`last_started_at.is.null,last_started_at.lt.${staleBefore}`)
    .select("match_id")
    .maybeSingle();
  if (error) throw new Error("Could not claim the sync job");
  return data != null;
}

export async function finishLink(
  db: Db,
  link: LinkRow,
  now: Date,
  values: { state?: Record<string, unknown>; error?: string | null; synced?: boolean },
): Promise<void> {
  const patch: Database["public"]["Tables"]["match_sync_links"]["Update"] = {
    last_started_at: null,
    last_error: values.error ?? null,
  };
  if (values.state) patch.state = values.state as NonNullable<Json>;
  if (values.synced) patch.last_synced_at = now.toISOString();
  const { error } = await db.from("match_sync_links").update(patch).eq("match_id", link.match_id);
  if (error) console.error("[saudi-sync] Could not finish sync state", error.message);
}

function writtenRatings(state: Record<string, unknown>): Record<string, number> {
  const ratings = state["ratings"];
  return ratings && typeof ratings === "object" && !Array.isArray(ratings)
    ? { ...ratings as Record<string, number> }
    : {};
}

/** Writes source ratings for players in the saved lineup, leaving administrator-entered ratings alone. */
async function syncRatings(
  db: Db,
  match: MatchRow,
  game: SourceGame,
  players: PlayerByMember,
  lastWritten: Record<string, number>,
): Promise<Record<string, number>> {
  const source = mapSourceRatings(game, players);
  if (!source.length) return lastWritten;
  const [{ data: lineupRows, error: lineupError }, { data: existing, error: existingError }] = await Promise.all([
    db.from("match_lineups").select("player_id").eq("match_id", match.id),
    db.from("player_ratings").select("id,player_id,rating").eq("match_id", match.id),
  ]);
  if (lineupError || existingError) throw new Error("Could not read current player ratings");
  const lineupPlayers = new Set((lineupRows ?? []).map((row) => row.player_id).filter((id): id is string => id != null));
  const changes = planRatingChanges(source, existing ?? [], lastWritten, lineupPlayers);
  const next = { ...lastWritten };
  const inserts = changes.filter((change) => change.kind === "insert");
  if (inserts.length) {
    const { error } = await db.from("player_ratings").insert(inserts.map((change) => ({
      match_id: match.id,
      competition_id: match.competition_id,
      player_id: change.playerId,
      rating: change.rating,
    })));
    if (error) throw new Error("Could not save player ratings");
    for (const change of inserts) next[change.playerId] = change.rating;
  }
  for (const change of changes) {
    if (change.kind !== "update") continue;
    const { error } = await db.from("player_ratings").update({ rating: change.rating }).eq("id", change.id);
    if (error) throw new Error("Could not update a player rating");
    next[change.playerId] = change.rating;
  }
  return next;
}

async function syncOne(db: Db, link: LinkRow, match: MatchRow, now: Date): Promise<{ updated: boolean; events: number; lineup: boolean }> {
  if (!match.home_team_id || !match.away_team_id) throw new Error("Match teams are incomplete");
  if (link.competition_id !== match.competition_id) throw new Error("Competition link mismatch");
  const game = await fetchSourceGame(link.external_id);
  if (game.id !== Number(link.external_id) || game.competitionId !== COMPETITION_EXTERNAL_ID) throw new Error("Fixture identity mismatch");
  if (game.homeCompetitor.id !== Number(link.home_external_id) || game.awayCompetitor.id !== Number(link.away_external_id)) {
    throw new Error("Fixture team mismatch");
  }

  const teamByExternal = new Map<number, string>([
    [game.homeCompetitor.id, match.home_team_id],
    [game.awayCompetitor.id, match.away_team_id],
  ]);
  const { data: playerLinks, error: playerError } = await db.from("player_sync_links")
    .select("external_id,player_id,team_id")
    .eq("provider", PROVIDER)
    .in("team_id", [match.home_team_id, match.away_team_id]);
  if (playerError) throw new Error("Could not read player identities");
  const playerByAthlete = new Map((playerLinks ?? []).map((row) => [Number(row.external_id), row]));
  const players: PlayerByMember = new Map();
  for (const member of game.members) {
    if (member.id == null) continue;
    const identity = playerByAthlete.get(member.athleteId);
    const expectedTeam = teamByExternal.get(member.competitorId);
    if (identity && expectedTeam && identity.team_id === expectedTeam) {
      players.set(member.id, { playerId: identity.player_id, teamId: identity.team_id, name: member.name });
    }
  }

  const mappedState = mapSourceMatchState(game, match.period);
  const events = mapSourceEvents(game, teamByExternal, players);
  const penalties = shootoutScore(game, events, match.home_team_id, match.away_team_id);
  const confirmed = buildConfirmedLineup(game, match.home_team_id, match.away_team_id, players);
  const state = stateObject(link);
  const syncedEvents = linkedEvents(link);
  let lineupSaved = false;

  if (confirmed.confirmed && !match.lineups_published) {
    const { count, error: countError } = await db.from("match_lineups")
      .select("id", { count: "exact", head: true })
      .eq("match_id", match.id);
    if (countError) throw new Error("Could not check the current lineup");
    if (count === 0 && confirmed.unmatched.length === 0 && confirmed.rows.length >= 22) {
      const rows = confirmed.rows.map((row) => ({ ...row, match_id: match.id }));
      const { error } = await db.from("match_lineups").insert(rows);
      if (error) throw new Error("Could not save the confirmed lineup");
      await updateMatch(db, match, {
        lineups_published: true,
        home_formation: confirmed.homeFormation,
        away_formation: confirmed.awayFormation,
      });
      lineupSaved = true;
    }
  }

  if (state["final"] === true) {
    // Already imported in full: only fill in a late lineup and refresh ratings, never touch score, clock or events.
    const ratings = await syncRatings(db, match, game, players, writtenRatings(state));
    await finishLink(db, link, now, {
      state: { ...state, ratings, lineup_unmatched: confirmed.unmatched, lineup_skipped_bench: confirmed.skippedBench },
      synced: true,
    });
    return { updated: lineupSaved, events: 0, lineup: lineupSaved };
  }

  const matchWasFinal = ["ft", "aet", "pen"].includes(match.status);
  const mayAdvance = !matchWasFinal || mappedState.finished;
  if (mayAdvance && !mappedState.finished && ["scheduled", "postponed", "interrupted"].includes(match.status) && ["live", "ht"].includes(mappedState.status)) {
    await updateMatch(db, match, {
      status: mappedState.status,
      period: mappedState.period,
      timer_elapsed_seconds: mappedState.timerSeconds,
      timer_running: mappedState.timerRunning,
      timer_started_at: mappedState.timerRunning ? now.toISOString() : null,
      live_minute: mappedState.liveMinute,
    });
  }

  const { data: existingRows, error: existingError } = await db.from("match_events")
    .select("id,type,minute,extra,team_id,player_id,sub_out_player_id")
    .eq("match_id", match.id);
  if (existingError) throw new Error("Could not read existing match events");
  const existingByFingerprint = new Map<string, string[]>();
  for (const row of existingRows ?? []) {
    const fingerprint = eventFingerprint(row);
    existingByFingerprint.set(fingerprint, [...existingByFingerprint.get(fingerprint) ?? [], row.id]);
  }
  const linkedEventIds = new Set(Object.values(syncedEvents));

  let inserted = 0;
  const unmatchedEventPlayers = new Set<string>();
  for (const event of events) {
    event.unmatched.forEach((name) => unmatchedEventPlayers.add(name));
    if (syncedEvents[event.key]) continue;
    const fingerprint = eventFingerprint(event);
    const existingId = existingByFingerprint.get(fingerprint)?.find((id) => !linkedEventIds.has(id));
    if (existingId) {
      syncedEvents[event.key] = existingId;
      linkedEventIds.add(existingId);
      continue;
    }
    if (["goal", "penalty_goal", "own_goal"].includes(event.type)) {
      const score = scoreThroughEvent(events, event.order, match.home_team_id, match.away_team_id);
      await updateMatch(db, match, { home_score: score.home, away_score: score.away });
    }
    const { key: _key, order: _order, unmatched: _unmatched, ...row } = event;
    const { data, error } = await db.from("match_events")
      .insert({ ...row, match_id: match.id })
      .select("id")
      .single();
    if (error) throw new Error("Could not save a match event");
    syncedEvents[event.key] = data.id;
    linkedEventIds.add(data.id);
    existingByFingerprint.set(fingerprint, [...existingByFingerprint.get(fingerprint) ?? [], data.id]);
    inserted += 1;
  }

  if (!["scheduled", "postponed", "cancelled"].includes(mappedState.status)) {
    const sourceStats = await fetchSourceStats(link.external_id);
    const stats = mapSourceStats(sourceStats, game.homeCompetitor.id, game.awayCompetitor.id);
    if (stats.length) {
      const { error } = await db.rpc("sync_source_match_stats", {
        _match: match.id,
        _stats: stats as unknown as Json,
      });
      if (error) throw new Error("Could not save match statistics");
    }
  }

  if (mayAdvance) {
    const homeScore = sourceScore(game.homeCompetitor.score);
    const awayScore = sourceScore(game.awayCompetitor.score);
    const patch: Record<string, unknown> = {
      status: mappedState.status,
      period: mappedState.period,
      timer_elapsed_seconds: mappedState.timerSeconds,
      timer_running: mappedState.timerRunning,
      timer_started_at: mappedState.timerRunning ? now.toISOString() : null,
      live_minute: mappedState.liveMinute,
    };
    if (mappedState.status !== "scheduled") {
      if (homeScore != null) patch["home_score"] = homeScore;
      if (awayScore != null) patch["away_score"] = awayScore;
      patch["home_pen"] = mappedState.shootout || mappedState.status === "pen" ? penalties.home : null;
      patch["away_pen"] = mappedState.shootout || mappedState.status === "pen" ? penalties.away : null;
    }
    if (mappedState.finished && !match.completed_at) patch["completed_at"] = now.toISOString();
    if (mappedState.status === "scheduled" && game.startTime) {
      const kickoff = new Date(game.startTime);
      if (!Number.isNaN(kickoff.getTime())) patch["kickoff_at"] = kickoff.toISOString();
    }
    await updateMatch(db, match, patch);
  }

  const ratings = await syncRatings(db, match, game, players, writtenRatings(state));

  const nextState: Record<string, unknown> = {
    ...state,
    events: syncedEvents,
    final: mappedState.finished,
    previous_status: mappedState.status,
    lineup_unmatched: confirmed.unmatched,
    lineup_skipped_bench: confirmed.skippedBench,
    ratings,
    event_unmatched: [...unmatchedEventPlayers],
  };
  await finishLink(db, link, now, { state: nextState, synced: true });
  return {
    updated: inserted > 0 || lineupSaved || mappedState.finished || mappedState.status !== (state["previous_status"] as string | undefined),
    events: inserted,
    lineup: lineupSaved,
  };
}

export async function runSaudiSuperCupSync(
  db: Db,
  options: { now?: Date; force?: boolean } = {},
): Promise<SaudiSyncSummary> {
  const now = options.now ?? new Date();
  const force = options.force ?? false;
  const summary: SaudiSyncSummary = { checked: 0, updated: 0, events: 0, lineups: 0, skipped: 0, errors: 0 };
  const { data: links, error } = await db.from("match_sync_links")
    .select("*")
    .eq("provider", PROVIDER)
    .eq("enabled", true)
    .order("match_id");
  if (error) throw new Error("Could not read automatic match links");
  if (!links?.length) return summary;
  const { data: matches, error: matchError } = await db.from("matches")
    .select("id,competition_id,home_team_id,away_team_id,status,home_score,away_score,home_pen,away_pen,live_minute,kickoff_at,timer_elapsed_seconds,timer_running,timer_started_at,period,completed_at,lineups_published,home_formation,away_formation")
    .in("id", links.map((link) => link.match_id));
  if (matchError) throw new Error("Could not read linked matches");
  const matchById = new Map((matches ?? []).map((match) => [match.id, match]));

  for (const link of links) {
    const match = matchById.get(link.match_id);
    if (!match || !isDue(link, match, now, force)) {
      summary.skipped += 1;
      continue;
    }
    const claimed = await claimLink(db, link, now);
    if (!claimed) {
      summary.skipped += 1;
      continue;
    }
    summary.checked += 1;
    try {
      const result = await syncOne(db, link, match, now);
      if (result.updated) summary.updated += 1;
      summary.events += result.events;
      if (result.lineup) summary.lineups += 1;
    } catch (error) {
      summary.errors += 1;
      const message = error instanceof Error ? error.message : "Automatic match sync failed";
      await finishLink(db, link, now, { error: message.slice(0, 500) });
      console.error(`[saudi-sync] ${link.external_id}: ${message}`);
    }
  }
  return summary;
}
