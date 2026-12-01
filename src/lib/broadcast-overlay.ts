import { formatClock, formatKickoffTime, formatLiveClock, livePeriod, type Match, type MatchEvent, type Team } from "./db";

export type BroadcastFormat = "16x9" | "9x16";
export type BroadcastCard = "none" | "lineups" | "stats";
export type BroadcastLineupSide = "both" | "home" | "away";
export type BroadcastLang = "en" | "ar";
export type BroadcastBackdrop = "transparent" | "dark" | "chroma";

export type BroadcastConfig = {
  format: BroadcastFormat;
  showScorebug: boolean;
  card: BroadcastCard;
  lineupSide: BroadcastLineupSide;
  showWatermark: boolean;
  showSponsor: boolean;
  lang: BroadcastLang;
  backdrop: BroadcastBackdrop;
};

export type BroadcastEventPopup = {
  id: string;
  type: string;
  minute: number | null;
  extra: number | null;
  teamName: string;
  teamLogo: string | null;
  playerName: string;
  playerPhoto: string | null;
  secondaryName: string | null;
  isTest?: boolean;
};

export type BroadcastControlMessage =
  | { kind: "config"; config: Partial<BroadcastConfig> }
  | { kind: "popup"; popup: BroadcastEventPopup }
  | { kind: "clear_popup" };

export const DEFAULT_BROADCAST_CONFIG: BroadcastConfig = {
  format: "16x9",
  showScorebug: true,
  card: "none",
  lineupSide: "both",
  showWatermark: true,
  showSponsor: false,
  lang: "en",
  backdrop: "transparent",
};

const POPUP_EVENT_TYPES = new Set([
  "goal",
  "penalty_goal",
  "own_goal",
  "red",
  "second_yellow",
  "penalty_awarded",
  "penalty_miss",
  "var",
  "goal_disallowed",
  "substitution",
  "injury_sub",
]);

export function isPopupEventType(type: string): boolean {
  return POPUP_EVENT_TYPES.has(type);
}

/** Derives a clean broadcast scoreboard code (e.g. "Al Qadsia" -> "QAD", "Kuwait SC" -> "KUW"). */
export function teamBroadcastCode(
  team: Pick<Team, "name" | "name_ar" | "short_name"> | null | undefined,
  lang: BroadcastLang = "en",
): string {
  if (!team) return "TBD";
  if (lang === "ar") {
    const ar = (team.name_ar ?? "").trim();
    if (ar) return ar.length <= 12 ? ar : ar.slice(0, 12);
  }
  const short = (team.short_name ?? "").trim();
  if (short && short.length <= 4 && !/[\u0600-\u06FF]/.test(short)) return short.toUpperCase();
  const cleaned = team.name
    .replace(/^(al|el|fc|sc|ac|cf|cd|nk|sk|fk|as|us|rc|ca|sv|club)\s+/i, "")
    .replace(/\s+(fc|sc|club|u17|u19|u20|u21|u23)$/i, "")
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const first = words[0]!;
    return first.length >= 3 ? first.slice(0, 3).toUpperCase() : words.map((w) => w[0]!).join("").slice(0, 3).toUpperCase();
  }
  const single = words[0] ?? team.name.replace(/[^a-zA-Z0-9]/g, "");
  return (single.slice(0, 3) || "TBD").toUpperCase();
}

/** Counts active red cards for one side, subtracting cancelled red cards. */
export function countTeamRedCards(
  events: Pick<MatchEvent, "team_id" | "type">[],
  teamId: string | null | undefined,
): number {
  if (!teamId) return 0;
  let reds = 0;
  for (const ev of events) {
    if (ev.team_id !== teamId) continue;
    if (ev.type === "red" || ev.type === "second_yellow") reds += 1;
    else if (ev.type === "red_cancelled") reds = Math.max(0, reds - 1);
  }
  return reds;
}

/** Formats the broadcast scorebug clock & period badge cleanly for live, break, and finished states. */
export function formatOverlayClock(
  match: Pick<Match, "status" | "period" | "kickoff_at" | "timer_running">,
  seconds: number,
  lang: BroadcastLang,
): { clock: string; badge: string; isLive: boolean; isStoppage: boolean } {
  const ar = lang === "ar";
  if (match.status === "live") {
    const clock = formatLiveClock(match, seconds);
    const isStoppage = clock.includes("+");
    const p = livePeriod(match, seconds);
    const badgeMap: Record<string, [string, string]> = {
      "1h": ["1ST", "ش1"],
      "2h": ["2ND", "ش2"],
      et1: ["ET1", "إ1"],
      et2: ["ET2", "إ2"],
    };
    const pair = badgeMap[p] ?? ["LIVE", "مباشر"];
    return { clock, badge: ar ? pair[1] : pair[0], isLive: true, isStoppage };
  }
  if (match.status === "ht") return { clock: ar ? "شوط" : "HT", badge: ar ? "استراحة" : "HALF TIME", isLive: false, isStoppage: false };
  if (match.status === "ft") return { clock: ar ? "انتهت" : "FT", badge: ar ? "نهاية" : "FULL TIME", isLive: false, isStoppage: false };
  if (match.status === "aet") return { clock: ar ? "إضافي" : "AET", badge: ar ? "بعد الإضافي" : "EXTRA TIME", isLive: false, isStoppage: false };
  if (match.status === "pen") return { clock: ar ? "ترجيح" : "PEN", badge: ar ? "ركلات" : "PENALTIES", isLive: false, isStoppage: false };
  if (match.status === "etwait") return { clock: "90:00", badge: ar ? "قبل الإضافي" : "ET WAIT", isLive: false, isStoppage: false };
  if (match.status === "scheduled" && match.kickoff_at) {
    return { clock: formatKickoffTime(match.kickoff_at, ar ? "ar" : "en"), badge: ar ? "قبل اللقاء" : "PRE-MATCH", isLive: false, isStoppage: false };
  }
  return { clock: seconds > 0 ? formatClock(seconds) : "00:00", badge: ar ? "قبل اللقاء" : "PRE-MATCH", isLive: false, isStoppage: false };
}

export function overlayEventCopy(type: string, lang: BroadcastLang): { title: string; tone: "blue" | "red" | "amber" } {
  const ar = lang === "ar";
  switch (type) {
    case "goal": return { title: ar ? "هدف!" : "GOAL!", tone: "blue" };
    case "penalty_goal": return { title: ar ? "هدف من ركلة جزاء!" : "PENALTY GOAL!", tone: "blue" };
    case "own_goal": return { title: ar ? "هدف عكسي" : "OWN GOAL", tone: "blue" };
    case "red": return { title: ar ? "بطاقة حمراء" : "RED CARD", tone: "red" };
    case "second_yellow": return { title: ar ? "طرد بالإنذار الثاني" : "SECOND YELLOW · RED", tone: "red" };
    case "penalty_awarded": return { title: ar ? "ركلة جزاء" : "PENALTY AWARDED", tone: "amber" };
    case "penalty_miss": return { title: ar ? "ركلة جزاء مهدرة" : "PENALTY MISSED", tone: "amber" };
    case "var": return { title: ar ? "مراجعة الفار" : "VAR REVIEW", tone: "amber" };
    case "goal_disallowed": return { title: ar ? "هدف ملغى" : "GOAL DISALLOWED", tone: "red" };
    case "substitution":
    case "injury_sub": return { title: ar ? "تبديل" : "SUBSTITUTION", tone: "blue" };
    default: return { title: ar ? "تحديث المباراة" : "MATCH EVENT", tone: "blue" };
  }
}

export function formatEventMinute(minute: number | null, extra: number | null): string {
  if (minute == null) return "";
  return extra && extra > 0 ? `${minute}+${extra}'` : `${minute}'`;
}

export function buildBroadcastOverlayUrl(
  origin: string,
  matchId: string,
  config: BroadcastConfig,
  token?: string | null,
): string {
  const params = new URLSearchParams();
  if (token) params.set("token", token);
  params.set("format", config.format);
  params.set("lang", config.lang);
  if (!config.showScorebug) params.set("scorebug", "0");
  if (config.card !== "none") params.set("card", config.card);
  if (config.card === "lineups" && config.lineupSide !== "both") params.set("side", config.lineupSide);
  if (!config.showWatermark) params.set("watermark", "0");
  if (config.showSponsor) params.set("sponsor", "1");
  if (config.backdrop !== "transparent") params.set("bg", config.backdrop);
  return `${origin.replace(/\/$/, "")}/matches/${matchId}/overlay?${params.toString()}`;
}

export function parseBroadcastOverlayParams(search: string): { token: string | null; config: BroadcastConfig } {
  const p = new URLSearchParams(search);
  const format: BroadcastFormat = p.get("format") === "9x16" ? "9x16" : "16x9";
  const rawCard = p.get("card");
  const card: BroadcastCard = rawCard === "lineups" || rawCard === "stats" ? rawCard : "none";
  const rawSide = p.get("side");
  const lineupSide: BroadcastLineupSide = rawSide === "home" || rawSide === "away" ? rawSide : "both";
  const lang: BroadcastLang = p.get("lang") === "ar" ? "ar" : "en";
  const rawBg = p.get("bg");
  const backdrop: BroadcastBackdrop = rawBg === "dark" || rawBg === "chroma" ? rawBg : "transparent";
  return {
    token: p.get("token")?.trim() || null,
    config: {
      format,
      showScorebug: p.get("scorebug") !== "0",
      card,
      lineupSide,
      showWatermark: p.get("watermark") !== "0",
      showSponsor: p.get("sponsor") === "1",
      lang,
      backdrop,
    },
  };
}