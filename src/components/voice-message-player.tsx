import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const SPEEDS = [1, 1.5, 2] as const;
const BAR_COUNT = 26;
const PLAY_EVENT = "mas-voice-note-play";

function formatClock(seconds: number) {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** Deterministic bar heights per message id so every voice note keeps its own waveform shape. */
function waveformBars(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Array.from({ length: BAR_COUNT }, (_, idx) => {
    h ^= idx + 17;
    h = Math.imul(h, 16777619);
    const raw = ((h >>> 0) % 100) / 100;
    const envelope = Math.sin(((idx + 0.5) / BAR_COUNT) * Math.PI);
    return Math.round(22 + (raw * 0.65 + envelope * 0.35) * 78);
  });
}

/**
 * Custom in-app voice-message player — replaces the phone's default audio controls
 * with MaScores playback, interactive waveform scrubbing, and speed switching.
 */
export function VoiceMessagePlayer({
  id,
  src,
  durationHint,
  mine,
}: {
  id: string;
  src: string;
  durationHint?: number | null;
  mine: boolean;
}) {
  const { lang } = useI18n();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationHint && durationHint > 0 ? durationHint : 0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const bars = useMemo(() => waveformBars(id), [id]);
  const speed = SPEEDS[speedIndex] ?? 1;

  useEffect(() => {
    const onOtherPlay = (event: Event) => {
      const activeId = (event as CustomEvent<string>).detail;
      if (activeId !== id && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    };
    window.addEventListener(PLAY_EVENT, onOtherPlay);
    return () => window.removeEventListener(PLAY_EVENT, onOtherPlay);
  }, [id]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: id }));
    audio.playbackRate = speed;
    try {
      await audio.play();
    } catch {
      setPlaying(false);
    }
  };

  const seekToRatio = (ratio: number) => {
    const audio = audioRef.current;
    const total = (audio && Number.isFinite(audio.duration) && audio.duration > 0) ? audio.duration : duration;
    if (!audio || !total) return;
    const next = Math.max(0, Math.min(total, ratio * total));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const totalDuration = duration > 0 ? duration : (durationHint ?? 0);
  const progress = totalDuration > 0 ? Math.min(1, currentTime / totalDuration) : 0;

  return (
    <div
      dir="ltr"
      onClick={(event) => event.stopPropagation()}
      className="flex w-60 max-w-full items-center gap-2.5 py-0.5 select-none"
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        playsInline
        className="hidden"
        onLoadedMetadata={(event) => {
          const d = event.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setCurrentTime(0); }}
      />

      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={playing ? (lang === "ar" ? "إيقاف الرسالة الصوتية" : "Pause voice message") : (lang === "ar" ? "تشغيل الرسالة الصوتية" : "Play voice message")}
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full shadow-xs transition active:scale-95 ${
          mine
            ? "bg-primary-foreground text-primary"
            : "bg-primary text-primary-foreground"
        }`}
      >
        {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ms-0.5 h-4 w-4 fill-current" />}
      </button>

      <div className="min-w-0 flex-1">
        <div
          role="slider"
          tabIndex={0}
          aria-label={lang === "ar" ? "تقديم أو ترجيع الرسالة الصوتية" : "Seek voice message"}
          aria-valuemin={0}
          aria-valuemax={Math.round(totalDuration)}
          aria-valuenow={Math.round(currentTime)}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            if (rect.width > 0) seekToRatio((event.clientX - rect.left) / rect.width);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") seekToRatio(Math.min(1, progress + 0.1));
            if (event.key === "ArrowLeft") seekToRatio(Math.max(0, progress - 0.1));
          }}
          className="flex h-7 cursor-pointer items-center gap-[2.5px]"
        >
          {bars.map((height, idx) => {
            const filled = (idx + 0.5) / BAR_COUNT <= progress;
            return (
              <span
                key={idx}
                style={{ height: `${height}%` }}
                className={`w-[3px] flex-1 rounded-full transition-colors duration-150 ${
                  filled
                    ? (mine ? "bg-primary-foreground" : "bg-primary")
                    : (mine ? "bg-primary-foreground/35" : "bg-foreground/20")
                }`}
              />
            );
          })}
        </div>
        <div className="mt-1 flex items-center justify-between text-[10px] font-bold tabular-nums opacity-80">
          <span>{playing || currentTime > 0 ? formatClock(currentTime) : formatClock(totalDuration)}</span>
          <button
            type="button"
            onClick={() => setSpeedIndex((current) => (current + 1) % SPEEDS.length)}
            aria-label={lang === "ar" ? "سرعة التشغيل" : "Playback speed"}
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-black transition ${
              mine
                ? "bg-primary-foreground/20 text-primary-foreground hover:bg-primary-foreground/30"
                : "bg-muted text-foreground hover:bg-muted/80"
            }`}
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}