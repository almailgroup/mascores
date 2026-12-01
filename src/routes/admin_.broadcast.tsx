import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Keyboard,
  Loader2,
  Radio,
  RotateCcw,
  Sliders,
  Tv,
  Users,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AppShell } from "@/components/app-shell";
import { BroadcastStage } from "@/components/broadcast/BroadcastStage";
import { StudioMatchControls } from "@/components/broadcast/studio/StudioMatchControls";
import { StudioCameraVideoPanel } from "@/components/broadcast/studio/StudioCameraVideoPanel";
import { StudioLineupBuilder } from "@/components/broadcast/studio/StudioLineupBuilder";
import { StudioGraphicsPanel } from "@/components/broadcast/studio/StudioGraphicsPanel";
import {
  buildStudioOverlayUrl,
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

type DeskTab = "match" | "video" | "lineups" | "graphics";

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
  const [showObsHelp, setShowObsHelp] = useState(false);
  const [synced, setSynced] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const goalTimerRef = useRef<number | null>(null);
  const commentatorTimerRef = useRef<number | null>(null);
  const attachmentTimerRef = useRef<number | null>(null);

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
  }, []);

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
        activeLowerThird: null,
        activeGoalStinger: null,
        activeAttachmentId: null,
      },
    }));
    toast.success("Outro triggered on all overlay cards");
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
    { id: "match", label: "Score, Clock & Theme", icon: Sliders },
    { id: "video", label: "Cameras & Video", icon: Camera },
    { id: "lineups", label: "Lineups & Pitch", icon: Users },
    { id: "graphics", label: "Goals, Mic & Attach", icon: Flame },
  ];

  return (
    <AppShell>
      <div className="min-w-0 space-y-4 pb-10">
        {/* Studio Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to={backRoute}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-accent"
              aria-label="Back to Admin"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-black tracking-tight sm:text-2xl">Broadcast Studio</h1>
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[10px] font-bold">
                  <span className={`h-1.5 w-1.5 rounded-full ${synced ? "bg-primary" : "bg-muted-foreground"}`} />
                  {synced ? "OBS Sync Live" : "Connecting…"}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Standalone live broadcast desk — independent from match database.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowObsHelp((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground"
            >
              <Tv className="h-3.5 w-3.5" /> OBS Link
            </button>
            <button
              type="button"
              onClick={clearAllOverlays}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold hover:bg-accent"
            >
              <XCircle className="h-3.5 w-3.5" /> Clear Cards
            </button>
            <button
              type="button"
              onClick={() => {
                const fresh = createDefaultStudioState();
                setState(fresh);
                pushState(fresh);
                toast.success("Studio reset to default demo match");
              }}
              className="inline-flex h-9 items-center gap-1 rounded-full border border-border bg-card px-3 text-xs font-semibold hover:bg-accent"
              title="Reset demo deck"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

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

        {/* Live Studio Preview Monitor */}
        <div className="rounded-2xl border border-border bg-card p-3">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Live Program Monitor</span>
              <span className="hidden items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-[10px] text-muted-foreground sm:inline-flex">
                <Keyboard className="h-3 w-3" /> Keys 1–4, V, R switch cameras
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-[11px] font-semibold">
                {(["16x9", "9x16"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => update((c) => ({ ...c, format: fmt }))}
                    className={`rounded-full px-2.5 py-0.5 ${state.format === fmt ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {fmt === "16x9" ? "16:9 TV" : "9:16 Reels"}
                  </button>
                ))}
              </div>
              <div className="inline-flex rounded-full border border-border bg-background p-0.5 text-[11px] font-semibold">
                {(["en", "ar"] as const).map((lng) => (
                  <button
                    key={lng}
                    type="button"
                    onClick={() => update((c) => ({ ...c, lang: lng }))}
                    className={`rounded-full px-2.5 py-0.5 uppercase ${state.lang === lng ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {lng}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div
            className={`mx-auto overflow-hidden rounded-xl border border-border ${
              state.format === "9x16" ? "max-w-[340px]" : "w-full max-w-[920px]"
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
            />
          </div>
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
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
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
        </div>
      </div>
    </AppShell>
  );
}