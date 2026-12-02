export type StudioTheme =
  | "champions-modern"
  | "mascores-editorial"
  | "gulf-classic"
  | "minimalist-streamer";

export type StudioFormat = "16x9" | "9x16";
export type StudioLang = "en" | "ar";
export type StudioBackdrop = "camera" | "video" | "transparent" | "dark" | "chroma";
export type StudioPenaltyKick = "goal" | "miss" | "pending";

export type StudioMatchStats = {
  possessionHome: number;
  shotsHome: number;
  shotsAway: number;
  onTargetHome: number;
  onTargetAway: number;
  cornersHome: number;
  cornersAway: number;
  foulsHome: number;
  foulsAway: number;
};

export type StudioTicker = {
  label: string;
  labelAr: string;
  text: string;
  textAr: string;
};
export type StudioPeriod = "PRE" | "1H" | "HT" | "2H" | "ET1" | "ET2" | "PEN" | "FT";
export type StudioFormation = "4-3-3" | "4-2-3-1" | "3-5-2" | "4-4-2" | "5-3-2" | "3-4-3";
export type StudioLineupMode = "none" | "pitch-home" | "pitch-away" | "split" | "ticker";
export type GoalStingerStyle = "wipe-burst" | "stadium-ribbon" | "broadcast-flash";
export type AttachmentPlacement = "fullscreen" | "top-right" | "bottom-center" | "lower-third";

export type StudioPlayer = {
  id: string;
  name: string;
  nameAr: string;
  number: number;
  position: string;
  captain?: boolean;
  photoUrl?: string | null;
};

export type StudioTeam = {
  name: string;
  nameAr: string;
  code: string;
  color: string;
  logoUrl: string | null;
  score: number;
  redCards: number;
  formation: StudioFormation;
  coach: string;
  coachAr: string;
  starters: StudioPlayer[];
  bench: StudioPlayer[];
};

export type StudioClock = {
  seconds: number;
  running: boolean;
  startedAt: number | null;
  period: StudioPeriod;
  stoppage: number;
};

export type StudioCamera = {
  id: string;
  code: string;
  hotkey: string;
  label: string;
  labelAr: string;
  badge: string;
  tone: "blue" | "red" | "amber";
  videoUrl: string;
  zoom: number;
  panX: number;
  panY: number;
};

export type StudioVideoClip = {
  id: string;
  name: string;
  url: string;
};

export type StudioCommentator = {
  leadName: string;
  leadNameAr: string;
  coHostName: string;
  coHostNameAr: string;
  photoUrl: string | null;
  handle: string;
  autoHideSec: number;
};

export type StudioLowerThird =
  | {
      id: string;
      kind: "substitution";
      side: "home" | "away";
      playerIn: string;
      playerInNumber: string;
      playerOut: string;
      playerOutNumber: string;
      minute: string;
    }
  | {
      id: string;
      kind: "card";
      side: "home" | "away";
      cardType: "yellow" | "red";
      playerName: string;
      playerNumber: string;
      minute: string;
    }
  | {
      id: string;
      kind: "custom";
      kicker: string;
      title: string;
      subtitle: string;
      tone: "blue" | "red" | "amber";
    };

export type StudioGoalStinger = {
  id: string;
  style: GoalStingerStyle;
  side: "home" | "away";
  scorer: string;
  number: string;
  assist: string;
  minute: string;
  autoHideSec: number;
};

export type StudioAttachment = {
  id: string;
  name: string;
  url: string;
  mediaType: "image" | "video";
  placement: AttachmentPlacement;
  autoHideSec: number;
};

export type BroadcastStudioState = {
  sessionId: string;
  theme: StudioTheme;
  format: StudioFormat;
  lang: StudioLang;
  backdrop: StudioBackdrop;
  competition: {
    name: string;
    nameAr: string;
    stage: string;
    stageAr: string;
    logoUrl: string | null;
  };
  home: StudioTeam;
  away: StudioTeam;
  clock: StudioClock;
  graphics: {
    showScorebug: boolean;
    showWatermark: boolean;
    showSponsor: boolean;
    lineupMode: StudioLineupMode;
    showCommentator: boolean;
    showCameraBug: boolean;
    showStats: boolean;
    showPenalties: boolean;
    showTicker: boolean;
    activeLowerThird: StudioLowerThird | null;
    activeGoalStinger: StudioGoalStinger | null;
    activeAttachmentId: string | null;
    wipeToken: number;
    wipeLabel: string;
    wipeTone: "blue" | "red" | "amber";
  };
  stats: StudioMatchStats;
  penalties: {
    home: StudioPenaltyKick[];
    away: StudioPenaltyKick[];
  };
  ticker: StudioTicker;
  commentator: StudioCommentator;
  cameras: StudioCamera[];
  activeCameraId: string;
  videoFeed: {
    mode: "test" | "custom";
    customUrl: string;
    activeClipId: string;
    clips: StudioVideoClip[];
  };
  attachments: StudioAttachment[];
};

export type StudioBroadcastMessage =
  | { kind: "state"; state: BroadcastStudioState }
  | { kind: "sync_request" };

export const STUDIO_THEMES: { id: StudioTheme; label: string; labelAr: string; desc: string }[] = [
  { id: "champions-modern", label: "Champions Modern", labelAr: "الأبطال الحديث", desc: "Glassmorphic scorebug, luminous blue accents & angled crests" },
  { id: "mascores-editorial", label: "MaScores Editorial", labelAr: "ماسكورز الرسمي", desc: "Signature black & sports-blue pro broadcast package" },
  { id: "gulf-classic", label: "Gulf Sports Classic", labelAr: "الخليج الكلاسيكي", desc: "Metallic gold accents & bold bilingual score callouts" },
  { id: "minimalist-streamer", label: "Minimalist Streamer", labelAr: "البث المختصر", desc: "Ultra-compact pill built for vertical 9:16 streams" },
];

export const STUDIO_FORMATIONS: StudioFormation[] = ["4-3-3", "4-2-3-1", "3-5-2", "4-4-2", "5-3-2", "3-4-3"];

/** Normalized (x%, y%) pitch coordinates from GK at bottom (y=88) to forwards at top (y=16). */
export const FORMATION_COORDS: Record<StudioFormation, { pos: string; x: number; y: number }[]> = {
  "4-3-3": [
    { pos: "GK", x: 50, y: 88 },
    { pos: "RB", x: 84, y: 70 }, { pos: "CB", x: 62, y: 72 }, { pos: "CB", x: 38, y: 72 }, { pos: "LB", x: 16, y: 70 },
    { pos: "CM", x: 74, y: 48 }, { pos: "CDM", x: 50, y: 53 }, { pos: "CM", x: 26, y: 48 },
    { pos: "RW", x: 80, y: 24 }, { pos: "ST", x: 50, y: 17 }, { pos: "LW", x: 20, y: 24 },
  ],
  "4-2-3-1": [
    { pos: "GK", x: 50, y: 88 },
    { pos: "RB", x: 84, y: 71 }, { pos: "CB", x: 62, y: 73 }, { pos: "CB", x: 38, y: 73 }, { pos: "LB", x: 16, y: 71 },
    { pos: "CDM", x: 63, y: 55 }, { pos: "CDM", x: 37, y: 55 },
    { pos: "RW", x: 80, y: 36 }, { pos: "CAM", x: 50, y: 37 }, { pos: "LW", x: 20, y: 36 },
    { pos: "ST", x: 50, y: 17 },
  ],
  "3-5-2": [
    { pos: "GK", x: 50, y: 88 },
    { pos: "CB", x: 74, y: 72 }, { pos: "CB", x: 50, y: 74 }, { pos: "CB", x: 26, y: 72 },
    { pos: "RWB", x: 86, y: 48 }, { pos: "CM", x: 66, y: 50 }, { pos: "CDM", x: 50, y: 56 }, { pos: "CM", x: 34, y: 50 }, { pos: "LWB", x: 14, y: 48 },
    { pos: "ST", x: 63, y: 20 }, { pos: "ST", x: 37, y: 20 },
  ],
  "4-4-2": [
    { pos: "GK", x: 50, y: 88 },
    { pos: "RB", x: 84, y: 71 }, { pos: "CB", x: 62, y: 73 }, { pos: "CB", x: 38, y: 73 }, { pos: "LB", x: 16, y: 71 },
    { pos: "RM", x: 84, y: 47 }, { pos: "CM", x: 62, y: 50 }, { pos: "CM", x: 38, y: 50 }, { pos: "LM", x: 16, y: 47 },
    { pos: "ST", x: 62, y: 20 }, { pos: "ST", x: 38, y: 20 },
  ],
  "5-3-2": [
    { pos: "GK", x: 50, y: 88 },
    { pos: "RWB", x: 88, y: 65 }, { pos: "CB", x: 70, y: 73 }, { pos: "CB", x: 50, y: 75 }, { pos: "CB", x: 30, y: 73 }, { pos: "LWB", x: 12, y: 65 },
    { pos: "CM", x: 72, y: 48 }, { pos: "CDM", x: 50, y: 52 }, { pos: "CM", x: 28, y: 48 },
    { pos: "ST", x: 62, y: 20 }, { pos: "ST", x: 38, y: 20 },
  ],
  "3-4-3": [
    { pos: "GK", x: 50, y: 88 },
    { pos: "CB", x: 74, y: 72 }, { pos: "CB", x: 50, y: 74 }, { pos: "CB", x: 26, y: 72 },
    { pos: "RM", x: 84, y: 49 }, { pos: "CM", x: 61, y: 51 }, { pos: "CM", x: 39, y: 51 }, { pos: "LM", x: 16, y: 49 },
    { pos: "RW", x: 80, y: 22 }, { pos: "ST", x: 50, y: 17 }, { pos: "LW", x: 20, y: 22 },
  ],
};

export const TEST_MATCH_VIDEO_URL = "/broadcast-test-match.mp4";
export const STUDIO_STORAGE_KEY = "mas-broadcast-studio-v1";

function makeStarter(id: string, number: number, name: string, nameAr: string, position: string, captain = false): StudioPlayer {
  return { id, number, name, nameAr, position, ...(captain ? { captain: true } : {}) };
}

export function createDefaultStudioState(sessionId = "studio-main"): BroadcastStudioState {
  return {
    sessionId,
    theme: "mascores-editorial",
    format: "16x9",
    lang: "en",
    backdrop: "video",
    competition: {
      name: "Zain Premier League",
      nameAr: "دوري زين الممتاز",
      stage: "Matchweek 12 · Live",
      stageAr: "الجولة 12 · مباشر",
      logoUrl: null,
    },
    home: {
      name: "Kuwait SC",
      nameAr: "نادي الكويت",
      code: "KUW",
      color: "#ffffff",
      logoUrl: null,
      score: 1,
      redCards: 0,
      formation: "4-3-3",
      coach: "Nebojsa Jovovic",
      coachAr: "نيبوشا يوفوفيتش",
      starters: [
        makeStarter("h1", 1, "Saud Al Houshan", "سعود الحوشان", "GK"),
        makeStarter("h2", 2, "Sami Al Sanea", "سامي الصانع", "RB"),
        makeStarter("h3", 4, "Fahad Al Hajeri", "فهد الهاجري", "CB", true),
        makeStarter("h4", 5, "Arsene Zola", "أرسين زولا", "CB"),
        makeStarter("h5", 3, "Meshari Ghanam", "مشاري غنام", "LB"),
        makeStarter("h6", 6, "Reda Hani", "رضا هاني", "CDM"),
        makeStarter("h7", 8, "Ahmed Al Dhafiri", "أحمد الظفيري", "CM"),
        makeStarter("h8", 10, "Amr Abdelfattah", "عمرو عبدالفتاح", "CM"),
        makeStarter("h9", 7, "Mohammad Daham", "محمد دحام", "RW"),
        makeStarter("h10", 9, "Yousef Nasser", "يوسف ناصر", "ST"),
        makeStarter("h11", 11, "Taha Yassine Khenissi", "طه ياسين الخنيسي", "LW"),
      ],
      bench: [
        makeStarter("hb1", 22, "Dhari Al Otaibi", "ضاري العتيبي", "GK"),
        makeStarter("hb2", 14, "Faisal Zaid", "فيصل زايد", "CM"),
        makeStarter("hb3", 17, "Ali Hussain", "علي حسين", "RW"),
        makeStarter("hb4", 20, "Yousef Al Khubaizi", "يوسف الخبيزي", "RB"),
        makeStarter("hb5", 29, "Ibrahim Kameel", "إبراهيم كميل", "ST"),
      ],
    },
    away: {
      name: "Al Qadsia",
      nameAr: "القادسية",
      code: "QAD",
      color: "#eab308",
      logoUrl: null,
      score: 0,
      redCards: 0,
      formation: "4-2-3-1",
      coach: "Zeljko Petrovic",
      coachAr: "زيليكو بيتروفيتش",
      starters: [
        makeStarter("a1", 1, "Khaled Al Rashidi", "خالد الرشيدي", "GK"),
        makeStarter("a2", 2, "Rashed Al Dousari", "راشد الدوسري", "RB"),
        makeStarter("a3", 4, "Khaled Ibrahim", "خالد إبراهيم", "CB", true),
        makeStarter("a4", 5, "Moath Al Dhafiri", "معاذ الظفيري", "CB"),
        makeStarter("a5", 3, "Abdulaziz Wadi", "عبدالعزيز وادي", "LB"),
        makeStarter("a6", 6, "Daniel Ajibola", "دانييل أجيبولا", "CDM"),
        makeStarter("a7", 8, "Jassim Al Matar", "جاسم المطر", "CDM"),
        makeStarter("a8", 7, "Eid Al Rashidi", "عيد الرشيدي", "RW"),
        makeStarter("a9", 10, "Bader Al Mutawa", "بدر المطوع", "CAM"),
        makeStarter("a10", 11, "Mohammad Soula", "محمد صولة", "LW"),
        makeStarter("a11", 9, "Ismail Khafi", "إسماعيل خافي", "ST"),
      ],
      bench: [
        makeStarter("ab1", 23, "Ali Jaragh", "علي جراغ", "GK"),
        makeStarter("ab2", 15, "Abdullah Al Shamali", "عبدالله الشمالي", "CM"),
        makeStarter("ab3", 18, "Mubarak Al Faneni", "مبارك الفنيني", "RW"),
        makeStarter("ab4", 19, "Ahmed Shabib", "أحمد شبيب", "ST"),
      ],
    },
    clock: {
      seconds: 34 * 60 + 18,
      running: false,
      startedAt: null,
      period: "1H",
      stoppage: 0,
    },
    graphics: {
      showScorebug: true,
      showWatermark: true,
      showSponsor: false,
      lineupMode: "none",
      showCommentator: false,
      showCameraBug: true,
      showStats: false,
      showPenalties: false,
      showTicker: false,
      activeLowerThird: null,
      activeGoalStinger: null,
      activeAttachmentId: null,
      wipeToken: 0,
      wipeLabel: "REPLAY",
      wipeTone: "blue",
    },
    stats: {
      possessionHome: 56,
      shotsHome: 9,
      shotsAway: 6,
      onTargetHome: 4,
      onTargetAway: 2,
      cornersHome: 5,
      cornersAway: 3,
      foulsHome: 7,
      foulsAway: 9,
    },
    penalties: {
      home: ["pending", "pending", "pending", "pending", "pending"],
      away: ["pending", "pending", "pending", "pending", "pending"],
    },
    ticker: {
      label: "LIVE DESK",
      labelAr: "شريط مباشر",
      text: "Welcome to MaScores Live Match Coverage · Follow @mascoreslive for instant updates",
      textAr: "أهلاً بكم في التغطية المباشرة من ماسكورز · تابعوا @mascoreslive لأحدث النتائج",
    },
    commentator: {
      leadName: "Mansour Al Mail",
      leadNameAr: "منصور الميعل",
      coHostName: "Match Analyst Desk",
      coHostNameAr: "استوديو التحليل",
      photoUrl: null,
      handle: "@mascoreslive",
      autoHideSec: 8,
    },
    cameras: [
      { id: "cam-1", code: "c1", hotkey: "1", label: "CAM 1 · MAIN PITCH", labelAr: "كاميرا 1 · الملعب الرئيسي", badge: "CAM 1", tone: "blue", videoUrl: "", zoom: 1, panX: 0, panY: 0 },
      { id: "cam-2", code: "c2", hotkey: "2", label: "CAM 2 · TACTICAL HIGH", labelAr: "كاميرا 2 · الزاوية التكتيكية", badge: "CAM 2", tone: "blue", videoUrl: "", zoom: 1.08, panX: 0, panY: -4 },
      { id: "cam-3", code: "c3", hotkey: "3", label: "CAM 3 · BENCH", labelAr: "كاميرا 3 · دكة البدلاء", badge: "BENCH", tone: "blue", videoUrl: "", zoom: 1.24, panX: -8, panY: 6 },
      { id: "cam-4", code: "c4", hotkey: "4", label: "CAM 4 · DRONE", labelAr: "كاميرا 4 · درون", badge: "DRONE", tone: "blue", videoUrl: "", zoom: 1.14, panX: 6, panY: -6 },
      { id: "cam-var", code: "var", hotkey: "v", label: "VAR REVIEW", labelAr: "مراجعة الفار", badge: "VAR", tone: "amber", videoUrl: "", zoom: 1.32, panX: 4, panY: 2 },
      { id: "cam-rep", code: "rep", hotkey: "r", label: "INSTANT REPLAY", labelAr: "إعادة فورية", badge: "REPLAY", tone: "red", videoUrl: "", zoom: 1.2, panX: -4, panY: 0 },
    ],
    activeCameraId: "cam-1",
    videoFeed: {
      mode: "test",
      customUrl: "",
      activeClipId: "clip-test",
      clips: [
        { id: "clip-test", name: "Stadium Test Match (Loop)", url: TEST_MATCH_VIDEO_URL },
      ],
    },
    attachments: [],
  };
}

export function computeStudioClockSeconds(clock: StudioClock, nowMs: number): number {
  if (!clock.running || clock.startedAt == null) return Math.max(0, Math.floor(clock.seconds));
  const delta = Math.max(0, Math.floor((nowMs - clock.startedAt) / 1000));
  return Math.max(0, Math.floor(clock.seconds) + delta);
}

export function formatStudioClock(
  clock: StudioClock,
  nowMs: number,
  lang: StudioLang,
): { clockText: string; badge: string; isLive: boolean; stoppageText: string | null } {
  const ar = lang === "ar";
  const totalSec = computeStudioClockSeconds(clock, nowMs);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const mmss = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  const stoppageText = clock.stoppage > 0 ? `+${clock.stoppage}` : null;

  switch (clock.period) {
    case "PRE":
      return { clockText: "00:00", badge: ar ? "قبل اللقاء" : "PRE-MATCH", isLive: false, stoppageText: null };
    case "HT":
      return { clockText: ar ? "شوط" : "HT", badge: ar ? "استراحة" : "HALF TIME", isLive: false, stoppageText: null };
    case "FT":
      return { clockText: ar ? "انتهت" : "FT", badge: ar ? "نهاية" : "FULL TIME", isLive: false, stoppageText: null };
    case "PEN":
      return { clockText: ar ? "ترجيح" : "PEN", badge: ar ? "ركلات" : "PENALTIES", isLive: true, stoppageText: null };
    case "1H":
      return { clockText: mmss, badge: ar ? "ش1" : "1ST", isLive: true, stoppageText };
    case "2H":
      return { clockText: mmss, badge: ar ? "ش2" : "2ND", isLive: true, stoppageText };
    case "ET1":
      return { clockText: mmss, badge: ar ? "إ1" : "ET1", isLive: true, stoppageText };
    case "ET2":
      return { clockText: mmss, badge: ar ? "إ2" : "ET2", isLive: true, stoppageText };
  }
}

export function resolveCameraByCode(cameras: StudioCamera[], rawInput: string): StudioCamera | null {
  const q = rawInput.trim().toLowerCase();
  if (!q) return null;
  if (q === "bench") {
    return cameras.find((c) => c.badge.toLowerCase() === "bench" || c.label.toLowerCase().includes("bench")) ?? null;
  }
  if (q === "replay") {
    return cameras.find((c) => c.code.toLowerCase() === "rep" || c.badge.toLowerCase() === "replay") ?? null;
  }
  return (
    cameras.find((c) => c.code.toLowerCase() === q) ??
    cameras.find((c) => c.hotkey.toLowerCase() === q) ??
    cameras.find((c) => c.badge.toLowerCase() === q) ??
    null
  );
}

export function resolveCameraByHotkey(cameras: StudioCamera[], key: string): StudioCamera | null {
  const k = key.trim().toLowerCase();
  if (!k) return null;
  return cameras.find((c) => c.hotkey.toLowerCase() === k) ?? null;
}

export function detectVideoKind(rawUrl: string): { kind: "youtube" | "hls" | "video"; src: string } | null {
  const url = rawUrl.trim();
  if (!url) return null;
  const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,15})/);
  if (ytMatch?.[1]) {
    return {
      kind: "youtube",
      src: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&loop=1&playlist=${ytMatch[1]}`,
    };
  }
  if (/\.m3u8(\?.*)?$/i.test(url)) {
    return { kind: "hls", src: url };
  }
  return { kind: "video", src: url };
}

export function buildStudioOverlayUrl(
  origin: string,
  sessionId: string,
  token: string | null,
  format: StudioFormat,
  lang: StudioLang,
  backdrop: StudioBackdrop = "transparent",
): string {
  const params = new URLSearchParams();
  params.set("session", sessionId);
  if (token) params.set("token", token);
  params.set("format", format);
  params.set("lang", lang);
  if (backdrop !== "transparent") params.set("bg", backdrop);
  return `${origin.replace(/\/$/, "")}/broadcast/overlay?${params.toString()}`;
}

export function buildLiveWatchUrl(origin: string, sessionId: string): string {
  return `${origin.replace(/\/$/, "")}/live/${encodeURIComponent(sessionId)}`;
}

export function parseStudioOverlayParams(search: string): {
  sessionId: string;
  token: string | null;
  format: StudioFormat;
  lang: StudioLang;
  backdrop: StudioBackdrop;
} {
  const p = new URLSearchParams(search);
  const rawSession = p.get("session")?.trim();
  const sessionId = rawSession && /^[a-zA-Z0-9_-]{3,64}$/.test(rawSession) ? rawSession : "studio-main";
  const format: StudioFormat = p.get("format") === "9x16" ? "9x16" : "16x9";
  const lang: StudioLang = p.get("lang") === "ar" ? "ar" : "en";
  const rawBg = p.get("bg");
  const backdrop: StudioBackdrop =
    rawBg === "video" || rawBg === "dark" || rawBg === "chroma" ? rawBg : "transparent";
  return {
    sessionId,
    token: p.get("token")?.trim() || null,
    format,
    lang,
    backdrop,
  };
}

export function sanitizeStudioState(raw: unknown): BroadcastStudioState {
  const fallback = createDefaultStudioState();
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Partial<BroadcastStudioState>;
  return {
    ...fallback,
    ...r,
    competition: { ...fallback.competition, ...(r.competition ?? {}) },
    home: {
      ...fallback.home,
      ...(r.home ?? {}),
      starters: Array.isArray(r.home?.starters) && r.home.starters.length > 0 ? r.home.starters : fallback.home.starters,
      bench: Array.isArray(r.home?.bench) ? r.home.bench : fallback.home.bench,
    },
    away: {
      ...fallback.away,
      ...(r.away ?? {}),
      starters: Array.isArray(r.away?.starters) && r.away.starters.length > 0 ? r.away.starters : fallback.away.starters,
      bench: Array.isArray(r.away?.bench) ? r.away.bench : fallback.away.bench,
    },
    clock: { ...fallback.clock, ...(r.clock ?? {}) },
    graphics: { ...fallback.graphics, ...(r.graphics ?? {}) },
    stats: { ...fallback.stats, ...(r.stats ?? {}) },
    penalties: {
      home: Array.isArray(r.penalties?.home) && r.penalties.home.length > 0 ? r.penalties.home : fallback.penalties.home,
      away: Array.isArray(r.penalties?.away) && r.penalties.away.length > 0 ? r.penalties.away : fallback.penalties.away,
    },
    ticker: { ...fallback.ticker, ...(r.ticker ?? {}) },
    commentator: { ...fallback.commentator, ...(r.commentator ?? {}) },
    cameras: Array.isArray(r.cameras) && r.cameras.length > 0 ? r.cameras : fallback.cameras,
    videoFeed: {
      ...fallback.videoFeed,
      ...(r.videoFeed ?? {}),
      clips: Array.isArray(r.videoFeed?.clips) && r.videoFeed.clips.length > 0 ? r.videoFeed.clips : fallback.videoFeed.clips,
    },
    attachments: Array.isArray(r.attachments) ? r.attachments : [],
  };
}