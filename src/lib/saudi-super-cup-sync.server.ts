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
  formatSourceName,
  isNamelessAthlete,
  pickExistingPlayer,
  pickSourceGame,
  plannedKickoffChanges,
  unlinkedLineupMembers,
  type PlayerByMember,
  type SourceGame,
} from "./saudi-super-cup-sync";

const PROVIDER = "365scores";
/** Source competitions this engine follows: Saudi Super Cup, AFC Champions League Two, LaLiga and the UEFA Nations League. */
const SOURCE_COMPETITIONS = new Set([6164, 568, 11, 7016]);
const AFC_SOURCE_COMPETITION = 568;
const LALIGA_SOURCE_COMPETITION = 11;
const NATIONS_SOURCE_COMPETITION = 7016;
/** Competitions whose unstarted kick-offs follow the source. */
const FOLLOWED_SCHEDULES = [{ slug: "laliga", source: LALIGA_SOURCE_COMPETITION }, { slug: "uefa-nations-league", source: NATIONS_SOURCE_COMPETITION }];
const AFC_SLUG = "afc-champions-league-two";
const GAMES_API = "https://webws.365scores.com/web/games/?appTypeId=5&langId=1&timezoneName=UTC&competitions=";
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

type AthleteLink = { external_id: string; player_id: string; team_id: string };

/**
 * AFC Champions League Two and LaLiga only: a lineup member the app does not know yet is tied to the squad
 * player he already is, or, for clubs outside Kuwait, added as a temporary player with no public profile.
 * Kuwaiti clubs never get new players this way. In LaLiga a player the app knows at another club (he moved
 * during the season) plays under his own profile, so his earlier matches stay his. Nations League: the same,
 * but a call-up never changes a player's club, so squads are read from and written to the national call-up list.
 */
async function linkUnknownMembers(
  db: Db,
  game: SourceGame,
  teamByExternal: Map<number, string>,
  playerByAthlete: Map<number, AthleteLink>,
  knownElsewhere: boolean,
  national = false,
): Promise<void> {
  let unknown = unlinkedLineupMembers(game, new Set(playerByAthlete.keys()));
  if (!unknown.length) return;
  if (knownElsewhere) {
    const { data: elsewhere, error } = await db.from("player_sync_links")
      .select("external_id,player_id")
      .eq("provider", PROVIDER)
      .in("external_id", unknown.map((member) => String(member.athleteId)));
    if (error) throw new Error("Could not read player identities");
    const known = new Map((elsewhere ?? []).map((row) => [row.external_id, row.player_id]));
    unknown = unknown.filter((member) => {
      const playerId = known.get(String(member.athleteId));
      const teamId = teamByExternal.get(member.competitorId);
      if (!playerId || !teamId) return true;
      // For this match only: the stored link keeps pointing at his current club.
      playerByAthlete.set(member.athleteId, { external_id: String(member.athleteId), player_id: playerId, team_id: teamId });
      return false;
    });
    if (!unknown.length) return;
  }
  const teamIds = [...teamByExternal.values()];
  const [{ data: teams, error: teamError }, { data: clubSquad, error: squadError }] = await Promise.all([
    db.from("teams").select("id,country,country_code").in("id", teamIds),
    db.from("players").select("id,team_id,name,shirt_number").in("team_id", teamIds).limit(400),
  ]);
  if (teamError || squadError) throw new Error("Could not read squads for new lineup players");
  let squad: { id: string; team_id: string | null; name: string; shirt_number: number | null }[] = clubSquad ?? [];
  if (national) {
    const { data: callUps, error: callUpError } = await db.from("national_team_players")
      .select("team_id,shirt_number,players!inner(id,name)")
      .in("team_id", teamIds)
      .limit(400);
    if (callUpError) throw new Error("Could not read national call-ups");
    squad = (callUps ?? []).map((row) => {
      const player = row.players as unknown as { id: string; name: string };
      return { id: player.id, team_id: row.team_id, name: player.name, shirt_number: row.shirt_number };
    });
  }
  const kuwaiti = new Set((teams ?? []).filter((team) => team.country_code?.toUpperCase() === "KW" || team.country?.toLowerCase() === "kuwait").map((team) => team.id));
  const taken = new Set([...playerByAthlete.values()].map((row) => row.player_id));
  for (const member of unknown) {
    const teamId = teamByExternal.get(member.competitorId);
    if (!teamId) continue;
    // A player the source lists by name and shirt only has no number to link: he is found in the squad again
    // on every pass (even when his profile is linked through another entry), so no link is stored for him.
    const nameless = isNamelessAthlete(member.athleteId);
    const free = squad.filter((player) => player.team_id === teamId && (nameless || !taken.has(player.id)));
    let playerId = pickExistingPlayer(member, free);
    if (!playerId) {
      if (kuwaiti.has(teamId)) continue;
      const { data, error } = await db.from("players")
        .insert({ name: formatSourceName(member.name), team_id: national ? null : teamId, shirt_number: national ? null : member.jerseyNumber, is_temporary: true })
        .select("id")
        .single();
      if (error) throw new Error("Could not add a temporary lineup player");
      playerId = data.id;
      if (national) await db.from("national_team_players").insert({ team_id: teamId, player_id: playerId, shirt_number: member.jerseyNumber });
    }
    const row: AthleteLink = { external_id: String(member.athleteId), player_id: playerId, team_id: teamId };
    if (nameless) {
      squad.push({ id: playerId, team_id: teamId, name: formatSourceName(member.name), shirt_number: member.jerseyNumber });
      playerByAthlete.set(member.athleteId, row);
      continue;
    }
    const { error } = await db.from("player_sync_links").insert({ provider: PROVIDER, ...row });
    if (error) continue;
    taken.add(playerId);
    playerByAthlete.set(member.athleteId, row);
  }
}

/** Connects AFC Champions League Two fixtures added in the app to their source game shortly before kickoff. */
async function linkNewAfcFixtures(db: Db, now: Date, force: boolean): Promise<void> {
  const { data: competition } = await db.from("competitions").select("id").eq("slug", AFC_SLUG).maybeSingle();
  if (!competition) return;
  const from = new Date(now.getTime() - 6 * 3_600_000).toISOString();
  const to = new Date(now.getTime() + (force ? 14 * 86_400_000 : 3 * 3_600_000)).toISOString();
  const { data: matches, error } = await db.from("matches")
    .select("id,home_team_id,away_team_id,kickoff_at")
    .eq("competition_id", competition.id)
    .eq("is_test", false)
    .in("status", ["scheduled", "live", "ht"])
    .gte("kickoff_at", from)
    .lte("kickoff_at", to)
    .limit(40);
  if (error) throw new Error("Could not read upcoming AFC fixtures");
  if (!matches?.length) return;
  const { data: links, error: linkError } = await db.from("match_sync_links")
    .select("match_id,home_external_id,away_external_id,matches!inner(home_team_id,away_team_id)")
    .eq("provider", PROVIDER)
    .eq("competition_id", competition.id)
    .limit(1000);
  if (linkError) throw new Error("Could not read AFC club links");
  const linked = new Set((links ?? []).map((row) => row.match_id));
  const clubByTeam = new Map<string, number>();
  for (const row of links ?? []) {
    const teams = row.matches as unknown as { home_team_id: string | null; away_team_id: string | null };
    if (teams.home_team_id) clubByTeam.set(teams.home_team_id, Number(row.home_external_id));
    if (teams.away_team_id) clubByTeam.set(teams.away_team_id, Number(row.away_external_id));
  }
  const day = (date: Date) => `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;
  for (const match of matches) {
    if (linked.has(match.id) || !match.kickoff_at) continue;
    const homeId = clubByTeam.get(match.home_team_id ?? "");
    const awayId = clubByTeam.get(match.away_team_id ?? "");
    if (homeId == null || awayId == null) continue;
    const kickoff = new Date(match.kickoff_at);
    const response = await fetch(`${GAMES_API}${AFC_SOURCE_COMPETITION}&startDate=${day(new Date(kickoff.getTime() - 86_400_000))}&endDate=${day(new Date(kickoff.getTime() + 86_400_000))}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) continue;
    const gameId = pickSourceGame(await response.json(), AFC_SOURCE_COMPETITION, homeId, awayId);
    if (gameId == null) continue;
    const { error: insertError } = await db.from("match_sync_links").insert({
      match_id: match.id, competition_id: competition.id, provider: PROVIDER,
      external_id: String(gameId), home_external_id: String(homeId), away_external_id: String(awayId),
    });
    if (insertError) console.error("[saudi-sync] Could not link an AFC fixture", insertError.message);
  }
}

/** Kick-off times move weeks ahead: follow the source for fixtures that have not started. */
async function refreshSchedule(db: Db, now: Date, slug: string, source: number): Promise<number> {
  const { data: competition } = await db.from("competitions").select("id").eq("slug", slug).maybeSingle();
  if (!competition) return 0;
  const day = (date: Date) => `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;
  const response = await fetch(`${GAMES_API}${source}&startDate=${day(now)}&endDate=${day(new Date(now.getTime() + 100 * 86_400_000))}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) return 0;
  const payload: unknown = await response.json();
  const { data: links, error } = await db.from("match_sync_links")
    .select("match_id,external_id,matches!inner(status,kickoff_at)")
    .eq("provider", PROVIDER)
    .eq("competition_id", competition.id)
    .eq("matches.status", "scheduled")
    .limit(1000);
  if (error) throw new Error("Could not read scheduled fixtures");
  const changes = plannedKickoffChanges(payload, source, (links ?? []).map((row) => {
    const match = row.matches as unknown as { status: string; kickoff_at: string | null };
    return { matchId: row.match_id, externalId: row.external_id, status: match.status, kickoffAt: match.kickoff_at };
  }));
  for (const change of changes) {
    const { error: updateError } = await db.from("matches").update({ kickoff_at: change.kickoffAt }).eq("id", change.matchId).eq("status", "scheduled");
    if (updateError) console.error("[saudi-sync] Could not move a kick-off", updateError.message);
  }
  return changes.length;
}

async function syncOne(db: Db, link: LinkRow, match: MatchRow, now: Date): Promise<{ updated: boolean; events: number; lineup: boolean }> {
  if (!match.home_team_id || !match.away_team_id) throw new Error("Match teams are incomplete");
  if (link.competition_id !== match.competition_id) throw new Error("Competition link mismatch");
  const game = await fetchSourceGame(link.external_id);
  if (game.id !== Number(link.external_id) || !SOURCE_COMPETITIONS.has(game.competitionId)) throw new Error("Fixture identity mismatch");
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
  // New identities are only needed to save a lineup; a published lineup is never a reason to add players.
  const national = game.competitionId === NATIONS_SOURCE_COMPETITION;
  const addsPlayers = national || game.competitionId === AFC_SOURCE_COMPETITION || game.competitionId === LALIGA_SOURCE_COMPETITION;
  if (addsPlayers && !match.lineups_published) {
    try {
      await linkUnknownMembers(db, game, teamByExternal, playerByAthlete, national || game.competitionId === LALIGA_SOURCE_COMPETITION, national);
    } catch (error) {
      console.error(`[saudi-sync] ${link.external_id}: ${error instanceof Error ? error.message : error}`);
    }
  }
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
    // Final statistics often settle after the whistle: take them once more, then leave them alone.
    let statsFinal = state["stats_final"] === true;
    if (!statsFinal) {
      const stats = mapSourceStats(await fetchSourceStats(link.external_id), game.homeCompetitor.id, game.awayCompetitor.id);
      if (stats.length) {
        const { error } = await db.rpc("sync_source_match_stats", { _match: match.id, _stats: stats as unknown as Json });
        if (error) throw new Error("Could not save match statistics");
        const completed = match.completed_at ? Date.parse(match.completed_at) : NaN;
        statsFinal = !Number.isFinite(completed) || now.getTime() - completed > 30 * 60_000;
      }
    }
    await finishLink(db, link, now, {
      state: { ...state, ratings, stats_final: statsFinal, lineup_unmatched: confirmed.unmatched, lineup_skipped_bench: confirmed.skippedBench },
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
  const fingerprintById = new Map<string, string>();
  for (const row of existingRows ?? []) {
    const fingerprint = eventFingerprint(row);
    existingByFingerprint.set(fingerprint, [...existingByFingerprint.get(fingerprint) ?? [], row.id]);
    fingerprintById.set(row.id, fingerprint);
  }
  // Claim rows during this pass, not from every historical key: order-based keys from older
  // syncs may still point at the same row after the source inserts an earlier event.
  const claimedEventIds = new Set<string>();

  let inserted = 0;
  const unmatchedEventPlayers = new Set<string>();
  for (const event of events) {
    event.unmatched.forEach((name) => unmatchedEventPlayers.add(name));
    const linkedId = syncedEvents[event.key];
    if (linkedId) {
      claimedEventIds.add(linkedId);
      continue;
    }
    const fingerprint = eventFingerprint(event);
    const legacyId = syncedEvents[String(event.order)];
    if (legacyId && fingerprintById.get(legacyId) === fingerprint) {
      syncedEvents[event.key] = legacyId;
      claimedEventIds.add(legacyId);
      continue;
    }
    const existingId = existingByFingerprint.get(fingerprint)?.find((id) => !claimedEventIds.has(id));
    if (existingId) {
      syncedEvents[event.key] = existingId;
      claimedEventIds.add(existingId);
      continue;
    }
    // A missing row under the old order key is an administrator's deletion. Carry that
    // decision to the stable key, but only after looking for another copy of the same event.
    if (legacyId && !fingerprintById.has(legacyId)) {
      syncedEvents[event.key] = legacyId;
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
    claimedEventIds.add(data.id);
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
  options: { now?: Date; force?: boolean; matchId?: string } = {},
): Promise<SaudiSyncSummary> {
  const now = options.now ?? new Date();
  const force = options.force ?? false;
  const summary: SaudiSyncSummary = { checked: 0, updated: 0, events: 0, lineups: 0, skipped: 0, errors: 0 };
  try {
    await linkNewAfcFixtures(db, now, force);
  } catch (error) {
    console.error("[saudi-sync] AFC fixture linking failed", error instanceof Error ? error.message : error);
  }
  if (force || now.getUTCMinutes() % 30 === 0) {
    for (const followed of FOLLOWED_SCHEDULES) {
      try {
        await refreshSchedule(db, now, followed.slug, followed.source);
      } catch (error) {
        console.error(`[saudi-sync] ${followed.slug} schedule refresh failed`, error instanceof Error ? error.message : error);
      }
    }
  }
  // One named match can be refreshed on request even after its link has settled.
  const linkQuery = db.from("match_sync_links").select("*").eq("provider", PROVIDER);
  const { data: links, error } = await (options.matchId ? linkQuery.eq("match_id", options.matchId) : linkQuery.eq("enabled", true).order("match_id").limit(1000));
  if (error) throw new Error("Could not read automatic match links");
  if (!links?.length) return summary;
  const matchById = new Map<string, MatchRow>();
  // A full league season is hundreds of links: read their matches in batches the request line can carry.
  for (let index = 0; index < links.length; index += 100) {
    const { data: matches, error: matchError } = await db.from("matches")
      .select("id,competition_id,home_team_id,away_team_id,status,home_score,away_score,home_pen,away_pen,live_minute,kickoff_at,timer_elapsed_seconds,timer_running,timer_started_at,period,completed_at,lineups_published,home_formation,away_formation")
      .in("id", links.slice(index, index + 100).map((link) => link.match_id));
    if (matchError) throw new Error("Could not read linked matches");
    for (const match of matches ?? []) matchById.set(match.id, match);
  }

  for (const link of links) {
    const match = matchById.get(link.match_id);
    if (!match || !isDue(link, match, now, force)) {
      summary.skipped += 1;
      // A finished match past its ratings window is settled: stop reading its link every minute.
      const settled = stateObject(link)["stats_final"] === true
        || (match?.completed_at != null && now.getTime() - Date.parse(match.completed_at) > 86_400_000);
      if (match && !force && stateObject(link)["final"] === true && settled) {
        await db.from("match_sync_links").update({ enabled: false }).eq("match_id", link.match_id);
      }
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
