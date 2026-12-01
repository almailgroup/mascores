import { useEffect, useRef, useState } from "react";
import logoDark from "@/assets/logo-mark-dark.png";
import kuwaitAirwaysMark from "@/assets/kuwait-airways-mark.jpeg.asset.json";
import { TeamCrest } from "@/components/team-crest";
import {
  countTeamRedCards,
  formatOverlayClock,
  teamBroadcastCode,
  type BroadcastConfig,
  type BroadcastEventPopup,
} from "@/lib/broadcast-overlay";
import {
  BroadcastEventBanner,
  BroadcastLineupCard,
  BroadcastStatsBoard,
  type OverlayLineupRow,
  type OverlayStatRow,
  type OverlayTeam,
} from "./broadcast-overlay-cards";
import { matchClockSeconds, type Match, type MatchEvent } from "@/lib/db";

export type OverlayMatchData = Match & {
  home: OverlayTeam | null;
  away: OverlayTeam | null;
  competition: { id: string; name: string; name_ar: string | null; logo_url: string | null } | null;
};

function RedCardPips({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${count} red card`}>
      {Array.from({ length: Math.min(count, 4) }).map((_, i) => (
        <span key={i} className="inline-block h-2.5 w-1.5 rounded-[1px] [background:var(--broadcast-card-red)]" />
      ))}
    </span>
  );
}

export function BroadcastOverlayCanvas({
  match,
  events,
  lineups,
  stats,
  homeCoach,
  awayCoach,
  config,
  allowSponsor,
  popup,
  previewMode = false,
}: {
  match: OverlayMatchData;
  events: Pick<MatchEvent, "id" | "team_id" | "type">[];
  lineups: OverlayLineupRow[];
  stats: OverlayStatRow[];
  homeCoach: string | null;
  awayCoach: string | null;
  config: BroadcastConfig;
  allowSponsor: boolean;
  popup: BroadcastEventPopup | null;
  previewMode?: boolean;
}) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!match.timer_running) return;
    const timer = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, [match.timer_running]);

  const scoreKey = `${match.home_score ?? 0}-${match.away_score ?? 0}`;
  const prevScoreRef = useRef(scoreKey);
  const [scoreFlash, setScoreFlash] = useState(false);
  useEffect(() => {
    if (prevScoreRef.current !== scoreKey) {
      prevScoreRef.current = scoreKey;
      setScoreFlash(true);
      const t = window.setTimeout(() => setScoreFlash(false), 550);
      return () => window.clearTimeout(t);
    }
  }, [scoreKey]);

  const seconds = matchClockSeconds(match);
  const { clock, badge, isLive, isStoppage } = formatOverlayClock(match, seconds, config.lang);
  const homeCode = teamBroadcastCode(match.home, config.lang);
  const awayCode = teamBroadcastCode(match.away, config.lang);
  const homeReds = countTeamRedCards(events, match.home_team_id);
  const awayReds = countTeamRedCards(events, match.away_team_id);
  const vertical = config.format === "9x16";
  const ar = config.lang === "ar";
  const compName = ar && match.competition?.name_ar ? match.competition.name_ar : match.competition?.name ?? "";
  const showAirways = config.showSponsor && allowSponsor;

  const backdropStyle =
    config.backdrop === "dark" || previewMode
      ? {
          background:
            "radial-gradient(circle at 50% 25%, oklch(0.24 0.06 258) 0%, oklch(0.11 0.025 260) 65%, oklch(0.07 0.015 260) 100%)",
        }
      : { background: "transparent" };

  return (
    <div
      className="broadcast-overlay relative h-full w-full overflow-hidden select-none"
      style={backdropStyle}
    >
      {/* Scorebug */}
      {config.showScorebug && (
        <div
          className={
            vertical
              ? "absolute inset-x-3 top-4 z-20 flex justify-center"
              : "absolute start-6 top-6 z-20"
          }
        >
          <div
            dir={ar ? "rtl" : "ltr"}
            className="inline-flex flex-col overflow-hidden rounded-xl border [border-color:var(--broadcast-border)] [background:var(--broadcast-surface-strong)] [box-shadow:var(--broadcast-shadow)]"
          >
            <div className="flex items-stretch">
              {/* Electric MaScores blue edge bar */}
              <div className="w-1.5 shrink-0 [background:var(--broadcast-accent)]" />
              {/* Home team */}
              <div className={`flex items-center gap-2 ${vertical ? "px-2.5 py-2" : "px-3 py-2"}`}>
                <TeamCrest name={match.home?.name} logo={match.home?.logo_url} className={vertical ? "h-5 w-5" : "h-6 w-6"} />
                <span className={`font-black tracking-wide ${vertical ? "text-xs" : "text-sm"}`}>{homeCode}</span>
                <RedCardPips count={homeReds} />
              </div>
              {/* Score box */}
              <div
                className={`flex items-center justify-center gap-1.5 px-3 font-black tabular-nums [background:var(--broadcast-accent)] ${vertical ? "text-base" : "text-lg"} ${scoreFlash ? "broadcast-score-pop" : ""}`}
              >
                <span>{match.home_score ?? 0}</span>
                <span className="opacity-70">-</span>
                <span>{match.away_score ?? 0}</span>
              </div>
              {/* Away team */}
              <div className={`flex items-center gap-2 ${vertical ? "px-2.5 py-2" : "px-3 py-2"}`}>
                <RedCardPips count={awayReds} />
                <span className={`font-black tracking-wide ${vertical ? "text-xs" : "text-sm"}`}>{awayCode}</span>
                <TeamCrest name={match.away?.name} logo={match.away?.logo_url} className={vertical ? "h-5 w-5" : "h-6 w-6"} />
              </div>
              {/* Clock pill */}
              <div className="flex items-center gap-1.5 border-s [border-color:var(--broadcast-border)] [background:var(--broadcast-surface-soft)] px-3 py-2">
                {isLive && <span className="broadcast-live-dot h-2 w-2 shrink-0 rounded-full [background:var(--broadcast-live)]" />}
                <span className={`font-black tabular-nums ${vertical ? "text-xs" : "text-sm"} ${isStoppage ? "[color:var(--broadcast-accent-bright)]" : ""}`}>
                  {clock}
                </span>
              </div>
            </div>
            {/* Thin competition / period sub-bar */}
            <div className="flex items-center justify-between gap-3 border-t [border-color:var(--broadcast-border)] [background:var(--broadcast-surface)] px-3 py-0.5 text-[10px] font-bold tracking-wider uppercase [color:var(--broadcast-ink-muted)]">
              <span className="truncate">{compName || "MaScores"}</span>
              <span className="shrink-0 [color:var(--broadcast-accent-bright)]">{badge}</span>
            </div>
          </div>
        </div>
      )}

      {/* Discreet Corner Watermark & optional Main-Admin Sponsor Badge */}
      {(config.showWatermark || showAirways) && (
        <div
          className={
            vertical
              ? "absolute inset-x-3 bottom-4 z-20 flex items-center justify-center gap-2"
              : "absolute end-6 top-6 z-20 flex items-center gap-2"
          }
        >
          {config.showWatermark && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border [border-color:var(--broadcast-border)] [background:var(--broadcast-surface)] px-2.5 py-1.5 [box-shadow:var(--broadcast-shadow)]">
              <img src={logoDark} alt="MaScores" className="h-4 w-auto object-contain" />
              <span className="text-[11px] font-black tracking-wider uppercase">MaScores</span>
            </div>
          )}
          {showAirways && (
            <div className="inline-flex items-center gap-1.5 rounded-lg border [border-color:var(--broadcast-border)] [background:var(--airways-paper)] px-2 py-1 [box-shadow:var(--broadcast-shadow)]">
              <img src={kuwaitAirwaysMark.url} alt="Kuwait Airways" className="h-5 w-auto object-contain" />
            </div>
          )}
        </div>
      )}

      {/* Center Graphic Slot: Lineups or Match Stats */}
      {config.card === "lineups" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-4 pt-20">
          <BroadcastLineupCard
            home={match.home}
            away={match.away}
            homeFormation={match.home_formation}
            awayFormation={match.away_formation}
            homeCoach={homeCoach}
            awayCoach={awayCoach}
            lineups={lineups}
            side={config.lineupSide}
            format={config.format}
            lang={config.lang}
          />
        </div>
      )}
      {config.card === "stats" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-4 pt-20">
          <BroadcastStatsBoard
            home={match.home}
            away={match.away}
            homeScore={match.home_score ?? 0}
            awayScore={match.away_score ?? 0}
            statusLabel={badge}
            stats={stats}
            format={config.format}
            lang={config.lang}
          />
        </div>
      )}

      {/* Animated Event Lower-Third Popup */}
      {popup && (
        <div
          className={
            vertical
              ? "absolute inset-x-3 bottom-16 z-30 flex justify-center"
              : "absolute bottom-8 start-6 z-30"
          }
        >
          <BroadcastEventBanner popup={popup} format={config.format} lang={config.lang} />
        </div>
      )}
    </div>
  );
}