import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import {
  detectVideoKind,
  TEST_MATCH_VIDEO_URL,
  type BroadcastStudioState,
} from "@/lib/broadcast-studio";

export function BroadcastVideoLayer({
  state,
  showControls = false,
  forceBackdrop,
  liveStream = null,
  cameraZoom = 1,
  muteStream = true,
}: {
  state: BroadcastStudioState;
  showControls?: boolean;
  forceBackdrop?: BroadcastStudioState["backdrop"];
  liveStream?: MediaStream | null;
  cameraZoom?: number;
  muteStream?: boolean;
}) {
  const backdrop = forceBackdrop ?? state.backdrop;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [videoErr, setVideoErr] = useState<string | null>(null);

  const activeCamera = state.cameras.find((c) => c.id === state.activeCameraId) ?? state.cameras[0];
  const activeClip = state.videoFeed.clips.find((c) => c.id === state.videoFeed.activeClipId);

  const resolvedUrl =
    activeCamera?.videoUrl.trim() ||
    (state.videoFeed.mode === "custom" && state.videoFeed.customUrl.trim()
      ? state.videoFeed.customUrl.trim()
      : activeClip?.url || TEST_MATCH_VIDEO_URL);

  const source = detectVideoKind(resolvedUrl);

  useEffect(() => {
    const el = liveVideoRef.current;
    if (!el) return;
    el.srcObject = liveStream ?? null;
    if (liveStream) {
      void el.play().catch(() => undefined);
    }
  }, [liveStream]);

  useEffect(() => {
    setVideoErr(null);
    const el = videoRef.current;
    if (!el || !source || source.kind === "youtube") return;
    el.load();
    if (playing) {
      void el.play().catch(() => {
        // Autoplay may require mute; video stays muted by default.
      });
    }
  }, [source?.src, source?.kind]);

  if (backdrop === "transparent") {
    return null;
  }
  if (backdrop === "dark") {
    return (
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 22% 18%, oklch(0.24 0.08 258 / 65%), transparent 56%), linear-gradient(160deg, oklch(0.11 0.02 258), oklch(0.05 0.01 260))",
        }}
      />
    );
  }
  if (backdrop === "chroma") {
    return <div className="pointer-events-none absolute inset-0 [background:var(--bs-chroma)]" />;
  }
  if (backdrop === "camera" || liveStream) {
    return (
      <div className="absolute inset-0 overflow-hidden [background:var(--bs-surface-strong)]">
        {liveStream ? (
          <video
            ref={liveVideoRef}
            autoPlay
            playsInline
            muted={muteStream}
            className="h-full w-full object-cover transition-transform duration-300 ease-out"
            style={{ transform: cameraZoom > 1 ? `scale(${cameraZoom})` : undefined }}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
            <div className="rounded-2xl border [border-color:var(--bs-border)] [background:var(--bs-surface)] px-4 py-3 text-xs font-semibold [color:var(--bs-ink-muted)]">
              Tap “Start Camera” below to use your iPhone or device camera directly — no OBS needed.
            </div>
          </div>
        )}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, oklch(0 0 0 / 26%) 0%, transparent 24%, transparent 74%, oklch(0 0 0 / 32%) 100%)",
          }}
        />
      </div>
    );
  }

  const camTransform =
    !activeCamera?.videoUrl.trim() && activeCamera
      ? `scale(${activeCamera.zoom}) translate(${activeCamera.panX}%, ${activeCamera.panY}%)`
      : undefined;

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  };

  return (
    <div className="absolute inset-0 overflow-hidden [background:var(--bs-surface-strong)]">
      {source?.kind === "youtube" ? (
        <iframe
          src={source.src}
          title="Broadcast video feed"
          allow="autoplay; encrypted-media; picture-in-picture"
          className="h-full w-full border-0 transition-transform duration-500"
          style={{ transform: camTransform }}
        />
      ) : (
        <video
          ref={videoRef}
          src={source?.src ?? TEST_MATCH_VIDEO_URL}
          autoPlay
          loop
          muted={muted}
          playsInline
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onError={() => setVideoErr("Could not play this video stream in this browser.")}
          className="h-full w-full object-cover transition-transform duration-500 ease-out"
          style={{ transform: camTransform }}
        />
      )}

      {/* Subtle vignette so broadcast graphics always pop over bright grass */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, oklch(0 0 0 / 28%) 0%, transparent 24%, transparent 74%, oklch(0 0 0 / 34%) 100%)",
        }}
      />

      {videoErr && (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center">
          <div className="rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-4 py-2.5 text-xs [color:var(--bs-ink)]">
            {videoErr}
          </div>
        </div>
      )}

      {showControls && source?.kind !== "youtube" && (
        <div className="pointer-events-auto absolute inset-x-3 bottom-2 z-30 flex items-center gap-2 rounded-full border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-3 py-1.5 backdrop-blur-md">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? "Pause test video" : "Play test video"}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full [background:var(--bs-accent)] [color:var(--bs-ink)]"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? "Unmute video" : "Mute video"}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border [border-color:var(--bs-border)] [color:var(--bs-ink)]"
          >
            {muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(duration, 1)}
            step={0.1}
            value={Math.min(currentTime, Math.max(duration, 1))}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (videoRef.current) videoRef.current.currentTime = next;
              setCurrentTime(next);
            }}
            aria-label="Video timeline"
            className="h-1 flex-1 cursor-pointer accent-primary"
          />
          <span className="shrink-0 font-mono text-[10px] tabular-nums [color:var(--bs-ink-muted)]">
            {Math.floor(currentTime)}s / {Math.floor(duration)}s
          </span>
        </div>
      )}
    </div>
  );
}