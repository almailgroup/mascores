import { supabase } from "@/lib/db";
import { roundsPlayed } from "@/lib/stats-eligibility";

/** One player's aggregated numbers inside a single competition and season. */
export type PlayerStat = {
  player_id: string;
  name: string;
  photo_url: string | null;
  is_temporary: boolean;
  team_id: string | null;
  team_name: string | null;
  team_logo: string | null;
  appearances: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
  avg_rating: number | null;
};

/** One team's aggregated numbers inside a single competition and season. */
export type TeamStat = {
  team_id: string;
  name: string;
  logo_url: string | null;
  played: number;
  goals_for: number;
  goals_against: number;
  goals_per_match: number;
  avg_rating: number | null;
  avg_possession: number | null;
  avg_shots: number | null;
  yellow: number;
  red: number;
  clean_sheets: number;
};

export type CompetitionStats = { players: PlayerStat[]; teams: TeamStat[]; matches: number; rounds_played: number };

const FINISHED = new Set(["ft", "aet", "pen", "awarded"]);
const GOAL_TYPES = new Set(["goal", "penalty_goal", "penalty"]);

function num(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(String(value).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Everything the Stats tab shows, computed from matches, events, ratings and match statistics. */
export async function fetchCompetitionStats(competitionId: string, season: string | null): Promise<CompetitionStats> {
  let matchQuery = supabase
    .from("matches")
    .select("id,status,round,round_number,home_team_id,away_team_id,home_score,away_score")
    .eq("competition_id", competitionId);
  if (season) matchQuery = matchQuery.eq("season", season);
  const rawMatches: { id: string; status: string; round: string | null; round_number: number | null; home_team_id: string | null; away_team_id: string | null; home_score: number | null; away_score: number | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await matchQuery.order("id").range(from, from + 999);
    if (error) throw error;
    rawMatches.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const matches = rawMatches.filter((m) => FINISHED.has(m.status));
  const ids = matches.map((m) => m.id);
  if (ids.length === 0) return { players: [], teams: [], matches: 0, rounds_played: 0 };

  // The API caps each response at 1000 rows, so page through every table to avoid silently truncated totals.
  const all = async <T,>(table: string, cols: string): Promise<{ data: T[] }> => {
    const out: T[] = [];
    for (let from = 0; ; from += 1000) {
      const { data } = await (supabase.from(table as never) as any).select(cols).in("match_id", ids).order("id").range(from, from + 999);
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < 1000) break;
    }
    return { data: out };
  };
  const [events, ratings, lineups, stats] = await Promise.all([
    all<{ match_id: string; type: string; team_id: string | null; player_id: string | null; assist_player_id: string | null; sub_out_player_id: string | null }>("match_events", "match_id,type,team_id,player_id,assist_player_id,sub_out_player_id"),
    all<{ match_id: string; player_id: string; rating: number }>("player_ratings", "match_id,player_id,rating"),
    all<{ match_id: string; team_id: string; player_id: string; is_starting: boolean }>("match_lineups", "match_id,team_id,player_id,is_starting"),
    all<{ match_id: string; label: string; home_value: string | null; away_value: string | null }>("match_stats", "match_id,label,home_value,away_value"),
  ]);

  const playerIds = new Set<string>();
  for (const row of lineups.data ?? []) playerIds.add(row.player_id);
  for (const row of events.data ?? []) {
    if (row.player_id) playerIds.add(row.player_id);
    if (row.assist_player_id) playerIds.add(row.assist_player_id);
  }
  for (const row of ratings.data ?? []) playerIds.add(row.player_id);

  const teamIds = new Set<string>();
  for (const m of matches) {
    if (m.home_team_id) teamIds.add(m.home_team_id);
    if (m.away_team_id) teamIds.add(m.away_team_id);
  }

  const [playersRes, teamsRes, callUpsRes] = await Promise.all([
    playerIds.size
      ? supabase.from("players").select("id,name,photo_url,team_id,is_temporary").in("id", [...playerIds])
      : Promise.resolve({ data: [] as { id: string; name: string; photo_url: string | null; team_id: string | null; is_temporary: boolean }[] }),
    teamIds.size
      ? supabase.from("teams").select("id,name,logo_url").in("id", [...teamIds])
      : Promise.resolve({ data: [] as { id: string; name: string; logo_url: string | null }[] }),
    teamIds.size && playerIds.size
      ? supabase.from("national_team_players").select("team_id,player_id,photo_url").in("team_id", [...teamIds]).in("player_id", [...playerIds])
      : Promise.resolve({ data: [] as { team_id: string; player_id: string; photo_url: string | null }[] }),
  ]);
  const teamById = new Map((teamsRes.data ?? []).map((t) => [t.id, t]));
  const nationalPhotoByPlayerTeam = new Map(
    (callUpsRes.data ?? []).map((callUp) => [`${callUp.team_id}:${callUp.player_id}`, callUp.photo_url]),
  );

  // Which team each player represented in this competition (from lineups, falling back to his club).
  const playerTeam = new Map<string, string>();
  for (const row of lineups.data ?? []) if (row.team_id) playerTeam.set(row.player_id, row.team_id);
  for (const row of events.data ?? []) if (row.player_id && row.team_id && !playerTeam.has(row.player_id)) playerTeam.set(row.player_id, row.team_id);

  const appearances = new Map<string, Set<string>>();
  // Only starters and substitutes who actually came on count as a match played; unused bench rows do not.
  const played = (playerId: string | null | undefined, matchId: string) => {
    if (!playerId) return;
    if (!appearances.has(playerId)) appearances.set(playerId, new Set());
    appearances.get(playerId)!.add(matchId);
  };
  for (const row of lineups.data ?? []) if (row.is_starting) played(row.player_id, row.match_id);
  for (const e of events.data ?? []) if (/sub/.test(e.type)) { played(e.player_id, e.match_id); played(e.sub_out_player_id, e.match_id); }

  // A rated player played that match, even when its lineup was never entered.
  for (const r of ratings.data ?? []) played(r.player_id, r.match_id);

  const goals = new Map<string, number>();
  const assists = new Map<string, number>();
  const yellow = new Map<string, number>();
  const red = new Map<string, number>();
  const teamYellow = new Map<string, number>();
  const teamRed = new Map<string, number>();
  const bump = (map: Map<string, number>, key: string | null | undefined) => { if (key) map.set(key, (map.get(key) ?? 0) + 1); };
  for (const e of events.data ?? []) {
    if (GOAL_TYPES.has(e.type)) { bump(goals, e.player_id); bump(assists, e.assist_player_id); }
    if (e.type === "assist") bump(assists, e.player_id);
    if (e.type === "yellow" || e.type === "second_yellow") { bump(yellow, e.player_id); bump(teamYellow, e.team_id); }
    if (e.type === "red" || e.type === "second_yellow") { bump(red, e.player_id); bump(teamRed, e.team_id); }
  }

  const ratingsByPlayer = new Map<string, number[]>();
  const ratingsByTeam = new Map<string, number[]>();
  for (const r of ratings.data ?? []) {
    const value = Number(r.rating);
    if (!Number.isFinite(value)) continue;
    if (!ratingsByPlayer.has(r.player_id)) ratingsByPlayer.set(r.player_id, []);
    ratingsByPlayer.get(r.player_id)!.push(value);
    const team = playerTeam.get(r.player_id);
    if (team) {
      if (!ratingsByTeam.has(team)) ratingsByTeam.set(team, []);
      ratingsByTeam.get(team)!.push(value);
    }
  }

  const possession = new Map<string, number[]>();
  const shots = new Map<string, number[]>();
  for (const s of stats.data ?? []) {
    const match = matches.find((m) => m.id === s.match_id);
    if (!match) continue;
    const label = s.label.toLowerCase();
    const target = label.includes("possession") ? possession : label.includes("shot") && !label.includes("target") ? shots : null;
    if (!target) continue;
    const home = num(s.home_value);
    const away = num(s.away_value);
    if (match.home_team_id && home != null) target.set(match.home_team_id, [...(target.get(match.home_team_id) ?? []), home]);
    if (match.away_team_id && away != null) target.set(match.away_team_id, [...(target.get(match.away_team_id) ?? []), away]);
  }

  const players: PlayerStat[] = (playersRes.data ?? []).map((p) => {
    const teamId = playerTeam.get(p.id) ?? p.team_id ?? null;
    const team = teamId ? teamById.get(teamId) : undefined;
    const nationalPhoto = teamId ? nationalPhotoByPlayerTeam.get(`${teamId}:${p.id}`) : null;
    return {
      player_id: p.id,
      name: p.name,
      photo_url: nationalPhoto ?? p.photo_url,
      is_temporary: Boolean(p.is_temporary),
      team_id: teamId,
      team_name: team?.name ?? null,
      team_logo: team?.logo_url ?? null,
      appearances: appearances.get(p.id)?.size ?? 0,
      goals: goals.get(p.id) ?? 0,
      assists: assists.get(p.id) ?? 0,
      yellow: yellow.get(p.id) ?? 0,
      red: red.get(p.id) ?? 0,
      avg_rating: mean(ratingsByPlayer.get(p.id) ?? []),
    };
  }).filter((p) => p.appearances > 0 || p.goals > 0 || p.assists > 0 || p.avg_rating != null);

  const teams: TeamStat[] = [...teamIds].map((id) => {
    const own = matches.filter((m) => m.home_team_id === id || m.away_team_id === id);
    let gf = 0, ga = 0, cleanSheets = 0;
    for (const m of own) {
      const home = m.home_team_id === id;
      const scored = (home ? m.home_score : m.away_score) ?? 0;
      const conceded = (home ? m.away_score : m.home_score) ?? 0;
      gf += scored; ga += conceded;
      if (conceded === 0) cleanSheets += 1;
    }
    const team = teamById.get(id);
    return {
      team_id: id,
      name: team?.name ?? "—",
      logo_url: team?.logo_url ?? null,
      played: own.length,
      goals_for: gf,
      goals_against: ga,
      goals_per_match: own.length ? gf / own.length : 0,
      avg_rating: mean(ratingsByTeam.get(id) ?? []),
      avg_possession: mean(possession.get(id) ?? []),
      avg_shots: mean(shots.get(id) ?? []),
      yellow: teamYellow.get(id) ?? 0,
      red: teamRed.get(id) ?? 0,
      clean_sheets: cleanSheets,
    };
  }).filter((t) => t.played > 0);

  return { players, teams, matches: matches.length, rounds_played: roundsPlayed(matches) };
}
