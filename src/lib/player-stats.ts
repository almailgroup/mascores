import type { Match, Team } from "@/lib/db";
import { seasonIdentity } from "@/lib/season-stats";

export type PlayerMatchLite = Pick<
  Match,
  "id" | "season" | "status" | "kickoff_at" | "home_team_id" | "away_team_id" | "home_score" | "away_score"
> & {
  home?: Pick<Team, "id" | "name" | "logo_url"> | null;
  away?: Pick<Team, "id" | "name" | "logo_url"> | null;
};

export type PlayerEventLite = {
  match_id: string;
  type: string;
  minute: number | null;
  player_id: string | null;
  assist_player_id: string | null;
  sub_out_player_id: string | null;
};

export type PlayerLineupLite = {
  match_id: string;
  team_id: string | null;
  is_starting: boolean;
};

const PLAYED_STATUSES = new Set(["ft", "aet", "pen", "live", "ht", "awarded"]);
const FINISHED_STATUSES = new Set(["ft", "aet", "pen", "awarded"]);

export function isGoalkeeperPosition(position: string | null | undefined): boolean {
  return /goal|gk|keeper|حارس/i.test(position ?? "");
}

export function playerMatchSeasons(matches: Pick<Match, "season">[]): string[] {
  return [...new Set(matches.map((m) => seasonIdentity(m.season)).filter(Boolean))].sort((a, b) => b.localeCompare(a));
}

export type PlayerSeasonStats = {
  appearances: number;
  starts: number;
  goals: number;
  assists: number;
  minutes: number;
  cleanSheets: number;
  averageRating: number | null;
  ratedCount: number;
};

export function computePlayerStats(params: {
  playerId: string;
  matches: PlayerMatchLite[];
  lineups: Record<string, PlayerLineupLite>;
  events: PlayerEventLite[];
  ratings: Record<string, number>;
  seasonFilter: string;
  fallbackTeamId?: string | null;
}): PlayerSeasonStats {
  const { playerId, matches, lineups, events, ratings, seasonFilter, fallbackTeamId } = params;
  const targetSeason = seasonFilter && seasonFilter !== "all" ? seasonIdentity(seasonFilter) : "";
  const scoped = matches.filter((m) => {
    if (!PLAYED_STATUSES.has(m.status)) return false;
    if (targetSeason && seasonIdentity(m.season) !== targetSeason) return false;
    return true;
  });

  let appearances = 0;
  let starts = 0;
  let goals = 0;
  let assists = 0;
  let minutes = 0;
  let cleanSheets = 0;
  let ratingSum = 0;
  let ratedCount = 0;

  for (const m of scoped) {
    const lu = lineups[m.id];
    const mEvents = events.filter((e) => e.match_id === m.id);
    const subOn = mEvents.find((e) => /sub/i.test(e.type) && e.player_id === playerId);
    const subOff = mEvents.find((e) => /sub/i.test(e.type) && e.sub_out_player_id === playerId);
    const rating = ratings[m.id];
    const started = Boolean(lu?.is_starting);
    const played = started || Boolean(subOn) || rating != null;
    if (!played) continue;

    appearances += 1;
    if (started) starts += 1;

    if (started) {
      const offMin = subOff?.minute != null ? Math.max(1, Math.min(120, subOff.minute)) : 90;
      minutes += offMin;
    } else if (subOn?.minute != null) {
      minutes += Math.max(1, 90 - Math.min(89, Math.max(0, subOn.minute)));
    } else {
      minutes += 20;
    }

    for (const e of mEvents) {
      if (e.player_id === playerId && (e.type === "goal" || e.type === "penalty_goal")) goals += 1;
      if (e.assist_player_id === playerId) assists += 1;
    }

    if (rating != null) {
      ratingSum += rating;
      ratedCount += 1;
    }

    if (FINISHED_STATUSES.has(m.status) && m.home_score != null && m.away_score != null) {
      const sideTeamId = lu?.team_id ?? fallbackTeamId ?? null;
      if (sideTeamId && sideTeamId === m.home_team_id && m.away_score === 0) cleanSheets += 1;
      else if (sideTeamId && sideTeamId === m.away_team_id && m.home_score === 0) cleanSheets += 1;
    }
  }

  return {
    appearances,
    starts,
    goals,
    assists,
    minutes,
    cleanSheets,
    averageRating: ratedCount > 0 ? ratingSum / ratedCount : null,
    ratedCount,
  };
}

export type FormEntry = {
  match: PlayerMatchLite;
  opponent: Pick<Team, "id" | "name" | "logo_url"> | null;
  rating: number | null;
  goals: number;
  assists: number;
  started: boolean;
  outcome: "W" | "D" | "L" | null;
};

/** Recent match form strip (most recent first, capped to `limit`). */
export function playerRecentForm(params: {
  playerId: string;
  matches: PlayerMatchLite[];
  lineups: Record<string, PlayerLineupLite>;
  events: PlayerEventLite[];
  ratings: Record<string, number>;
  fallbackTeamId?: string | null;
  limit?: number;
}): FormEntry[] {
  const { playerId, matches, lineups, events, ratings, fallbackTeamId, limit = 6 } = params;
  const out: FormEntry[] = [];
  for (const m of matches) {
    if (!PLAYED_STATUSES.has(m.status)) continue;
    const lu = lineups[m.id];
    const mEvents = events.filter((e) => e.match_id === m.id);
    const subOn = mEvents.some((e) => /sub/i.test(e.type) && e.player_id === playerId);
    const rating = ratings[m.id] ?? null;
    const started = Boolean(lu?.is_starting);
    if (!started && !subOn && rating == null) continue;

    const sideTeamId = lu?.team_id ?? fallbackTeamId ?? null;
    const isHome = sideTeamId != null && sideTeamId === m.home_team_id;
    const isAway = sideTeamId != null && sideTeamId === m.away_team_id;
    const opponent = isHome ? (m.away ?? null) : isAway ? (m.home ?? null) : (m.away ?? m.home ?? null);

    let outcome: "W" | "D" | "L" | null = null;
    if (FINISHED_STATUSES.has(m.status) && m.home_score != null && m.away_score != null && (isHome || isAway)) {
      const mine = isHome ? m.home_score : m.away_score;
      const theirs = isHome ? m.away_score : m.home_score;
      outcome = mine > theirs ? "W" : mine < theirs ? "L" : "D";
    }

    out.push({
      match: m,
      opponent,
      rating,
      goals: mEvents.filter((e) => e.player_id === playerId && (e.type === "goal" || e.type === "penalty_goal")).length,
      assists: mEvents.filter((e) => e.assist_player_id === playerId).length,
      started,
      outcome,
    });
    if (out.length >= limit) break;
  }
  return out;
}