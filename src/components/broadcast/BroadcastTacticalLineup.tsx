import { TeamCrest } from "@/components/team-crest";
import {
  FORMATION_COORDS,
  type BroadcastStudioState,
  type StudioLineupMode,
  type StudioTeam,
} from "@/lib/broadcast-studio";
import { useGraphicPresence } from "./use-graphic-presence";

function PitchFormationCard({
  team,
  lang,
  exiting,
  vertical,
}: {
  team: StudioTeam;
  lang: "en" | "ar";
  exiting: boolean;
  vertical: boolean;
}) {
  const ar = lang === "ar";
  const coords = FORMATION_COORDS[team.formation] ?? FORMATION_COORDS["4-3-3"];
  const starters = team.starters.slice(0, 11);
  const teamName = ar ? team.nameAr || team.name : team.name;
  const coachName = ar ? team.coachAr || team.coach : team.coach;

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none mx-auto flex max-h-[90%] w-full flex-col overflow-hidden rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface)] [box-shadow:var(--bs-shadow)] backdrop-blur-md sm:rounded-2xl ${
        vertical ? "max-w-[96%]" : "max-w-[640px]"
      } ${exiting ? "bs-pitch-out" : "bs-pitch-in"}`}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-2.5 py-1.5 sm:px-4 sm:py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-5 w-1 shrink-0 rounded-full sm:h-7 sm:w-1.5" style={{ backgroundColor: team.color || "var(--bs-accent)" }} />
          <TeamCrest logo={team.logoUrl} name={team.name} className="h-5 w-5 shrink-0 sm:h-8 sm:w-8" />
          <div className="min-w-0">
            <div className="text-[8px] font-bold uppercase tracking-widest [color:var(--bs-accent-bright)] sm:text-[10px]">
              {ar ? "التشكيلة الأساسية" : "STARTING XI"}
            </div>
            <div className="truncate text-xs font-black [color:var(--bs-ink)] sm:text-base">{teamName}</div>
          </div>
        </div>
        <div className="shrink-0 text-end">
          <span className="inline-block rounded-md px-1.5 py-0.5 font-mono text-[10px] font-black [background:var(--bs-accent)] [color:var(--bs-ink)] sm:px-2 sm:text-xs">
            {team.formation}
          </span>
          {coachName && (
            <div className="mt-0.5 hidden text-[10px] font-medium [color:var(--bs-ink-muted)] sm:block">
              {ar ? `المدرب: ${coachName}` : `Coach: ${coachName}`}
            </div>
          )}
        </div>
      </div>

      {/* Tactical Pitch */}
      <div
        className={`relative min-h-[120px] w-full flex-1 overflow-hidden ${vertical ? "h-[260px] sm:h-[330px]" : "h-[145px] sm:h-[260px]"}`}
        style={{
          backgroundImage:
            "repeating-linear-gradient(180deg, var(--bs-pitch-stripe) 0 10%, transparent 10% 20%), linear-gradient(180deg, var(--bs-pitch-top), var(--bs-pitch-bottom))",
        }}
      >
        {/* Pitch Lines */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-35" viewBox="0 0 100 100" preserveAspectRatio="none">
          <rect x="4" y="4" width="92" height="92" fill="none" stroke="currentColor" strokeWidth="0.45" />
          <line x1="4" y1="50" x2="96" y2="50" stroke="currentColor" strokeWidth="0.4" />
          <circle cx="50" cy="50" r="10" fill="none" stroke="currentColor" strokeWidth="0.4" />
          <rect x="26" y="4" width="48" height="14" fill="none" stroke="currentColor" strokeWidth="0.4" />
          <rect x="26" y="82" width="48" height="14" fill="none" stroke="currentColor" strokeWidth="0.4" />
        </svg>

        {/* Players */}
        {starters.map((player, idx) => {
          const slot = coords[idx] ?? { x: 50, y: 50, pos: player.position };
          const isGk = idx === 0 || player.position.toUpperCase() === "GK";
          const label = ar ? player.nameAr || player.name : player.name.split(" ").slice(-1)[0] || player.name;
          return (
            <div
              key={player.id}
              className="bs-player-pop absolute flex flex-col items-center"
              style={{
                left: `${slot.x}%`,
                top: `${slot.y}%`,
                animationDelay: `${idx * 45}ms`,
              }}
            >
              <div
                className="relative flex h-5 w-5 items-center justify-center rounded-full border text-[9px] font-black shadow-md sm:h-7 sm:w-7 sm:border-2 sm:text-[11px]"
                style={{
                  backgroundColor: isGk ? "var(--bs-surface-strong)" : team.color || "var(--bs-accent)",
                  borderColor: isGk ? "var(--bs-accent-bright)" : "var(--bs-ink)",
                  color: isGk ? "var(--bs-ink)" : "oklch(0.12 0.01 260)",
                }}
              >
                {player.number}
                {player.captain && (
                  <span className="absolute -end-1 -top-1 rounded-full [background:var(--bs-gold)] px-0.5 text-[7px] font-black [color:var(--bs-surface-strong)] sm:-end-1.5 sm:-top-1.5 sm:px-1 sm:text-[8px]">
                    C
                  </span>
                )}
              </div>
              <span className="mt-0.5 max-w-[54px] truncate rounded px-1 py-0.5 text-[7px] font-bold [background:var(--bs-surface-strong)] [color:var(--bs-ink)] sm:max-w-[78px] sm:px-1.5 sm:text-[9px]">
                {label}
              </span>
            </div>
          );
        })}
      </div>

      {/* Bench Strip */}
      {team.bench.length > 0 && (
        <div className="flex items-center gap-2 overflow-hidden border-t [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-3 py-1.5 text-[10px]">
          <span className="shrink-0 font-black uppercase tracking-wider [color:var(--bs-accent-bright)]">
            {ar ? "البدلاء" : "SUBS"}
          </span>
          <span className="truncate [color:var(--bs-ink-muted)]">
            {team.bench.map((b) => `${b.number} ${ar ? b.nameAr || b.name : b.name}`).join("  ·  ")}
          </span>
        </div>
      )}
    </div>
  );
}

function SplitLineupCard({
  state,
  exiting,
  vertical,
}: {
  state: BroadcastStudioState;
  exiting: boolean;
  vertical: boolean;
}) {
  const ar = state.lang === "ar";
  const renderCol = (team: StudioTeam) => (
    <div className="min-w-0 flex-1 overflow-hidden rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface)] backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 border-b [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-5 w-1 shrink-0 rounded-full" style={{ backgroundColor: team.color || "var(--bs-accent)" }} />
          <TeamCrest logo={team.logoUrl} name={team.name} className="h-6 w-6 shrink-0" />
          <span className="truncate text-xs font-black [color:var(--bs-ink)]">{ar ? team.nameAr || team.name : team.name}</span>
        </div>
        <span className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-black [background:var(--bs-accent)] [color:var(--bs-ink)]">
          {team.formation}
        </span>
      </div>
      <div className="divide-y [border-color:var(--bs-border)] px-3 py-1">
        {team.starters.slice(0, 11).map((p) => (
          <div key={p.id} className="flex items-center gap-2 py-0.5 text-[11px]">
            <span className="w-5 shrink-0 text-center font-mono text-[10px] font-extrabold [color:var(--bs-accent-bright)]">{p.number}</span>
            <span className="min-w-0 flex-1 truncate font-semibold [color:var(--bs-ink)]">
              {ar ? p.nameAr || p.name : p.name}
              {p.captain ? " (C)" : ""}
            </span>
            <span className="shrink-0 text-[9px] font-bold uppercase [color:var(--bs-ink-muted)]">{p.position}</span>
          </div>
        ))}
      </div>
      {team.coach && (
        <div className="border-t [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-3 py-1 text-[10px] [color:var(--bs-ink-muted)]">
          {ar ? `المدرب: ${team.coachAr || team.coach}` : `Coach: ${team.coach}`}
        </div>
      )}
    </div>
  );

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none mx-auto grid w-full gap-3 ${
        vertical ? "max-w-[94%] grid-cols-1" : "max-w-[780px] grid-cols-2"
      } ${exiting ? "bs-pitch-out" : "bs-pitch-in"}`}
    >
      {renderCol(state.home)}
      {renderCol(state.away)}
    </div>
  );
}

function LineupTicker({ state, exiting }: { state: BroadcastStudioState; exiting: boolean }) {
  const ar = state.lang === "ar";
  const homeText = `${ar ? state.home.nameAr || state.home.name : state.home.name} (${state.home.formation}): ${state.home.starters
    .map((p) => `${p.number} ${ar ? p.nameAr || p.name : p.name}${p.captain ? " (C)" : ""}`)
    .join(" · ")}`;
  const awayText = `${ar ? state.away.nameAr || state.away.name : state.away.name} (${state.away.formation}): ${state.away.starters
    .map((p) => `${p.number} ${ar ? p.nameAr || p.name : p.name}${p.captain ? " (C)" : ""}`)
    .join(" · ")}`;
  const line = `${homeText}    ◆    ${awayText}    ◆    `;

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none flex w-full items-center overflow-hidden rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] [box-shadow:var(--bs-shadow)] ${
        exiting ? "bs-lower-out" : "bs-lower-in"
      }`}
    >
      <div className="shrink-0 px-3 py-2 text-[10px] font-black uppercase tracking-widest [background:var(--bs-accent)] [color:var(--bs-ink)]">
        {ar ? "التشكيلات" : "LINEUPS"}
      </div>
      <div className="relative flex-1 overflow-hidden py-2">
        <div className="bs-ticker-track flex w-max whitespace-nowrap text-xs font-semibold [color:var(--bs-ink)]">
          <span className="pe-8">{line}</span>
          <span className="pe-8">{line}</span>
        </div>
      </div>
    </div>
  );
}

export function BroadcastTacticalLineup({ state }: { state: BroadcastStudioState }) {
  const mode: StudioLineupMode = state.graphics.lineupMode;
  const { mounted, phase, current } = useGraphicPresence(mode !== "none", mode !== "none" ? mode : null, 400);
  if (!mounted || !current) return null;

  const exiting = phase === "exiting";
  const vertical = state.format === "9x16";

  if (current === "ticker") {
    return (
      <div className="absolute inset-x-4 bottom-4 z-20">
        <LineupTicker state={state} exiting={exiting} />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-4">
      {current === "pitch-home" && <PitchFormationCard team={state.home} lang={state.lang} exiting={exiting} vertical={vertical} />}
      {current === "pitch-away" && <PitchFormationCard team={state.away} lang={state.lang} exiting={exiting} vertical={vertical} />}
      {current === "split" && <SplitLineupCard state={state} exiting={exiting} vertical={vertical} />}
    </div>
  );
}