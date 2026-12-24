import { MatchMissingPlayers } from "@/components/match-missing-players";
import { Button } from "@/components/ui/button";
import { useServerFn } from "@tanstack/react-start";
import { readStatsPhoto } from "@/lib/stats-photo.functions";
import { isPossessionStat, possessionPair, possessionValue, stepStat } from "@/lib/stat-stepper";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  supabase, STATUS_LABELS, matchClockSeconds, formatClock, formatLiveClock, livePeriod, periodBounds,
  ratingClass, formatRating,
  type Match, type Team, type Player, type MatchEvent, type Lineup,
} from "@/lib/db";
import { Field, Modal, inputCls, btnPrimary, btnGhost, btnDanger } from "./ui";
import { VenueSelect } from "./venue-select";
import { Play, Pause, Plus, Minus, Trash2, RotateCcw, Check, Info, ListChecks, Radio, BarChart3, Pencil, Tv, Shield, CalendarClock, MapPin, Clapperboard, Loader2, Lock, LockOpen, SlidersHorizontal, Camera, Zap, Flag, Settings2, Ban, type LucideIcon } from "lucide-react";
import { createPortal } from "react-dom";
import { playSavedChime } from "@/lib/ui-chime";
import { triggerSelectionHaptic } from "@/lib/haptics";
import { TeamCrest } from "@/components/team-crest";
import { MatchBroadcastModal } from "./match-broadcast-panel";
import { EventIcon, hasEventArt } from "@/components/event-icon";
import { PlayerAvatar } from "@/components/player-avatar";
import { MediaManager } from "./media-manager";
import { Pill } from "./kit";
import { fetchCallUps, applyCallUp } from "@/lib/national";
import { ConfirmDelete } from "@/components/confirm-delete";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";
import { MinuteWheel } from "./minute-wheel";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { matchEventSaveError } from "@/lib/match-event-validation";
import { isListOnlyLineup } from "@/lib/lineup-mode";
import { lineupSquad } from "@/lib/lineup-squad";

type MatchStat = Database["public"]["Tables"]["match_stats"]["Row"];
type Channel = Database["public"]["Tables"]["broadcast_channels"]["Row"];

export const EVENT_TYPES = [
  { v: "goal", l: "Goal" },
  { v: "penalty_goal", l: "Penalty goal" },
  { v: "own_goal", l: "Own goal" },
  { v: "penalty_miss", l: "Penalty missed" },
  { v: "yellow", l: "Yellow card" },
  { v: "second_yellow", l: "Second yellow" },
  { v: "red", l: "Red card" },
  { v: "substitution", l: "Substitution" },
  { v: "injury_sub", l: "Injury substitution" },
  { v: "var", l: "VAR" },
  { v: "goal_disallowed", l: "Goal disallowed" },
  { v: "penalty_awarded", l: "Penalty awarded" },
  { v: "penalty_cancelled", l: "Penalty cancelled" },
  { v: "red_cancelled", l: "Red card cancelled" },
  { v: "yellow_cancelled", l: "Yellow card cancelled" },
  { v: "note", l: "Note" },
  { v: "shootout_goal", l: "Shootout penalty scored" },
  { v: "shootout_miss", l: "Shootout penalty missed" },
];

const GOAL_KINDS = [
  { v: "goal", l: "Goal" },
  { v: "penalty_goal", l: "Penalty shot" },
  { v: "own_goal", l: "Own goal" },
];

/** One look for every block inside Manage match. */
const sectionCard = "rounded-2xl border border-border bg-card p-3.5 shadow-xs";
const eyebrow = "text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground";
const numberBox = "h-11 w-full min-w-0 rounded-xl border border-border bg-background px-1 text-center text-base font-bold tabular-nums outline-hidden focus:border-primary";
const scoreBox = "h-12 w-full min-w-0 rounded-xl border border-border bg-background px-1 text-center text-xl font-black tabular-nums outline-hidden focus:border-primary";
const tileBtn = "inline-flex h-11 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-bold transition hover:bg-accent disabled:opacity-50";
const tilePrimary = "inline-flex h-11 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground shadow-sm transition disabled:opacity-50";

function SectionTitle({ icon: Icon, title, hint, action }: { icon: LucideIcon; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="mb-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
      <div className="min-w-0"><h4 className="text-sm font-bold leading-tight">{title}</h4>{hint && <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{hint}</p>}</div>
      {action ?? <span />}
    </div>
  );
}

/** Goals whose deletion asks whether the goal was ruled out. */
const isDeletableGoal = (type: string) => ["goal", "penalty_goal", "penalty", "own_goal"].includes(type);

function SwitchButton({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-primary" : "bg-muted-foreground/30"}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-background shadow transition-all ${on ? "start-[1.375rem]" : "start-0.5"}`} />
    </button>
  );
}

function useLiveClock(match: Match) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!match.timer_running) return;
    const i = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(i);
  }, [match.timer_running]);
  return matchClockSeconds(match);
}

export function MatchEditor({ match: initial, teams, onClose }: { match: Match; teams: Team[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"main" | "lineups" | "live" | "extras">("main");
  const [advanced, setAdvanced] = useState(false);
  const [broadcast, setBroadcast] = useState(false);

  const matchQ = useQuery({
    queryKey: ["admin", "match", initial.id],
    initialData: initial,
    refetchInterval: 15000,
    queryFn: async () => {
      const { data } = await supabase.from("matches").select("*").eq("id", initial.id).maybeSingle();
      return (data ?? initial) as Match;
    },
  });
  const match = matchQ.data;
  const teamName = (id: string | null | undefined) => teams.find((t) => t.id === id)?.name ?? "TBD";

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "match", initial.id] });
    qc.invalidateQueries({ queryKey: ["admin", "matches", initial.competition_id] });
  };

  return (
    <Modal open onClose={onClose} title="Manage match" wide fullPage>
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-border bg-background px-3.5 py-3 shadow-xs">
        <TeamSummary team={teams.find((team) => team.id === match.home_team_id)} />
        <div className="text-center"><div className="text-2xl font-black leading-none tabular-nums">{match.home_score ?? 0} – {match.away_score ?? 0}</div><div className="mt-1.5 flex justify-center"><Pill tone={["live", "ht"].includes(match.status) ? "danger" : "muted"}>{STATUS_LABELS[match.status] ?? match.status}</Pill></div></div>
        <TeamSummary team={teams.find((team) => team.id === match.away_team_id)} away />
      </div>
      <div role="tablist" aria-label="Match sections" className="mb-3 grid grid-cols-4 gap-1 rounded-2xl bg-muted p-1">
        {([["main", "Info", Info], ["lineups", "Lineups", ListChecks], ["live", "Live", Radio], ["extras", "Post-match", BarChart3]] as const).map(([k, l, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.68rem] font-bold transition sm:h-11 sm:flex-row sm:gap-1.5 sm:text-xs ${tab === k ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}><Icon className="h-4 w-4 shrink-0" /><span className="max-w-full truncate">{l}</span></button>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setAdvanced(true)} className={tileBtn}><SlidersHorizontal className="h-4 w-4 shrink-0" /> Advanced</button>
        <button type="button" onClick={() => setBroadcast(true)} className="inline-flex h-11 w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 text-xs font-bold text-primary transition hover:bg-primary/15"><Tv className="h-4 w-4 shrink-0" /> <span className="truncate">Broadcast overlay</span></button>
      </div>
      {advanced && <AdvancedSettings match={match} onClose={() => setAdvanced(false)} onSaved={refresh} />}
      {broadcast && <MatchBroadcastModal match={match} teams={teams} onClose={() => setBroadcast(false)} />}
      {tab === "main" && <MainTab match={match} teams={teams} onSaved={refresh} />}
      {tab === "lineups" && <LineupsTab match={match} teams={teams} onSaved={refresh} />}
      {tab === "live" && <LiveTab match={match} teams={teams} onSaved={refresh} />}
      {tab === "extras" && <ExtrasTab match={match} teams={teams} />}
    </Modal>
  );
}

const ADVANCED_OPTIONS = [
  ["hide_stats", "Hide match statistics"],
  ["hide_lineups", "Hide lineups"],
  ["hide_media", "Hide media"],
  ["hide_momentum", "Hide match momentum"],
  ["events_ordered", "Show events in order (1st goal, 2nd goal) instead of time"],
] as const;

function AdvancedSettings({ match, onClose, onSaved }: { match: Match; onClose: () => void; onSaved: () => void }) {
  const [values, setValues] = useState(() => Object.fromEntries(ADVANCED_OPTIONS.map(([k]) => [k, !!match[k]])) as Record<(typeof ADVANCED_OPTIONS)[number][0], boolean>);
  const toggle = async (key: (typeof ADVANCED_OPTIONS)[number][0]) => {
    const next = !values[key];
    setValues((v) => ({ ...v, [key]: next }));
    const { error } = await supabase.from("matches").update({ [key]: next } as never).eq("id", match.id);
    if (error) { setValues((v) => ({ ...v, [key]: !next })); return; }
    onSaved();
  };
  return (
    <Modal open onClose={onClose} title="Advanced settings">
      <div className="divide-y divide-border rounded-lg border border-border bg-background">
        {ADVANCED_OPTIONS.map(([key, label]) => (
          <button key={key} type="button" onClick={() => void toggle(key)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-start text-sm font-semibold">
            <span>{label}</span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${values[key] ? "bg-primary" : "bg-muted"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-background shadow transition-all ${values[key] ? "start-[1.375rem]" : "start-0.5"}`} /></span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function TeamSummary({ team, away = false }: { team: Team | undefined; away?: boolean }) {
  return <div className={`flex min-w-0 items-center gap-2 ${away ? "flex-row-reverse text-end" : ""}`}><TeamCrest name={team?.name} logo={team?.logo_url} className="h-9 w-9 shrink-0" /><span className="line-clamp-2 min-w-0 break-words text-xs font-bold leading-tight sm:text-sm">{team?.name ?? "TBD"}</span></div>;
}

function ExtrasTab({ match, teams }: { match: Match; teams: Team[] }) {
  const qc = useQueryClient();
  const channelsQ = useQuery({ queryKey: ["admin", "channels"], queryFn: async () => (await supabase.from("broadcast_channels").select("*").order("name")).data as Channel[] ?? [] });
  const selectedQ = useQuery({ queryKey: ["admin", "match-channels", match.id], queryFn: async () => (await supabase.from("match_broadcasts").select("channel_id").eq("match_id", match.id)).data ?? [] });
  const selected = new Set((selectedQ.data ?? []).map((item) => item.channel_id));
  void teams;
  return <div className="space-y-3">
    <section className={sectionCard}>
      <SectionTitle icon={Tv} title="Where to watch" hint="Tap the channels showing this match." />
      <div className="flex flex-wrap gap-2">{channelsQ.data?.map((channel) => <button key={channel.id} type="button" aria-pressed={selected.has(channel.id)} onClick={async () => { if (selected.has(channel.id)) await supabase.from("match_broadcasts").delete().eq("match_id", match.id).eq("channel_id", channel.id); else await supabase.from("match_broadcasts").insert({ match_id: match.id, channel_id: channel.id } as never); qc.invalidateQueries({ queryKey: ["admin", "match-channels", match.id] }); }} className={`inline-flex h-10 min-w-0 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition ${selected.has(channel.id) ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-accent"}`}>{channel.logo_url && <img src={channel.logo_url} alt="" className="h-5 w-5 shrink-0 object-contain" />}<span className="truncate">{channel.name}</span>{selected.has(channel.id) && <Check className="h-3.5 w-3.5 shrink-0" />}</button>)}</div>
      {channelsQ.data?.length === 0 && <p className="text-xs text-muted-foreground">Create channels from the main Admin → Channels section first.</p>}
    </section>
    <section className={sectionCard}>
      <SectionTitle icon={Clapperboard} title="Videos and media" hint="Highlights, full match and live stream links." />
      <MediaManager ownerType="match" ownerId={match.id} />
    </section>
  </div>;
}

/* ---------------- Match statistics (pick, don't type) ---------------- */

const STAT_PRESETS: { label: string; max: number; suffix?: string; step?: number }[] = [
  { label: "Ball possession", max: 100, suffix: "%" },
  { label: "Total shots", max: 40 },
  { label: "Shots on target", max: 30 },
  { label: "Corner kicks", max: 25 },
  { label: "Offsides", max: 15 },
  { label: "Fouls", max: 40 },
  { label: "Yellow cards", max: 10 },
  { label: "Red cards", max: 5 },
  { label: "Saves", max: 20 },
  { label: "Passes", max: 900, step: 5 },
  { label: "Pass accuracy", max: 100, suffix: "%" },
  { label: "Tackles", max: 50 },
];

async function shrinkImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

function MatchStatsEditor({ match, teams }: { match: Match; teams: Team[] }) {
  const qc = useQueryClient();
  const [label, setLabel] = useState(STAT_PRESETS[0].label);
  const [dragging, setDragging] = useState<{ id: string; value: number } | null>(null);
  const statsQ = useQuery({ queryKey: ["admin", "match-stats", match.id], queryFn: async () => (await supabase.from("match_stats").select("*").eq("match_id", match.id).order("sort_order")).data as MatchStat[] ?? [] });
  const homeName = teams.find((team) => team.id === match.home_team_id)?.name ?? "Home";
  const awayName = teams.find((team) => team.id === match.away_team_id)?.name ?? "Away";
  const statsKey = ["admin", "match-stats", match.id];
  // Taps show at once; quick taps build on the value already on screen, then the saved rows are re-read.
  const saveStat = async (id: string, homeValue: string, awayValue: string) => {
    await qc.cancelQueries({ queryKey: statsKey });
    qc.setQueryData<MatchStat[]>(statsKey, (rows) => (rows ?? []).map((row) => (row.id === id ? { ...row, home_value: homeValue, away_value: awayValue } : row)));
    const { error } = await supabase.from("match_stats").update({ home_value: homeValue, away_value: awayValue }).eq("id", id);
    if (error) { toast.error("Could not save that statistic"); void qc.invalidateQueries({ queryKey: statsKey }); return; }
    void qc.invalidateQueries({ queryKey: ["match-stats", match.id] });
  };
  const add = async () => {
    if (!label || statsQ.data?.some((s) => s.label === label)) return;
    const start = isPossessionStat(label) ? possessionPair(50) : { home: label.includes("accuracy") ? "0%" : "0", away: label.includes("accuracy") ? "0%" : "0" };
    await supabase.from("match_stats").insert({ label, home_value: start.home, away_value: start.away, match_id: match.id, sort_order: statsQ.data?.length ?? 0 } as never);
    qc.invalidateQueries({ queryKey: statsKey });
  };
  const readPhoto = useServerFn(readStatsPhoto);
  const [reading, setReading] = useState(false);
  const fromPhoto = async (file: File) => {
    setReading(true);
    try {
      const image = await shrinkImage(file);
      const { stats } = await readPhoto({ data: { image, home: homeName, away: awayName, labels: STAT_PRESETS.map((p) => p.label) } });
      if (!stats.length) { toast.error("No statistics found in that photo."); return; }
      const current = [...(statsQ.data ?? [])];
      for (const st of stats) {
        const existing = current.find((x) => x.label.toLowerCase() === st.label.toLowerCase());
        if (existing) await supabase.from("match_stats").update({ home_value: st.home, away_value: st.away }).eq("id", existing.id);
        else { await supabase.from("match_stats").insert({ label: st.label, home_value: st.home, away_value: st.away, match_id: match.id, sort_order: current.length } as never); current.push({ label: st.label } as MatchStat); }
      }
      toast.success(`Added ${stats.length} statistics from the photo`);
      qc.invalidateQueries({ queryKey: ["admin", "match-stats", match.id] });
    } catch (e) { toast.error((e as Error).message); } finally { setReading(false); }
  };
  return (
    <section className={sectionCard}>
      <SectionTitle icon={BarChart3} title="Match statistics" action={
        <label className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-semibold hover:bg-accent">
          <input type="file" accept="image/*" className="hidden" disabled={reading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromPhoto(f); }} />
          <Camera className="h-3.5 w-3.5" /> {reading ? "Reading photo…" : "Read from photo"}
        </label>} />
      <div className="space-y-2">
        {statsQ.data?.map((item) => {
          const itemPreset = STAT_PRESETS.find((p) => p.label.toLowerCase() === item.label.toLowerCase());
          const remove = <button type="button" aria-label={`Remove ${item.label}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-destructive hover:bg-destructive/10" onClick={async () => { await supabase.from("match_stats").delete().eq("id", item.id); qc.invalidateQueries({ queryKey: ["admin", "match-stats", match.id] }); }}><Trash2 className="h-4 w-4" /></button>;
          const heading = <div className="mb-2 grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center"><span /><span className="truncate text-center text-xs font-bold">{item.label}</span>{remove}</div>;
          if (isPossessionStat(item.label)) {
            const shown = dragging?.id === item.id ? dragging.value : possessionValue(item.home_value);
            const commit = () => { if (dragging?.id === item.id) { void saveStat(item.id, possessionPair(dragging.value).home, possessionPair(dragging.value).away); setDragging(null); } };
            return (
              <div key={item.id} className="rounded-xl border border-border bg-background p-2.5">
                {heading}
                <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] items-center gap-2">
                  <span className="text-start text-lg font-black tabular-nums">{shown}%</span>
                  <input type="range" min={0} max={100} step={1} value={shown} aria-label={`${item.label} ${homeName}`} dir="ltr"
                    className="h-8 w-full min-w-0 accent-primary"
                    onChange={(e) => setDragging({ id: item.id, value: Number(e.target.value) })}
                    onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
                  <span className="text-end text-lg font-black tabular-nums">{100 - shown}%</span>
                </div>
                <div className="mt-1 grid grid-cols-2 gap-2 text-[0.7rem] text-muted-foreground"><span className="truncate">{homeName}</span><span className="truncate text-end">{awayName}</span></div>
              </div>
            );
          }
          const stepper = (side: "home" | "away") => {
            const value = side === "home" ? item.home_value : item.away_value;
            const move = (direction: 1 | -1) => {
              const next = stepStat(value, direction, itemPreset?.step ?? 1, itemPreset?.max);
              if (next == null) return;
              void saveStat(item.id, side === "home" ? next : (item.home_value ?? ""), side === "away" ? next : (item.away_value ?? ""));
            };
            // Free text (not a number) keeps its typing field so nothing already saved is lost.
            if (stepStat(value, 1) == null) {
              return <input key={`${side}-${value}`} defaultValue={value ?? ""} aria-label={`${item.label} ${side}`} className="h-9 w-full min-w-0 rounded-xl border border-border bg-background px-1 text-center text-base font-bold"
                onBlur={(e) => { if (e.target.value !== (value ?? "")) void saveStat(item.id, side === "home" ? e.target.value : (item.home_value ?? ""), side === "away" ? e.target.value : (item.away_value ?? "")); }} />;
            }
            return (
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 rounded-full bg-muted/60 p-1">
                <button type="button" aria-label={`${item.label} ${side} minus`} onClick={() => move(-1)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border bg-background active:bg-muted"><Minus className="h-4 w-4" /></button>
                <span className="text-center text-base font-black tabular-nums">{value || "0"}</span>
                <button type="button" aria-label={`${item.label} ${side} plus`} onClick={() => move(1)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground active:opacity-80"><Plus className="h-4 w-4" /></button>
              </div>
            );
          };
          return (
            <div key={item.id} className="rounded-xl border border-border bg-background p-2.5">
              {heading}
              <div className="grid grid-cols-2 gap-2">{stepper("home")}{stepper("away")}</div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 rounded-xl bg-muted/50 p-2.5">
        <Field label="Add a statistic">
          <select className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)}>
            {STAT_PRESETS.map((p) => <option key={p.label} value={p.label}>{p.label}</option>)}
          </select>
        </Field>
        <button type="button" className={`${btnPrimary} h-11`} onClick={add} disabled={Boolean(statsQ.data?.some((s) => s.label === label))}><Plus className="h-4 w-4" /> Add</button>
      </div>
    </section>
  );
}

/* ---------------- Main ---------------- */

function MainTab({ match, teams, onSaved }: { match: Match; teams: Team[]; onSaved: () => void }) {
  const [form, setForm] = useState<Partial<Match>>(match);
  useEffect(() => setForm(match), [match.id]);

  const [notifyHighlights, setNotifyHighlights] = useState(false);
  const KNOCKOUTS = ["Round of 64", "Round of 32", "Round of 16", "Quarter-finals", "Semi-finals", "Third place", "Final"];
  const savedRound = match.round ?? "";
  const qualMatch = /^Qualification round (\d+)/i.exec(savedRound);
  const [stage, setStage] = useState<"league" | "qualification" | "knockout">(
    KNOCKOUTS.includes(savedRound) ? "knockout" : qualMatch ? "qualification" : "league",
  );
  const [knockout, setKnockout] = useState(KNOCKOUTS.includes(savedRound) ? savedRound : "Round of 16");
  const [qualNo, setQualNo] = useState<number | null>(qualMatch ? Number(qualMatch[1]) : null);
  // Awarded matches either keep the current score (both boxes empty) or take a typed final result.
  const [awardHome, setAwardHome] = useState("");
  const [awardAway, setAwardAway] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  // Teams start locked, like a date of birth, so a stray tap never swaps a club.
  const [teamsLocked, setTeamsLocked] = useState(true);
  const save = async () => {
    if (saveState === "saving") return;
    setSaveState("saving");
    const awardedScore = form.status === "awarded" && awardHome.trim() !== "" && awardAway.trim() !== ""
      ? { home_score: Math.max(0, Math.round(Number(awardHome))), away_score: Math.max(0, Math.round(Number(awardAway))) } : {};
    const { error } = await supabase.from("matches").update({
      home_team_id: form.home_team_id ?? null,
      away_team_id: form.away_team_id ?? null,
      kickoff_at: form.kickoff_at ?? null,
      kickoff_date: form.kickoff_at ? null : form.kickoff_date ?? null,
      round_number: stage !== "league" ? null : (form.round_number ?? null),
      round: stage === "knockout" ? knockout
        : stage === "qualification" ? `Qualification round ${qualNo ?? 1}`
        : form.round_number != null ? `Round ${form.round_number}` : null,
      venue: form.venue ?? null,
      city: form.city ?? null,
      referee: form.referee ?? null,
      highlight_url: form.highlight_url ?? null,
      notes: form.notes ?? null,
      status: form.status ?? "scheduled",
      timer_running: ["live", "ht"].includes(form.status ?? "") ? form.timer_running ?? false : false,
      timer_started_at: ["live", "ht"].includes(form.status ?? "") ? form.timer_started_at ?? null : null,
      ...awardedScore,
    }).eq("id", match.id);
    if (error) { setSaveState("idle"); toast.error("Could not save the details. Try again."); return; }
    if (notifyHighlights && form.highlight_url) {
      await supabase.rpc("send_highlights_push", { _match_id: match.id });
      setNotifyHighlights(false);
    }
    // Seen, heard and felt: the button turns into a tick, a pop-up confirms, and the phone taps.
    setSaveState("saved");
    setTeamsLocked(true);
    toast.success("Match details saved");
    playSavedChime();
    void triggerSelectionHaptic();
    window.setTimeout(() => setSaveState("idle"), 1800);
    onSaved();
  };
  const local = form.kickoff_at ? new Date(new Date(form.kickoff_at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";

  const homeTeam = teams.find((t) => t.id === form.home_team_id);
  const awayTeam = teams.find((t) => t.id === form.away_team_id);
  const group = "rounded-2xl border border-border bg-card p-4";
  const groupTitle = (Icon: typeof Info, title: string, hint?: string) => (
    <div className="mb-3 flex items-center gap-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
      <div className="min-w-0"><div className="text-sm font-bold leading-tight">{title}</div>{hint && <div className="text-xs text-muted-foreground">{hint}</div>}</div>
    </div>
  );

  return (
    <div className="space-y-3 pb-6">
      <div className="px-1"><h3 className="text-base font-bold">Match information</h3><p className="text-xs text-muted-foreground">Change anything below, then tap Save details at the bottom.</p></div>

      <section className={group}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
          {groupTitle(Shield, "Teams", teamsLocked ? "Locked so they are not changed by mistake." : "Unlocked — pick the clubs, then save.")}
          <button type="button" aria-pressed={!teamsLocked} onClick={() => setTeamsLocked(!teamsLocked)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition active:scale-95 ${teamsLocked ? "border border-border bg-background text-muted-foreground" : "bg-primary text-primary-foreground"}`}>
            {teamsLocked ? <><Lock className="h-3.5 w-3.5" /> Unlock</> : <><LockOpen className="h-3.5 w-3.5" /> Lock</>}
          </button>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
          <div className="min-w-0">
            <div className="mb-2 flex justify-center"><TeamCrest name={homeTeam?.name ?? "Home"} logo={homeTeam?.logo_url ?? null} className="h-12 w-12" /></div>
            <Field label="Home team">
              <select disabled={teamsLocked} aria-label="Home team" className={`${inputCls} ${teamsLocked ? "cursor-not-allowed opacity-60" : ""}`} value={form.home_team_id ?? ""} onChange={(e) => setForm({ ...form, home_team_id: e.target.value || null })}>
                <option value="">— select —</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          </div>
          <span className="pb-3 text-xs font-black text-muted-foreground">VS</span>
          <div className="min-w-0">
            <div className="mb-2 flex justify-center"><TeamCrest name={awayTeam?.name ?? "Away"} logo={awayTeam?.logo_url ?? null} className="h-12 w-12" /></div>
            <Field label="Away team">
              <select disabled={teamsLocked} aria-label="Away team" className={`${inputCls} ${teamsLocked ? "cursor-not-allowed opacity-60" : ""}`} value={form.away_team_id ?? ""} onChange={(e) => setForm({ ...form, away_team_id: e.target.value || null })}>
                <option value="">— select —</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          </div>
        </div>
      </section>

      <section className={group}>
        {groupTitle(CalendarClock, "Date and round", "Leave the time empty when only the date is announced.")}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
          <Field label="Date & time">
            <input type="datetime-local" className={inputCls} value={local}
              onChange={(e) => setForm({ ...form, kickoff_at: e.target.value ? new Date(e.target.value).toISOString() : null })} />
          </Field>
          {!form.kickoff_at && <Field label="Announced date (time TBD)"><input type="date" className={inputCls} value={form.kickoff_date ?? ""} onChange={(e) => setForm({ ...form, kickoff_date: e.target.value || null })} /></Field>}
          <div className="sm:col-span-2">
            <div className="mb-1 text-[0.65rem] font-semibold uppercase tracking-widest text-muted-foreground">Stage</div>
            <div role="tablist" className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
              {([["league", "League / group"], ["qualification", "Qualification"], ["knockout", "Knockout"]] as const).map(([key, text]) => (
                <button key={key} type="button" role="tab" aria-selected={stage === key} onClick={() => setStage(key)} className={`h-10 truncate rounded-xl px-2 text-xs font-bold transition ${stage === key ? "bg-card shadow-sm" : "text-muted-foreground"}`}>{text}</button>
              ))}
            </div>
          </div>
          {stage === "knockout" && <Field label="Knockout round">
            <select className={inputCls} value={knockout} onChange={(e) => setKnockout(e.target.value)}>
              {KNOCKOUTS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>}
          {stage === "qualification" && <Field label="Qualification round number"><input type="number" min={1} inputMode="numeric" className={inputCls} placeholder="1" value={qualNo ?? ""} onChange={(e) => setQualNo(e.target.value ? Number(e.target.value) : null)} /></Field>}
          {stage === "league" && <Field label="Round number"><input type="number" min={1} inputMode="numeric" className={inputCls} placeholder="1" value={form.round_number ?? ""} onChange={(e) => setForm({ ...form, round_number: e.target.value ? Number(e.target.value) : null })} /></Field>}
        </div>
      </section>

      <section className={group}>
        {groupTitle(MapPin, "Stadium and referee")}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Venue"><VenueSelect venue={form.venue} city={form.city} onChange={(v, c) => setForm({ ...form, venue: v, city: c })} /></Field></div>
          <Field label="Referee"><input className={inputCls} value={form.referee ?? ""} onChange={(e) => setForm({ ...form, referee: e.target.value })} /></Field>
        </div>
      </section>

      <section className={group}>
        {groupTitle(Clapperboard, "Highlights and notes")}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <Field label="Highlights link"><input className={inputCls} placeholder="YouTube link" value={form.highlight_url ?? ""} onChange={(e) => setForm({ ...form, highlight_url: e.target.value })} /></Field>
          <button type="button" role="switch" aria-checked={notifyHighlights} onClick={() => setNotifyHighlights(!notifyHighlights)} className="flex items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5 text-start">
            <span className="min-w-0 flex-1 text-xs font-semibold">Send “Highlights available” notification when I save</span>
            <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${notifyHighlights ? "bg-primary" : "bg-muted-foreground/30"}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-background shadow transition-all ${notifyHighlights ? "start-[1.375rem]" : "start-0.5"}`} /></span>
          </button>
          <Field label="Notes"><textarea rows={2} className={inputCls} value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h3 className="text-sm font-bold">Match status</h3>
        <p className="mt-1 text-xs text-muted-foreground">Use the Live tab to run the clock and add events. Choose a final or interrupted state there when play ends.</p>
        <div className="mt-3 flex flex-wrap gap-2">{["scheduled", "postponed", "cancelled", "interrupted", "awarded"].map((status) => <button key={status} type="button" onClick={() => setForm({ ...form, status, timer_running: false })} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${form.status === status ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>{STATUS_LABELS[status]}</button>)}</div>
        {form.status === "awarded" && (
          <div className="mt-3 rounded-lg border border-primary/40 bg-primary/5 p-3">
            <div className="text-sm font-semibold">Awarded result</div>
            <p className="mt-0.5 text-xs text-muted-foreground">Leave both boxes empty to keep the score as it is ({match.home_score ?? "–"}–{match.away_score ?? "–"}), or type the final awarded result. Saved with “Save details”.</p>
            <div className="mt-2 flex items-center gap-2">
              <input type="number" inputMode="numeric" min={0} aria-label="Awarded home score" value={awardHome} onChange={(e) => setAwardHome(e.target.value)} className="h-11 w-20 rounded-lg border border-border bg-background text-center text-lg font-black" />
              <span className="text-lg font-black">–</span>
              <input type="number" inputMode="numeric" min={0} aria-label="Awarded away score" value={awardAway} onChange={(e) => setAwardAway(e.target.value)} className="h-11 w-20 rounded-lg border border-border bg-background text-center text-lg font-black" />
            </div>
          </div>
        )}
      </section>

      {/* In the page flow, right under Match status: it scrolls with the form and never floats. */}
      <button type="button" onClick={() => void save()} disabled={saveState === "saving"} aria-live="polite"
        className={`flex h-13 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold shadow-sm transition-colors duration-300 active:scale-[0.98] ${saveState === "saved" ? "save-pop bg-success text-success-foreground" : "bg-primary text-primary-foreground"}`}>
        {saveState === "saving" ? <><Loader2 className="h-5 w-5 animate-spin" /> Saving…</> : saveState === "saved" ? <><Check className="h-5 w-5" /> Saved</> : "Save details"}
      </button>
    </div>
  );
}

/** Score-only entry: set a final result without running the clock or logging events. */
function ResultOnly({ match }: { match: Match }) {
  const qc = useQueryClient();
  const [home, setHome] = useState(String(match.home_score ?? ""));
  const [away, setAway] = useState(String(match.away_score ?? ""));
  const [status, setStatus] = useState(match.status === "scheduled" ? "ft" : match.status);
  const [homePen, setHomePen] = useState(String(match.home_pen ?? ""));
  const [awayPen, setAwayPen] = useState(String(match.away_pen ?? ""));
  useEffect(() => { setHome(String(match.home_score ?? "")); setAway(String(match.away_score ?? "")); setHomePen(String(match.home_pen ?? "")); setAwayPen(String(match.away_pen ?? "")); }, [match.id]);
  const save = async () => {
    await supabase.from("matches").update({
      home_score: home === "" ? null : Number(home),
      away_score: away === "" ? null : Number(away),
      status, timer_running: false, timer_started_at: null,
      ...(status === "pen" ? { home_pen: homePen === "" ? null : Number(homePen), away_pen: awayPen === "" ? null : Number(awayPen) } : {}),
    }).eq("id", match.id);
    qc.invalidateQueries({ queryKey: ["admin", "match", match.id] });
    qc.invalidateQueries({ queryKey: ["admin", "matches", match.competition_id] });
  };
  return (
    <section className="rounded-2xl border border-primary/30 bg-primary/5 p-3.5">
      <h3 className="text-sm font-bold">Match result only</h3>
      <p className="mt-0.5 text-xs leading-snug text-muted-foreground">Use this for awarded or archived matches — just type the score, no minutes or events needed.</p>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <input type="number" inputMode="numeric" aria-label="Home score" className={scoreBox} value={home} onChange={(e) => setHome(e.target.value)} />
        <span className="text-lg font-black">–</span>
        <input type="number" inputMode="numeric" aria-label="Away score" className={scoreBox} value={away} onChange={(e) => setAway(e.target.value)} />
      </div>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <select aria-label="Result type" className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
          {["ft", "aet", "pen", "awarded"].map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </select>
        <button type="button" className={btnPrimary} onClick={save}>Save result</button>
      </div>
      {status === "pen" && (
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_4rem_auto_4rem] items-center gap-2 text-xs font-semibold">
          <span>Penalties</span>
          <input type="number" inputMode="numeric" min={0} aria-label="Home penalties" className={numberBox} value={homePen} onChange={(e) => setHomePen(e.target.value)} />
          <span>–</span>
          <input type="number" inputMode="numeric" min={0} aria-label="Away penalties" className={numberBox} value={awayPen} onChange={(e) => setAwayPen(e.target.value)} />
        </div>
      )}
    </section>
  );
}

/* ---------------- Lineups ---------------- */

const FORMATIONS = ["4-4-2", "4-3-3", "4-2-3-1", "3-5-2", "3-4-3", "5-3-2", "5-2-3", "4-1-4-1", "4-5-1"];

/** Slot keys for a formation, goalkeeper first then each outfield line. */
function formationSlots(formation: string | null | undefined): string[] {
  const lines = (formation ?? "4-3-3").split("-").map((n) => Number(n)).filter((n) => n > 0);
  const slots = ["GK"];
  lines.forEach((count, li) => {
    for (let i = 0; i < count; i++) slots.push(`L${li + 1}-${i + 1}`);
  });
  return slots;
}

function formationRows(formation: string | null | undefined): string[][] {
  const slots = formationSlots(formation);
  const lines = (formation ?? "4-3-3").split("-").map((n) => Number(n)).filter((n) => n > 0);
  const rows: string[][] = [["GK"]];
  let idx = 1;
  for (const count of lines) {
    rows.push(slots.slice(idx, idx + count));
    idx += count;
  }
  return rows.reverse();
}

function LineupsTab({ match, teams, onSaved }: { match: Match; teams: Team[]; onSaved: () => void }) {
  const qc = useQueryClient();
  const pendingLineupPlayers = useRef(new Set<string>());
  const pendingLineupSlots = useRef(new Set<string>());
  const [picker, setPicker] = useState<{ teamId: string; slot: string } | null>(null);
  const [editingLineup, setEditingLineup] = useState<Lineup | null>(null);
  const [editNumber, setEditNumber] = useState("");
  const [editRating, setEditRating] = useState("");
  const [playerSaving, setPlayerSaving] = useState(false);
  const [benchPicker, setBenchPicker] = useState<string | null>(null);
  const [clearTeam, setClearTeam] = useState<string | null>(null);
  const [benchRemoval, setBenchRemoval] = useState<{ playerId: string; teamId: string; name: string } | null>(null);
  const [removingBench, setRemovingBench] = useState(false);
  const [activeTeam, setActiveTeam] = useState(0);
  const teamIds = [match.home_team_id, match.away_team_id].filter(Boolean) as string[];
  const shownTeam = Math.min(activeTeam, Math.max(teamIds.length - 1, 0));

  const playersQ = useQuery({
    enabled: teamIds.length > 0,
    queryKey: ["admin", "players-of-match", match.id, teamIds.join(",")],
    queryFn: () => loadMatchPlayers(teamIds, teams),
  });
  const lineupsQ = useQuery({
    queryKey: ["admin", "lineups", match.id],
    queryFn: async () => {
      const { data } = await supabase.from("match_lineups").select("*").eq("match_id", match.id);
      return (data ?? []) as Lineup[];
    },
  });
  const eventsQ = useQuery({
    queryKey: ["admin", "events", match.id],
    queryFn: async () => (await supabase.from("match_events").select("*").eq("match_id", match.id)).data as MatchEvent[] ?? [],
  });
  const coachesQ = useQuery({
    queryKey: ["admin", "coaches-all"],
    queryFn: async () => (await supabase.from("coaches").select("id,name,team_id,team:team_id(name)").order("name")).data ?? [],
  });
  const ratingsQ = useQuery({
    queryKey: ["admin", "match-ratings", match.id],
    queryFn: async () => (await supabase.from("player_ratings").select("*").eq("match_id", match.id)).data ?? [],
  });

  const [extraSquads, setExtraSquads] = useState<string[]>([]);
  const [tempName, setTempName] = useState("");
  const [benchTempName, setBenchTempName] = useState("");
  const [anySearch, setAnySearch] = useState("");
  const [anyExternal, setAnyExternal] = useState(false);
  const anyQ = useQuery({
    enabled: anyExternal && anySearch.trim().length >= 2,
    queryKey: ["admin", "lineup-any-player", anySearch.trim()],
    queryFn: async () => ((await supabase.from("players").select("*").ilike("name", `%${anySearch.trim()}%`).eq("is_temporary", false).order("name").limit(30)).data ?? []) as Player[],
  });
  /** Linked youth / first teams for a side (parent and children). */
  const relatedTeams = (tid: string) => {
    const self = teams.find((t) => t.id === tid);
    return teams.filter((t) => t.id !== tid && (t.parent_team_id === tid || (self?.parent_team_id && (t.id === self.parent_team_id || t.parent_team_id === self.parent_team_id))));
  };
  // Only look up lineup players missing from the loaded squads, so picking a
  // squad player never triggers another player download.
  const knownPlayerIds = new Set((playersQ.data ?? []).map((p) => p.id));
  const lineupIds = playersQ.isSuccess ? [...new Set((lineupsQ.data ?? []).map((l) => l.player_id).filter((id) => !knownPlayerIds.has(id)))].sort().join(",") : "";
  const extraPlayersKey = ["admin", "lineup-extra-players", match.id, extraSquads.join(","), lineupIds];
  const extraQ = useQuery({
    enabled: playersQ.isSuccess || teamIds.length === 0,
    placeholderData: (previous) => previous,
    queryKey: extraPlayersKey,
    queryFn: async () => {
      const out: Player[] = [];
      if (extraSquads.length) out.push(...(((await supabase.from("players").select("*").in("team_id", extraSquads)).data ?? []) as Player[]));
      const ids = lineupIds ? lineupIds.split(",") : [];
      if (ids.length) out.push(...(((await supabase.from("players").select("*").in("id", ids)).data ?? []) as Player[]));
      return out;
    },
  });
  const players = [...(playersQ.data ?? []), ...(extraQ.data ?? [])].filter((p, i, all) => all.findIndex((x) => x.id === p.id) === i);
  const lineups = lineupsQ.data ?? [];
  const addTemporary = async (teamId: string, slot: string | null, starting = false) => {
    const name = (slot === null && !starting ? benchTempName : tempName).trim();
    if (!name) return;
    const { data, error } = await supabase.from("players").insert({ name, team_id: null, is_temporary: true } as never).select("*").single();
    if (error) { toast.error(error.message); return; }
    if (data) {
      const player = data as Player;
      const playerId = player.id;
      // Keep the identity visible immediately while the new lineup-key fetch runs.
      await qc.cancelQueries({ queryKey: extraPlayersKey });
      qc.setQueryData<Player[]>(extraPlayersKey, (previous = []) => [...previous.filter((p) => p.id !== playerId), player]);
      if (slot === null && starting) {
        await toggle(playerId, teamId, true);
        setTempName("");
      } else if (slot === null) {
        await toggle(playerId, teamId, false);
        setBenchTempName("");
      } else {
        await assignSlot(teamId, slot, playerId);
        setTempName("");
        setPicker(null);
      }
    }
  };
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? "";

  /** Icons a player earned in this match: goals, cards, and a swap arrow when subbed off/on. */
  const iconsFor = (playerId: string) => (eventsQ.data ?? []).flatMap((e) => {
    if (e.sub_out_player_id === playerId) return ["substitution"];
    if (e.player_id !== playerId) return [];
    return hasEventArt(e.type) ? [e.type] : [];
  });
  const ratingFor = (playerId: string) => (ratingsQ.data ?? []).find((r) => r.player_id === playerId)?.rating ?? null;

  // The pitch is the default layout; the admin can switch a match to a
  // list-only lineup below. Formations only back the pitch, so they are
  // filled in once and never overwrite a chosen mode.
  useEffect(() => {
    if (match.home_formation && match.away_formation) return;
    supabase.from("matches").update({
      home_formation: match.home_formation ?? "4-3-3",
      away_formation: match.away_formation ?? "4-3-3",
    }).eq("id", match.id).then(onSaved);
  }, [match.id, match.home_formation, match.away_formation]);

  const listOnly = isListOnlyLineup(match.lineup_mode);
  const setLineupMode = async (mode: "formation" | "list") => {
    if (match.lineup_mode === mode) return;
    await supabase.from("matches").update({ lineup_mode: mode }).eq("id", match.id);
    onSaved();
  };
  // A match with nobody picked yet opens on the pitch; list only is a choice the admin makes afterwards.
  const openedOnPitch = useRef(false);
  useEffect(() => {
    if (openedOnPitch.current || !lineupsQ.isSuccess) return;
    openedOnPitch.current = true;
    if (lineupsQ.data.length === 0 && match.lineup_mode === "list") void setLineupMode("formation");
  }, [lineupsQ.isSuccess]);

  // Each side starts with whoever currently manages that club; the admin can
  // still swap in a previous coach afterwards.
  useEffect(() => {
    const all = coachesQ.data ?? [];
    if (all.length === 0 || match.status !== "scheduled") return;
    const patch: Record<string, string> = {};
    if (!match.home_coach_id && match.home_team_id) {
      const c = all.find((x) => x.team_id === match.home_team_id);
      if (c) patch.home_coach_id = c.id;
    }
    if (!match.away_coach_id && match.away_team_id) {
      const c = all.find((x) => x.team_id === match.away_team_id);
      if (c) patch.away_coach_id = c.id;
    }
    if (Object.keys(patch).length === 0) return;
    supabase.from("matches").update(patch as never).eq("id", match.id).then(onSaved);
  }, [coachesQ.data, match.id, match.home_coach_id, match.away_coach_id, match.home_team_id, match.away_team_id, match.status]);

  const setFormation = async (side: "home" | "away", v: string) => {
    await supabase.from("matches").update(side === "home" ? { home_formation: v } : { away_formation: v }).eq("id", match.id);
    onSaved();
  };

  const lineupKey = ["admin", "lineups", match.id];
  const readLineups = () => qc.getQueryData<Lineup[]>(lineupKey) ?? lineups;
  /** Show the choice immediately, save in the background, undo only on failure. */
  const saveLineupChange = (next: Lineup[], write: () => Promise<Lineup | null>, tempId?: string) => {
    const previous = readLineups();
    const changed = [...previous, ...next].filter((row) => previous.find((p) => p.id === row.id) !== next.find((p) => p.id === row.id));
    const affectedPlayers = new Set(changed.map((row) => row.player_id));
    const affectedSlots = new Set(changed.filter((row) => row.position_code).map((row) => `${row.team_id}:${row.position_code}`));
    if ([...affectedPlayers].some((id) => pendingLineupPlayers.current.has(id)) || [...affectedSlots].some((id) => pendingLineupSlots.current.has(id))) return;
    affectedPlayers.forEach((id) => pendingLineupPlayers.current.add(id));
    affectedSlots.forEach((id) => pendingLineupSlots.current.add(id));
    void qc.cancelQueries({ queryKey: lineupKey });
    qc.setQueryData(lineupKey, next);
    void write().then((saved) => {
      if (!saved || !tempId) return;
      const rows = qc.getQueryData<Lineup[]>(lineupKey) ?? [];
      // Removed again before the save finished: remove the saved row too.
      if (!rows.some((row) => row.id === tempId)) { void supabase.from("match_lineups").delete().eq("id", saved.id); return; }
      qc.setQueryData<Lineup[]>(lineupKey, rows.map((row) => row.id === tempId ? saved : row));
    }).catch((e) => {
      qc.setQueryData<Lineup[]>(lineupKey, (rows = []) => [...rows.filter((row) => !affectedPlayers.has(row.player_id)), ...previous.filter((row) => affectedPlayers.has(row.player_id))]);
      void qc.invalidateQueries({ queryKey: lineupKey });
      toast.error(e instanceof Error ? e.message : "Lineup could not be saved");
    }).finally(() => {
      affectedPlayers.forEach((id) => pendingLineupPlayers.current.delete(id));
      affectedSlots.forEach((id) => pendingLineupSlots.current.delete(id));
    });
  };
  const checked = async <T,>(request: PromiseLike<{ data: T; error: { message: string } | null }>) => {
    const { data, error } = await request;
    if (error) throw new Error(error.message);
    return data;
  };

  const toggle = async (playerId: string, teamId: string, starting: boolean) => {
    const rows = readLineups();
    const existing = rows.find((l) => l.player_id === playerId);
    if (existing) {
      if (existing.is_starting === starting) return saveLineupChange(rows.filter((l) => l.id !== existing.id), async () => { if (!existing.id.startsWith("temp-")) await checked(supabase.from("match_lineups").delete().eq("id", existing.id)); return null; });
      return saveLineupChange(rows.map((l) => l.id === existing.id ? { ...l, is_starting: starting } : l), async () => { await checked(supabase.from("match_lineups").update({ is_starting: starting }).eq("id", existing.id)); return null; });
    }
    const tempId = `temp-${crypto.randomUUID()}`;
    const row = { match_id: match.id, team_id: teamId, player_id: playerId, is_starting: starting };
    return saveLineupChange([...rows, { ...row, id: tempId, position_code: null, shirt_number: null } as Lineup],
      async () => checked(supabase.from("match_lineups").insert(row as never).select("*").single()) as Promise<Lineup>, tempId);
  };

  const assignSlot = async (teamId: string, slot: string, playerId: string | null) => {
    const rows = readLineups();
    const removed = rows.filter((l) => (l.team_id === teamId && l.position_code === slot) || (playerId && l.player_id === playerId));
    const kept = rows.filter((l) => !removed.includes(l));
    const p = players.find((x) => x.id === playerId);
    const row = playerId ? { match_id: match.id, team_id: teamId, player_id: playerId, is_starting: true, position_code: slot, shirt_number: p?.shirt_number ?? null } : null;
    const tempId = row ? `temp-${crypto.randomUUID()}` : undefined;
    return saveLineupChange(row ? [...kept, { ...row, id: tempId } as Lineup] : kept, async () => {
      const ids = removed.map((l) => l.id).filter((id) => !id.startsWith("temp-"));
      if (ids.length) await checked(supabase.from("match_lineups").delete().in("id", ids));
      return row ? checked(supabase.from("match_lineups").insert(row as never).select("*").single()) as Promise<Lineup> : null;
    }, tempId);
  };

  const publish = async (value: boolean) => {
    await supabase.from("matches").update({ lineups_published: value }).eq("id", match.id);
    onSaved();
  };

  const clearAll = async (teamId: string) => {
    await supabase.from("match_lineups").delete().eq("match_id", match.id).eq("team_id", teamId);
    qc.invalidateQueries({ queryKey: ["admin", "lineups", match.id] });
  };

  const setMatchNumber = async (lineupId: string, value: string) => {
    const n = value.trim() === "" ? null : Number(value);
    const { error } = await supabase.from("match_lineups").update({ shirt_number: Number.isFinite(n as number) ? n : null }).eq("id", lineupId);
    if (error) throw error;
    qc.invalidateQueries({ queryKey: ["admin", "lineups", match.id] });
  };

  /** Save (or clear) a player's rating for this match — used by the card tap editor. */
  const saveRating = async (playerId: string, value: string) => {
    const existing = (ratingsQ.data ?? []).find((r) => r.player_id === playerId);
    if (value.trim() === "") {
      if (existing) { const {error}=await supabase.from("player_ratings").delete().eq("id", existing.id); if(error)throw error; }
    } else if (existing) {
      const {error}=await supabase.from("player_ratings").update({ rating: Number(value) }).eq("id", existing.id); if(error)throw error;
    } else {
      const {error}=await supabase.from("player_ratings").insert({ match_id: match.id, player_id: playerId, competition_id: match.competition_id, rating: Number(value) } as never); if(error)throw error;
    }
    qc.invalidateQueries({ queryKey: ["admin", "match-ratings", match.id] });
  };

  return (
    <div className="min-w-0 space-y-3">
      <section className={sectionCard}>
        <SectionTitle icon={ListChecks} title="Lineups" hint={listOnly ? "Tap a player to put him in the starting list, tap again to take him out. Ratings and event icons appear on his card automatically." : "Tap a + on the pitch and pick the player — he takes that position straight away. Ratings and event icons appear on his card automatically."} />
        <div data-no-gesture className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
          <button type="button" onClick={() => setLineupMode("formation")} aria-pressed={!listOnly} className={`flex h-10 min-w-0 items-center justify-center rounded-xl px-2 text-xs font-bold transition ${!listOnly ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>Pitch</button>
          <button type="button" onClick={() => setLineupMode("list")} aria-pressed={listOnly} className={`flex h-10 min-w-0 items-center justify-center rounded-xl px-2 text-xs font-bold transition ${listOnly ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}>List only</button>
        </div>
      </section>

      {/* On a phone one team shows at a time, so the page stays short. */}
      {teamIds.length > 1 && (
        <div data-no-gesture className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1 md:hidden">
          {teamIds.map((tid, i) => (
            <button key={tid} type="button" aria-pressed={shownTeam === i} onClick={() => setActiveTeam(i)}
              className={`flex h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-2 text-xs font-bold transition ${shownTeam === i ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground"}`}>
              <TeamCrest name={teamName(tid)} logo={teams.find((t) => t.id === tid)?.logo_url ?? null} className="h-5 w-5 shrink-0" />
              <span className="truncate">{teamName(tid)}</span>
            </button>
          ))}
        </div>
      )}

      <div className="grid min-w-0 gap-3 md:grid-cols-2">
        {teamIds.map((tid, i) => {
          const side = i === 0 ? "home" : "away";
          const formation = (side === "home" ? match.home_formation : match.away_formation) ?? "4-3-3";
          const squad = lineupSquad(players, lineups, tid).sort((a, b) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999) || a.name.localeCompare(b.name));
          const bench = lineups.filter((l) => l.team_id === tid && !l.is_starting);
          return (
            <div key={tid} className={`${sectionCard} min-w-0 ${shownTeam === i ? "animate-in fade-in duration-200" : "hidden md:block"}`}>
              <div className="mb-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5">
                <TeamCrest name={teamName(tid)} logo={teams.find((t) => t.id === tid)?.logo_url ?? null} className="h-9 w-9 shrink-0" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{teamName(tid)}</div>
                  <div className="truncate text-[0.68rem] text-muted-foreground">{`${lineups.filter((l) => l.team_id === tid && l.is_starting).length} starting · ${bench.length} on the bench`}</div>
                </div>
                <button type="button" onClick={() => setClearTeam(tid)} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive/10 px-2.5 text-[0.68rem] font-bold text-destructive transition active:scale-95"><Trash2 className="h-3.5 w-3.5" /> Clear all</button>
              </div>
              {!listOnly && (
                <div className="mb-3">
                  <div className={`${eyebrow} mb-1.5`}>Formation</div>
                  <div data-no-gesture className="flex max-w-full gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
                    {[...new Set([formation, ...FORMATIONS])].map((f) => (
                      <button key={f} type="button" aria-pressed={f === formation} onClick={() => setFormation(side as "home" | "away", f)}
                        className={`h-9 shrink-0 rounded-full px-3.5 text-xs font-bold tabular-nums transition active:scale-95 ${f === formation ? "bg-primary text-primary-foreground shadow-sm" : "border border-border bg-background text-muted-foreground"}`}>{f}</button>
                    ))}
                  </div>
                </div>
              )}
              {listOnly ? (
                <div className="mt-1 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className={eyebrow}>Starting XI</h4>
                    <Pill tone="primary">{`${lineups.filter((l) => l.team_id === tid && l.is_starting).length} selected`}</Pill>
                  </div>
                  <div className="max-h-80 space-y-1 overflow-y-auto rounded-2xl border border-border bg-background p-1.5">
                    {squad.map((player) => {
                      const on = lineups.some((l) => l.team_id === tid && l.player_id === player.id && l.is_starting);
                      return (
                        <button key={player.id} type="button" onClick={() => toggle(player.id, tid, true)}
                          className={`flex min-h-11 w-full min-w-0 items-center gap-2 rounded-xl border p-1.5 text-start transition active:scale-[0.99] ${on ? "border-primary bg-primary/10" : "border-transparent hover:bg-accent"}`}>
                          <PlayerAvatar src={player.photo_url} name={player.name} size="sm" className="h-8 w-8" />
                          <span className="w-6 shrink-0 text-center text-xs font-bold">{player.shirt_number ?? "—"}</span>
                          <span className="min-w-0 flex-1 truncate text-xs font-semibold">{player.name}</span>
                          <span className="shrink-0 text-[0.6rem] text-muted-foreground">{player.position ?? "Unknown"}</span>
                          {on && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                    {squad.length === 0 && <p className="p-2 text-[0.6rem] text-muted-foreground">Add players to this squad first.</p>}
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                    <input aria-label="Temporary starting player name" className={inputCls} placeholder="Temporary player name (this match only)" value={tempName} onChange={(e) => setTempName(e.target.value)} />
                    <button type="button" className={btnPrimary} disabled={!tempName.trim()} onClick={() => addTemporary(tid, null, true)}>Add</button>
                  </div>
                </div>
              ) : (<>
              {/* Fixed aspect keeps the pitch the same size for every formation. */}
              <div className="admin-pitch flex aspect-[3/4] flex-col justify-between overflow-visible rounded-2xl px-2 pb-9 pt-5">
                {formationRows(formation).map((row, ri) => (
                  <div key={ri} className="flex min-h-0 flex-1 items-center justify-around gap-1 py-1">
                    {row.map((slot) => {
                      const assigned = lineups.find((l) => l.team_id === tid && l.position_code === slot);
                      const p = players.find((x) => x.id === assigned?.player_id);
                      const rating = p ? ratingFor(p.id) : null;
                      const icons = p ? iconsFor(p.id) : [];
                      const kit = assigned?.shirt_number ?? p?.shirt_number ?? null;
                      return (
                        <button key={slot} type="button" onClick={() => { if (assigned) { setEditingLineup(assigned); setEditNumber(String(assigned.shirt_number ?? p?.shirt_number ?? "")); setEditRating(String(rating ?? "")); } else setPicker({ teamId: tid, slot }); }}
                          className="relative z-10 flex w-16 flex-col items-center gap-1 text-center transition active:scale-95">
                          <span className="relative block overflow-visible">
                            {p ? <PlayerAvatar src={p.photo_url} name={p.name} size="sm" className="h-11 w-11 shadow-md ring-2 ring-background" />
                              : <span className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-dashed border-primary-foreground/70 bg-background/20 text-primary-foreground"><Plus className="h-4 w-4" /></span>}
                            {kit != null && <span className="absolute -left-1 -top-1 rounded-full bg-primary px-1.5 text-[0.55rem] font-black text-primary-foreground ring-2 ring-background">{kit}</span>}
                            {icons.length > 0 && <span className="absolute -right-2 -top-1 z-30 flex items-center gap-px rounded-full bg-background p-0.5 ring-2 ring-background">{icons.slice(0, 3).map((ic, k) => <EventIcon key={k} type={ic} className="h-4 w-4" />)}</span>}
                            {rating != null && <span className={`absolute -bottom-1 -right-2 rounded-md px-1 text-[0.55rem] font-black shadow ring-2 ring-background ${ratingClass(Number(rating))}`}>{formatRating(rating)}</span>}
                          </span>
                          <span className="line-clamp-1 max-w-full rounded-full bg-background/85 px-1.5 py-0.5 text-[0.55rem] font-bold leading-tight text-foreground shadow-xs">{p ? p.name : slot === "GK" ? "Goalkeeper" : "Add player"}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="mt-1.5 text-center text-[0.65rem] font-bold tabular-nums text-muted-foreground">{formation}</div>
              {squad.length === 0 && <div className="text-center text-[0.6rem] text-muted-foreground">Add players to this squad first.</div>}
              </>)}

              {/* Coach for THIS match — pick whoever was actually in charge, or
                  "No coach" when the club was between managers. */}
              <div className="mt-3">
                <h4 className={`${eyebrow} mb-1.5`}>Coach for this match</h4>
                <select
                  className="h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base outline-hidden focus:border-primary sm:text-sm"
                  value={(side === "home" ? match.home_coach_id : match.away_coach_id) ?? ""}
                  onChange={async (e) => {
                    const value = e.target.value || null;
                    await supabase.from("matches").update(side === "home" ? { home_coach_id: value } : { away_coach_id: value }).eq("id", match.id);
                    onSaved();
                  }}
                >
                  <option value="">No coach</option>
                  <optgroup label="Current coach">
                    {(coachesQ.data ?? []).filter((coach) => coach.team_id === tid).map((coach) => (
                      <option key={coach.id} value={coach.id}>{coach.name}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Previous coaches">
                    {(coachesQ.data ?? []).filter((coach) => coach.team_id !== tid).map((coach) => (
                      <option key={coach.id} value={coach.id}>{coach.name}</option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="mt-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h4 className={eyebrow}>Bench</h4>
                  <button type="button" onClick={() => setBenchPicker(tid)} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 text-xs font-bold text-primary transition active:scale-95" aria-label="Pick bench players"><Plus className="h-3.5 w-3.5" /> Add</button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {bench.map((l) => {
                    const p = players.find((x) => x.id === l.player_id);
                    const icons = p ? iconsFor(p.id) : [];
                    const rating = p ? ratingFor(p.id) : null;
                    return (
                      <div key={l.id} className="flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-border bg-background px-1 pb-1 pt-2.5 text-center">
                        <Button variant="ghost" className="h-auto w-full min-w-0 flex-col gap-1 p-0 hover:bg-transparent" onClick={() => {setEditingLineup(l);setEditNumber(String(l.shirt_number ?? p?.shirt_number ?? ""));setEditRating(String(rating ?? ""));}}><span className="relative block">
                          <PlayerAvatar src={p?.photo_url} name={p?.name ?? "?"} size="sm" className="h-10 w-10" />
                          {(l.shirt_number ?? p?.shirt_number) != null && <span className="absolute -left-1 -top-1 rounded-full bg-muted px-1.5 text-[0.55rem] font-black ring-2 ring-background">{l.shirt_number ?? p?.shirt_number}</span>}
                          {icons.length > 0 && <span className="absolute -right-2 -top-1 z-30 flex items-center gap-px rounded-full bg-background p-0.5 ring-2 ring-background">{icons.slice(0, 3).map((ic, k) => <EventIcon key={k} type={ic} className="h-4 w-4" />)}</span>}
                          {rating != null && <span className={`absolute -bottom-1 -right-2 rounded-md px-1 text-[0.55rem] font-black shadow ring-2 ring-background ${ratingClass(Number(rating))}`}>{formatRating(rating)}</span>}
                        </span>
                        <span className="line-clamp-2 w-full whitespace-normal break-words text-[0.58rem] font-semibold leading-tight">{p?.name ?? "—"}</span></Button>
                        <button onClick={() => setBenchRemoval({ playerId: l.player_id, teamId: tid, name: p?.name ?? "this player" })} className="grid h-7 w-full place-items-center rounded-xl bg-destructive/10 text-destructive transition active:scale-95" aria-label="Remove from bench"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    );
                  })}
                </div>
                {bench.length === 0 && <p className="rounded-2xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">No bench yet — tap + to pick from the squad.</p>}
              </div>

              <MatchMissingPlayers matchId={match.id} teamId={tid} players={players} />
            </div>
          );
        })}
        {teamIds.length === 0 && <div className="rounded-2xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">Pick both teams in Match details first.</div>}
      </div>

      <Modal open={!!editingLineup} onClose={()=>setEditingLineup(null)} title={players.find(p=>p.id===editingLineup?.player_id)?.name ?? "Edit player"}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3"><Field label="Kit number"><input aria-label="Kit number" type="number" min={0} max={999} className={inputCls} value={editNumber} onChange={e=>setEditNumber(e.target.value)} /></Field><Field label="Match rating"><input aria-label="Match rating" type="number" min={0} max={10} step="0.1" className={inputCls} value={editRating} onChange={e=>setEditRating(e.target.value)} /></Field><Button disabled={playerSaving || (editRating!=="" && (Number(editRating)<0 || Number(editRating)>10))} onClick={async()=>{if(!editingLineup)return;setPlayerSaving(true);try{await setMatchNumber(editingLineup.id,editNumber);await saveRating(editingLineup.player_id,editRating);setEditingLineup(null);}catch(e){toast.error(e instanceof Error?e.message:"Save failed");}finally{setPlayerSaving(false);}}}>Save changes</Button>{editingLineup?.is_starting && <Button variant="outline" onClick={()=>{if(!editingLineup?.position_code)return;setPicker({teamId:editingLineup.team_id,slot:editingLineup.position_code});setEditingLineup(null);}}>Replace player</Button>}</div>
      </Modal>

      <Modal open={!!benchPicker} onClose={() => setBenchPicker(null)} title="Pick bench players">
        <div className="max-h-[70vh] space-y-4 overflow-y-auto">
          {benchPicker && <section className="space-y-2 rounded-xl border border-border bg-background/50 p-3">
            <h4 className="text-xs font-bold uppercase text-muted-foreground">Temporary player</h4>
            <div className="flex gap-2">
              <input aria-label="Temporary bench player name" className={inputCls} placeholder="Temporary player name (this match only)" value={benchTempName} onChange={(e) => setBenchTempName(e.target.value)} />
              <button type="button" className={btnPrimary} disabled={!benchTempName.trim()} onClick={() => addTemporary(benchPicker, null)}>Add</button>
            </div>
          </section>}
          {benchPicker && ["Goalkeeper", "Defender", "Midfielder", "Forward", "Unknown"].map((position) => {
            const pool = players.filter((p) => p.team_id === benchPicker && (p.position ?? "Unknown") === position && !lineups.some((l) => l.player_id === p.id && l.is_starting))
              .sort((a, b) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999) || a.name.localeCompare(b.name));
            if (pool.length === 0) return null;
            return (
              <section key={position}>
                <h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">{position}</h4>
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
                  {pool.map((player) => {
                    const benched = lineups.some((l) => l.player_id === player.id && !l.is_starting);
                    return (
                      <button key={player.id} type="button" onClick={() => toggle(player.id, benchPicker, false)}
                        className={`flex items-center gap-3 rounded-xl border p-2 text-start ${benched ? "border-primary bg-primary/10" : "border-border bg-background"}`}>
                        <PlayerAvatar src={player.photo_url} name={player.name} size="sm" />
                        <span className="w-8 text-center text-sm font-bold">{player.shirt_number ?? "—"}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{player.name}</span><span className="block text-xs text-muted-foreground">{player.position ?? "Unknown"}</span></span>
                        {benched && <Check className="h-4 w-4 text-primary" />}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
          <button type="button" className={`${btnPrimary} w-full`} onClick={() => setBenchPicker(null)}><Check className="h-3.5 w-3.5" /> Done</button>
        </div>
      </Modal>

      <Modal open={!!picker} onClose={() => setPicker(null)} title="Choose player">
        <div className="max-h-[70vh] space-y-4 overflow-y-auto">
          {picker && lineups.some((l) => l.team_id === picker.teamId && l.position_code === picker.slot) && (
            <button type="button" className={`${btnDanger} w-full`} onClick={async () => { await assignSlot(picker.teamId, picker.slot, null); setPicker(null); }}>Clear position</button>
          )}
          {(() => {
            if (!picker) return null;
            const assigned = lineups.find((l) => l.team_id === picker.teamId && l.position_code === picker.slot);
            const p = players.find((x) => x.id === assigned?.player_id);
            if (!p) return null;
            return (
              <section className="rounded-xl border border-primary/40 bg-primary/5 p-3">
                <div className="flex items-center gap-3">
                  <PlayerAvatar src={p.photo_url} name={p.name} size="sm" />
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{p.name}</div><div className="text-[0.65rem] text-muted-foreground">Match rating</div></div>
                  <input type="number" step="0.1" min={0} max={10} defaultValue={ratingFor(p.id) ?? ""} placeholder="—"
                    onBlur={(e) => saveRating(p.id, e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                    className="h-9 w-20 rounded-lg border border-border bg-background text-center text-sm font-bold" />
                </div>
                <p className="mt-2 text-[0.6rem] text-muted-foreground">Type a rating out of 10 — it shows on his card. Pick another player below to replace him.</p>
              </section>
            );
          })()}
          {picker && (() => {
            const related = relatedTeams(picker.teamId);
            return (
              <section className="space-y-2 rounded-xl border border-border bg-background/50 p-3">
                <input className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm" placeholder={anyExternal ? "Search all players (any club)…" : "Search players in this team…"} value={anySearch} onChange={(e) => setAnySearch(e.target.value)} />
                <button type="button" onClick={() => setAnyExternal((v) => !v)} className={`w-full rounded-lg border px-3 py-2 text-xs font-semibold ${anyExternal ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>{anyExternal ? "Showing external players · tap to hide" : "Include external players"}</button>
                {anyExternal && anySearch.trim().length >= 2 && <div className="max-h-56 space-y-1 overflow-y-auto">
                  {(anyQ.data ?? []).map((p) => <button key={p.id} type="button" onClick={async () => { await assignSlot(picker.teamId, picker.slot, p.id); setAnySearch(""); setPicker(null); extraQ.refetch(); }} className="flex w-full items-center gap-2 rounded-xl border border-border bg-background p-2 text-start transition hover:border-primary active:scale-[0.99]">
                    <PlayerAvatar src={p.photo_url} name={p.name} size="sm" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{p.name}</span><span className="block truncate text-xs text-muted-foreground">{[p.position, teams.find((t) => t.id === p.team_id)?.name ?? "Free agent"].filter(Boolean).join(" · ")}</span></span>
                  </button>)}
                  {anyQ.data?.length === 0 && <p className="p-2 text-xs text-muted-foreground">No player found</p>}
                </div>}
                <div className="flex gap-2">
                  <input className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm" placeholder="Temporary player name (this match only)" value={tempName} onChange={(e) => setTempName(e.target.value)} />
                  <button type="button" className={btnPrimary} disabled={!tempName.trim()} onClick={() => addTemporary(picker.teamId, picker.slot)}>Add</button>
                </div>
                {related.length > 0 && <div className="flex flex-wrap gap-1.5">{related.map((t) => {
                  const on = extraSquads.includes(t.id);
                  return <button key={t.id} type="button" onClick={() => setExtraSquads((s) => on ? s.filter((x) => x !== t.id) : [...s, t.id])} className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>{on ? "Hide" : "Show"} {t.age_group ?? t.name}</button>;
                })}</div>}
              </section>
            );
          })()}
          {picker && ["Goalkeeper", "Defender", "Midfielder", "Forward", "Unknown"].map((position) => {
            const allowed = new Set([picker.teamId, ...extraSquads.filter((id) => relatedTeams(picker.teamId).some((t) => t.id === id))]);
            const q = anySearch.trim().toLowerCase();
            const pool = players.filter((player) => !player.is_temporary && allowed.has(player.team_id ?? "") && (player.position ?? "Unknown") === position && (!q || player.name.toLowerCase().includes(q) || String(player.shirt_number ?? "") === q)).sort((a, b) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999) || a.name.localeCompare(b.name));
            if (pool.length === 0) return null;
            return <section key={position}><h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">{position}</h4><div className="grid grid-cols-[minmax(0,1fr)] gap-2">{pool.map((player) => { const other = player.team_id !== picker.teamId; return <button key={player.id} type="button" onClick={async () => { await assignSlot(picker.teamId, picker.slot, player.id); setPicker(null); }} className="flex items-center gap-3 rounded-xl border border-border bg-background p-2 text-start transition hover:border-primary active:scale-[0.99]"><PlayerAvatar src={player.photo_url} name={player.name} size="sm" className={other ? "ring-2 ring-primary" : ""} /><span className="w-8 text-center text-sm font-bold">{player.shirt_number ?? "—"}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{player.name}</span><span className="block text-xs text-muted-foreground">{player.position ?? "Unknown"}{other ? ` · ${teams.find((t) => t.id === player.team_id)?.age_group ?? teamName(player.team_id ?? "")}` : ""}</span></span></button>; })}</div></section>;
          })}
        </div>
      </Modal>

      <AlertDialog open={!!benchRemoval} onOpenChange={open => { if (!open && !removingBench) setBenchRemoval(null); }}>
        <AlertDialogContent overlayClassName="z-[169] bg-foreground/50 backdrop-blur-sm" className="z-[170] w-[calc(100%-2rem)] max-w-sm rounded-3xl p-6 text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-destructive/10 text-destructive"><Trash2 className="size-6" /></span>
          <AlertDialogHeader className="items-center text-center sm:text-center">
            <AlertDialogTitle>Remove from bench?</AlertDialogTitle>
            <AlertDialogDescription>{benchRemoval?.name} will be taken off the bench for this match. You can add him back any time.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid grid-cols-2 gap-2">
            <AlertDialogCancel disabled={removingBench} className="mt-0 h-11 rounded-xl">Cancel</AlertDialogCancel>
            <Button variant="destructive" disabled={removingBench} className="h-11 rounded-xl" onClick={async () => {
              if (!benchRemoval) return;
              setRemovingBench(true);
              try { await toggle(benchRemoval.playerId, benchRemoval.teamId, false); } finally { setRemovingBench(false); setBenchRemoval(null); }
            }}>Remove</Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      <ConfirmDelete
        open={!!clearTeam}
        title="Clear the whole lineup?"
        description={clearTeam ? `This removes every starter and bench player for ${teamName(clearTeam)} in this match.` : undefined}
        confirmWord="CLEAR"
        actionLabel="Clear lineup"
        onCancel={() => setClearTeam(null)}
        onConfirm={async () => { if (clearTeam) await clearAll(clearTeam); setClearTeam(null); }}
      />

      <section className={`${sectionCard} grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center`}>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${match.lineups_published ? "bg-success" : "bg-warning"}`} />
          <span className="min-w-0 text-xs font-semibold">{match.lineups_published ? "Lineups are live. Notification sent automatically." : "Lineups stay hidden until you confirm them."}</span>
        </div>
        {match.lineups_published
          ? <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><button className={tilePrimary} onClick={async () => { const { error } = await supabase.rpc("admin_send_lineups_push", { _match: match.id }); if (error) toast.error(error.message); else toast.success("Confirmed lineups notification sent"); }}><span className="truncate">Resend lineups notification</span></button><button className={`${tileBtn} w-auto`} onClick={() => publish(false)}>Unpublish</button></div>
          : <button className={tilePrimary} onClick={() => publish(true)}><Check className="h-4 w-4" /> Confirm lineups & notify</button>}
      </section>
    </div>
  );
}

/* ---------------- Live ---------------- */

function LiveTab({ match, teams, onSaved }: { match: Match; teams: Team[]; onSaved: () => void }) {
  const qc = useQueryClient();
  const seconds = useLiveClock(match);
  const minute = Math.floor(seconds / 60) + (seconds % 60 > 0 ? 1 : 0);
  const teamIds = [match.home_team_id, match.away_team_id].filter(Boolean) as string[];

  const eventsQ = useQuery({
    queryKey: ["admin", "events", match.id],
    queryFn: async () => {
      const { data } = await supabase.from("match_events").select("*").eq("match_id", match.id).order("minute", { nullsFirst: true });
      return (data ?? []) as MatchEvent[];
    },
  });
  const playersQ = useQuery({
    enabled: teamIds.length > 0,
    queryKey: ["admin", "players-of-match", match.id, teamIds.join(",")],
    queryFn: async () => {
      const base = await loadMatchPlayers(teamIds, teams);
      // Lineup players (temporary, borrowed, former) count for the side they were listed under in this match.
      const { data: rows } = await supabase.from("match_lineups").select("team_id, player:players(*)").eq("match_id", match.id);
      // Keyed per player AND side, so someone listed for both teams can be picked for either.
      const byKey = new Map(base.map((p) => [`${p.id}:${p.team_id}`, p]));
      for (const r of (rows ?? []) as unknown as { team_id: string; player: Player | null }[]) {
        if (!r.player) continue;
        const k = `${r.player.id}:${r.team_id}`;
        if (!byKey.has(k)) byKey.set(k, { ...r.player, team_id: r.team_id });
      }
      return [...byKey.values()];
    },
  });
  const players = playersQ.data ?? [];
  const teamName = (id: string | null | undefined) => teams.find((t) => t.id === id)?.name ?? "";
  const playerName = (id: string | null | undefined) => players.find((p) => p.id === id)?.name ?? "";

  const [composer, setComposer] = useState<{ type: string; teamId?: string } | null>(null);
  const [editing, setEditing] = useState<MatchEvent | null>(null);

  // The screen changes on the first tap and the save follows, so a switch never needs tapping again while it saves.
  const patchMatch = async (patch: Partial<Match>) => {
    const key = ["admin", "match", match.id];
    await qc.cancelQueries({ queryKey: key });
    qc.setQueryData<Match>(key, (current) => (current ? { ...current, ...patch } : current));
    const { error } = await supabase.from("matches").update(patch as never).eq("id", match.id);
    if (error) { toast.error("Could not update match"); void qc.invalidateQueries({ queryKey: key }); throw error; }
    onSaved();
  };

  // Deleting a goal asks first: it may have been ruled out, which fans should be told.
  const [goalDelete, setGoalDelete] = useState<MatchEvent | null>(null);
  const [goalDeleteBusy, setGoalDeleteBusy] = useState(false);
  const removeEvent = async (id: string) => {
    const { error } = await supabase.from("match_events").delete().eq("id", id);
    if (error) { toast.error("Could not delete the event"); return false; }
    await qc.invalidateQueries({ queryKey: ["admin", "events", match.id] });
    return true;
  };
  const finishGoalDelete = async (disallowed: boolean) => {
    const event = goalDelete;
    if (!event || goalDeleteBusy) return;
    setGoalDeleteBusy(true);
    try {
      if (!(await removeEvent(event.id))) return;
      if (disallowed) {
        const { error } = await supabase.from("match_events").insert({ match_id: match.id, team_id: event.team_id, player_id: event.player_id, minute: event.minute, extra: event.extra, type: "goal_disallowed" } as never);
        if (error) { toast.error("The goal was deleted, but the disallowed goal could not be added"); return; }
        await qc.invalidateQueries({ queryKey: ["admin", "events", match.id] });
        toast.success("Added as a disallowed goal");
      } else toast.success("Goal deleted");
      onSaved();
    } finally { setGoalDeleteBusy(false); setGoalDelete(null); }
  };

  const [clockMinute, setClockMinute] = useState("");
  const [clockSecond, setClockSecond] = useState("0");
  const start = () => patchMatch({ timer_running: true, period: match.period ?? "1h", timer_started_at: new Date().toISOString(), status: match.status === "scheduled" ? "live" : match.status });
  const pause = () => patchMatch({ timer_running: false, timer_elapsed_seconds: matchClockSeconds(match), timer_started_at: null });
  const setTime = () => {
    const m = Number(clockMinute), s = Number(clockSecond);
    if (!clockMinute || !Number.isInteger(m) || m < 0 || !Number.isInteger(s) || s < 0 || s > 59) return;
    return patchMatch({ period: match.period ?? "1h", timer_elapsed_seconds: m * 60 + s, timer_started_at: match.timer_running ? new Date().toISOString() : null, live_minute: m });
  };

  useEffect(() => {
    if (!match.timer_running || match.status !== "live" || match.live_minute === minute) return;
    const sync = window.setTimeout(() => patchMatch({ live_minute: minute }), 1000);
    return () => window.clearTimeout(sync);
  }, [match.timer_running, match.status, match.live_minute, minute]);

  const scores = useMemo(() => {
    let h = 0, a = 0;
    for (const e of eventsQ.data ?? []) {
      const scoring = e.type === "goal" || e.type === "penalty_goal";
      const own = e.type === "own_goal";
      if (!scoring && !own) continue;
      const forHome = own ? e.team_id !== match.home_team_id : e.team_id === match.home_team_id;
      if (forHome) h++; else a++;
    }
    return { h, a };
  }, [eventsQ.data, match.home_team_id]);

  const notStarted = ["scheduled", "postponed", "cancelled"].includes(match.status);

  // Score always mirrors the logged events — no manual sync.
  useEffect(() => {
    if (eventsQ.isLoading || match.status === "awarded" || match.result_only) return;
    if (notStarted && (eventsQ.data ?? []).length === 0) return;
    if ((match.home_score ?? 0) === scores.h && (match.away_score ?? 0) === scores.a) return;
    supabase.from("matches").update({ home_score: scores.h, away_score: scores.a }).eq("id", match.id).then(onSaved);
  }, [scores.h, scores.a, eventsQ.isLoading, match.id, match.home_score, match.away_score, match.result_only, notStarted]);

  const resultOnlyToggle = (
    <section className={`${sectionCard} mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3`}>
      <div className="min-w-0">
        <h3 className="text-sm font-bold">Result only mode</h3>
        <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
          {match.result_only
            ? "On — only the final score is recorded, and visitors see no timeline."
            : "Off — full live controls: clock, goals, cards and timeline."}
        </p>
      </div>
      <SwitchButton on={!!match.result_only} label="Result only mode" onClick={() => void patchMatch({ result_only: !match.result_only })} />
    </section>
  );

  if (match.result_only) {
    return (
      <div>
        {resultOnlyToggle}
        <ResultOnly match={match} />
      </div>
    );
  }

  return (
    <>
    {resultOnlyToggle}
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:gap-5">
      <div className="min-w-0 space-y-3">
        {/* Clock */}
        <section className={sectionCard}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <div className={eyebrow}>Match clock</div>
            <Pill tone={match.status === "live" ? "danger" : "muted"}>{minute}′ · {STATUS_LABELS[match.status] ?? match.status}</Pill>
          </div>
          <div className="py-3.5 text-center text-5xl font-black leading-none tracking-tight tabular-nums">{match.status === "live" ? formatLiveClock(match, seconds) : formatClock(seconds)}</div>
          <div className="grid grid-cols-2 gap-2">
            {match.timer_running
              ? <button type="button" className={tileBtn} onClick={pause}><Pause className="h-4 w-4" /> Stop clock</button>
              : <button type="button" className={tilePrimary} onClick={start}><Play className="h-4 w-4" /> {seconds > 0 ? "Resume" : "Start match"}</button>}
            <button type="button" className={tileBtn} onClick={() => patchMatch({ timer_running: false, timer_elapsed_seconds: 0, timer_started_at: null })}><RotateCcw className="h-4 w-4" /> Reset</button>
          </div>
          <div className="mt-3 rounded-xl bg-muted/50 p-2.5">
            <div className={`${eyebrow} mb-1.5`}>Set the clock</div>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
              <input aria-label="Minutes" type="number" min="0" placeholder="Minutes" value={clockMinute} onChange={e => setClockMinute(e.target.value)} className={`${numberBox} placeholder:text-xs placeholder:font-medium`} />
              <input aria-label="Seconds" type="number" min="0" max="59" placeholder="Seconds" value={clockSecond} onChange={e => setClockSecond(e.target.value)} className={`${numberBox} placeholder:text-xs placeholder:font-medium`} />
              <button type="button" className={`${tileBtn} px-4`} onClick={() => void setTime()}>Set time</button>
            </div>
          </div>
        </section>
        <PeriodBoxes match={match} seconds={seconds} patchMatch={patchMatch} />

        {/* Goals logged without the clock running: offer to close the match as full-time. */}
        {match.status === "scheduled" && (eventsQ.data ?? []).length > 0 && (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-3">
            <div className="text-xs font-semibold leading-snug">
              This match is still scheduled but has events logged ({scores.h} – {scores.a}).
            </div>
            <button type="button" className={btnPrimary}
              onClick={() => patchMatch({ status: "ft", timer_running: false, timer_started_at: null })}>
              Save result
            </button>
          </div>
        )}


        {/* Quick goal: + beside each team opens a goal already set to that team. */}
        <section className={sectionCard}>
          <div className="mb-2.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><div className={eyebrow}>Score</div><span className="text-[0.7rem] text-muted-foreground">Tap + to add a goal</span></div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
            {[match.home_team_id, match.away_team_id].map((tid, i) => {
              const t = teams.find((x) => x.id === tid);
              const plus = <button key="p" type="button" disabled={!tid} aria-label={`Goal for ${t?.name ?? "team"}`} onClick={() => setComposer({ type: "goal", teamId: tid ?? undefined })} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm disabled:opacity-40"><Plus className="h-5 w-5" /></button>;
              const crest = <TeamCrest key="c" name={t?.name} logo={t?.logo_url} className="h-9 w-9 shrink-0" />;
              const cell = (
                <div key={i} className={`flex min-w-0 flex-col gap-1.5 ${i ? "items-end text-end" : "items-start"}`}>
                  <div className="flex items-center gap-2">{i ? [plus, crest] : [crest, plus]}</div>
                  <span className="line-clamp-2 w-full break-words text-[0.7rem] font-semibold leading-tight">{t?.name ?? "TBD"}</span>
                </div>
              );
              return i === 0 ? [cell, <div key="s" className="px-1 text-3xl font-black leading-none tabular-nums">{match.home_score ?? 0} - {match.away_score ?? 0}</div>] : cell;
            })}
          </div>
        </section>

        {/* Quick event buttons */}
        <section className={sectionCard}>
          <SectionTitle icon={Zap} title="Add match event" hint="Pick what happened, then the player." />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {EVENT_TYPES.filter((t) => t.v !== "penalty_goal" && t.v !== "own_goal" && !t.v.startsWith("shootout_")).map((t) => (
              <button key={t.v} type="button" className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-xl border border-border bg-background px-2.5 py-1.5 text-start text-xs font-semibold leading-tight transition hover:bg-accent" onClick={() => setComposer({ type: t.v })}><EventIcon type={t.v} className="h-5 w-5 shrink-0" /><span className="min-w-0 break-words">{t.l}</span></button>
            ))}
          </div>
        </section>

        {composer && (
          <EventForm
            title={EVENT_TYPES.find((t) => t.v === composer.type)?.l ?? "Event"}
            initial={{ type: composer.type, minute, team_id: composer.teamId ?? null }}
            teamIds={teamIds}
            teams={teams}
            players={players}
            onCancel={() => setComposer(null)}
            onSubmit={async (ev) => {
              const { data, error } = await supabase.from("match_events").insert({ ...ev, match_id: match.id } as never).select("id");
              if (error) { toast.error(error.message); return; }
              if (!data || data.length === 0) { toast.error("Could not save this event — please try again."); return; }
              setComposer(null);
              toast.success("Event saved");
              await Promise.all([
                qc.invalidateQueries({ queryKey: ["admin", "events", match.id] }),
                qc.invalidateQueries({ queryKey: ["match-events", match.id] }),
                qc.invalidateQueries({ queryKey: ["match", match.id] }),
              ]);
            }}

          />
        )}
      </div>

      <div className="min-w-0 space-y-3">
        <section className={sectionCard}>
          <SectionTitle icon={ListChecks} title="Match events" hint="Tap any event to edit it." action={<Pill>{(eventsQ.data ?? []).length}</Pill>} />
          <div className="space-y-1.5">
            {(eventsQ.data ?? []).map((e) => (
              <div key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 rounded-xl border border-border bg-background py-1 pe-1 ps-2.5 text-xs">
                <button type="button" onClick={() => setEditing(e)} className="grid min-w-0 grid-cols-[2.25rem_auto_minmax(0,1fr)_auto] items-center gap-2 py-1 text-start">
                  <span className="font-mono tabular-nums text-muted-foreground">{e.minute ?? "?"}{e.extra ? `+${e.extra}` : ""}′</span>
                  <EventIcon type={e.type} className="h-5 w-5 shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{playerName(e.player_id) || (EVENT_TYPES.find((t) => t.v === e.type)?.l ?? e.type)}</span>
                    {/* With an assist, only the assister's name sits under the scorer. */}
                    <span className="block truncate text-[0.65rem] text-muted-foreground">
                      {e.assist_player_id && playerName(e.assist_player_id)
                        ? playerName(e.assist_player_id)
                        : `${EVENT_TYPES.find((t) => t.v === e.type)?.l ?? e.type}${teamName(e.team_id) ? ` · ${teamName(e.team_id)}` : ""}`}
                    </span>
                  </span>
                  <Pencil className="h-3.5 w-3.5 shrink-0 text-primary" />
                </button>
                <button
                  type="button"
                  onClick={() => { if (isDeletableGoal(e.type)) setGoalDelete(e); else void removeEvent(e.id); }}
                  aria-label="Delete event"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-destructive hover:bg-destructive/10"
                ><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {eventsQ.data && eventsQ.data.length === 0 && <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No events yet.</div>}
          </div>
        </section>

        {goalDelete && typeof document !== "undefined" && createPortal(
          <div className="fixed inset-0 z-[210] flex items-end justify-center bg-foreground/50 p-4 backdrop-blur-sm animate-in fade-in duration-150 sm:items-center" style={{ paddingBottom: "calc(1rem + var(--sa-bottom))" }} onClick={() => { if (!goalDeleteBusy) setGoalDelete(null); }}>
            <div role="alertdialog" aria-modal="true" aria-label="Delete this goal?" onClick={(event) => event.stopPropagation()}
              className="w-full max-w-sm rounded-3xl border border-border bg-card p-5 text-center shadow-2xl animate-in slide-in-from-bottom-4 zoom-in-95 duration-200">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-destructive/10 text-destructive"><Ban className="h-5 w-5" /></div>
              <div className="mt-3 text-base font-bold">Delete this goal?</div>
              <p className="mt-1 text-sm text-muted-foreground">If the goal was ruled out, add it as a disallowed goal so it stays in the match events.</p>
              <div className="mt-5 grid gap-2">
                <button type="button" disabled={goalDeleteBusy} className="h-11 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60" onClick={() => void finishGoalDelete(true)}>Add as disallowed goal</button>
                <button type="button" disabled={goalDeleteBusy} className="h-11 rounded-2xl border border-destructive/30 bg-destructive/10 text-sm font-bold text-destructive disabled:opacity-60" onClick={() => void finishGoalDelete(false)}>Delete only</button>
                <button type="button" disabled={goalDeleteBusy} className="h-11 rounded-2xl border border-border bg-background text-sm font-semibold disabled:opacity-60" onClick={() => setGoalDelete(null)}>Cancel</button>
              </div>
            </div>
          </div>,
          document.body,
        )}

        <MatchStatsEditor match={match} teams={teams} />

        {editing && (
          <EventForm
            key={editing.id}
            title="Edit event"
            initial={editing}
            teamIds={teamIds}
            teams={teams}
            players={players}
            onCancel={() => setEditing(null)}
            onSubmit={async (ev) => {
              const patch = {
                type: ev.type, minute: ev.minute ?? null, extra: ev.extra ?? null,
                team_id: ev.team_id ?? null, player_id: ev.player_id ?? null,
                assist_player_id: ev.assist_player_id ?? null, sub_out_player_id: ev.sub_out_player_id ?? null,
                description: ev.description ?? null,
              };
              // select() returns the saved row, so a silent no-op (blocked write)
              // surfaces as an error instead of looking like nothing happened.
              const { data, error } = await supabase.from("match_events").update(patch as never).eq("id", editing.id).select("id");
              if (error) { toast.error(error.message); return; }
              if (!data || data.length === 0) { toast.error("Could not save this event — please try again."); return; }
              setEditing(null);
              toast.success("Event updated");
              await Promise.all([
                qc.invalidateQueries({ queryKey: ["admin", "events", match.id] }),
                qc.invalidateQueries({ queryKey: ["match-events", match.id] }),
                qc.invalidateQueries({ queryKey: ["match", match.id] }),
              ]);
            }}
          />
        )}

      </div>
    </div>
    </>
  );
}

/** Squad-style player picker: avatars, shirt numbers, grouped by position — same feel as lineups. */
function PlayerPickField({ label, players, value, onChange }: { label: string; players: Player[]; value: string | null | undefined; onChange: (id: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [external, setExternal] = useState(false);
  // Players picked from the global search that aren't in the squad pool — kept so the field can still show them.
  const [extras, setExtras] = useState<Player[]>([]);
  const all = [...players, ...extras.filter((e) => !players.some((p) => p.id === e.id))];
  const chosen = all.find((p) => p.id === value) ?? null;
  const groups = ["Goalkeeper", "Defender", "Midfielder", "Forward", "Unknown"];
  const searchQ = useQuery({
    enabled: open && external && search.trim().length > 1,
    queryKey: ["admin", "event-player-search", search.trim()],
    queryFn: async () => ((await supabase.from("players").select("*").ilike("name", `%${search.trim()}%`).eq("is_temporary", false).order("name").limit(30)).data ?? []) as Player[],
  });
  const results = (searchQ.data ?? []).filter((p) => !players.some((s) => s.id === p.id));
  const pick = (player: Player) => {
    if (!players.some((p) => p.id === player.id)) setExtras((prev) => [...prev.filter((e) => e.id !== player.id), player]);
    onChange(player.id);
    setOpen(false);
    setSearch("");
  };
  return (
    <div>
      <span className="mb-1 block text-[0.6rem] font-bold uppercase tracking-widest text-muted-foreground">{label}</span>
      <button type="button" onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 rounded-lg border border-border bg-background p-2 text-left">
        {chosen ? <PlayerAvatar src={chosen.photo_url} name={chosen.name} size="sm" /> : <span className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-border text-muted-foreground"><Plus className="h-3.5 w-3.5" /></span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold">{chosen?.name ?? "Choose player"}</span>
          {chosen && <span className="block text-[0.6rem] text-muted-foreground">{chosen.shirt_number != null ? `#${chosen.shirt_number} · ` : ""}{chosen.position ?? "Unknown"}</span>}
        </span>
        {chosen && <span role="button" tabIndex={0} className="shrink-0 text-destructive"
          onClick={(e) => { e.stopPropagation(); onChange(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); onChange(null); } }}><Trash2 className="h-3.5 w-3.5" /></span>}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={label}>
        <div className="max-h-[70vh] space-y-4 overflow-y-auto">
          <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder={external ? "Search all players (any club)…" : "Search players in the team…"} className={inputCls} />
          <button type="button" onClick={() => setExternal((v) => !v)} className={`w-full rounded-lg border px-3 py-2 text-xs font-semibold ${external ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>{external ? "Showing external players · tap to hide" : "Include external players"}</button>
          {external && search.trim().length > 1 && (
            <section>
              <h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">External players</h4>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
                {searchQ.isLoading && <p className="text-xs text-muted-foreground">Searching…</p>}
                {!searchQ.isLoading && results.length === 0 && <p className="text-xs text-muted-foreground">No other players match.</p>}
                {results.map((player) => (
                  <button key={player.id} type="button" onClick={() => pick(player)}
                    className="flex items-center gap-3 rounded-lg border border-border bg-background p-2 text-left hover:border-primary">
                    <PlayerAvatar src={player.photo_url} name={player.name} size="sm" />
                    <span className="w-8 text-center text-sm font-bold">{player.shirt_number ?? "—"}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{player.name}</span><span className="block text-xs text-muted-foreground">{player.position ?? "Unknown"}</span></span>
                  </button>
                ))}
              </div>
            </section>
          )}
          {groups.map((position) => {
            const q = search.trim().toLowerCase();
            const pool = players.filter((p) => (p.position ?? "Unknown") === position && (!q || p.name.toLowerCase().includes(q) || String(p.shirt_number ?? "") === q))
              .sort((a, b) => (a.shirt_number ?? 999) - (b.shirt_number ?? 999) || a.name.localeCompare(b.name));
            if (pool.length === 0) return null;
            return (
              <section key={position}>
                <h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">{position}</h4>
                <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
                  {pool.map((player) => (
                    <button key={player.id} type="button" onClick={() => { onChange(player.id); setOpen(false); setSearch(""); }}
                      className={`flex items-center gap-3 rounded-lg border p-2 text-left ${player.id === value ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary"}`}>
                      <PlayerAvatar src={player.photo_url} name={player.name} size="sm" />
                      <span className="w-8 text-center text-sm font-bold">{player.shirt_number ?? "—"}</span>
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{player.name}</span><span className="block text-xs text-muted-foreground">{player.position ?? "Unknown"}</span></span>
                      {player.id === value && <Check className="h-4 w-4 text-primary" />}
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
          {players.length === 0 && search.trim().length < 2 && <p className="text-xs text-muted-foreground">Pick a team first to see its squad, or search any player above.</p>}
        </div>
      </Modal>
    </div>
  );
}

function EventForm({
  title, initial, teamIds, teams, players, onSubmit, onCancel,
}: {
  title: string;
  initial: Partial<MatchEvent>;
  teamIds: string[];
  teams: Team[];
  players: Player[];
  onSubmit: (ev: Partial<MatchEvent>) => Promise<void>;
  onCancel: () => void;
}) {
  const [ev, setEv] = useState<Partial<MatchEvent>>(initial);
  const [busy, setBusy] = useState(false);
  const isGoal = ev.type === "goal" || ev.type === "penalty_goal" || ev.type === "own_goal";
  const isSub = ev.type === "substitution" || ev.type === "injury_sub";
  const saveError = matchEventSaveError(ev);
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  const pool = players.filter((p) => !ev.team_id || p.team_id === ev.team_id);

  return (
    <Modal open onClose={onCancel} title={title}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {isGoal && (
          <div>
            <div className="mb-1.5 text-xs font-semibold text-muted-foreground">Goal type</div>
            <div className="grid grid-cols-3 gap-2">
              {GOAL_KINDS.map((g) => {
                const on = ev.type === g.v;
                return (
                  <button key={g.v} type="button" onClick={() => setEv({ ...ev, type: g.v })}
                    className={`flex min-h-20 flex-col items-start justify-between gap-2 rounded-xl p-3 text-start ${on ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                    <EventIcon type={g.v} className="h-6 w-6" />
                    <span className="text-xs font-semibold leading-tight">{g.l}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div>
          <div className="mb-1.5 text-xs font-semibold text-muted-foreground">{isGoal ? "Goal time" : "Time"}</div>
          <MinuteWheel minute={ev.minute} extra={ev.extra} onChange={(m, x) => setEv((cur) => ({ ...cur, minute: m, extra: x }))} />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold text-muted-foreground">Select team</div>
          <div className="grid grid-cols-2 gap-2">
            {teamIds.map((id) => {
              const t = teams.find((x) => x.id === id);
              const on = ev.team_id === id;
              return (
                <button key={id} type="button" onClick={() => setEv({ ...ev, team_id: id, player_id: null, assist_player_id: null, sub_out_player_id: null })}
                  className={`flex min-w-0 flex-col items-start gap-2 rounded-xl border p-3 text-start ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"}`}>
                  <TeamCrest name={t?.name} logo={t?.logo_url} className="h-8 w-8" />
                  <span className="w-full break-words text-xs font-semibold leading-tight">{teamName(id)}</span>
                </button>
              );
            })}
          </div>
        </div>
        <PlayerPickField label={isSub ? "Player coming on" : isGoal ? "Player (optional)" : "Player"} players={pool} value={ev.player_id} onChange={(id) => setEv({ ...ev, player_id: id })} />
        {ev.type === "goal" && (
          <PlayerPickField label="Assist (optional)" players={pool} value={ev.assist_player_id} onChange={(id) => setEv({ ...ev, assist_player_id: id })} />
        )}
        {isSub && (
          <PlayerPickField label="Player going off" players={pool} value={ev.sub_out_player_id} onChange={(id) => setEv({ ...ev, sub_out_player_id: id })} />
        )}
        {ev.type === "var" && (
          <div>
            <div className="mb-1.5 text-xs font-semibold text-muted-foreground">VAR check for</div>
            <div className="grid grid-cols-3 gap-2">
              {["Goal VAR", "Penalty VAR", "Red card VAR"].map((k) => {
                const on = ev.description === k;
                return (
                  <button key={k} type="button" onClick={() => setEv({ ...ev, description: k })}
                    className={`flex min-h-16 items-center justify-center rounded-xl p-3 text-center text-xs font-semibold ${on ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{k}</button>
                );
              })}
            </div>
          </div>
        )}
        <Field label="Description (optional)"><input className={inputCls} placeholder="Description" value={ev.description ?? ""} onChange={(e) => setEv({ ...ev, description: e.target.value })} /></Field>
        {saveError && <p role="status" className="text-xs font-semibold text-destructive">Select the scoring team before saving.</p>}
        <div className="flex justify-end gap-2">
          <button className={btnGhost} onClick={onCancel}>Cancel</button>
          <button className={btnPrimary} disabled={busy || saveError !== null} onClick={async () => { setBusy(true); try { await onSubmit(ev); } finally { setBusy(false); } }}><Check className="h-3.5 w-3.5" /> Save event</button>
        </div>
      </div>
    </Modal>
  );
}


export { btnDanger };
/** Players for both sides of a match; national teams use their call-ups (club players keep their club). */
async function loadMatchPlayers(teamIds: string[], teams: { id: string; is_national?: boolean | null }[]): Promise<Player[]> {
  const { data } = await supabase.from("players").select("*").in("team_id", teamIds);
  const clubPlayers = (data ?? []) as Player[];
  const nationalIds = teamIds.filter((id) => teams.find((t) => t.id === id)?.is_national);
  if (nationalIds.length === 0) return clubPlayers;
  const calls = await fetchCallUps(nationalIds);
  const { data: called } = calls.length
    ? await supabase.from("players").select("*").in("id", calls.map((c) => c.player_id))
    : { data: [] as Player[] };
  const nationals = calls.flatMap((call) => {
    const player = (called ?? []).find((p) => p.id === call.player_id) as Player | undefined;
    return player ? [{ ...applyCallUp(player, call), team_id: call.team_id }] : [];
  });
  return [...clubPlayers.filter((p) => !nationalIds.includes(p.team_id ?? "")), ...nationals] as Player[];
}

/** Sofascore-style period boxes: main periods, extra time, penalties, then the other statuses. Every change asks for confirmation. */
function PeriodBoxes({ match, seconds, patchMatch }: { match: Match; seconds: number; patchMatch: (p: Partial<Match>) => Promise<void> | void }) {
  const [pending, setPending] = useState<{ label: string; run: () => Promise<void> | void } | null>(null);
  const [busy, setBusy] = useState(false);
  const now = () => new Date().toISOString();
  const stop = { timer_running: false, timer_started_at: null } as Partial<Match>;
  const live = match.status === "live";
  const shootout = live && match.home_pen != null;
  const base = match.timer_elapsed_seconds ?? 0;
  const pb = periodBounds(match.half_minutes);
  const hm = pb.half / 60;
  const phase = shootout ? "pens"
    : live ? livePeriod(match, seconds)
    : match.status === "ht" ? (base >= pb.full ? "etht" : "ht") : match.status;
  const clock = formatLiveClock(match, seconds);
  const startAt = (from: number, period: string, extra: Partial<Match> = {}) => patchMatch({ status: "live", period, timer_running: true, timer_started_at: now(), timer_elapsed_seconds: from, home_pen: null, away_pen: null, ...extra });
  const keep = (lo: number, k: string) => (phase === k && seconds >= lo ? seconds : lo);
  type B = { key: string; label: string; sub?: string; active: boolean; run: () => Promise<void> | void };
  const main: B[] = [
    { key: "1h", label: "1st half", sub: phase === "1h" ? clock : "-", active: phase === "1h", run: () => startAt(keep(0, "1h"), "1h") },
    { key: "ht", label: "HT", active: phase === "ht", run: () => patchMatch({ status: "ht", ...stop, timer_elapsed_seconds: pb.half, live_minute: hm }) },
    { key: "2h", label: "2nd half", sub: phase === "2h" ? clock : "-", active: phase === "2h", run: () => startAt(keep(pb.half, "2h"), "2h") },
    { key: "ft", label: "Confirm FT", active: match.status === "ft", run: () => patchMatch({ status: "ft", ...stop, timer_elapsed_seconds: pb.full, home_pen: null, away_pen: null }) },
  ];
  const et: B[] = [
    { key: "etwait", label: "Waiting for extra time", active: match.status === "etwait", run: () => patchMatch({ status: "etwait", ...stop, timer_elapsed_seconds: pb.full, live_minute: hm * 2, home_pen: null, away_pen: null }) },
    { key: "et1", label: "Extra time 1st half", sub: phase === "et1" ? clock : "-", active: phase === "et1", run: () => startAt(keep(pb.full, "et1"), "et1") },
    { key: "etht", label: "Extra time break", active: phase === "etht", run: () => patchMatch({ status: "ht", ...stop, timer_elapsed_seconds: pb.etBreak, live_minute: hm * 2 + 15 }) },
    { key: "et2", label: "Extra time 2nd half", sub: phase === "et2" ? clock : "-", active: phase === "et2", run: () => startAt(keep(pb.etBreak, "et2"), "et2") },
    { key: "aet", label: "Confirm FT after ET", active: match.status === "aet", run: () => patchMatch({ status: "aet", ...stop, timer_elapsed_seconds: pb.etEnd, home_pen: null, away_pen: null }) },
  ];
  const pens: B[] = [
    { key: "pens", label: "Penalties", sub: shootout ? `${match.home_pen}-${match.away_pen}` : "-", active: shootout,
      run: () => patchMatch({ status: "live", ...stop, timer_elapsed_seconds: Math.max(base, pb.full), home_pen: match.home_pen ?? 0, away_pen: match.away_pen ?? 0 }) },
    { key: "pen", label: "Confirm FT after penalties", active: match.status === "pen", run: () => patchMatch({ status: "pen", ...stop, home_pen: match.home_pen ?? 0, away_pen: match.away_pen ?? 0 }) },
  ];
  const resetToScheduled = async () => {
    await supabase.from("match_events").delete().eq("match_id", match.id).in("type", ["goal", "penalty_goal", "own_goal"]);
    await patchMatch({ status: "scheduled", ...stop, timer_elapsed_seconds: 0, live_minute: null, home_score: null, away_score: null, home_pen: null, away_pen: null });
  };
  const extras = ["scheduled", "postponed", "cancelled", "awarded", "interrupted"];
  const ask = (b: { label: string; run: () => Promise<void> | void }) => setPending(b);
  const box = (active: boolean) => `relative flex min-h-14 min-w-0 flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center text-[0.7rem] leading-tight transition ${active ? "border-primary bg-primary/10 text-primary" : "border-transparent bg-muted hover:bg-accent"}`;
  const row = (items: B[], cols: string) => (
    <div className={`grid ${cols} gap-2`}>
      {items.map((b) => (
        <button key={b.key} type="button" onClick={() => ask(b)} className={box(b.active)}>
          {b.active && <span className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive" />}
          <span className="break-words font-semibold">{b.label}</span>
          {b.sub !== undefined && <span className="mt-1 text-[0.65rem] tabular-nums opacity-70">{b.sub}</span>}
        </button>
      ))}
    </div>
  );
  const qc = useQueryClient();
  const [kickBusy, setKickBusy] = useState(false);
  // Awarding a match first asks whether the score stays or a final result is entered.
  const [awarding, setAwarding] = useState(false);
  const [awardHome, setAwardHome] = useState("");
  const [awardAway, setAwardAway] = useState("");
  // The shootout result can be typed directly, without logging each kick.
  const [penHome, setPenHome] = useState("");
  const [penAway, setPenAway] = useState("");
  const [savingResult, setSavingResult] = useState(false);
  const whole = (value: string) => { const n = Number(value); return value.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 99 ? n : null; };
  const saveAwarded = async (withScore: boolean) => {
    const home = whole(awardHome), away = whole(awardAway);
    if (withScore && (home == null || away == null)) { toast.error("Type both scores"); return; }
    setSavingResult(true);
    try {
      await patchMatch({ status: "awarded", ...stop, ...(withScore ? { home_score: home, away_score: away } : {}) });
      setAwarding(false);
      toast.success("Match awarded", { description: withScore ? `Final result ${home}–${away}` : "The score was kept as it is." });
    } catch { toast.error("Could not award the match"); } finally { setSavingResult(false); }
  };
  const savePenalties = async () => {
    const home = whole(penHome), away = whole(penAway);
    if (home == null || away == null) { toast.error("Type both penalty scores"); return; }
    if (home === away) { toast.error("A shootout cannot end level"); return; }
    setSavingResult(true);
    try {
      await patchMatch({ status: "pen", ...stop, home_pen: home, away_pen: away });
      toast.success("Penalty result saved", { description: `${home}–${away} on penalties` });
      setPenHome(""); setPenAway("");
    } catch { toast.error("Could not save the penalty result"); } finally { setSavingResult(false); }
  };
  /** Each kick is saved as a match event, so it is announced and can be edited later to add the taker. */
  const kick = async (teamId: string | null, scored: boolean) => {
    if (!teamId || kickBusy) return;
    setKickBusy(true);
    try {
      const { error } = await supabase.from("match_events").insert({ match_id: match.id, team_id: teamId, type: scored ? "shootout_goal" : "shootout_miss", minute: null } as never);
      if (error) { toast.error(error.message); return; }
      toast.success(scored ? "Penalty scored" : "Penalty missed", { description: "Tap it under Match events to add the taker." });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "events", match.id] }),
        qc.invalidateQueries({ queryKey: ["match-events", match.id] }),
        qc.invalidateQueries({ queryKey: ["match", match.id] }),
      ]);
      await patchMatch({ timer_running: false });
    } finally { setKickBusy(false); }
  };
  const kickRow = (label: string, teamId: string | null, score: number | null) => (
    <div className="grid grid-cols-[minmax(0,1fr)_1.5rem_auto_auto] items-center gap-2">
      <span className="truncate font-semibold">{label}</span>
      <span className="text-center text-lg font-bold tabular-nums">{score ?? 0}</span>
      <button type="button" disabled={kickBusy} className="h-10 rounded-xl bg-success/15 px-3 text-xs font-bold text-success disabled:opacity-50" onClick={() => void kick(teamId, true)}>Scored</button>
      <button type="button" disabled={kickBusy} className="h-10 rounded-xl bg-destructive/10 px-3 text-xs font-bold text-destructive disabled:opacity-50" onClick={() => void kick(teamId, false)}>Missed</button>
    </div>
  );
  return (
    <div className="space-y-3 text-start">
      <section className={sectionCard}>
        <SectionTitle icon={Flag} title="Edit period" hint="Each change asks you to confirm." />
        {row(main, "grid-cols-4")}
        <div className={`${eyebrow} mb-1.5 mt-3.5`}>Extra time</div>
        {row(et, "grid-cols-3")}
        <div className={`${eyebrow} mb-1.5 mt-3.5`}>Penalty shootout</div>
        {row(pens, "grid-cols-2")}
        {(shootout || match.status === "pen") && (
          <div className="mt-2 space-y-2 rounded-xl bg-muted/60 p-2.5 text-xs">
            {kickRow("Home", match.home_team_id, match.home_pen)}
            {kickRow("Away", match.away_team_id, match.away_pen)}
            <p className="text-[0.65rem] leading-snug text-muted-foreground">Every kick sends a notification and is listed under Match events, where you can add the taker or delete it.</p>
          </div>
        )}
        <div className="mt-2 rounded-xl border border-border bg-background p-2.5 text-xs">
          <div className="font-bold">Final penalty result</div>
          <p className="mt-0.5 text-[0.65rem] leading-snug text-muted-foreground">Only the shootout score — no kicks or takers needed. Saving ends the match after penalties.</p>
          <div className="mt-2 grid grid-cols-[3.75rem_auto_3.75rem_minmax(0,1fr)] items-center gap-2">
            <input type="number" inputMode="numeric" min={0} aria-label="Home penalties" placeholder={String(match.home_pen ?? "Home")} value={penHome} onChange={(e) => setPenHome(e.target.value)} className={`${numberBox} placeholder:text-xs placeholder:font-medium`} />
            <span className="font-bold">–</span>
            <input type="number" inputMode="numeric" min={0} aria-label="Away penalties" placeholder={String(match.away_pen ?? "Away")} value={penAway} onChange={(e) => setPenAway(e.target.value)} className={`${numberBox} placeholder:text-xs placeholder:font-medium`} />
            <Button size="sm" className="h-11 min-w-0 justify-self-end rounded-xl px-3" disabled={savingResult} onClick={() => void savePenalties()}><span className="truncate">Save penalty result</span></Button>
          </div>
        </div>
        <div className={`${eyebrow} mb-1.5 mt-3.5`}>Other status</div>
        <div className="flex flex-wrap gap-2">
          {extras.map((k) => (
            <button key={k} type="button"
              onClick={() => k === "awarded" ? (setAwardHome(match.home_score == null ? "" : String(match.home_score)), setAwardAway(match.away_score == null ? "" : String(match.away_score)), setAwarding(true)) : ask({ label: k === "scheduled" ? "Scheduled (clears the score and goals)" : STATUS_LABELS[k], run: k === "scheduled" ? resetToScheduled : () => patchMatch({ status: k, ...stop }) })}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${match.status === k ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-accent"}`}>
              {match.status === k && <span className="h-1.5 w-1.5 rounded-full bg-destructive" />}
              {STATUS_LABELS[k]}
            </button>
          ))}
        </div>
      </section>
      <section className={sectionCard}>
        <SectionTitle icon={Settings2} title="Match settings" />
        <div className="divide-y divide-border">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 pb-3">
            <span className="text-sm font-semibold">Hide notifications for this match</span>
            <SwitchButton on={!!match.alerts_muted} label="Hide notifications for this match" onClick={() => void patchMatch({ alerts_muted: !match.alerts_muted })} />
          </div>
          <label className="grid grid-cols-[minmax(0,1fr)_4rem_auto] items-center gap-2 pt-3 text-sm font-semibold">
            Half length
            <input type="number" min={1} max={60} defaultValue={match.half_minutes ?? 45} key={match.half_minutes}
              className={numberBox}
              onBlur={(e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 60 && v !== (match.half_minutes ?? 45)) void patchMatch({ half_minutes: v } as Partial<Match>); }} />
            <span className="text-xs font-normal text-muted-foreground">minutes</span>
          </label>
        </div>
      </section>
      <AlertDialog open={awarding} onOpenChange={open => { if (!open && !savingResult) setAwarding(false); }}>
        <AlertDialogContent overlayClassName="z-[169] bg-foreground/50 backdrop-blur-sm" className="z-[170] w-[calc(100%-2rem)] rounded-2xl">
          <AlertDialogHeader><AlertDialogTitle>Award this match?</AlertDialogTitle><AlertDialogDescription>Keep the score exactly as it is now, or type the final awarded result.</AlertDialogDescription></AlertDialogHeader>
          <div className="flex items-center justify-center gap-3">
            <label className="grid gap-1 text-center text-[0.65rem] font-semibold uppercase text-muted-foreground">Home
              <input type="number" inputMode="numeric" min={0} value={awardHome} onChange={(e) => setAwardHome(e.target.value)} className="h-12 w-20 rounded-xl border border-border bg-background text-center text-xl font-black text-foreground" /></label>
            <span className="mt-4 text-xl font-black">–</span>
            <label className="grid gap-1 text-center text-[0.65rem] font-semibold uppercase text-muted-foreground">Away
              <input type="number" inputMode="numeric" min={0} value={awardAway} onChange={(e) => setAwardAway(e.target.value)} className="h-12 w-20 rounded-xl border border-border bg-background text-center text-xl font-black text-foreground" /></label>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
            <Button disabled={savingResult} onClick={() => void saveAwarded(true)}>Save this awarded result</Button>
            <Button variant="outline" disabled={savingResult} onClick={() => void saveAwarded(false)}>Keep the score as it is</Button>
            <AlertDialogCancel disabled={savingResult} className="mt-0">Cancel</AlertDialogCancel>
          </div>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!pending} onOpenChange={open => { if (!open && !busy) setPending(null); }}>
        <AlertDialogContent overlayClassName="z-[169] bg-foreground/50 backdrop-blur-sm" className="z-[170] w-[calc(100%-2rem)] rounded-lg">
          <AlertDialogHeader><AlertDialogTitle>Change to {pending?.label}?</AlertDialogTitle><AlertDialogDescription>The match clock and status will update after confirmation.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><Button disabled={busy} onClick={async () => { if (!pending) return; setBusy(true); try { await pending.run(); setPending(null); } catch { toast.error("Could not change period"); } finally { setBusy(false); } }}>Confirm</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
