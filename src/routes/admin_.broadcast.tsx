import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  BarChart3,
  Camera,
  Check,
  Copy,
  Disc3,
  ExternalLink,
  Eye,
  Flame,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Share2,
  Sliders,
  SwitchCamera,
  Tv,
  Users,
  Video,
  VideoOff,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell, BackButton } from "@/components/app-shell";
import { BroadcastStage } from "@/components/broadcast/BroadcastStage";
import { useLiveBroadcast } from "@/components/broadcast/use-live-broadcast";
import { StudioMatchControls } from "@/components/broadcast/studio/StudioMatchControls";
import { StudioCameraVideoPanel } from "@/components/broadcast/studio/StudioCameraVideoPanel";
import { StudioLineupBuilder } from "@/components/broadcast/studio/StudioLineupBuilder";
import { StudioGraphicsPanel } from "@/components/broadcast/studio/StudioGraphicsPanel";
import { StudioProPanel } from "@/components/broadcast/studio/StudioProPanel";
import {
  buildLiveWatchUrl,
  buildStudioOverlayUrl,
  computeStudioClockSeconds,
  createDefaultStudioState,
  resolveCameraByHotkey,
  sanitizeStudioState,
  STUDIO_STORAGE_KEY,
  type BroadcastStudioState,
  type GoalStingerStyle,
  type StudioBroadcastMessage,
} from "@/lib/broadcast-studio";
import { createStudioAccess } from "@/lib/broadcast-studio.functions";
import { isOwnerEmail } from "@/lib/owner.functions";
import { triggerSelectionHaptic } from "@/lib/haptics";
import { toast } from "sonner";

export const Route = createFileRoute("/admin_/broadcast")({
  head: () => ({
    meta: [
      { title: "Broadcast Production Studio — MaScores" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Standalone live football broadcast studio and OBS overlay desk for MaScores." },
      { property: "og:title", content: "Broadcast Production Studio — MaScores" },
      { property: "og:description", content: "Standalone live football broadcast studio and OBS overlay desk for MaScores." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BroadcastStudioPage,
});

type DeskTab = "match" | "video" | "lineups" | "graphics" | "pro";

function BroadcastStudioPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const requestAccess = useServerFn(createStudioAccess);

  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [access, setAccess] = useState<{ token: string; channelKey: string; allowSponsor: boolean } | null>(null);
  const [state, setState] = useState<BroadcastStudioState>(() => createDefaultStudioState());
  const [hydrated, setHydrated] = useState(false);
  const [deskTab, setDeskTab] = useState<DeskTab>("match");
  const [copied, setCopied] = useState(false);
  const [copiedLive, setCopiedLive] = useState(false);
  const [showObsHelp, setShowObsHelp] = useState(false);
  const [directorFullscreen, setDirectorFullscreen] = useState(false);
  const [synced, setSynced] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const publicChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const persistTimerRef = useRef<number | null>(null);
  const goalTimerRef = useRef<number | null>(null);
  const commentatorTimerRef = useRef<number | null>(null);
  const attachmentTimerRef = useRef<number | null>(null);

  const live = useLiveBroadcast({
    sessionId: state.sessionId,
    userId: user?.id,
    allowSponsor: access?.allowSponsor ?? false,
    stateRef,
  });

  /* Load saved studio deck from localStorage after mount (SSR-safe) */
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STUDIO_STORAGE_KEY);
      if (saved) setState(sanitizeStudioState(JSON.parse(saved)));
    } catch {
      // Ignore corrupt storage and use default state.
    } finally {
      setHydrated(true);
    }
  }, []);

  /* Persist studio deck on changes */
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors.
    }
  }, [state, hydrated]);

  /* Verify admin role & fetch signed OBS access token */
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      void navigate({ to: "/auth" });
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await requestAccess({ data: { sessionId: stateRef.current.sessionId } });
        if (!cancelled) {
          setIsAdmin(true);
          setAccess({ token: res.token, channelKey: res.channelKey, allowSponsor: res.allowSponsor });
        }
      } catch {
        if (!cancelled) setIsAdmin(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, authLoading, navigate, requestAccess]);

  /* Broadcast live state to OBS Browser Source via Realtime */
  const pushState = useCallback((next: BroadcastStudioState) => {
    const msg: StudioBroadcastMessage = { kind: "state", state: next };
    void channelRef.current?.send({ type: "broadcast", event: "studio", payload: msg });
    void publicChannelRef.current?.send({ type: "broadcast", event: "studio", payload: { kind: "state", state: next } });
    if (live.isLive) {
      if (persistTimerRef.current) window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = window.setTimeout(() => {
        void live.persistBroadcastState(next, "live");
      }, 700);
    }
  }, [live.isLive, live.persistBroadcastState]);

  useEffect(() => {
    if (!access?.channelKey) return;
    const channel = supabase.channel(`studio-broadcast:${stateRef.current.sessionId}:${access.channelKey}`);
    channel.on("broadcast", { event: "studio" }, ({ payload }) => {
      const msg = payload as StudioBroadcastMessage | undefined;
      if (msg?.kind === "sync_request") {
        void channel.send({
          type: "broadcast",
          event: "studio",
          payload: { kind: "state", state: stateRef.current } satisfies StudioBroadcastMessage,
        });
      }
    });
    channel.subscribe((status) => {
      setSynced(status === "SUBSCRIBED");
      if (status === "SUBSCRIBED") {
        void channel.send({
          type: "broadcast",
          event: "studio",
          payload: { kind: "state", state: stateRef.current } satisfies StudioBroadcastMessage,
        });
      }
    });
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      setSynced(false);
      void supabase.removeChannel(channel);
    };
  }, [access?.channelKey]);

  /* Public live watch channel for direct in-app viewers (/live/$sessionId) */
  useEffect(() => {
    if (!live.isLive) {
      if (publicChannelRef.current) {
        void supabase.removeChannel(publicChannelRef.current);
        publicChannelRef.current = null;
      }
      return;
    }
    const pub = supabase.channel(`live-watch-${state.sessionId}-host`);
    pub.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        void pub.send({ type: "broadcast", event: "studio", payload: { kind: "state", state: stateRef.current, status: "live" } });
      }
    });
    publicChannelRef.current = pub;
    return () => {
      publicChannelRef.current = null;
      void supabase.removeChannel(pub);
    };
  }, [live.isLive, state.sessionId]);

  const update = useCallback(
    (fn: (cur: BroadcastStudioState) => BroadcastStudioState) => {
      setState((cur) => {
        const next = fn(cur);
        pushState(next);
        return next;
      });
    },
    [pushState],
  );

  const selectCamera = useCallback(
    (camId: string, withWipe = false) => {
      update((cur) => {
        const cam = cur.cameras.find((c) => c.id === camId);
        if (!cam) return cur;
        return {
          ...cur,
          activeCameraId: cam.id,
          graphics: {
            ...cur.graphics,
            showCameraBug: true,
            ...(withWipe
              ? {
                  wipeToken: cur.graphics.wipeToken + 1,
                  wipeLabel: cur.lang === "ar" ? cam.labelAr || cam.badge : cam.badge,
                  wipeTone: cam.tone,
                }
              : {}),
          },
        };
      });
    },
    [update],
  );

  /* Keyboard hotkeys: 1, 2, 3, 4, V (VAR), R (Replay) when not typing in a field */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const matched = resolveCameraByHotkey(stateRef.current.cameras, e.key);
      if (matched) {
        e.preventDefault();
        selectCamera(matched.id, matched.code === "rep" || matched.code === "var");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectCamera]);

  useEffect(() => {
    return () => {
      if (goalTimerRef.current) window.clearTimeout(goalTimerRef.current);
      if (commentatorTimerRef.current) window.clearTimeout(commentatorTimerRef.current);
      if (attachmentTimerRef.current) window.clearTimeout(attachmentTimerRef.current);
      if (persistTimerRef.current) window.clearTimeout(persistTimerRef.current);
    };
  }, []);

  const fireGoal = (payload: {
    style: GoalStingerStyle;
    side: "home" | "away";
    scorer: string;
    number: string;
    assist: string;
    minute: string;
    autoHideSec: number;
    addScore: boolean;
  }) => {
    if (goalTimerRef.current) window.clearTimeout(goalTimerRef.current);
    update((cur) => ({
      ...cur,
      [payload.side]: payload.addScore
        ? { ...cur[payload.side], score: cur[payload.side].score + 1 }
        : cur[payload.side],
      graphics: {
        ...cur.graphics,
        activeGoalStinger: {
          id: `goal-${Date.now()}`,
          style: payload.style,
          side: payload.side,
          scorer: payload.scorer,
          number: payload.number,
          assist: payload.assist,
          minute: payload.minute,
          autoHideSec: payload.autoHideSec,
        },
      },
    }));
    if (payload.autoHideSec > 0) {
      goalTimerRef.current = window.setTimeout(() => {
        update((cur) => ({ ...cur, graphics: { ...cur.graphics, activeGoalStinger: null } }));
      }, payload.autoHideSec * 1000);
    }
  };

  const toggleCommentator = (show: boolean) => {
    if (commentatorTimerRef.current) window.clearTimeout(commentatorTimerRef.current);
    update((cur) => ({ ...cur, graphics: { ...cur.graphics, showCommentator: show } }));
    if (show && stateRef.current.commentator.autoHideSec > 0) {
      commentatorTimerRef.current = window.setTimeout(() => {
        update((cur) => ({ ...cur, graphics: { ...cur.graphics, showCommentator: false } }));
      }, stateRef.current.commentator.autoHideSec * 1000);
    }
  };

  const triggerAttachment = (id: string | null) => {
    if (attachmentTimerRef.current) window.clearTimeout(attachmentTimerRef.current);
    update((cur) => ({ ...cur, graphics: { ...cur.graphics, activeAttachmentId: id } }));
    if (id) {
      const att = stateRef.current.attachments.find((a) => a.id === id);
      if (att && att.autoHideSec > 0) {
        attachmentTimerRef.current = window.setTimeout(() => {
          update((cur) => ({ ...cur, graphics: { ...cur.graphics, activeAttachmentId: null } }));
        }, att.autoHideSec * 1000);
      }
    }
  };

  const clearAllOverlays = () => {
    if (goalTimerRef.current) window.clearTimeout(goalTimerRef.current);
    if (commentatorTimerRef.current) window.clearTimeout(commentatorTimerRef.current);
    if (attachmentTimerRef.current) window.clearTimeout(attachmentTimerRef.current);
    update((cur) => ({
      ...cur,
      graphics: {
        ...cur.graphics,
        lineupMode: "none",
        showCommentator: false,
        showStats: false,
        showPenalties: false,
        showTicker: false,
        activeLowerThird: null,
        activeGoalStinger: null,
        activeAttachmentId: null,
      },
    }));
    toast.success("Outro triggered on all overlay cards");
  };

  const quickGoal = (side: "home" | "away") => {
    void triggerSelectionHaptic();
    const t = side === "home" ? stateRef.current.home : stateRef.current.away;
    const topForward = t.starters[9] ?? t.starters[t.starters.length - 1];
    const min = String(Math.max(1, Math.ceil(computeStudioClockSeconds(stateRef.current.clock, Date.now()) / 60)));
    fireGoal({
      style: "wipe-burst",
      side,
      scorer: stateRef.current.lang === "ar" ? (topForward?.nameAr || topForward?.name || "هدف") : (topForward?.name || "Goal"),
      number: topForward ? String(topForward.number) : "",
      assist: "",
      minute: min,
      autoHideSec: 6,
      addScore: true,
    });
  };

  const toggleClockQuick = () => {
    void triggerSelectionHaptic();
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

  const liveWatchUrl = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://mascores.live";
    return buildLiveWatchUrl(origin, state.sessionId);
  }, [state.sessionId]);

  const shareLiveLink = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: `${state.home.name} vs ${state.away.name} — Live on MaScores`, url: liveWatchUrl });
        return;
      }
      await navigator.clipboard.writeText(liveWatchUrl);
      setCopiedLive(true);
      toast.success("Live watch link copied — share anywhere!");
      window.setTimeout(() => setCopiedLive(false), 2000);
    } catch {
      // Cancelled share sheet.
    }
  };

  const obsUrl = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://mascores.live";
    return buildStudioOverlayUrl(origin, state.sessionId, access?.token ?? null, state.format, state.lang, "transparent");
  }, [state.sessionId, access?.token, state.format, state.lang]);

  const copyObsUrl = async () => {
    try {
      await navigator.clipboard.writeText(obsUrl);
      setCopied(true);
      toast.success("OBS Browser Source link copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy link");
    }
  };

  if (authLoading || isAdmin === null) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <AppShell>
        <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 text-center">
          <h1 className="text-lg font-bold">Admin access required</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            The Broadcast Production Studio is available to authorized MaScores admins only.
          </p>
          <Link to="/admin" className="mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">
            Go to Admin
          </Link>
        </div>
      </AppShell>
    );
  }

  const backRoute = isOwnerEmail(user?.email) ? "/secretadminsafha" : "/admin";
  const tabs: { id: DeskTab; label: string; icon: typeof Sliders }[] = [
    { id: "match", label: "Score & Clock", icon: Sliders },
    { id: "video", label: "Cameras & Video", icon: Camera },
    { id: "lineups", label: "Lineups", icon: Users },
    { id: "graphics", label: "Goals & Mic", icon: Flame },
    { id: "pro", label: "Stats, Pens & Import", icon: BarChart3 },
  ];

  const handleCameraToggle = async () => {
    if (live.cameraActive) {
      if (live.isLive) {
        toast.error("End your live broadcast before turning off the camera.");
        return;
      }
      live.stopCameraPreview();
      update((c) => ({ ...c, backdrop: "video" }));
    } else {
      const stream = await live.startCameraPreview();
      if (stream) update((c) => ({ ...c, backdrop: "camera" }));
    }
  };

  const handleGoLive = async () => {
    if (live.isLive) {
      await live.stopLive();
      return;
    }
    update((c) => ({ ...c, backdrop: "camera" }));
    await live.goLive();
  };

  return (
    <AppShell>
      {/* Fullscreen iPhone Director Mode */}
      {directorFullscreen && (
        <div data-no-gesture className="fixed inset-0 z-[160] flex flex-col bg-foreground text-background">
          <div className="relative min-h-0 flex-1">
            <BroadcastStage
              state={state}
              allowSponsor={access?.allowSponsor ?? false}
              liveStream={live.cameraStream}
              cameraZoom={live.zoom}
              className="!aspect-auto h-full w-full"
            />
            <div
              className="absolute inset-x-3 top-3 z-50 flex items-center justify-between gap-2"
              style={{ paddingTop: "var(--sa-top)" }}
            >
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleGoLive()}
                  disabled={live.connecting}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-black shadow-lg ${
                    live.isLive ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"
                  }`}
                >
                  {live.connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}
                  {live.isLive ? `LIVE · ${live.viewerCount}` : "GO LIVE"}
                </button>
                <button
                  type="button"
                  onClick={() => void live.flipCamera()}
                  aria-label="Flip camera"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-card/85 text-foreground backdrop-blur-md"
                >
                  <SwitchCamera className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={live.toggleMic}
                  aria-label="Toggle microphone"
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md ${
                    live.micOn ? "bg-card/85 text-foreground" : "bg-destructive text-destructive-foreground"
                  }`}
                >
                  {live.micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDirectorFullscreen(false)}
                aria-label="Exit fullscreen director"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-card/85 text-foreground backdrop-blur-md"
              >
                <Minimize2 className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div
            className="flex shrink-0 items-center gap-2 overflow-x-auto border-t border-border/30 bg-card/95 px-3 pt-2.5 text-foreground backdrop-blur-md"
            style={{ paddingBottom: "calc(0.75rem + var(--sa-bottom))" }}
          >
            <button type="button" onClick={() => quickGoal("home")} className="h-11 shrink-0 rounded-full bg-primary px-4 text-xs font-black text-primary-foreground">
              +1 {state.home.code}
            </button>
            <button type="button" onClick={() => quickGoal("away")} className="h-11 shrink-0 rounded-full bg-primary px-4 text-xs font-black text-primary-foreground">
              +1 {state.away.code}
            </button>
            <button type="button" onClick={toggleClockQuick} className="inline-flex h-11 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-3.5 text-xs font-bold">
              {state.clock.running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {state.clock.running ? "Pause" : "Clock"}
            </button>
            {[1, 1.5, 2, 3].map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => live.setZoom(z)}
                className={`h-11 shrink-0 rounded-full px-3 font-mono text-xs font-bold ${live.zoom === z ? "bg-primary text-primary-foreground" : "border border-border bg-background"}`}
              >
                {z}x
              </button>
            ))}
            <button type="button" onClick={clearAllOverlays} className="h-11 shrink-0 rounded-full border border-border bg-background px-3.5 text-xs font-bold">
              Clear
            </button>
          </div>
        </div>
      )}

      <div className="min-w-0 space-y-3 pb-16 sm:space-y-4">
        {/* Studio Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <BackButton iconOnly fallbackTo={backRoute} className="h-9 w-9 shrink-0 rounded-full border border-border bg-card hover:bg-accent" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="truncate text-lg font-black tracking-tight sm:text-2xl">Broadcast Studio</h1>
                {live.isLive ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-destructive px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-destructive-foreground">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive-foreground" /> ON AIR · {live.viewerCount}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                    <span className={`h-1.5 w-1.5 rounded-full ${synced ? "bg-primary" : "bg-muted-foreground"}`} />
                    {synced ? "Ready" : "Syncing…"}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground sm:text-xs">
                Broadcast straight from your iPhone or browser — no OBS needed.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleGoLive()}
              disabled={live.connecting}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-extrabold shadow-sm transition active:scale-[0.98] ${
                live.isLive
                  ? "bg-destructive text-destructive-foreground"
                  : "bg-primary text-primary-foreground"
              }`}
            >
              {live.connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}
              {live.isLive ? "End Live" : "Go Live in App"}
            </button>
            <button
              type="button"
              onClick={() => setShowObsHelp((v) => !v)}
              className="inline-flex h-10 items-center gap-1 rounded-full border border-border bg-card px-3 text-xs font-semibold hover:bg-accent"
              title="Optional OBS Browser Source link"
            >
              <Tv className="h-3.5 w-3.5" /> OBS
            </button>
            <button
              type="button"
              onClick={() => {
                const fresh = createDefaultStudioState();
                setState(fresh);
                pushState(fresh);
                toast.success("Studio reset to default demo match");
              }}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-xs font-semibold hover:bg-accent"
              title="Reset demo deck"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Direct In-App Live Link Banner when ON AIR */}
        {live.isLive && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/40 bg-primary/10 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
                <Eye className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-foreground">Live right now · {live.viewerCount} watching</div>
                <div className="truncate font-mono text-[11px] text-muted-foreground">{liveWatchUrl}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void shareLiveLink()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-primary-foreground"
              >
                {copiedLive ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
                {copiedLive ? "Copied" : "Share Live"}
              </button>
              <Link
                to="/live/$sessionId"
                params={{ sessionId: state.sessionId }}
                target="_blank"
                className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-card px-3 text-xs font-bold"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Watch
              </Link>
            </div>
          </div>
        )}

        {/* OBS Browser Source Link Drawer */}
        {showObsHelp && (
          <div className="space-y-2.5 rounded-2xl border border-primary/35 bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Radio className="h-4 w-4 text-primary" /> Transparent OBS / Prism Live Browser Source
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">
                Recommended: {state.format === "9x16" ? "1080 × 1920 (Instagram / TikTok)" : "1920 × 1080 (YouTube / TV)"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                readOnly
                value={obsUrl}
                className="min-w-[200px] flex-1 rounded-lg border border-border bg-background px-3 py-2 font-mono text-[11px] text-foreground"
              />
              <button
                type="button"
                onClick={() => void copyObsUrl()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy OBS Link"}
              </button>
              <a
                href={obsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-background px-3 text-xs font-semibold hover:bg-accent"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Clean Output
              </a>
            </div>
            <p className="text-xs text-muted-foreground">
              In OBS Studio: Add Source → Browser → paste this link → set Width & Height to{" "}
              {state.format === "9x16" ? "1080 × 1920" : "1920 × 1080"}. The output is 100% transparent and updates live whenever you press any button here.
            </p>
          </div>
        )}

        {/* Sticky iPhone-Friendly Live Program Monitor */}
        <div className="sticky top-[calc(0.25rem+var(--sa-top))] z-30 rounded-2xl border border-border bg-card/95 p-2.5 shadow-md backdrop-blur-md sm:static sm:p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-[11px] font-semibold">
                {(["16x9", "9x16"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => update((c) => ({ ...c, format: fmt }))}
                    className={`rounded-full px-2.5 py-1 ${state.format === fmt ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {fmt === "16x9" ? "16:9" : "9:16"}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-[11px] font-semibold">
                {(["en", "ar"] as const).map((lng) => (
                  <button
                    key={lng}
                    type="button"
                    onClick={() => update((c) => ({ ...c, lang: lng }))}
                    className={`rounded-full px-2.5 py-1 uppercase ${state.lang === lng ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {lng}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleCameraToggle()}
                className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold ${
                  live.cameraActive ? "bg-primary text-primary-foreground" : "border border-border bg-background"
                }`}
              >
                {live.cameraActive ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
                {live.cameraActive ? "Cam On" : "Start Cam"}
              </button>
              {live.cameraActive && (
                <button
                  type="button"
                  onClick={() => void live.flipCamera()}
                  aria-label="Flip rear/front camera"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background"
                >
                  <SwitchCamera className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={live.toggleMic}
                aria-label="Toggle microphone"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-full border ${
                  live.micOn ? "border-border bg-background" : "border-destructive bg-destructive text-destructive-foreground"
                }`}
              >
                {live.micOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => void live.startScreenShare()}
                aria-label="Share screen"
                className="hidden h-8 w-8 items-center justify-center rounded-full border border-border bg-background sm:inline-flex"
                title="Share Screen (Desktop)"
              >
                <MonitorUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDirectorFullscreen(true)}
                aria-label="Fullscreen director mode"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background"
                title="Fullscreen iPhone Director"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div
            className={`mx-auto overflow-hidden rounded-xl border border-border ${
              state.format === "9x16" ? "max-h-[42dvh] max-w-[240px] sm:max-h-none sm:max-w-[340px]" : "w-full max-w-[920px]"
            }`}
            style={
              state.backdrop === "transparent"
                ? {
                    backgroundImage:
                      "linear-gradient(45deg, oklch(0.24 0.01 260) 25%, transparent 25%), linear-gradient(-45deg, oklch(0.24 0.01 260) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, oklch(0.24 0.01 260) 75%), linear-gradient(-45deg, transparent 75%, oklch(0.24 0.01 260) 75%)",
                    backgroundSize: "16px 16px",
                    backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
                  }
                : undefined
            }
          >
            <BroadcastStage
              state={state}
              allowSponsor={access?.allowSponsor ?? false}
              showVideoControls={state.backdrop === "video"}
              liveStream={state.backdrop === "camera" ? live.cameraStream : null}
              cameraZoom={live.zoom}
            />
          </div>

          {/* One-Tap Quick Director Bar (built for 1-handed iPhone directing) */}
          <div data-no-gesture className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => quickGoal("home")}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-primary px-3 text-xs font-extrabold text-primary-foreground active:scale-95"
            >
              +1 {state.home.code}
            </button>
            <button
              type="button"
              onClick={() => quickGoal("away")}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-primary px-3 text-xs font-extrabold text-primary-foreground active:scale-95"
            >
              +1 {state.away.code}
            </button>
            <button
              type="button"
              onClick={toggleClockQuick}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-bold active:scale-95"
            >
              {state.clock.running ? <Pause className="h-3.5 w-3.5 text-primary" /> : <Play className="h-3.5 w-3.5 text-primary" />}
              {state.clock.running ? "Pause" : "Clock"}
            </button>
            <button
              type="button"
              onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, showStats: !c.graphics.showStats } }))}
              className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold ${
                state.graphics.showStats ? "bg-primary text-primary-foreground" : "border border-border bg-background"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" /> Stats
            </button>
            <button
              type="button"
              onClick={live.toggleRecording}
              className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold ${
                live.recording ? "bg-destructive text-destructive-foreground" : "border border-border bg-background"
              }`}
            >
              <Disc3 className={`h-3.5 w-3.5 ${live.recording ? "animate-spin" : ""}`} /> {live.recording ? "Stop Rec" : "Rec"}
            </button>
            {live.cameraActive && (
              <div className="inline-flex shrink-0 items-center rounded-full border border-border bg-background p-0.5">
                {[1, 1.5, 2, 3].map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => live.setZoom(z)}
                    className={`rounded-full px-2 py-1 font-mono text-[11px] font-bold ${live.zoom === z ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {z}x
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={clearAllOverlays}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-bold hover:bg-accent"
            >
              <XCircle className="h-3.5 w-3.5" /> Clear
            </button>
          </div>
          {live.error && <p className="mt-2 text-xs font-semibold text-destructive">{live.error}</p>}
        </div>

        {/* Production Desk Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = deskTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setDeskTab(t.id)}
                className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold transition ${
                  active ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground hover:bg-accent"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {/* Active Desk Panel */}
        <div>
          {deskTab === "match" && (
            <StudioMatchControls state={state} update={update} allowSponsor={access?.allowSponsor ?? false} />
          )}
          {deskTab === "video" && (
            <StudioCameraVideoPanel state={state} update={update} onSelectCamera={selectCamera} />
          )}
          {deskTab === "lineups" && <StudioLineupBuilder state={state} update={update} />}
          {deskTab === "graphics" && (
            <StudioGraphicsPanel
              state={state}
              update={update}
              onFireGoal={fireGoal}
              onToggleCommentator={toggleCommentator}
              onTriggerAttachment={triggerAttachment}
            />
          )}
          {deskTab === "pro" && <StudioProPanel state={state} update={update} />}
        </div>
      </div>
    </AppShell>
  );
}