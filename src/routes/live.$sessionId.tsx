import { useEffect, useId, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import { Eye, Loader2, Maximize2, Minimize2, Radio, Volume2, VolumeX } from "lucide-react";
import { AppShell, BackButton } from "@/components/app-shell";
import { BroadcastStage } from "@/components/broadcast/BroadcastStage";
import { supabase } from "@/integrations/supabase/client";
import { getBroadcastWatchToken } from "@/lib/broadcast-livekit.functions";
import { createDefaultStudioState, sanitizeStudioState, type BroadcastStudioState } from "@/lib/broadcast-studio";

export const Route = createFileRoute("/live/$sessionId")({
  head: () => ({
    meta: [
      { title: "Live Broadcast — MaScores" },
      { name: "description", content: "Watch live football match broadcasts with real-time MaScores scoreboards, lineups, and graphics." },
      { property: "og:title", content: "Live Broadcast — MaScores" },
      { property: "og:description", content: "Watch live football coverage straight in MaScores." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LiveWatchPage,
});

function LiveWatchPage() {
  const { sessionId } = Route.useParams();
  const fetchWatchToken = useServerFn(getBroadcastWatchToken);
  const subUid = useId().replace(/[^a-zA-Z0-9]/g, "");

  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<"live" | "ended" | "missing">("live");
  const [allowSponsor, setAllowSponsor] = useState(false);
  const [state, setState] = useState<BroadcastStudioState>(() => createDefaultStudioState(sessionId));
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(true);
  const [viewers, setViewers] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  // Load initial broadcast state & subscribe to real-time graphics updates
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("live_broadcasts")
        .select("status, allow_sponsor, state")
        .eq("session_id", sessionId)
        .maybeSingle();
      if (cancelled) return;
      if (!data) {
        setStatus("missing");
        setLoading(false);
        return;
      }
      setStatus(data.status === "live" ? "live" : "ended");
      setAllowSponsor(Boolean(data.allow_sponsor));
      if (data.state) setState(sanitizeStudioState(data.state));
      setLoading(false);
    })();

    const channel = supabase
      .channel(`live-watch-${sessionId}-${subUid}`)
      .on("broadcast", { event: "studio" }, ({ payload }) => {
        const msg = payload as { kind?: string; state?: BroadcastStudioState; status?: "live" | "ended" } | undefined;
        if (msg?.state) setState(sanitizeStudioState(msg.state));
        if (msg?.status) setStatus(msg.status);
      })
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "live_broadcasts", filter: `session_id=eq.${sessionId}` },
        (payload) => {
          const row = payload.new as { status?: string; state?: unknown } | undefined;
          if (row?.status) setStatus(row.status === "live" ? "live" : "ended");
          if (row?.state) setState(sanitizeStudioState(row.state));
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [sessionId, subUid]);

  // Connect to LiveKit Cloud video + audio stream when broadcast is live
  useEffect(() => {
    if (status !== "live") {
      setRemoteStream(null);
      return;
    }
    let active = true;
    const room = new Room({ adaptiveStream: true });
    const mediaStream = new MediaStream();

    const attachTrack = (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Video) {
        mediaStream.getVideoTracks().forEach((t) => mediaStream.removeTrack(t));
        mediaStream.addTrack(track.mediaStreamTrack);
        setRemoteStream(new MediaStream(mediaStream.getTracks()));
      } else if (track.kind === Track.Kind.Audio && audioElRef.current) {
        track.attach(audioElRef.current);
      }
    };

    room.on(RoomEvent.TrackSubscribed, (track) => attachTrack(track));
    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      if (track.kind === Track.Kind.Video) {
        mediaStream.getVideoTracks().forEach((t) => mediaStream.removeTrack(t));
        setRemoteStream(mediaStream.getTracks().length ? new MediaStream(mediaStream.getTracks()) : null);
      } else if (track.kind === Track.Kind.Audio && audioElRef.current) {
        track.detach(audioElRef.current);
      }
    });
    room.on(RoomEvent.ParticipantConnected, () => setViewers(Math.max(1, room.remoteParticipants.size)));
    room.on(RoomEvent.ParticipantDisconnected, () => setViewers(Math.max(1, room.remoteParticipants.size)));

    (async () => {
      try {
        const res = await fetchWatchToken({ data: { sessionId } });
        if (!active) return;
        if (!res.ok) {
          setStreamError(res.error);
          return;
        }
        await room.connect(res.url, res.token);
        if (!active) { await room.disconnect(); return; }
        setViewers(Math.max(1, room.remoteParticipants.size));
        for (const p of room.remoteParticipants.values()) {
          for (const pub of p.trackPublications.values()) {
            if (pub.track) attachTrack(pub.track as RemoteTrack);
          }
        }
      } catch {
        if (active) setStreamError("Connecting to live feed…");
      }
    })();

    return () => {
      active = false;
      void room.disconnect();
    };
  }, [sessionId, status, fetchWatchToken]);

  const toggleAudio = () => {
    setMuted((prev) => {
      const next = !prev;
      if (audioElRef.current) {
        audioElRef.current.muted = next;
        if (!next) void audioElRef.current.play().catch(() => undefined);
      }
      return next;
    });
  };

  const toggleFullscreen = async () => {
    const el = stageWrapRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen?.().catch(() => setFullscreen(true));
      setFullscreen(true);
    } else {
      await document.exitFullscreen?.().catch(() => setFullscreen(false));
      setFullscreen(false);
    }
  };

  if (loading) {
    return (
      <AppShell>
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </AppShell>
    );
  }

  if (status !== "live") {
    return (
      <AppShell>
        <BackButton />
        <div className="mx-auto max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Radio className="h-6 w-6" />
          </span>
          <h1 className="text-lg font-black">{status === "ended" ? "Broadcast has ended" : "Broadcast offline"}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {status === "ended"
              ? "Thank you for watching live on MaScores."
              : "This live stream is not currently on air."}
          </p>
          <Link to="/" className="mt-5 inline-flex h-10 items-center rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground">
            Back to MaScores
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <audio ref={audioElRef} autoPlay playsInline muted={muted} />
      <div className="mx-auto max-w-5xl space-y-3 pb-10">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <BackButton iconOnly />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-destructive px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-destructive-foreground">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-destructive-foreground" /> LIVE
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted-foreground">
                  <Eye className="h-3 w-3 text-primary" /> {viewers}
                </span>
              </div>
              <h1 className="mt-0.5 truncate text-base font-black sm:text-xl">
                {state.home.name} vs {state.away.name}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleAudio}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold ${
                muted ? "bg-primary text-primary-foreground" : "border border-border bg-card text-foreground"
              }`}
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {muted ? "Unmute" : "Sound On"}
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label="Toggle fullscreen"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground"
            >
              {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div
          ref={stageWrapRef}
          className={`relative mx-auto overflow-hidden rounded-2xl border border-border bg-card shadow-xl ${
            state.format === "9x16" ? "max-w-[420px]" : "w-full"
          }`}
        >
          <BroadcastStage
            state={state}
            allowSponsor={allowSponsor}
            liveStream={remoteStream}
            forceBackdrop={remoteStream ? "camera" : state.backdrop === "transparent" ? "dark" : state.backdrop}
            muteStream={muted}
          />
          {muted && remoteStream && (
            <button
              type="button"
              onClick={toggleAudio}
              className="absolute bottom-4 start-4 z-40 inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-extrabold text-primary-foreground shadow-lg"
            >
              <Volume2 className="h-4 w-4" /> Tap for Live Audio
            </button>
          )}
        </div>

        {streamError && !remoteStream && (
          <p className="text-center text-xs text-muted-foreground">{streamError}</p>
        )}
      </div>
    </AppShell>
  );
}