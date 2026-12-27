import { z } from "zod";
import { formationSlots } from "./possible-lineup";

const memberSchema = z.object({
  competitorId: z.number(),
  id: z.number().nullish(),
  athleteId: z.number(),
  name: z.string(),
  shortName: z.string().nullish(),
  jerseyNumber: z.number().nullish(),
});
/**
 * The source sometimes lists a lineup player by name and shirt only, with no player profile. He keeps a
 * negative number of his own for that game, so the lineup can still resolve him against the squad.
 */
export function isNamelessAthlete(athleteId: number): boolean {
  return athleteId < 0;
}
function namelessMember(item: unknown): unknown {
  if (!item || typeof item !== "object") return item;
  const member = item as { id?: unknown; athleteId?: unknown; name?: unknown };
  if (member.athleteId != null || typeof member.id !== "number" || typeof member.name !== "string" || !member.name.trim()) return item;
  return { ...member, athleteId: -member.id };
}
const lineupMemberSchema = z.object({
  id: z.number(),
  status: z.number(),
  statusText: z.string().optional(),
  ranking: z.number().nullish(),
  yardFormation: z.object({
    line: z.number().nullish(),
    fieldPosition: z.number().nullish(),
    fieldSide: z.number().nullish(),
  }).nullish(),
});
const lineupSchema = z.object({
  status: z.string().nullish(),
  formation: z.string().nullish(),
  isProbable: z.boolean().nullish(),
  members: z.array(lineupMemberSchema).default([]),
});
const competitorSchema = z.object({
  id: z.number(),
  name: z.string(),
  score: z.number(),
  penaltiesScore: z.number().nullish(),
  lineups: lineupSchema.nullish(),
});
const eventSchema = z.object({
  competitorId: z.number(),
  order: z.number(),
  num: z.number().nullish(),
  gameTime: z.number(),
  addedTime: z.number().nullish(),
  playerId: z.number().nullish(),
  extraPlayers: z.array(z.number()).nullish(),
  eventType: z.object({
    id: z.number(),
    name: z.string(),
    subTypeId: z.number().nullish(),
    subTypeName: z.string().nullish(),
  }),
});
export const sourceGameSchema = z.object({
  id: z.number(),
  competitionId: z.number(),
  startTime: z.string(),
  statusText: z.string(),
  statusGroup: z.number().nullish(),
  gameTime: z.number().nullish(),
  homeCompetitor: competitorSchema,
  awayCompetitor: competitorSchema,
  // Some competitions list staff or unidentified people among the members: they are left out, never a reason to fail.
  members: z.preprocess(
    (value) => (Array.isArray(value) ? value.map(namelessMember).filter((item) => memberSchema.safeParse(item).success) : []),
    z.array(memberSchema),
  ),
  events: z.array(eventSchema).default([]),
});

const sourceStatisticSchema = z.object({
  id: z.number(),
  competitorId: z.number(),
  value: z.union([z.string(), z.number()]),
});
const sourceStatsSchema = z.object({
  statistics: z.array(sourceStatisticSchema).default([]),
});

export type SourceGame = z.infer<typeof sourceGameSchema>;
export type SourceEvent = SourceGame["events"][number];
export type SourceStats = z.infer<typeof sourceStatsSchema>;
export type PlayerIdentity = { playerId: string; teamId: string; name: string };
export type PlayerByMember = Map<number, PlayerIdentity>;

export type SourceMatchState = {
  status: string;
  period: string;
  timerSeconds: number;
  liveMinute: number | null;
  timerRunning: boolean;
  finished: boolean;
  shootout: boolean;
};

export function parseSourceGame(value: unknown): SourceGame {
  return sourceGameSchema.parse(value);
}

export function parseSourceStats(value: unknown): SourceStats {
  return sourceStatsSchema.parse(value);
}

export type MappedStat = {
  label: string;
  home_value: string;
  away_value: string;
  sort_order: number;
};

const STATISTIC_LABELS = [
  [10, "Ball possession"],
  [3, "Total shots"],
  [4, "Shots on target"],
  [8, "Corner kicks"],
  [9, "Offsides"],
  [12, "Fouls"],
  [1, "Yellow cards"],
  [2, "Red cards"],
  [23, "Saves"],
  [21, "Passes"],
] as const;

/** Maps only complete home/away pairs into the app's existing statistic labels. */
export function mapSourceStats(source: SourceStats, homeExternalId: number, awayExternalId: number): MappedStat[] {
  const values = new Map<string, string>();
  for (const stat of source.statistics) values.set(`${stat.competitorId}:${stat.id}`, String(stat.value));
  const pair = (id: number) => {
    const home = values.get(`${homeExternalId}:${id}`);
    const away = values.get(`${awayExternalId}:${id}`);
    return home == null || away == null ? null : { home, away };
  };
  const rows: MappedStat[] = [];
  STATISTIC_LABELS.forEach(([id, label], sort_order) => {
    const values = pair(id);
    if (values) rows.push({ label, home_value: values.home, away_value: values.away, sort_order });
  });
  const completed = pair(19);
  const total = pair(21);
  if (completed && total) {
    const homeTotal = Number(total.home);
    const awayTotal = Number(total.away);
    const homeCompleted = Number(completed.home);
    const awayCompleted = Number(completed.away);
    if ([homeTotal, awayTotal, homeCompleted, awayCompleted].every(Number.isFinite) && homeTotal > 0 && awayTotal > 0) {
      rows.push({
        label: "Pass accuracy",
        home_value: `${Math.round((homeCompleted / homeTotal) * 100)}%`,
        away_value: `${Math.round((awayCompleted / awayTotal) * 100)}%`,
        sort_order: 10,
      });
    }
  }
  return rows;
}

export function mapSourceMatchState(game: SourceGame, currentPeriod?: string | null): SourceMatchState {
  const text = game.statusText.toLowerCase();
  const rawSeconds = Math.max(0, Math.round((game.gameTime ?? 0) * 60));
  const shootout = text.includes("shootout") || (text.includes("penalt") && !text.includes("after") && rawSeconds > 120 * 60);
  const extraTimeSelected = currentPeriod === "et1" || currentPeriod === "et2";
  let status = "live";
  if (text.includes("postpon")) status = "postponed";
  else if (text.includes("cancel")) status = "cancelled";
  else if (text.includes("interrupt") || text.includes("suspend")) status = "interrupted";
  else if (text.includes("schedul") || text.includes("not started")) status = "scheduled";
  else if (text.includes("after penalties")) status = "pen";
  else if ((text.includes("after extra") || text === "ended") && extraTimeSelected) status = "aet";
  else if (text === "ended" || text.includes("after extra")) status = "ft";
  else if (text.includes("waiting") && text.includes("extra") && extraTimeSelected) status = "etwait";
  else if (text.includes("half") && (text.includes("time") || text === "ht")) status = "ht";

  // Preserve manually selected extra-time periods; never derive them from minutes or feed text.
  let period = currentPeriod && ["1h", "2h", "et1", "et2"].includes(currentPeriod) ? currentPeriod : "1h";
  if (!extraTimeSelected && (text.includes("second half") || text.includes("2nd half") || status === "ft")) period = "2h";
  if (status === "scheduled") period = "1h";

  const timerSeconds = status === "ft" ? 90 * 60 : ["aet", "pen"].includes(status) ? 120 * 60 : rawSeconds;
  const timerRunning = status === "live" && !shootout;
  return {
    status,
    period,
    timerSeconds,
    liveMinute: status === "scheduled" ? null : Math.floor(timerSeconds / 60),
    timerRunning,
    finished: ["ft", "aet", "pen"].includes(status),
    shootout,
  };
}

function sourceMember(game: SourceGame, id: number | null | undefined) {
  return id == null ? undefined : game.members.find((member) => member.id === id);
}

function regularType(event: SourceEvent): string | null {
  const name = event.eventType.name.toLowerCase();
  const sub = event.eventType.subTypeName?.toLowerCase() ?? "";
  const shootout = event.gameTime > 120;
  if (name === "goal") {
    if (shootout && sub.includes("penalty")) return "shootout_goal";
    if (sub.includes("own")) return "own_goal";
    if (sub.includes("penalty")) return "penalty_goal";
    return "goal";
  }
  if (name === "penalty miss") return shootout ? "shootout_miss" : "penalty_miss";
  if (name === "goal disallowed") return "goal_disallowed";
  if (name === "yellow card") return sub.includes("second") ? "second_yellow" : "yellow";
  if (name === "red card") return sub.includes("second") ? "second_yellow" : "red";
  if (name === "substitution") return "substitution";
  return null;
}

export type MappedEvent = {
  key: string;
  order: number;
  team_id: string | null;
  player_id: string | null;
  assist_player_id: string | null;
  sub_out_player_id: string | null;
  type: string;
  minute: number | null;
  extra: number | null;
  description: string | null;
  unmatched: string[];
};

export function mapSourceEvents(
  game: SourceGame,
  teamByExternal: Map<number, string>,
  players: PlayerByMember,
): MappedEvent[] {
  return game.events.flatMap((event): MappedEvent[] => {
    const type = regularType(event);
    if (!type) return [];
    const primaryMember = sourceMember(game, event.playerId);
    const secondaryMember = sourceMember(game, event.extraPlayers?.[0]);
    const primary = event.playerId == null ? undefined : players.get(event.playerId);
    const secondaryId = event.extraPlayers?.[0];
    const secondary = secondaryId == null ? undefined : players.get(secondaryId);
    let teamId = teamByExternal.get(event.competitorId) ?? null;
    if (type === "own_goal" && primaryMember) {
      teamId = teamByExternal.get(primaryMember.competitorId) ?? teamId;
    }
    const unmatched: string[] = [];
    if (primaryMember && !primary) unmatched.push(primaryMember.name);
    if (secondaryMember && !secondary) unmatched.push(secondaryMember.name);
    const shootout = type === "shootout_goal" || type === "shootout_miss";
    return [{
      // The source renumbers order when it inserts an earlier event. Its num is stable
      // within each event type, but different types can reuse the same num.
      key: event.num == null ? `o:${event.eventType.id}:${event.order}` : `n:${event.eventType.id}:${event.num}`,
      order: event.order,
      team_id: teamId,
      player_id: primary?.playerId ?? null,
      assist_player_id: type === "substitution" || shootout ? null : secondary?.playerId ?? null,
      sub_out_player_id: type === "substitution" ? secondary?.playerId ?? null : null,
      type,
      minute: shootout ? null : Math.max(0, Math.floor(event.gameTime)),
      extra: shootout ? null : Math.max(0, Math.floor(event.addedTime ?? 0)),
      description: !primary && primaryMember ? primaryMember.name : null,
      unmatched,
    }];
  }).sort((a, b) => a.order - b.order);
}

export function eventFingerprint(event: {
  type: string;
  minute: number | null;
  extra: number | null;
  team_id: string | null;
  player_id: string | null;
  sub_out_player_id?: string | null;
}) {
  return [event.type, event.minute ?? "", event.extra ?? 0, event.team_id ?? "", event.player_id ?? "", event.sub_out_player_id ?? ""].join("|");
}

export function scoreThroughEvent(
  events: MappedEvent[],
  throughOrder: number,
  homeTeamId: string,
  awayTeamId: string,
) {
  let home = 0;
  let away = 0;
  for (const event of events) {
    if (event.order > throughOrder || !["goal", "penalty_goal", "own_goal"].includes(event.type)) continue;
    let scoringTeam = event.team_id;
    if (event.type === "own_goal") scoringTeam = event.team_id === homeTeamId ? awayTeamId : homeTeamId;
    if (scoringTeam === homeTeamId) home += 1;
    else if (scoringTeam === awayTeamId) away += 1;
  }
  return { home, away };
}

export function shootoutScore(game: SourceGame, events: MappedEvent[], homeTeamId: string, awayTeamId: string) {
  let home = 0;
  let away = 0;
  for (const event of events) {
    if (event.type !== "shootout_goal") continue;
    if (event.team_id === homeTeamId) home += 1;
    else if (event.team_id === awayTeamId) away += 1;
  }
  const sourceHome = game.homeCompetitor.penaltiesScore;
  const sourceAway = game.awayCompetitor.penaltiesScore;
  return {
    home: sourceHome != null && sourceHome >= 0 ? Math.floor(sourceHome) : home,
    away: sourceAway != null && sourceAway >= 0 ? Math.floor(sourceAway) : away,
  };
}

export type ConfirmedLineup = {
  confirmed: boolean;
  rows: {
    team_id: string;
    player_id: string;
    is_starting: boolean;
    position_code: string | null;
    shirt_number: number | null;
  }[];
  homeFormation: string | null;
  awayFormation: string | null;
  /** Problems that hold the whole lineup back, such as a starter with no squad identity. */
  unmatched: string[];
  /** Bench players with no squad identity: left out, never a reason to hold the lineup back. */
  skippedBench: string[];
};

export function buildConfirmedLineup(
  game: SourceGame,
  homeTeamId: string,
  awayTeamId: string,
  players: PlayerByMember,
): ConfirmedLineup {
  const sides = [
    { competitor: game.homeCompetitor, teamId: homeTeamId },
    { competitor: game.awayCompetitor, teamId: awayTeamId },
  ];
  const confirmed = sides.every((side) => side.competitor.lineups?.status?.toLowerCase() === "confirmed" && !side.competitor.lineups.isProbable);
  const result: ConfirmedLineup = {
    confirmed,
    rows: [],
    homeFormation: sides[0]?.competitor.lineups?.formation ?? null,
    awayFormation: sides[1]?.competitor.lineups?.formation ?? null,
    unmatched: [],
    skippedBench: [],
  };
  if (!confirmed) return result;

  for (const side of sides) {
    const lineup = side.competitor.lineups;
    const formation = lineup?.formation ?? "";
    const slots = formationSlots(formation);
    const participants = (lineup?.members ?? []).filter((member) => member.status === 1 || member.status === 2);
    const starters = participants.filter((member) => member.status === 1);
    if (starters.length !== 11) result.unmatched.push(`${side.competitor.name}: starting eleven unavailable`);
    const byLine = new Map<number, typeof starters>();
    for (const member of starters) {
      const line = Math.floor(member.yardFormation?.line ?? 0);
      const group = byLine.get(line) ?? [];
      group.push(member);
      byLine.set(line, group);
    }
    const positionByMember = new Map<number, string>();
    const byNumber = [...starters].sort((a, b) => (a.yardFormation?.fieldPosition ?? 0) - (b.yardFormation?.fieldPosition ?? 0));
    const linesAgree = [...byLine].every(([line, group]) => group.length === (slots[line - 1]?.length ?? 0));
    if (!linesAgree && slots.flat().length === 11 && byNumber.every((member, index) => member.yardFormation?.fieldPosition === index + 1)) {
      // The source sometimes splits a line differently from its own formation (4-1-2-1-2, 3-1-4-2).
      // Its 1–11 numbering still follows the formation, and each line reads left to right by pitch side.
      let at = 0;
      for (const lineSlots of slots) {
        const group = byNumber.slice(at, at + lineSlots.length)
          .sort((a, b) => (a.yardFormation?.fieldSide ?? 0) - (b.yardFormation?.fieldSide ?? 0));
        group.forEach((member, index) => positionByMember.set(member.id, lineSlots[index] as string));
        at += lineSlots.length;
      }
    } else {
      for (const [line, group] of byLine) {
        group.sort((a, b) => (a.yardFormation?.fieldPosition ?? 0) - (b.yardFormation?.fieldPosition ?? 0));
        const lineSlots = slots[line - 1] ?? [];
        group.forEach((member, index) => {
          const slot = lineSlots[index];
          if (slot) positionByMember.set(member.id, slot);
          else result.unmatched.push(`${side.competitor.name}: invalid formation slot`);
        });
      }
    }
    for (const participant of participants) {
      const member = sourceMember(game, participant.id);
      const identity = players.get(participant.id);
      if (!member || !identity || identity.teamId !== side.teamId) {
        const label = member?.name ?? `${side.competitor.name} player ${participant.id}`;
        if (participant.status === 1) result.unmatched.push(label);
        else result.skippedBench.push(label);
        continue;
      }
      result.rows.push({
        team_id: side.teamId,
        player_id: identity.playerId,
        is_starting: participant.status === 1,
        position_code: participant.status === 1 ? positionByMember.get(participant.id) ?? null : null,
        shirt_number: member.jerseyNumber == null ? null : Math.floor(member.jerseyNumber),
      });
    }
  }
  if (result.rows.some((row) => row.is_starting && !row.position_code)) result.unmatched.push("Incomplete formation positions");
  return result;
}

export type SourceRating = { playerId: string; rating: number };

/** Source ratings for known squad players who actually played; unrated bench players (-1 or missing) are omitted. */
export function mapSourceRatings(game: SourceGame, players: PlayerByMember): SourceRating[] {
  const ratings = new Map<string, number>();
  for (const competitor of [game.homeCompetitor, game.awayCompetitor]) {
    for (const member of competitor.lineups?.members ?? []) {
      if (member.status !== 1 && member.status !== 2) continue;
      const value = member.ranking;
      if (value == null || !Number.isFinite(value) || value <= 0 || value > 10) continue;
      const identity = players.get(member.id);
      if (!identity) continue;
      ratings.set(identity.playerId, Math.round(value * 10) / 10);
    }
  }
  return [...ratings].map(([playerId, rating]) => ({ playerId, rating }));
}

export type RatingChange =
  | { kind: "insert"; playerId: string; rating: number }
  | { kind: "update"; id: string; playerId: string; rating: number };

/**
 * Decides which source ratings may be written. A rating the administrator typed or changed
 * (anything that differs from what this sync last wrote) is never overwritten.
 */
export function planRatingChanges(
  source: SourceRating[],
  existing: { id: string; player_id: string; rating: number }[],
  lastWritten: Record<string, number>,
  lineupPlayerIds: Set<string>,
): RatingChange[] {
  const current = new Map(existing.map((row) => [row.player_id, row]));
  const changes: RatingChange[] = [];
  for (const { playerId, rating } of source) {
    if (!lineupPlayerIds.has(playerId)) continue;
    const row = current.get(playerId);
    if (!row) {
      if (lastWritten[playerId] == null) changes.push({ kind: "insert", playerId, rating });
      continue;
    }
    if (lastWritten[playerId] == null || Number(row.rating) !== lastWritten[playerId]) continue;
    if (Number(row.rating) !== rating) changes.push({ kind: "update", id: row.id, playerId, rating });
  }
  return changes;
}

const listedGameSchema = z.object({
  id: z.number(), competitionId: z.number(),
  homeCompetitor: z.object({ id: z.number() }), awayCompetitor: z.object({ id: z.number() }),
});

const scheduledGameSchema = z.object({ id: z.number(), competitionId: z.number(), startTime: z.string(), statusText: z.string() });

export type KickoffChange = { matchId: string; kickoffAt: string };

/**
 * Kick-off times the source has moved for fixtures that have not started. Only games the source still
 * lists as scheduled count, and only for linked matches still scheduled in the app.
 */
export function plannedKickoffChanges(
  payload: unknown,
  competitionId: number,
  linked: { matchId: string; externalId: string; status: string; kickoffAt: string | null }[],
): KickoffChange[] {
  const raw = (payload as { games?: unknown } | null)?.games;
  const start = new Map<string, number>();
  for (const item of Array.isArray(raw) ? raw : []) {
    const game = scheduledGameSchema.safeParse(item);
    if (!game.success || game.data.competitionId !== competitionId || game.data.statusText !== "Scheduled") continue;
    const time = Date.parse(game.data.startTime);
    if (Number.isFinite(time)) start.set(String(game.data.id), time);
  }
  const changes: KickoffChange[] = [];
  for (const row of linked) {
    const time = start.get(row.externalId);
    if (time == null || row.status !== "scheduled") continue;
    if (row.kickoffAt == null || Date.parse(row.kickoffAt) !== time) changes.push({ matchId: row.matchId, kickoffAt: new Date(time).toISOString() });
  }
  return changes;
}

/** The one source game of a competition with these two clubs on these sides; null when missing or ambiguous. */
export function pickSourceGame(payload: unknown, competitionId: number, homeId: number, awayId: number): number | null {
  const raw = (payload as { games?: unknown } | null)?.games;
  const games = (Array.isArray(raw) ? raw : []).flatMap((item) => {
    const parsed = listedGameSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
  const matches = games.filter((game) => game.competitionId === competitionId && game.homeCompetitor.id === homeId && game.awayCompetitor.id === awayId);
  return matches.length === 1 ? matches[0]?.id ?? null : null;
}

export type UnlinkedMember = { athleteId: number; name: string; jerseyNumber: number | null; competitorId: number };

/** Players in a confirmed lineup (starting or on the bench) that have no identity link yet. */
export function unlinkedLineupMembers(game: SourceGame, linkedAthletes: Set<number>): UnlinkedMember[] {
  const result = new Map<number, UnlinkedMember>();
  for (const competitor of [game.homeCompetitor, game.awayCompetitor]) {
    const lineup = competitor.lineups;
    if (lineup?.status?.toLowerCase() !== "confirmed" || lineup.isProbable) continue;
    for (const entry of lineup.members) {
      if (entry.status !== 1 && entry.status !== 2) continue;
      const member = sourceMember(game, entry.id);
      if (!member || member.competitorId !== competitor.id || linkedAthletes.has(member.athleteId)) continue;
      result.set(member.athleteId, {
        athleteId: member.athleteId, name: member.name, competitorId: competitor.id,
        jerseyNumber: member.jerseyNumber == null ? null : Math.floor(member.jerseyNumber),
      });
    }
  }
  return [...result.values()];
}

function nameTokens(name: string): string[] {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]+/g, " ").split(" ")
    .filter((token) => token.length >= 3 && !["al-", "bin", "abu"].includes(token));
}

/**
 * Finds the squad player a source member already is, so he is linked rather than added twice:
 * the same name, or the same shirt number together with a shared name part. Ambiguity returns null.
 */
export function pickExistingPlayer(
  member: { name: string; jerseyNumber: number | null },
  squad: { id: string; name: string; shirt_number: number | null }[],
): string | null {
  const wanted = nameTokens(member.name);
  if (!wanted.length) return null;
  const same = squad.filter((player) => nameTokens(player.name).join(" ") === wanted.join(" "));
  if (same.length === 1) return same[0]?.id ?? null;
  if (same.length > 1 || member.jerseyNumber == null) return null;
  const shirt = squad.filter((player) => player.shirt_number === member.jerseyNumber && nameTokens(player.name).some((token) => wanted.includes(token)));
  return shirt.length === 1 ? shirt[0]?.id ?? null : null;
}

/** English names use "Al Samhan", never "Al-Samhan". */
export function formatSourceName(name: string): string {
  return name.replace(/\b(Al|El)-(?=\p{L})/gu, "$1 ").replace(/\s+/g, " ").trim();
}
