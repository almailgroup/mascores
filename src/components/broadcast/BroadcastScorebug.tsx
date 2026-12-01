import { useEffect, useRef, useState } from "react";
import logoDark from "@/assets/logo-mark-dark.png";
import kuwaitAirwaysMark from "@/assets/kuwait-airways-mark.jpeg.asset.json";
import { TeamCrest } from "@/components/team-crest";
import { formatStudioClock, type BroadcastStudioState } from "@/lib/broadcast-studio";
import { useGraphicPresence } from "./use-graphic-presence";

function RedPips({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${count} red card`}>
      {Array.from({ length: Math.min(count, 4) }).map((_, i) => (
        <span key={i} className="inline-block h-2.5 w-1.5 rounded-[1px] [background:var(--bs-red)]" />
      ))}
    </span>
  );
}

export function BroadcastScorebug({
  state,
  nowMs,
  allowSponsor,
}: {
  state: BroadcastStudioState;
  nowMs: number;
  allowSponsor: boolean;
}) {
  const { mounted, phase } = useGraphicPresence(state.graphics.showScorebug, true, 360);
  const [homePop, setHomePop] = useState(false);
  const [awayPop, setAwayPop] = useState(false);
  const prevScore = useRef({ h: state.home.score, a: state.away.score });

  useEffect(() => {
    if (state.home.score !== prevScore.current.h) {
      setHomePop(true);
      const t = window.setTimeout(() => setHomePop(false), 520);
      prevScore.current.h = state.home.score;
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [state.home.score]);

  useEffect(() => {
    if (state.away.score !== prevScore.current.a) {
      setAwayPop(true);
      const t = window.setTimeout(() => setAwayPop(false), 520);
      prevScore.current.a = state.away.score;
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [state.away.score]);

  if (!mounted) return null;

  const ar = state.lang === "ar";
  const vertical = state.format === "9x16";
  const clock = formatStudioClock(state.clock, nowMs, state.lang);
  const homeLabel = ar ? state.home.nameAr || state.home.name : state.home.code || state.home.name.slice(0, 3).toUpperCase();
  const awayLabel = ar ? state.away.nameAr || state.away.name : state.away.code || state.away.name.slice(0, 3).toUpperCase();
  const compLabel = ar ? state.competition.nameAr || state.competition.name : state.competition.name;
  const animCls = phase === "exiting" ? "bs-scorebug-out" : "bs-scorebug-in";
  const isMinimal = state.theme === "minimalist-streamer";
  const isGulf = state.theme === "gulf-classic";
  const isChampions = state.theme === "champions-modern";

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none flex max-w-full flex-col gap-1.5 ${vertical ? "items-center" : "items-start"} ${animCls}`}
    >
      <div
        className={`flex max-w-full items-stretch overflow-hidden border backdrop-blur-md [border-color:var(--bs-border)] [background:var(--bs-surface)] [box-shadow:var(--bs-shadow)] ${
          isMinimal ? "rounded-full" : isGulf ? "rounded-lg border-2" : "rounded-xl"
        }`}
      >
        {/* Brand / Competition Badge */}
        {!isMinimal && (
          <div
            className="flex items-center gap-1.5 px-1.5 py-1 sm:px-2.5 sm:py-1.5"
            style={{
              background: isGulf
                ? "linear-gradient(135deg, var(--bs-gold), var(--bs-gold-deep))"
                : isChampions
                  ? "linear-gradient(135deg, var(--bs-accent), oklch(0.38 0.19 266))"
                  : "var(--bs-surface-strong)",
            }}
          >
            {state.competition.logoUrl ? (
              <img src={state.competition.logoUrl} alt="" className="h-4 w-4 object-contain sm:h-5 sm:w-5" />
            ) : (
              <img src={logoDark} alt="MaScores" className="h-4 w-4 object-contain sm:h-5 sm:w-5" />
            )}
            {!vertical && (
              <span className="hidden max-w-[92px] truncate text-[9px] font-extrabold uppercase tracking-wider [color:var(--bs-ink)] sm:inline">
                {compLabel}
              </span>
            )}
          </div>
        )}

        {/* Home Side */}
        <div className="flex items-center gap-1 px-1.5 py-1 sm:gap-1.5 sm:px-2.5 sm:py-1.5">
          <span
            className={`w-1 shrink-0 rounded-full ${isChampions ? "-skew-x-12" : ""} ${isMinimal ? "h-4" : "h-5"}`}
            style={{ backgroundColor: state.home.color || "var(--bs-accent)" }}
          />
          <TeamCrest logo={state.home.logoUrl} name={state.home.name} className={isMinimal ? "h-4 w-4" : "h-4 w-4 sm:h-5 sm:w-5"} />
          <span className={`max-w-[60px] truncate font-black tracking-wide [color:var(--bs-ink)] sm:max-w-[82px] ${isMinimal ? "text-[11px]" : "text-[11px] sm:text-sm"}`}>
            {homeLabel}
          </span>
          <RedPips count={state.home.redCards} />
        </div>

        {/* Score Core */}
        <div
          className="flex items-center gap-1 px-2 py-1 font-black tabular-nums [color:var(--bs-ink)] sm:px-2.5 sm:py-1.5"
          style={{
            background: isGulf
              ? "linear-gradient(180deg, oklch(0.24 0.05 256), oklch(0.14 0.03 256))"
              : "var(--bs-accent)",
          }}
        >
          <span className={`min-w-[1ch] text-center ${isMinimal ? "text-xs sm:text-sm" : "text-sm sm:text-lg"} ${homePop ? "broadcast-score-pop" : ""}`}>
            {state.home.score}
          </span>
          <span className="text-[10px] opacity-65 sm:text-xs">-</span>
          <span className={`min-w-[1ch] text-center ${isMinimal ? "text-xs sm:text-sm" : "text-sm sm:text-lg"} ${awayPop ? "broadcast-score-pop" : ""}`}>
            {state.away.score}
          </span>
        </div>

        {/* Away Side */}
        <div className="flex items-center gap-1 px-1.5 py-1 sm:gap-1.5 sm:px-2.5 sm:py-1.5">
          <RedPips count={state.away.redCards} />
          <span className={`max-w-[60px] truncate font-black tracking-wide [color:var(--bs-ink)] sm:max-w-[82px] ${isMinimal ? "text-[11px]" : "text-[11px] sm:text-sm"}`}>
            {awayLabel}
          </span>
          <TeamCrest logo={state.away.logoUrl} name={state.away.name} className={isMinimal ? "h-4 w-4" : "h-4 w-4 sm:h-5 sm:w-5"} />
          <span
            className={`w-1 shrink-0 rounded-full ${isChampions ? "-skew-x-12" : ""} ${isMinimal ? "h-4" : "h-5"}`}
            style={{ backgroundColor: state.away.color || "var(--bs-accent-bright)" }}
          />
        </div>

        {/* Live Clock & Stoppage */}
        <div className="flex items-center gap-1 border-s [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-1.5 py-1 sm:gap-1.5 sm:px-2.5 sm:py-1.5">
          {clock.isLive && (
            <span className="broadcast-live-dot h-1.5 w-1.5 rounded-full [background:var(--bs-live)] sm:h-2 sm:w-2" />
          )}
          <span className="font-mono text-[11px] font-extrabold tabular-nums [color:var(--bs-ink)] sm:text-sm">
            {clock.clockText}
          </span>
          {clock.stoppageText && (
            <span className="rounded px-1 py-0.5 font-mono text-[10px] font-black [background:var(--bs-accent)] [color:var(--bs-ink)]">
              {clock.stoppageText}
            </span>
          )}
          {!isMinimal && (
            <span className="hidden rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider [background:var(--bs-surface-soft)] [color:var(--bs-ink-muted)] sm:inline">
              {clock.badge}
            </span>
          )}
        </div>
      </div>

      {/* Secondary Strip: Stage + Optional Sponsor */}
      {!isMinimal && (state.competition.stage || (state.graphics.showSponsor && allowSponsor)) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {state.competition.stage && (
            <div className="rounded-md border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-2 py-0.5 text-[10px] font-bold tracking-wide [color:var(--bs-ink-muted)]">
              {ar ? state.competition.stageAr || state.competition.stage : state.competition.stage}
            </div>
          )}
          {state.graphics.showSponsor && allowSponsor && (
            <div className="flex items-center gap-1.5 rounded-md border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-2 py-0.5">
              <img src={kuwaitAirwaysMark.url} alt="Kuwait Airways" className="h-3.5 w-auto rounded-sm object-contain" />
              <span className="text-[9px] font-bold uppercase tracking-wider [color:var(--bs-ink-muted)]">
                {ar ? "برعاية الخطوط الجوية الكويتية" : "Presented by Kuwait Airways"}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}