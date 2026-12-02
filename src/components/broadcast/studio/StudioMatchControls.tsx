import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Minus, Pause, Play, Plus, RotateCcw, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { uploadMedia } from "@/components/admin/upload";
import {
  computeStudioClockSeconds,
  STUDIO_THEMES,
  type BroadcastStudioState,
  type StudioPeriod,
  type StudioTeam,
} from "@/lib/broadcast-studio";
import { toast } from "sonner";

const PERIODS: StudioPeriod[] = ["PRE", "1H", "HT", "2H", "ET1", "ET2", "PEN", "FT"];

const fieldCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-base text-foreground outline-none focus:border-primary sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs";

export function StudioMatchControls({
  state,
  update,
  allowSponsor,
}: {
  state: BroadcastStudioState;
  update: (fn: (cur: BroadcastStudioState) => BroadcastStudioState) => void;
  allowSponsor: boolean;
}) {
  const [minInput, setMinInput] = useState("0");
  const [secInput, setSecInput] = useState("0");
  const [uploading, setUploading] = useState<string | null>(null);

  const clubsQ = useQuery({
    queryKey: ["studio-clubs-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("teams")
        .select("id,name,name_ar,short_name,logo_url")
        .order("name")
        .limit(200);
      return data ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const toggleClock = () => {
    const now = Date.now();
    update((cur) => {
      if (cur.clock.running) {
        const elapsed = computeStudioClockSeconds(cur.clock, now);
        return { ...cur, clock: { ...cur.clock, seconds: elapsed, running: false, startedAt: null } };
      }
      const nextPeriod = cur.clock.period === "PRE" || cur.clock.period === "HT" ? "1H" : cur.clock.period;
      return { ...cur, clock: { ...cur.clock, running: true, startedAt: now, period: nextPeriod } };
    });
  };

  const applyManualClock = () => {
    const m = Math.max(0, Math.min(180, Number.parseInt(minInput, 10) || 0));
    const s = Math.max(0, Math.min(59, Number.parseInt(secInput, 10) || 0));
    const now = Date.now();
    update((cur) => ({
      ...cur,
      clock: { ...cur.clock, seconds: m * 60 + s, startedAt: cur.clock.running ? now : null },
    }));
  };

  const uploadLogo = async (target: "home" | "away" | "competition", file: File) => {
    setUploading(target);
    try {
      const bucket = target === "competition" ? "competition-logos" : "team-logos";
      const url = await uploadMedia(bucket, file, "broadcast");
      if (!url) return;
      update((cur) =>
        target === "competition"
          ? { ...cur, competition: { ...cur.competition, logoUrl: url } }
          : { ...cur, [target]: { ...cur[target], logoUrl: url } },
      );
      toast.success("Logo uploaded");
    } catch {
      toast.error("Upload failed");
    } finally {
      setUploading(null);
    }
  };

  const applyClubPreset = (side: "home" | "away", teamId: string) => {
    const club = clubsQ.data?.find((c) => c.id === teamId);
    if (!club) return;
    const code = (club.short_name?.trim() || club.name.replace(/^al\s+/i, "").slice(0, 3)).toUpperCase().slice(0, 4);
    update((cur) => ({
      ...cur,
      [side]: {
        ...cur[side],
        name: club.name,
        nameAr: club.name_ar ?? club.name,
        code,
        logoUrl: club.logo_url ?? cur[side].logoUrl,
      },
    }));
  };

  const renderTeamCard = (side: "home" | "away", team: StudioTeam) => (
    <div className="space-y-2.5 rounded-xl border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {side === "home" ? "Home Team" : "Away Team"}
        </span>
        <select
          value=""
          onChange={(e) => applyClubPreset(side, e.target.value)}
          className="max-w-[160px] rounded-md border border-border bg-background px-2 py-1 text-[11px] text-foreground"
          aria-label={`Pick ${side} club`}
        >
          <option value="">Quick pick club…</option>
          {clubsQ.data?.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      {/* Score & Red Cards */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-1">
          <button
            type="button"
            onClick={() => update((c) => ({ ...c, [side]: { ...c[side], score: Math.max(0, c[side].score - 1) } }))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-accent"
            aria-label={`Decrease ${side} score`}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[2.2ch] text-center font-mono text-lg font-black tabular-nums">{team.score}</span>
          <button
            type="button"
            onClick={() => update((c) => ({ ...c, [side]: { ...c[side], score: c[side].score + 1 } }))}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground"
            aria-label={`Increase ${side} score`}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-xs">
          <span className="text-[11px] text-muted-foreground">Reds</span>
          <button
            type="button"
            onClick={() => update((c) => ({ ...c, [side]: { ...c[side], redCards: Math.max(0, c[side].redCards - 1) } }))}
            className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-accent"
          >
            -
          </button>
          <span className="font-mono font-bold">{team.redCards}</span>
          <button
            type="button"
            onClick={() => update((c) => ({ ...c, [side]: { ...c[side], redCards: Math.min(4, c[side].redCards + 1) } }))}
            className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-accent"
          >
            +
          </button>
        </div>

        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          Color
          <input
            type="color"
            value={team.color}
            onChange={(e) => update((c) => ({ ...c, [side]: { ...c[side], color: e.target.value } }))}
            className="h-7 w-7 cursor-pointer rounded border border-border bg-transparent"
          />
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <input
          className={`${fieldCls} col-span-2`}
          placeholder="Team name (EN)"
          value={team.name}
          onChange={(e) => update((c) => ({ ...c, [side]: { ...c[side], name: e.target.value } }))}
        />
        <input
          className={fieldCls}
          placeholder="Code"
          maxLength={4}
          value={team.code}
          onChange={(e) => update((c) => ({ ...c, [side]: { ...c[side], code: e.target.value.toUpperCase() } }))}
        />
      </div>
      <input
        className={fieldCls}
        dir="rtl"
        placeholder="اسم الفريق (AR)"
        value={team.nameAr}
        onChange={(e) => update((c) => ({ ...c, [side]: { ...c[side], nameAr: e.target.value } }))}
      />
      <div className="flex items-center gap-2">
        <input
          className={fieldCls}
          placeholder="Crest URL (or upload)"
          value={team.logoUrl ?? ""}
          onChange={(e) => update((c) => ({ ...c, [side]: { ...c[side], logoUrl: e.target.value || null } }))}
        />
        <label className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold hover:bg-accent">
          <Upload className="h-3.5 w-3.5" />
          {uploading === side ? "…" : "Upload"}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadLogo(side, f);
            }}
          />
        </label>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* On-Air Visibility & Theme */}
      <div className="rounded-xl border border-border bg-card p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Broadcast Graphics & Theme</span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, showScorebug: !c.graphics.showScorebug } }))}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${state.graphics.showScorebug ? "bg-primary text-primary-foreground" : "border border-border bg-background"}`}
            >
              Scoreboard: {state.graphics.showScorebug ? "ON AIR" : "OFF (Outro)"}
            </button>
            <button
              type="button"
              onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, showWatermark: !c.graphics.showWatermark } }))}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${state.graphics.showWatermark ? "bg-primary text-primary-foreground" : "border border-border bg-background"}`}
            >
              Watermark
            </button>
            {allowSponsor && (
              <button
                type="button"
                onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, showSponsor: !c.graphics.showSponsor } }))}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${state.graphics.showSponsor ? "bg-primary text-primary-foreground" : "border border-border bg-background"}`}
              >
                Kuwait Airways
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STUDIO_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => update((c) => ({ ...c, theme: t.id }))}
              className={`rounded-lg border p-2 text-left transition ${
                state.theme === t.id ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/40"
              }`}
            >
              <div className="text-xs font-bold">{t.label}</div>
              <div className="mt-0.5 line-clamp-2 text-[10px] text-muted-foreground">{t.desc}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Teams */}
      <div className="grid gap-3 md:grid-cols-2">
        {renderTeamCard("home", state.home)}
        {renderTeamCard("away", state.away)}
      </div>

      {/* Match Clock Engine */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Live Clock & Period</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={toggleClock}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground"
            >
              {state.clock.running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {state.clock.running ? "Pause Clock" : "Start Clock"}
            </button>
            <button
              type="button"
              onClick={() => update((c) => ({ ...c, clock: { ...c.clock, seconds: 0, running: false, startedAt: null, stoppage: 0 } }))}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-semibold hover:bg-accent"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                const now = Date.now();
                update((c) => {
                  const baseSec = p === "2H" && c.clock.seconds < 45 * 60 ? 45 * 60 : p === "ET1" && c.clock.seconds < 90 * 60 ? 90 * 60 : p === "ET2" && c.clock.seconds < 105 * 60 ? 105 * 60 : c.clock.seconds;
                  const shouldStop = p === "PRE" || p === "HT" || p === "FT";
                  return {
                    ...c,
                    clock: {
                      ...c.clock,
                      period: p,
                      seconds: baseSec,
                      running: shouldStop ? false : c.clock.running,
                      startedAt: shouldStop ? null : c.clock.running ? now : null,
                    },
                  };
                });
              }}
              className={`rounded-md px-2.5 py-1 font-mono text-xs font-bold ${
                state.clock.period === p ? "bg-primary text-primary-foreground" : "border border-border bg-background hover:bg-accent"
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <input
              type="number"
              min={0}
              max={180}
              value={minInput}
              onChange={(e) => setMinInput(e.target.value)}
              className="w-16 rounded-lg border border-border bg-background px-2 py-1 font-mono text-xs"
              aria-label="Clock minutes"
            />
            <span className="font-mono text-xs">:</span>
            <input
              type="number"
              min={0}
              max={59}
              value={secInput}
              onChange={(e) => setSecInput(e.target.value)}
              className="w-16 rounded-lg border border-border bg-background px-2 py-1 font-mono text-xs"
              aria-label="Clock seconds"
            />
            <button
              type="button"
              onClick={applyManualClock}
              className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold hover:bg-accent"
            >
              Set Time
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Stoppage +</span>
            <input
              type="number"
              min={0}
              max={20}
              value={state.clock.stoppage}
              onChange={(e) =>
                update((c) => ({ ...c, clock: { ...c.clock, stoppage: Math.max(0, Math.min(20, Number.parseInt(e.target.value, 10) || 0)) } }))
              }
              className="w-14 rounded-lg border border-border bg-background px-2 py-1 font-mono text-xs"
              aria-label="Stoppage minutes"
            />
          </div>
        </div>
      </div>

      {/* Competition Banner Info */}
      <div className="grid gap-2 rounded-xl border border-border bg-card p-3 sm:grid-cols-2">
        <input
          className={fieldCls}
          placeholder="Competition (EN)"
          value={state.competition.name}
          onChange={(e) => update((c) => ({ ...c, competition: { ...c.competition, name: e.target.value } }))}
        />
        <input
          className={fieldCls}
          dir="rtl"
          placeholder="اسم البطولة (AR)"
          value={state.competition.nameAr}
          onChange={(e) => update((c) => ({ ...c, competition: { ...c.competition, nameAr: e.target.value } }))}
        />
        <input
          className={fieldCls}
          placeholder="Match stage / note (EN)"
          value={state.competition.stage}
          onChange={(e) => update((c) => ({ ...c, competition: { ...c.competition, stage: e.target.value } }))}
        />
        <div className="flex items-center gap-2">
          <input
            className={fieldCls}
            dir="rtl"
            placeholder="الجولة / المرحلة (AR)"
            value={state.competition.stageAr}
            onChange={(e) => update((c) => ({ ...c, competition: { ...c.competition, stageAr: e.target.value } }))}
          />
          <label className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold hover:bg-accent">
            <Upload className="h-3.5 w-3.5" />
            {uploading === "competition" ? "…" : "Logo"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadLogo("competition", f);
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}