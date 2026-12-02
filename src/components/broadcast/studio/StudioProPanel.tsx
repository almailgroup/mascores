import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Check, Download, Loader2, Newspaper, RotateCcw, Search, Target, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  FORMATION_COORDS,
  type BroadcastStudioState,
  type StudioFormation,
  type StudioPenaltyKick,
  type StudioPlayer,
} from "@/lib/broadcast-studio";
import { TeamCrest } from "@/components/team-crest";
import { toast } from "sonner";

const fieldCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-base text-foreground outline-none focus:border-primary sm:text-xs";

const VALID_FORMATIONS: StudioFormation[] = ["4-3-3", "4-2-3-1", "3-5-2", "4-4-2", "5-3-2", "3-4-3"];

export function StudioProPanel({
  state,
  update,
}: {
  state: BroadcastStudioState;
  update: (fn: (cur: BroadcastStudioState) => BroadcastStudioState) => void;
}) {
  const [search, setSearch] = useState("");
  const [importingId, setImportingId] = useState<string | null>(null);

  const matchesQ = useQuery({
    queryKey: ["studio-import-matches"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("matches")
        .select("id, status, kickoff_at, home_score, away_score, home_formation, away_formation, home:home_team_id(id,name,name_ar,short_name,logo_url), away:away_team_id(id,name,name_ar,short_name,logo_url), competition:competition_id(name,name_ar,logo_url)")
        .order("kickoff_at", { ascending: false, nullsFirst: false })
        .limit(50);
      return (data ?? []) as unknown as {
        id: string;
        status: string;
        kickoff_at: string | null;
        home_score: number | null;
        away_score: number | null;
        home_formation: string | null;
        away_formation: string | null;
        home: { id: string; name: string; name_ar: string | null; short_name: string | null; logo_url: string | null } | null;
        away: { id: string; name: string; name_ar: string | null; short_name: string | null; logo_url: string | null } | null;
        competition: { name: string; name_ar: string | null; logo_url: string | null } | null;
      }[];
    },
  });

  const filteredMatches = (matchesQ.data ?? []).filter((m) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [m.home?.name, m.home?.name_ar, m.away?.name, m.away?.name_ar, m.competition?.name]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(q);
  }).slice(0, 12);

  const importMatch = async (match: (typeof filteredMatches)[number]) => {
    setImportingId(match.id);
    try {
      const { data: lineupRows } = await supabase
        .from("match_lineups")
        .select("team_id, is_starting, shirt_number, position_code, player:player_id(id,name,name_ar,position,shirt_number,photo_url)")
        .eq("match_id", match.id);

      const buildSquad = (teamId: string | undefined, fallbackForm: string | null, prevStarters: StudioPlayer[], prevBench: StudioPlayer[]) => {
        const form: StudioFormation = VALID_FORMATIONS.includes(fallbackForm as StudioFormation)
          ? (fallbackForm as StudioFormation)
          : "4-3-3";
        const coords = FORMATION_COORDS[form];
        const rows = ((lineupRows ?? []) as unknown as {
          team_id: string;
          is_starting: boolean;
          shirt_number: number | null;
          position_code: string | null;
          player: { id: string; name: string; name_ar: string | null; position: string | null; shirt_number: number | null; photo_url: string | null } | null;
        }[]).filter((r) => r.team_id === teamId && r.player);
        if (rows.length === 0) return { form, starters: prevStarters, bench: prevBench };
        const toPlayer = (r: (typeof rows)[number], idx: number): StudioPlayer => ({
          id: r.player!.id,
          name: r.player!.name,
          nameAr: r.player!.name_ar ?? r.player!.name,
          number: r.shirt_number ?? r.player!.shirt_number ?? idx + 1,
          position: r.position_code || r.player!.position || coords[idx]?.pos || "MF",
          photoUrl: r.player!.photo_url ?? null,
        });
        const starters = rows.filter((r) => r.is_starting).slice(0, 11).map(toPlayer);
        const bench = rows.filter((r) => !r.is_starting).slice(0, 12).map(toPlayer);
        return { form, starters: starters.length ? starters : prevStarters, bench };
      };

      const codeOf = (t: { name: string; short_name: string | null } | null, fb: string) =>
        (t?.short_name?.trim() || t?.name.replace(/^al\s+/i, "").slice(0, 3) || fb).toUpperCase().slice(0, 4);

      update((cur) => {
        const homeSq = buildSquad(match.home?.id, match.home_formation, cur.home.starters, cur.home.bench);
        const awaySq = buildSquad(match.away?.id, match.away_formation, cur.away.starters, cur.away.bench);
        return {
          ...cur,
          competition: {
            ...cur.competition,
            name: match.competition?.name ?? cur.competition.name,
            nameAr: match.competition?.name_ar ?? match.competition?.name ?? cur.competition.nameAr,
            logoUrl: match.competition?.logo_url ?? cur.competition.logoUrl,
          },
          home: {
            ...cur.home,
            name: match.home?.name ?? cur.home.name,
            nameAr: match.home?.name_ar ?? match.home?.name ?? cur.home.nameAr,
            code: codeOf(match.home, cur.home.code),
            logoUrl: match.home?.logo_url ?? cur.home.logoUrl,
            score: match.home_score ?? 0,
            formation: homeSq.form,
            starters: homeSq.starters,
            bench: homeSq.bench,
          },
          away: {
            ...cur.away,
            name: match.away?.name ?? cur.away.name,
            nameAr: match.away?.name_ar ?? match.away?.name ?? cur.away.nameAr,
            code: codeOf(match.away, cur.away.code),
            logoUrl: match.away?.logo_url ?? cur.away.logoUrl,
            score: match.away_score ?? 0,
            formation: awaySq.form,
            starters: awaySq.starters,
            bench: awaySq.bench,
          },
        };
      });
      toast.success(`Imported ${match.home?.name ?? "Home"} vs ${match.away?.name ?? "Away"} into studio`);
    } catch {
      toast.error("Could not import match");
    } finally {
      setImportingId(null);
    }
  };

  const cycleKick = (side: "home" | "away", index: number) => {
    const order: StudioPenaltyKick[] = ["pending", "goal", "miss"];
    update((cur) => {
      const list = [...cur.penalties[side]];
      const curVal = list[index] ?? "pending";
      list[index] = order[(order.indexOf(curVal) + 1) % order.length]!;
      return { ...cur, penalties: { ...cur.penalties, [side]: list } };
    });
  };

  const statRows: { label: string; hKey: keyof BroadcastStudioState["stats"]; aKey: keyof BroadcastStudioState["stats"] }[] = [
    { label: "Total Shots", hKey: "shotsHome", aKey: "shotsAway" },
    { label: "Shots on Target", hKey: "onTargetHome", aKey: "onTargetAway" },
    { label: "Corners", hKey: "cornersHome", aKey: "cornersAway" },
    { label: "Fouls", hKey: "foulsHome", aKey: "foulsAway" },
  ];

  return (
    <div className="space-y-4">
      {/* 1. Live Match Stats Overlay */}
      <div className="space-y-3 rounded-2xl border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            <BarChart3 className="h-4 w-4 text-primary" /> Live Match Stats Card
          </div>
          <button
            type="button"
            onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, showStats: !c.graphics.showStats } }))}
            className={`h-9 rounded-full px-4 text-xs font-bold ${
              state.graphics.showStats ? "bg-primary text-primary-foreground" : "border border-border bg-background hover:bg-accent"
            }`}
          >
            {state.graphics.showStats ? "Hide Stats (Outro)" : "Show Stats ON AIR"}
          </button>
        </div>

        <div className="space-y-1.5 rounded-xl border border-border bg-background p-3">
          <div className="flex items-center justify-between text-xs font-bold">
            <span>{state.home.code} {state.stats.possessionHome}%</span>
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Possession</span>
            <span>{100 - state.stats.possessionHome}% {state.away.code}</span>
          </div>
          <input
            type="range"
            min={15}
            max={85}
            value={state.stats.possessionHome}
            onChange={(e) => update((c) => ({ ...c, stats: { ...c.stats, possessionHome: Number(e.target.value) } }))}
            className="w-full accent-primary"
            aria-label="Home possession percentage"
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {statRows.map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => update((c) => ({ ...c, stats: { ...c.stats, [row.hKey]: Math.max(0, c.stats[row.hKey] - 1) } }))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-sm font-bold"
                >
                  -
                </button>
                <span className="w-6 text-center font-mono text-sm font-black tabular-nums">{state.stats[row.hKey]}</span>
                <button
                  type="button"
                  onClick={() => update((c) => ({ ...c, stats: { ...c.stats, [row.hKey]: c.stats[row.hKey] + 1 } }))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground"
                >
                  +
                </button>
              </div>
              <span className="text-center text-[11px] font-bold text-muted-foreground">{row.label}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => update((c) => ({ ...c, stats: { ...c.stats, [row.aKey]: Math.max(0, c.stats[row.aKey] - 1) } }))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-sm font-bold"
                >
                  -
                </button>
                <span className="w-6 text-center font-mono text-sm font-black tabular-nums">{state.stats[row.aKey]}</span>
                <button
                  type="button"
                  onClick={() => update((c) => ({ ...c, stats: { ...c.stats, [row.aKey]: c.stats[row.aKey] + 1 } }))}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground"
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Penalty Shootout Tracker */}
      <div className="space-y-3 rounded-2xl border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            <Target className="h-4 w-4 text-primary" /> Penalty Shootout Bar
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                update((c) => ({
                  ...c,
                  penalties: {
                    home: [...c.penalties.home, "pending"],
                    away: [...c.penalties.away, "pending"],
                  },
                }))
              }
              className="h-8 rounded-full border border-border bg-background px-3 text-xs font-bold hover:bg-accent"
            >
              + Round
            </button>
            <button
              type="button"
              onClick={() =>
                update((c) => ({
                  ...c,
                  penalties: {
                    home: ["pending", "pending", "pending", "pending", "pending"],
                    away: ["pending", "pending", "pending", "pending", "pending"],
                  },
                }))
              }
              className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-background px-2.5 text-xs font-bold hover:bg-accent"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
            <button
              type="button"
              onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, showPenalties: !c.graphics.showPenalties } }))}
              className={`h-8 rounded-full px-3.5 text-xs font-bold ${
                state.graphics.showPenalties ? "bg-primary text-primary-foreground" : "border border-border bg-background hover:bg-accent"
              }`}
            >
              {state.graphics.showPenalties ? "ON AIR" : "Show"}
            </button>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">Tap any kick circle to cycle: Pending → Scored → Missed.</p>
        {(["home", "away"] as const).map((side) => (
          <div key={side} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-background p-2.5">
            <span className="w-16 shrink-0 truncate text-xs font-black">{state[side].code}</span>
            <div className="flex flex-wrap gap-1.5">
              {state.penalties[side].map((k, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => cycleKick(side, idx)}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full border text-xs font-black transition active:scale-95 ${
                    k === "goal"
                      ? "border-primary bg-primary text-primary-foreground"
                      : k === "miss"
                        ? "border-destructive bg-destructive text-destructive-foreground"
                        : "border-border bg-muted text-muted-foreground"
                  }`}
                  aria-label={`${state[side].name} kick ${idx + 1}: ${k}`}
                >
                  {k === "goal" ? <Check className="h-4 w-4" /> : k === "miss" ? <X className="h-4 w-4" /> : idx + 1}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* 3. Breaking News / Scrolling Bottom Ticker */}
      <div className="space-y-2.5 rounded-2xl border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            <Newspaper className="h-4 w-4 text-primary" /> Breaking News Ticker
          </div>
          <button
            type="button"
            onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, showTicker: !c.graphics.showTicker } }))}
            className={`h-9 rounded-full px-4 text-xs font-bold ${
              state.graphics.showTicker ? "bg-primary text-primary-foreground" : "border border-border bg-background hover:bg-accent"
            }`}
          >
            {state.graphics.showTicker ? "Hide Ticker (Outro)" : "Show Ticker ON AIR"}
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            className={fieldCls}
            placeholder="Badge EN (e.g. LIVE DESK)"
            value={state.ticker.label}
            onChange={(e) => update((c) => ({ ...c, ticker: { ...c.ticker, label: e.target.value } }))}
          />
          <input
            className={fieldCls}
            dir="rtl"
            placeholder="شارة الشريط (AR)"
            value={state.ticker.labelAr}
            onChange={(e) => update((c) => ({ ...c, ticker: { ...c.ticker, labelAr: e.target.value } }))}
          />
        </div>
        <input
          className={fieldCls}
          placeholder="Scrolling ticker message (EN)"
          value={state.ticker.text}
          onChange={(e) => update((c) => ({ ...c, ticker: { ...c.ticker, text: e.target.value } }))}
        />
        <input
          className={fieldCls}
          dir="rtl"
          placeholder="نص الشريط المتحرك (AR)"
          value={state.ticker.textAr}
          onChange={(e) => update((c) => ({ ...c, ticker: { ...c.ticker, textAr: e.target.value } }))}
        />
      </div>

      {/* 4. One-Tap Match Importer (Standalone copy — never modifies DB) */}
      <div className="space-y-2.5 rounded-2xl border border-border bg-card p-3.5">
        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          <Download className="h-4 w-4 text-primary" /> Quick Import From MaScores Match
        </div>
        <p className="text-[11px] text-muted-foreground">
          Copy teams, crests, score & lineups into your standalone studio with one tap. Your changes never alter the match database.
        </p>
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search club or competition to import…"
            className={`${fieldCls} ps-9`}
          />
        </div>
        <div className="max-h-52 space-y-1.5 overflow-y-auto">
          {filteredMatches.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={importingId === m.id}
              onClick={() => void importMatch(m)}
              className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-background px-3 py-2 text-start transition hover:border-primary/60 hover:bg-primary/5"
            >
              <TeamCrest name={m.home?.name} logo={m.home?.logo_url} className="h-6 w-6 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold">
                  {m.home?.name ?? "TBD"} vs {m.away?.name ?? "TBD"}
                </div>
                <div className="truncate text-[10px] text-muted-foreground">{m.competition?.name ?? ""}</div>
              </div>
              <TeamCrest name={m.away?.name} logo={m.away?.logo_url} className="h-6 w-6 shrink-0" />
              {importingId === m.id ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : <Download className="h-3.5 w-3.5 text-primary" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}