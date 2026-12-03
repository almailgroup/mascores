import { useEffect, useMemo, useRef, useState } from "react";
import { Headphones, Loader2, Mic, MessagesSquare, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useI18n } from "@/lib/i18n";

type Moment = { t: number; ids: string[] };
type Person = { id: string; name: string; avatar: string | null };

function parseTimeline(raw: unknown): { moments: Moment[]; people: Map<string, Person> } {
  const value = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as { moments?: Moment[]; people?: Person[] };
  const moments = Array.isArray(value.moments) ? value.moments.filter((m) => typeof m?.t === "number" && Array.isArray(m.ids)) : [];
  return { moments, people: new Map((value.people ?? []).map((p) => [p.id, p])) };
}

/** Who was talking at a given second; short silences keep the last speaker visible. */
export function speakersAt(moments: Moment[], time: number, hold = 1.2) {
  let current: Moment | undefined;
  let lastWithSpeakers: Moment | undefined;
  for (const m of moments) {
    if (m.t > time) break;
    current = m;
    if (m.ids.length) lastWithSpeakers = m;
  }
  if (current?.ids.length) return current.ids;
  if (current && lastWithSpeakers && time - current.t < hold) return lastWithSpeakers.ids;
  return [];
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
type ChatLine = { t: number; name: string; avatar: string | null; body: string };
export const SPEEDS = [0.5, 1, 1.5, 2, 3] as const;

/** A private, app-owned replay studio with speaker stage, precise seeking, volume and synchronized chat. */
export function RecordingPlayer({ src, loading, failed, onRetry, duration, cover, timeline, chat }: {
  src?: string; loading?: boolean; failed?: boolean; onRetry: () => void; duration: number; cover: string | null; timeline?: unknown; chat?: unknown;
}) {
  const [speed, setSpeed] = useState<number>(1);
  const chatLines = useMemo(() => (Array.isArray(chat) ? (chat as ChatLine[]).filter((c) => typeof c?.t === "number" && typeof c?.body === "string") : []), [chat]);
  const { lang } = useI18n();
  const label = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(duration || 0);
  const [buffering, setBuffering] = useState(false);
  const [error, setError] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const { moments, people } = useMemo(() => parseTimeline(timeline), [timeline]);
  const ids = speakersAt(moments, time);
  const talking = ids.map((id) => people.get(id)).filter(Boolean) as Person[];

  useEffect(() => { setError(false); }, [src]);
  useEffect(() => { if (audioRef.current) audioRef.current.playbackRate = speed; }, [speed, src]);
  useEffect(() => { if (audioRef.current) { audioRef.current.volume = volume; audioRef.current.muted = muted; } }, [volume, muted, src]);
  const visibleChat = chatLines.filter((c) => c.t <= time).slice(-4);

  const toggle = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (!el.paused) { el.pause(); return; }
    try { setBuffering(true); await el.play(); } catch { setError(true); } finally { setBuffering(false); }
  };
  const seek = (to: number) => { const el = audioRef.current; if (!el) return; el.currentTime = Math.max(0, Math.min(length || el.duration || 0, to)); setTime(el.currentTime); };
  const unavailable = failed || error;

  return <section className="overflow-hidden rounded-3xl border border-border/80 bg-card shadow-sm">
    <div className="relative isolate overflow-hidden bg-[var(--sports-header-surface)] p-5 text-[var(--sports-header-foreground)]">
      {cover && <img src={cover} alt="" aria-hidden className="absolute inset-0 -z-20 h-full w-full scale-110 object-cover opacity-25 blur-2xl" />}
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-primary/25 via-transparent to-background/10" />
      <div className="flex items-center justify-between gap-3 text-[0.62rem] font-black uppercase tracking-[0.18em]"><span className="inline-flex items-center gap-1.5 rounded-full border border-current/15 bg-current/8 px-2.5 py-1"><Headphones className="h-3 w-3" />{label("Audio replay", "إعادة صوتية")}</span><span className="tabular-nums opacity-75">{fmt(length)}</span></div>
      <div className="mt-6 flex min-h-20 items-center gap-4">
        {talking.length && playing ? <>
          <div className="flex -space-x-3">{talking.slice(0, 3).map((person) => <span key={person.id} className="relative"><span className="pointer-events-none absolute -inset-1 animate-ping rounded-full border border-primary/70" />{person.avatar ? <img src={person.avatar} alt="" className="relative h-16 w-16 rounded-full border-2 border-primary object-cover shadow-lg" /> : <span className="relative grid h-16 w-16 place-items-center rounded-full border-2 border-primary bg-card text-lg font-black text-foreground">{person.name.slice(0, 1).toUpperCase()}</span>}</span>)}</div>
          <div className="min-w-0"><p className="break-words text-base font-black">{talking.map((person) => person.name).join(", ")}</p><p className="mt-1 flex items-center gap-2 text-xs font-bold text-primary"><span className="flex h-4 items-end gap-0.5" aria-hidden>{[8, 15, 11, 18].map((height, index) => <span key={index} className="w-0.5 origin-bottom animate-[voicebar_0.8s_ease-in-out_infinite] rounded-full bg-current" style={{ height, animationDelay: `${index * 0.12}s` }} />)}</span>{label("Speaking now", "يتحدث الآن")}</p></div>
        </> : <>
          <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-3xl border border-current/15 bg-card/15 shadow-xl">{cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : <Mic className="h-8 w-8 opacity-75" />}</span>
          <div><p className="text-base font-black">{unavailable ? label("Playback unavailable", "التشغيل غير متاح") : playing ? label("You're listening", "أنت تستمع الآن") : label("Ready when you are", "جاهز للاستماع")}</p><p className="mt-1 text-xs leading-relaxed opacity-70">{unavailable ? label("Try loading this recording again.", "حاول تحميل التسجيل مجددًا.") : label("Press play and follow every speaker.", "اضغط تشغيل وتابع كل المتحدثين.")}</p></div>
        </>}
      </div>
      <div className="mt-5 flex h-8 items-end gap-1 opacity-45" aria-hidden>{Array.from({ length: 36 }, (_, index) => <span key={index} className={`flex-1 rounded-full bg-current transition-all duration-300 ${playing ? "animate-[voicebar_1.3s_ease-in-out_infinite]" : ""}`} style={{ height: `${6 + ((index * 13) % 23)}px`, animationDelay: `${(index % 9) * -0.11}s` }} />)}</div>
    </div>

    <div className="p-4 sm:p-5">
      <input type="range" min={0} max={Math.max(1, length)} step={0.1} value={Math.min(time, length || time)} onChange={(event) => seek(Number(event.target.value))} aria-label={label("Seek", "تقديم")} disabled={!src} className="h-1.5 w-full cursor-pointer accent-primary" />
      <div className="mt-1.5 flex justify-between text-[0.65rem] font-semibold tabular-nums text-muted-foreground"><span>{fmt(time)}</span><span>-{fmt(Math.max(0, length - time))}</span></div>
      <div className="mt-3 flex items-center justify-center gap-6">
        <button type="button" disabled={!src} onClick={() => seek(time - 10)} aria-label={label("Back 10 seconds", "رجوع 10 ثوانٍ")} className="relative grid h-11 w-11 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-40"><RotateCcw className="h-5 w-5" /><span className="absolute text-[0.48rem] font-black">10</span></button>
        {unavailable ? <button type="button" onClick={() => { setError(false); onRetry(); }} className="inline-flex h-12 items-center rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground">{label("Retry", "إعادة المحاولة")}</button> : <button type="button" disabled={!src || loading} onClick={() => void toggle()} aria-label={playing ? label("Pause", "إيقاف") : label("Play", "تشغيل")} className="grid h-14 w-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/20 transition hover:scale-105 active:scale-95 disabled:opacity-50">{loading || buffering ? <Loader2 className="h-5 w-5 animate-spin" /> : playing ? <Pause className="h-6 w-6 fill-current" /> : <Play className="h-6 w-6 translate-x-0.5 fill-current" />}</button>}
        <button type="button" disabled={!src} onClick={() => seek(time + 10)} aria-label={label("Forward 10 seconds", "تقديم 10 ثوانٍ")} className="relative grid h-11 w-11 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-40"><RotateCw className="h-5 w-5" /><span className="absolute text-[0.48rem] font-black">10</span></button>
      </div>
      <div className="mt-5 flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-center gap-1.5" role="group" aria-label={label("Playback speed", "سرعة التشغيل")}>{SPEEDS.map((value) => <button key={value} type="button" onClick={() => setSpeed(value)} aria-pressed={speed === value} className={`h-8 min-w-10 rounded-full px-2 text-[0.7rem] font-bold tabular-nums transition ${speed === value ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{value}x</button>)}</div>
        <div className="flex items-center justify-center gap-2"><button type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? label("Unmute", "إلغاء الكتم") : label("Mute", "كتم")} className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">{muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</button><input type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(event) => { setVolume(Number(event.target.value)); setMuted(false); }} aria-label={label("Volume", "مستوى الصوت")} className="h-1 w-24 accent-primary" /></div>
      </div>
      {chatLines.length > 0 && <div className="mt-5 rounded-2xl border border-border/70 bg-muted/35 p-3.5"><div className="mb-3 flex items-center gap-2 text-[0.62rem] font-black uppercase tracking-[0.16em] text-muted-foreground"><MessagesSquare className="h-3.5 w-3.5" />{label("Conversation timeline", "الجدول الزمني للمحادثة")}</div>{visibleChat.length === 0 && <p className="text-xs text-muted-foreground">{label("Messages appear here as you listen", "تظهر الرسائل هنا أثناء الاستماع")}</p>}<div className="space-y-2.5">{visibleChat.map((line, index) => <div key={`${line.t}-${index}`} className="flex items-start gap-2.5">{line.avatar ? <img src={line.avatar} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" /> : <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-background text-[0.6rem] font-bold">{line.name.slice(0, 1).toUpperCase()}</span>}<div className="min-w-0 flex-1 text-xs"><span className="font-bold">{line.name}</span> <span className="break-words text-muted-foreground">{line.body}</span></div><span className="text-[0.6rem] tabular-nums text-muted-foreground">{fmt(line.t)}</span></div>)}</div></div>}
    </div>
    {src && <audio ref={audioRef} src={src} preload="metadata" playsInline className="hidden" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)} onLoadedMetadata={(event) => { event.currentTarget.playbackRate = speed; event.currentTarget.volume = volume; event.currentTarget.muted = muted; const value = event.currentTarget.duration; if (Number.isFinite(value) && value > 0) setLength(value); }} onWaiting={() => setBuffering(true)} onPlaying={() => setBuffering(false)} onError={() => { setPlaying(false); setError(true); }} />}
  </section>;
}
