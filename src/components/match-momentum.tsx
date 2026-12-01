import { type Team } from "@/lib/db";
import { EventIcon } from "@/components/event-icon";
import { TeamCrest } from "@/components/team-crest";
import { useNum, useTx } from "@/lib/auto-translate";

export type MomentumEvent = { minute: number | null; type: string; team_id: string | null };

/** How strongly each event type pushes momentum, and how long its influence lasts (minutes). */
const WEIGHTS: Record<string, number> = {
  goal: 100, penalty_goal: 100, penalty: 100,
  penalty_miss: 55, missed_penalty: 55,
  own_goal: -85, var: 45, assist: 60,
  yellow: -35, second_yellow: -60, red: -75,
  substitution: 20, sub: 20,
};
const SPREAD = 7;

/** Momentum derived automatically from the match events — no manual drawing needed. */
function deriveMomentum(events: MomentumEvent[], total: number, homeId?: string, awayId?: string) {
  const values = new Array(total).fill(0) as number[];
  for (const e of events) {
    if (e.minute == null || !e.team_id) continue;
    const weight = WEIGHTS[e.type];
    if (!weight) continue;
    // positive = home pressure (blue, on top), negative = away pressure (green, below)
    const side = e.team_id === homeId ? 1 : e.team_id === awayId ? -1 : 0;
    if (!side) continue;
    const at = Math.min(Math.max(e.minute, 1), total);
    for (let m = Math.max(1, at - SPREAD); m <= Math.min(total, at + SPREAD); m++) {
      const falloff = 1 - Math.abs(m - at) / (SPREAD + 1);
      values[m - 1] += side * weight * falloff;
    }
  }
  return values.map((v, i) => ({ minute: i + 1, value: Math.max(-100, Math.min(100, Math.round(v))) }));
}

/** Match momentum: brand blue for home, green for away, theme-aware half-time line. */
/** Match momentum with pressure share and half-by-half phase indicators. */
export function MatchMomentum({
  home, away, minutes = 90, events = [],
}: { matchId: string; home: Team | null; away: Team | null; minutes?: number; events?: MomentumEvent[] }) {
  const tx = useTx();
  const num = useNum();
  const total = Math.max(minutes, 90, ...events.map((e) => e.minute ?? 0));
  const list = deriveMomentum(events, total, home?.id, away?.id);
  if (list.every((item) => item.value === 0)) return null;
  const marks = events.filter((e) => e.minute != null && ["goal", "penalty_goal", "own_goal"].includes(e.type));

  // Normalise so the strongest spell fills the chart, then lightly smooth for a clean wave.
  const peak = Math.max(1, ...list.map((x) => Math.abs(x.value)));
  const vals = list.map((_, i) => {
    const w = [list[i - 1]?.value ?? 0, list[i].value * 2, list[i + 1]?.value ?? 0];
    return (w[0] + w[1] + w[2]) / 4 / peak;
  });

  // Compute overall and per-half pressure shares.
  let homeTotal = 0;
  let awayTotal = 0;
  let h1Home = 0;
  let h1Away = 0;
  let h2Home = 0;
  let h2Away = 0;
  for (const item of list) {
    if (item.value > 0) {
      homeTotal += item.value;
      if (item.minute <= 45) h1Home += item.value;
      else h2Home += item.value;
    } else if (item.value < 0) {
      awayTotal += -item.value;
      if (item.minute <= 45) h1Away += -item.value;
      else h2Away += -item.value;
    }
  }
  const sumAll = Math.max(1, homeTotal + awayTotal);
  const homeShare = Math.round((homeTotal / sumAll) * 100);
  const awayShare = 100 - homeShare;
  const phaseWinner = (h: number, a: number) => (h === 0 && a === 0 ? null : h >= a ? "home" : "away");
  const firstHalfLead = phaseWinner(h1Home, h1Away);
  const secondHalfLead = phaseWinner(h2Home, h2Away);

  const W = 300, H = 120, mid = H / 2;
  const x = (i: number) => ((i + 0.5) / total) * W;
  const barW = Math.max(1.5, W / total - 0.8);


  // Stack icons that would overlap (closer than ~5% of the width) into extra rows.
  const lane = (side: "home" | "away") => {
    const list2 = marks.filter((e) => (side === "home" ? e.team_id === home?.id : e.team_id === away?.id))
      .map((e) => ({ e, pos: ((Math.min(e.minute ?? 0, total) - 0.5) / total) * 100 })).sort((a, b) => a.pos - b.pos);
    const rows: number[] = [];
    const placed = list2.map((m) => {
      let r = rows.findIndex((last) => m.pos - last >= 5);
      if (r === -1) { r = rows.length; rows.push(m.pos); } else rows[r] = m.pos;
      return { ...m, row: r };
    });
    const n = Math.max(1, rows.length);
    return (
      <div className="relative" style={{ height: `${n * 18}px` }}>
        {placed.map(({ e, pos, row }, i) => (
          <span key={i} className="absolute -translate-x-1/2" style={{ left: `${pos}%`, [side === "home" ? "bottom" : "top"]: `${row * 18}px` }}>
            <EventIcon type={e.type} className="h-3.5 w-3.5" />
          </span>
        ))}
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tx("Match momentum")}</h3>
        <div className="flex items-center gap-2 text-[0.65rem] font-semibold text-muted-foreground">
          {firstHalfLead && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5">
              <span>{tx("1st half")}</span>
              <span className={`h-2 w-2 rounded-full ${firstHalfLead === "home" ? "bg-primary" : "bg-foreground/70"}`} />
            </span>
          )}
          {secondHalfLead && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5">
              <span>{tx("2nd half")}</span>
              <span className={`h-2 w-2 rounded-full ${secondHalfLead === "home" ? "bg-primary" : "bg-foreground/70"}`} />
            </span>
          )}
        </div>
      </div>

      <div className="mb-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs font-bold">
          <span className="flex min-w-0 items-center gap-1.5 text-primary">
            <TeamCrest name={home?.name} logo={home?.logo_url} className="h-4 w-4 shrink-0" />
            <span className="truncate">{tx(home?.name)}</span>
            <span className="tabular-nums">{num(String(homeShare))}%</span>
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-foreground/80">
            <span className="tabular-nums">{num(String(awayShare))}%</span>
            <span className="truncate">{tx(away?.name)}</span>
            <TeamCrest name={away?.name} logo={away?.logo_url} className="h-4 w-4 shrink-0" />
          </span>
        </div>
        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className="h-full bg-primary transition-all duration-300" style={{ width: `${homeShare}%` }} />
          <div className="h-full bg-foreground/65 transition-all duration-300" style={{ width: `${awayShare}%` }} />
        </div>
      </div>

      <div className="flex items-stretch gap-2">
        <div className="flex w-7 shrink-0 flex-col justify-between">
          <TeamCrest name={home?.name} logo={home?.logo_url} className="h-6 w-6" />
          <TeamCrest name={away?.name} logo={away?.logo_url} className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          {lane("home")}
          <div className="relative my-1 h-36 overflow-hidden rounded-xl border border-border/70 bg-muted/35">
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
              <rect x="0" y="0" width={W} height={mid} className="fill-primary/5" />
              <rect x="0" y={mid} width={W} height={mid} className="fill-foreground/[0.03]" />
              {vals.map((value, i) => {
                if (value === 0) return null;
                const h = Math.max(2, Math.abs(value) * (mid - 6));
                const y = value > 0 ? mid - h : mid;
                return (
                  <rect
                    key={i}
                    x={x(i) - barW / 2}
                    y={y}
                    width={barW}
                    height={h}
                    rx={0.8}
                    className={value > 0 ? "fill-primary" : "fill-foreground/70"}
                  />
                );
              })}
              <line x1="0" x2={W} y1={mid} y2={mid} className="stroke-border" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <line x1={(45 / total) * W} x2={(45 / total) * W} y1="0" y2={H} className="stroke-muted-foreground" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            </svg>
            <span className="absolute bottom-1 left-1.5 text-[0.55rem] font-semibold tabular-nums text-muted-foreground">0&apos;</span>
            <span className="absolute bottom-1 text-[0.55rem] font-bold text-muted-foreground" style={{ left: `calc(${(45 / total) * 100}% + 4px)` }}>HT</span>
            <span className="absolute bottom-1 right-1.5 text-[0.55rem] font-semibold tabular-nums text-muted-foreground">{num(String(total))}&apos;</span>
          </div>
          {lane("away")}
        </div>
      </div>
    </section>
  );
}