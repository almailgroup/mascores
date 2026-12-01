import { TeamCrest } from "@/components/team-crest";
import type { BroadcastStudioState } from "@/lib/broadcast-studio";
import { useGraphicPresence } from "./use-graphic-presence";

export function BroadcastGoalStinger({ state }: { state: BroadcastStudioState }) {
  const stinger = state.graphics.activeGoalStinger;
  const { mounted, phase, current } = useGraphicPresence(stinger !== null, stinger, 440);
  if (!mounted || !current) return null;

  const ar = state.lang === "ar";
  const team = current.side === "home" ? state.home : state.away;
  const teamName = ar ? team.nameAr || team.name : team.name;
  const accent = team.color && team.color !== "#ffffff" ? team.color : "var(--bs-accent)";
  const animCls = phase === "exiting" ? "bs-goal-out" : "bs-goal-in";
  const vertical = state.format === "9x16";

  if (current.style === "stadium-ribbon") {
    return (
      <div dir={ar ? "rtl" : "ltr"} className={`pointer-events-none absolute inset-x-0 bottom-14 z-30 px-4 ${animCls}`}>
        <div className="relative mx-auto flex max-w-[680px] items-center gap-4 overflow-hidden rounded-2xl border-2 [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-5 py-3.5 [box-shadow:var(--bs-shadow)]">
          <div
            className="pointer-events-none absolute inset-y-0 start-0 w-2"
            style={{ backgroundColor: accent }}
          />
          <div
            className="bs-goal-sheen pointer-events-none absolute inset-y-0 w-1/3"
            style={{ background: "linear-gradient(90deg, transparent, oklch(1 0 0 / 32%), transparent)" }}
          />
          <TeamCrest logo={team.logoUrl} name={team.name} className="h-12 w-12 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span
                className="rounded px-2 py-0.5 text-[11px] font-black uppercase tracking-widest [color:var(--bs-ink)]"
                style={{ backgroundColor: accent }}
              >
                {ar ? "هدف!" : "GOAL!"}
              </span>
              <span className="text-xs font-bold uppercase tracking-wider [color:var(--bs-ink-muted)]">{teamName}</span>
              {current.minute && (
                <span className="font-mono text-xs font-black [color:var(--bs-accent-bright)]">{current.minute}'</span>
              )}
            </div>
            <div className="mt-1 truncate text-lg font-black tracking-tight [color:var(--bs-ink)] sm:text-2xl">
              {current.number ? `#${current.number} ` : ""}
              {current.scorer || (ar ? "مسجل الهدف" : "Goal Scorer")}
            </div>
            {current.assist && (
              <div className="truncate text-xs font-semibold [color:var(--bs-ink-muted)]">
                {ar ? `صناعة: ${current.assist}` : `Assist: ${current.assist}`}
              </div>
            )}
          </div>
          <div className="shrink-0 font-mono text-2xl font-black tabular-nums [color:var(--bs-ink)] sm:text-3xl">
            {state.home.score} - {state.away.score}
          </div>
        </div>
      </div>
    );
  }

  if (current.style === "broadcast-flash") {
    return (
      <div dir={ar ? "rtl" : "ltr"} className={`pointer-events-none absolute inset-x-0 top-1/2 z-30 -translate-y-1/2 px-4 ${animCls}`}>
        <div
          className="relative mx-auto max-w-[640px] overflow-hidden rounded-xl border [border-color:var(--bs-border)] px-6 py-4 text-center [box-shadow:var(--bs-shadow)]"
          style={{
            background: `linear-gradient(115deg, var(--bs-surface-strong) 0%, color-mix(in oklab, ${accent} 38%, var(--bs-surface-strong)) 50%, var(--bs-surface-strong) 100%)`,
          }}
        >
          <div
            className="bs-goal-sheen pointer-events-none absolute inset-y-0 w-1/3"
            style={{ background: "linear-gradient(90deg, transparent, oklch(1 0 0 / 40%), transparent)" }}
          />
          <div className="flex items-center justify-center gap-3">
            <TeamCrest logo={team.logoUrl} name={team.name} className="h-9 w-9" />
            <span className="text-3xl font-black uppercase tracking-[0.22em] [color:var(--bs-ink)] sm:text-4xl">
              {ar ? "هـدف" : "GOAL"}
            </span>
            {current.minute && (
              <span className="rounded-md [background:var(--bs-surface)] px-2 py-0.5 font-mono text-sm font-black [color:var(--bs-accent-bright)]">
                {current.minute}'
              </span>
            )}
          </div>
          <div className="mt-2 text-base font-extrabold [color:var(--bs-ink)] sm:text-xl">
            {current.number ? `${current.number} · ` : ""}
            {current.scorer || (ar ? "مسجل الهدف" : "Goal Scorer")}
          </div>
          {current.assist && (
            <div className="mt-0.5 text-xs font-semibold [color:var(--bs-ink-muted)]">
              {ar ? `تمريرة حاسمة: ${current.assist}` : `Assisted by ${current.assist}`}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* Default: Dynamic Wipe Burst */
  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-4 ${animCls}`}
      style={{
        background: `radial-gradient(circle at 50% 45%, color-mix(in oklab, ${accent} 48%, transparent), oklch(0.06 0.015 260 / 84%) 72%)`,
      }}
    >
      <div className="relative flex w-full max-w-[660px] flex-col items-center overflow-hidden rounded-3xl border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-6 py-6 text-center [box-shadow:var(--bs-shadow)]">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-1.5"
          style={{ background: `linear-gradient(90deg, transparent, ${accent}, var(--bs-accent-bright), transparent)` }}
        />
        <div
          className="bs-goal-sheen pointer-events-none absolute inset-y-0 w-1/3"
          style={{ background: "linear-gradient(90deg, transparent, oklch(1 0 0 / 34%), transparent)" }}
        />
        <div className="flex items-center gap-2.5">
          <TeamCrest logo={team.logoUrl} name={team.name} className={vertical ? "h-10 w-10" : "h-12 w-12"} />
          <span className="text-xs font-extrabold uppercase tracking-[0.22em] [color:var(--bs-accent-bright)]">
            {teamName}
          </span>
        </div>
        <div className={`mt-1 font-black uppercase tracking-[0.18em] [color:var(--bs-ink)] ${vertical ? "text-4xl" : "text-5xl sm:text-6xl"}`}>
          {ar ? "هدف!" : "GOAL!"}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-base font-extrabold [color:var(--bs-ink)] sm:text-xl">
          {current.number && (
            <span className="rounded-lg px-2 py-0.5 font-mono text-sm font-black [color:var(--bs-ink)]" style={{ backgroundColor: accent }}>
              #{current.number}
            </span>
          )}
          <span>{current.scorer || (ar ? "مسجل الهدف" : "Goal Scorer")}</span>
          {current.minute && (
            <span className="font-mono text-sm font-black [color:var(--bs-accent-bright)]">{current.minute}'</span>
          )}
        </div>
        {current.assist && (
          <div className="mt-1 text-xs font-semibold [color:var(--bs-ink-muted)]">
            {ar ? `صناعة: ${current.assist}` : `Assist: ${current.assist}`}
          </div>
        )}
        <div className="mt-3 flex items-center gap-3 rounded-full border [border-color:var(--bs-border)] [background:var(--bs-surface)] px-4 py-1 font-mono text-sm font-black tabular-nums [color:var(--bs-ink)]">
          <span>{state.home.code}</span>
          <span className="text-base [color:var(--bs-accent-bright)]">
            {state.home.score} - {state.away.score}
          </span>
          <span>{state.away.code}</span>
        </div>
      </div>
    </div>
  );
}