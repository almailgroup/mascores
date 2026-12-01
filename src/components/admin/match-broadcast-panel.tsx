import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Check, ExternalLink, Loader2, Monitor, Smartphone, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { supabase, type Match, type MatchEvent, type Team } from "@/lib/db";
import { useRealtime } from "@/lib/realtime";
import {
  buildBroadcastOverlayUrl,
  DEFAULT_BROADCAST_CONFIG,
  type BroadcastConfig,
  type BroadcastControlMessage,
  type BroadcastEventPopup,
} from "@/lib/broadcast-overlay";
import { createBroadcastOverlayAccess } from "@/lib/broadcast-overlay.functions";
import { BroadcastOverlayCanvas, type OverlayMatchData } from "@/components/broadcast-overlay-canvas";
import type { OverlayLineupRow, OverlayStatRow } from "@/components/broadcast-overlay-cards";
import { Modal } from "./ui";

export function MatchBroadcastModal({ match, teams, onClose }: { match: Match; teams: Team[]; onClose: () => void }) {
  const createAccess = useServerFn(createBroadcastOverlayAccess);
  const [config, setConfig] = useState<BroadcastConfig>(DEFAULT_BROADCAST_CONFIG);
  const [copied, setCopied] = useState(false);
  const [popup, setPopup] = useState<BroadcastEventPopup | null>(null);
  const popupTimerRef = useRef<number | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useRealtime(["matches", "match_events", "match_lineups", "match_stats"]);

  const accessQ = useQuery({
    queryKey: ["admin", "broadcast-access", match.id],
    queryFn: () => createAccess({ data: { matchId: match.id } }),
    staleTime: 1000 * 60 * 30,
  });

  const matchQ = useQuery({
    queryKey: ["admin", "overlay-preview-match", match.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("matches")
        .select("*, home:home_team_id(id,name,name_ar,short_name,logo_url), away:away_team_id(id,name,name_ar,short_name,logo_url), competition:competition_id(id,name,name_ar,logo_url)")
        .eq("id", match.id)
        .maybeSingle();
      return data as unknown as OverlayMatchData | null;
    },
  });

  const eventsQ = useQuery({
    queryKey: ["admin", "overlay-preview-events", match.id],
    queryFn: async () => {
      const { data } = await supabase.from("match_events").select("id,team_id,type").eq("match_id", match.id);
      return (data ?? []) as Pick<MatchEvent, "id" | "team_id" | "type">[];
    },
  });

  const lineupsQ = useQuery({
    queryKey: ["admin", "overlay-preview-lineups", match.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("match_lineups")
        .select("*, player:player_id(id,name,name_ar,short_name,short_name_ar,shirt_number,position,photo_url,is_temporary)")
        .eq("match_id", match.id);
      return (data ?? []) as unknown as OverlayLineupRow[];
    },
  });

  const statsQ = useQuery({
    queryKey: ["admin", "overlay-preview-stats", match.id],
    queryFn: async () => {
      const { data } = await supabase.from("match_stats").select("id,label,home_value,away_value").eq("match_id", match.id).order("sort_order");
      return (data ?? []) as OverlayStatRow[];
    },
  });

  const coachesQ = useQuery({
    enabled: !!match.home_coach_id || !!match.away_coach_id,
    queryKey: ["admin", "overlay-preview-coaches", match.home_coach_id, match.away_coach_id],
    queryFn: async () => {
      const ids = [match.home_coach_id, match.away_coach_id].filter((v): v is string => Boolean(v));
      const { data } = await supabase.from("coaches").select("id,name").in("id", ids);
      const map = new Map((data ?? []).map((c) => [c.id, c.name]));
      return {
        home: match.home_coach_id ? map.get(match.home_coach_id) ?? null : null,
        away: match.away_coach_id ? map.get(match.away_coach_id) ?? null : null,
      };
    },
  });

  useEffect(() => {
    const channelKey = accessQ.data?.channelKey;
    if (!channelKey) return;
    const channel = supabase.channel(`broadcast-ctrl:${match.id}:${channelKey}`);
    channel.subscribe();
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [accessQ.data?.channelKey, match.id]);

  useEffect(() => () => { if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current); }, []);

  const pushControl = (payload: BroadcastControlMessage) => {
    void channelRef.current?.send({ type: "broadcast", event: "control", payload });
  };

  const updateConfig = (patch: Partial<BroadcastConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      pushControl({ kind: "config", config: next });
      return next;
    });
  };

  const homeTeam = matchQ.data?.home ?? teams.find((t) => t.id === match.home_team_id) ?? null;
  const awayTeam = matchQ.data?.away ?? teams.find((t) => t.id === match.away_team_id) ?? null;
  const allowSponsor = Boolean(accessQ.data?.allowSponsor);

  const overlayUrl = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://mascores.live";
    return buildBroadcastOverlayUrl(origin, match.id, config, accessQ.data?.token);
  }, [match.id, config, accessQ.data?.token]);

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(overlayUrl);
      setCopied(true);
      toast.success("OBS overlay link copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy link");
    }
  };

  const fireTestPopup = (type: "goal" | "red" | "penalty_awarded" | "var" | "substitution") => {
    const firstStarter = (lineupsQ.data ?? []).find((l) => l.team_id === homeTeam?.id && l.player)?.player;
    const samplePopup: BroadcastEventPopup = {
      id: `test-${Date.now()}`,
      type,
      minute: match.live_minute ?? 67,
      extra: null,
      teamName: (config.lang === "ar" && homeTeam?.name_ar ? homeTeam.name_ar : homeTeam?.name) ?? "Home",
      teamLogo: homeTeam?.logo_url ?? null,
      playerName: firstStarter ? (config.lang === "ar" && firstStarter.name_ar ? firstStarter.name_ar : firstStarter.name) : (config.lang === "ar" ? "لاعب تجريبي" : "Test Player"),
      playerPhoto: firstStarter?.photo_url ?? null,
      secondaryName: type === "goal" ? (config.lang === "ar" ? "تمريرة حاسمة" : "Assist: Sample Player") : null,
      isTest: true,
    };
    setPopup(samplePopup);
    pushControl({ kind: "popup", popup: samplePopup });
    if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current);
    popupTimerRef.current = window.setTimeout(() => setPopup(null), 8500);
  };

  const clearPopup = () => {
    setPopup(null);
    pushControl({ kind: "clear_popup" });
  };

  const previewMatch: OverlayMatchData = matchQ.data ?? {
    ...match,
    home: homeTeam ? { id: homeTeam.id, name: homeTeam.name, name_ar: homeTeam.name_ar, short_name: homeTeam.short_name, logo_url: homeTeam.logo_url } : null,
    away: awayTeam ? { id: awayTeam.id, name: awayTeam.name, name_ar: awayTeam.name_ar, short_name: awayTeam.short_name, logo_url: awayTeam.logo_url } : null,
    competition: null,
  };

  const pill = (active: boolean) =>
    `inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-accent"}`;

  return (
    <Modal open onClose={onClose} title="Broadcast scoreboard (Admin test)" wide fullPage>
      <div className="space-y-5">
        {/* Live preview stage */}
        <div className="rounded-xl border border-border bg-muted/30 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">Live preview ({config.format === "16x9" ? "16:9 YouTube" : "9:16 Instagram"})</span>
            <span>Changes sync live to open OBS overlays</span>
          </div>
          <div className="flex justify-center overflow-hidden rounded-lg border border-border bg-background p-2">
            <div
              className={config.format === "16x9" ? "aspect-video w-full overflow-hidden rounded-md" : "w-80 max-w-full overflow-hidden rounded-md"}
              style={config.format === "9x16" ? { aspectRatio: "9 / 16" } : undefined}
            >
              <BroadcastOverlayCanvas
                match={previewMatch}
                events={eventsQ.data ?? []}
                lineups={lineupsQ.data ?? []}
                stats={statsQ.data ?? []}
                homeCoach={coachesQ.data?.home ?? null}
                awayCoach={coachesQ.data?.away ?? null}
                config={config}
                allowSponsor={allowSponsor}
                popup={popup}
                previewMode
              />
            </div>
          </div>
        </div>

        {/* Controls grid */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-border bg-background p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Layout & branding</div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => updateConfig({ format: "16x9" })} className={pill(config.format === "16x9")}>
                <Monitor className="h-3.5 w-3.5" /> 16:9 YouTube
              </button>
              <button type="button" onClick={() => updateConfig({ format: "9x16" })} className={pill(config.format === "9x16")}>
                <Smartphone className="h-3.5 w-3.5" /> 9:16 Instagram
              </button>
              <button type="button" onClick={() => updateConfig({ lang: config.lang === "en" ? "ar" : "en" })} className={pill(config.lang === "ar")}>
                {config.lang === "en" ? "English" : "العربية"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => updateConfig({ showScorebug: !config.showScorebug })} className={pill(config.showScorebug)}>
                Scorebug
              </button>
              <button type="button" onClick={() => updateConfig({ showWatermark: !config.showWatermark })} className={pill(config.showWatermark)}>
                MaScores badge
              </button>
              {allowSponsor && (
                <button type="button" onClick={() => updateConfig({ showSponsor: !config.showSponsor })} className={pill(config.showSponsor)}>
                  Kuwait Airways badge
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-background p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">On-screen graphics</div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => updateConfig({ card: "none" })} className={pill(config.card === "none")}>None</button>
              <button type="button" onClick={() => updateConfig({ card: "lineups" })} className={pill(config.card === "lineups")}>Starting XI</button>
              <button type="button" onClick={() => updateConfig({ card: "stats" })} className={pill(config.card === "stats")}>Match stats</button>
            </div>
            {config.card === "lineups" && (
              <div className="flex flex-wrap gap-2">
                {(["both", "home", "away"] as const).map((side) => (
                  <button key={side} type="button" onClick={() => updateConfig({ lineupSide: side })} className={pill(config.lineupSide === side)}>
                    {side === "both" ? "Both teams" : side === "home" ? homeTeam?.name ?? "Home" : awayTeam?.name ?? "Away"}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Test event popups */}
        <div className="space-y-2.5 rounded-xl border border-border bg-background p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Test event popups (preview only — does not save to match)
            </span>
            {popup && (
              <button type="button" onClick={clearPopup} className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" /> Clear
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => fireTestPopup("goal")} className={pill(false)}>Goal</button>
            <button type="button" onClick={() => fireTestPopup("red")} className={pill(false)}>Red card</button>
            <button type="button" onClick={() => fireTestPopup("penalty_awarded")} className={pill(false)}>Penalty</button>
            <button type="button" onClick={() => fireTestPopup("var")} className={pill(false)}>VAR review</button>
            <button type="button" onClick={() => fireTestPopup("substitution")} className={pill(false)}>Substitution</button>
          </div>
        </div>

        {/* OBS Browser Source Link */}
        <div className="space-y-2.5 rounded-xl border border-border bg-background p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Private OBS Browser Source URL (24h admin link)</div>
            <span className="text-xs text-muted-foreground">
              OBS size: {config.format === "16x9" ? "1920 × 1080" : "1080 × 1920"} · Transparent background
            </span>
          </div>
          {accessQ.isLoading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Generating private link…</div>
          ) : accessQ.isError ? (
            <div className="text-xs text-destructive">Could not generate private overlay link. Sign in with an admin account and reopen.</div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <input readOnly value={overlayUrl} className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-muted/40 px-3 font-mono text-xs" />
              <button type="button" onClick={copyUrl} className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground">
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy OBS link"}
              </button>
              <a href={overlayUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border px-4 text-xs font-semibold hover:bg-accent">
                <ExternalLink className="h-3.5 w-3.5" /> Open
              </a>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}