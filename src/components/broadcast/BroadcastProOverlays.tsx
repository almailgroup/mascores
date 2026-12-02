import { Radio } from "lucide-react";
import { TeamCrest } from "@/components/team-crest";
import type { BroadcastStudioState, StudioPenaltyKick } from "@/lib/broadcast-studio";
import { useGraphicPresence } from "./use-graphic-presence";

export function BroadcastStatsCard({ state }: { state: BroadcastStudioState }) {
  const { mounted, phase } = useGraphicPresence(state.graphics.showStats, true, 360);
  if (!mounted) return null;

  const ar = state.lang === "ar";
  const vertical = state.format === "9x16";
  const exiting = phase === "exiting";
  const posHome = Math.max(0, Math.min(100, state.stats.possessionHome));
  const posAway = 100 - posHome;

  const rows: { label: string; h: number; a: number; suffix?: string }[] = [
    { label: ar ? "الاستحواذ" : "POSSESSION", h: posHome, a: posAway, suffix: "%" },
    { label: ar ? "التسديدات" : "TOTAL SHOTS", h: state.stats.shotsHome, a: state.stats.shotsAway },
    { label: ar ? "على المرمى" : "ON TARGET", h: state.stats.onTargetHome, a: state.stats.onTargetAway },
    { label: ar ? "الركنيات" : "CORNERS", h: state.stats.cornersHome, a: state.stats.cornersAway },
    { label: ar ? "الأخطاء" : "FOULS", h: state.stats.foulsHome, a: state.stats.foulsAway },
  ];

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-1.5 sm:p-4">
      <div
        dir={ar ? "rtl" : "ltr"}
        className={`max-h-[92%] w-full overflow-hidden rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface)] [box-shadow:var(--bs-shadow)] backdrop-blur-md sm:rounded-2xl ${
          vertical ? "max-w-[94%]" : "max-w-[92%] sm:max-w-[540px]"
        } ${exiting ? "bs-pitch-out" : "bs-pitch-in"}`}
      >
        <div className="flex items-center justify-between gap-1.5 border-b [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-2.5 py-1 sm:gap-2 sm:px-4 sm:py-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <TeamCrest logo={state.home.logoUrl} name={state.home.name} className="h-4 w-4 shrink-0 sm:h-6 sm:w-6" />
            <span className="truncate text-[10px] font-black [color:var(--bs-ink)] sm:text-xs">
              {ar ? state.home.nameAr || state.home.name : state.home.code}
            </span>
          </div>
          <span className="shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[8px] font-black uppercase tracking-widest [background:var(--bs-accent)] [color:var(--bs-ink)] sm:rounded-md sm:px-2 sm:text-[9px]">
            {ar ? "إحصائيات المباراة" : "MATCH STATS"}
          </span>
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[10px] font-black [color:var(--bs-ink)] sm:text-xs">
              {ar ? state.away.nameAr || state.away.name : state.away.code}
            </span>
            <TeamCrest logo={state.away.logoUrl} name={state.away.name} className="h-4 w-4 shrink-0 sm:h-6 sm:w-6" />
          </div>
        </div>

        <div className="space-y-1 px-2.5 py-1.5 sm:space-y-2.5 sm:p-4">
          {rows.map((row) => {
            const sum = row.h + row.a;
            const homePct = sum > 0 ? Math.round((row.h / sum) * 100) : 50;
            return (
              <div key={row.label} className="space-y-0.5 sm:space-y-1">
                <div className="flex items-center justify-between text-[9px] font-extrabold tabular-nums leading-tight sm:text-xs">
                  <span className="[color:var(--bs-ink)]">{row.h}{row.suffix ?? ""}</span>
                  <span className="text-[8px] font-bold uppercase tracking-wider [color:var(--bs-ink-muted)] sm:text-[10px] sm:tracking-widest">
                    {row.label}
                  </span>
                  <span className="[color:var(--bs-ink)]">{row.a}{row.suffix ?? ""}</span>
                </div>
                <div className="flex h-1 w-full overflow-hidden rounded-full [background:var(--bs-surface-soft)] sm:h-1.5">
                  <div
                    className="h-full transition-[width] duration-500 ease-out"
                    style={{ width: `${homePct}%`, backgroundColor: "var(--bs-accent)" }}
                  />
                  <div
                    className="h-full transition-[width] duration-500 ease-out"
                    style={{ width: `${100 - homePct}%`, backgroundColor: "var(--bs-accent-bright)", opacity: 0.45 }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function KickDot({ status }: { status: StudioPenaltyKick }) {
  const bg =
    status === "goal"
      ? "var(--bs-accent-bright)"
      : status === "miss"
        ? "var(--bs-red)"
        : "var(--bs-surface-soft)";
  return (
    <span
      className="inline-block h-2.5 w-2.5 rounded-full border [border-color:var(--bs-border)] sm:h-3 sm:w-3"
      style={{ backgroundColor: bg }}
    />
  );
}

export function BroadcastPenaltyBar({ state }: { state: BroadcastStudioState }) {
  const { mounted, phase } = useGraphicPresence(state.graphics.showPenalties, true, 320);
  if (!mounted) return null;

  const ar = state.lang === "ar";
  const homeGoals = state.penalties.home.filter((k) => k === "goal").length;
  const awayGoals = state.penalties.away.filter((k) => k === "goal").length;
  const animCls = phase === "exiting" ? "bs-scorebug-out" : "bs-scorebug-in";

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none flex flex-wrap items-center gap-2 rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-2.5 py-1.5 [box-shadow:var(--bs-shadow)] backdrop-blur-md ${animCls}`}
    >
      <span className="rounded px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest [background:var(--bs-accent)] [color:var(--bs-ink)]">
        {ar ? "ركلات" : "PENS"}
      </span>
      <div className="flex items-center gap-1">
        <span className="font-mono text-[10px] font-black [color:var(--bs-ink)]">{state.home.code}</span>
        {state.penalties.home.map((k, i) => <KickDot key={`h-${i}`} status={k} />)}
        <span className="ms-1 font-mono text-xs font-black tabular-nums [color:var(--bs-accent-bright)]">{homeGoals}</span>
      </div>
      <span className="text-[10px] opacity-40">|</span>
      <div className="flex items-center gap-1">
        <span className="me-1 font-mono text-xs font-black tabular-nums [color:var(--bs-accent-bright)]">{awayGoals}</span>
        {state.penalties.away.map((k, i) => <KickDot key={`a-${i}`} status={k} />)}
        <span className="font-mono text-[10px] font-black [color:var(--bs-ink)]">{state.away.code}</span>
      </div>
    </div>
  );
}

export function BroadcastNewsTicker({ state, raised = false }: { state: BroadcastStudioState; raised?: boolean }) {
  const { mounted, phase } = useGraphicPresence(state.graphics.showTicker, true, 320);
  if (!mounted) return null;

  const ar = state.lang === "ar";
  const label = ar ? state.ticker.labelAr || state.ticker.label : state.ticker.label;
  const text = ar ? state.ticker.textAr || state.ticker.text : state.ticker.text;
  const animCls = phase === "exiting" ? "bs-lower-out" : "bs-lower-in";

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none absolute inset-x-2 z-20 sm:inset-x-4 ${raised ? "bottom-11" : "bottom-2.5"} ${animCls}`}
    >
      <div className="flex items-center overflow-hidden rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] [box-shadow:var(--bs-shadow)] backdrop-blur-md">
        <div className="flex shrink-0 items-center gap-1.5 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider [background:var(--bs-accent)] [color:var(--bs-ink)]">
          <Radio className="h-3 w-3" /> {label}
        </div>
        <div className="relative flex-1 overflow-hidden py-1.5">
          <div className="bs-ticker-track flex w-max whitespace-nowrap text-[11px] font-semibold [color:var(--bs-ink)] sm:text-xs">
            <span className="pe-12">{text}</span>
            <span className="pe-12">{text}</span>
          </div>
        </div>
      </div>
    </div>
  );
}