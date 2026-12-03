import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Bluetooth, Loader2, Lock, Mic, MicOff, Phone, PhoneOff, UserRound, Volume2, VolumeX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { useAudioRouting } from "@/lib/audio-routing";
import { VoiceUserBadge } from "@/components/voice-people";
import { startCallRingtone } from "@/lib/call-ringtone";
import type { VoicePeer } from "@/lib/use-voice-room";

function formatCallDuration(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function PrivateCallScreen({
  otherUserId,
  live,
  joined,
  joining,
  connected,
  muted,
  roster,
  micError,
  actionError,
  saving,
  onAnswer,
  onToggleMute,
  onRetryMic,
  onEnd,
}: {
  otherUserId: string | null;
  live: boolean;
  joined: boolean;
  joining: boolean;
  connected: boolean;
  muted: boolean;
  roster: VoicePeer[];
  micError: string | null;
  actionError: string | null;
  saving: boolean;
  onAnswer: () => void;
  onToggleMute: () => void;
  onRetryMic: () => void;
  onEnd: () => void;
}) {
  const { lang } = useI18n();
  const label = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const audio = useAudioRouting();
  const [elapsed, setElapsed] = useState(0);
  const autoUnmuted = useRef(false);

  const peerProfile = useQuery({
    enabled: !!otherUserId,
    queryKey: ["private-call-peer", otherUserId],
    queryFn: async () => {
      const { data } = await supabase.rpc("social_identity", { _ids: [otherUserId!] });
      return data?.[0] ?? null;
    },
  });

  const otherPeer = roster.find((p) => p.userId === otherUserId);
  const selfPeer = roster.find((p) => p.self);
  const bothInCall = live && joined && Boolean(otherPeer);
  const awaitingAnswer = live && joined && !otherPeer;
  const incomingUnanswered = live && !joined;

  // Auto-unmute once connected so a 1-on-1 call behaves naturally like a phone call.
  useEffect(() => {
    if (!live || !joined || !connected || !muted || autoUnmuted.current) return;
    autoUnmuted.current = true;
    onToggleMute();
  }, [live, joined, connected, muted, onToggleMute]);

  // Play soft outgoing ringback while waiting for the other person, or incoming ring before answering.
  useEffect(() => {
    if (awaitingAnswer) return startCallRingtone("outgoing");
    if (incomingUnanswered) return startCallRingtone("incoming");
    return undefined;
  }, [awaitingAnswer, incomingUnanswered]);

  // Tick call duration once both participants are connected.
  useEffect(() => {
    if (!bothInCall) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [bothInCall]);

  const displayName = peerProfile.data?.display_name ?? peerProfile.data?.username ?? label("Private call", "مكالمة خاصة");
  const statusText = !live
    ? label("Call ended", "انتهت المكالمة")
    : incomingUnanswered
      ? label("Incoming private audio call…", "مكالمة صوتية خاصة واردة…")
      : awaitingAnswer
        ? label("Ringing…", "جارٍ الرنين…")
        : !connected
          ? label("Connecting…", "جارٍ الاتصال…")
          : formatCallDuration(elapsed);

  const messagesSearch = otherUserId ? { to: otherUserId } : {};

  return (
    <div
      dir={lang === "ar" ? "rtl" : "ltr"}
      data-no-gesture
      data-no-pull-refresh
      className="fixed inset-0 z-40 flex flex-col justify-between overflow-hidden bg-[var(--sports-header-surface)] px-5 pt-[max(1rem,var(--sa-top))] pb-[max(1.75rem,var(--sa-bottom))] text-[var(--sports-header-foreground)]"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 [background:radial-gradient(circle_at_50%_26%,color-mix(in_oklab,var(--primary)_28%,transparent),transparent_58%)]" />

      <header className="relative z-10 mx-auto flex w-full max-w-md items-center justify-between pt-2">
        <Link
          to="/voice/messages"
          search={messagesSearch}
          aria-label={label("Back to messages", "العودة للمحادثات")}
          className="grid h-10 w-10 place-items-center rounded-full bg-[var(--sports-header-chip)] transition hover:brightness-110"
        >
          <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sports-header-chip)] px-3.5 py-1.5 text-[0.68rem] font-bold uppercase tracking-[0.18em]">
          <Lock className="h-3 w-3 text-primary" />
          {label("Private call", "مكالمة خاصة")}
        </span>
        <span className="w-10" aria-hidden="true" />
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center text-center">
        <div className="relative flex h-40 w-40 items-center justify-center">
          {(awaitingAnswer || incomingUnanswered) && (
            <>
              <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-primary/25" />
              <span aria-hidden="true" className="absolute -inset-3 animate-pulse rounded-full border border-primary/40" />
            </>
          )}
          {bothInCall && otherPeer?.speaking && (
            <span aria-hidden="true" className="absolute -inset-2.5 animate-pulse rounded-full border-2 border-primary shadow-[0_0_32px_color-mix(in_oklab,var(--primary)_65%,transparent)]" />
          )}
          <span className="relative grid h-32 w-32 place-items-center overflow-hidden rounded-full border-2 border-primary/60 bg-[var(--sports-header-chip)] shadow-2xl">
            <UserRound className="h-14 w-14 opacity-75" />
            {peerProfile.data?.avatar_url && <img src={peerProfile.data.avatar_url} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          </span>
        </div>

        <div className="mt-7 flex max-w-full items-center justify-center gap-1.5">
          <h1 className="truncate text-3xl font-black tracking-tight">{displayName}</h1>
          {otherUserId && <VoiceUserBadge userId={otherUserId} />}
        </div>
        {peerProfile.data?.username && <p className="mt-1 text-sm opacity-65">@{peerProfile.data.username}</p>}

        <p className={`mt-4 inline-flex items-center gap-2 rounded-full bg-[var(--sports-header-chip)] px-4 py-1.5 text-sm font-bold tabular-nums ${bothInCall ? "text-primary" : "opacity-90"}`}>
          {live && <span className={`h-2 w-2 rounded-full bg-primary ${bothInCall ? "" : "animate-pulse"}`} />}
          {statusText}
        </p>

        {bothInCall && (otherPeer?.speaking || selfPeer?.speaking) && (
          <p className="mt-3 text-xs font-semibold text-primary">
            {otherPeer?.speaking ? label("Speaking…", "يتحدث…") : label("You are speaking", "أنت تتحدث")}
          </p>
        )}

        {micError && (
          <div className="mt-6 w-full max-w-xs rounded-2xl border border-destructive/40 bg-destructive/15 p-3.5 text-xs font-semibold">
            <p>{micError}</p>
            <button type="button" onClick={onRetryMic} className="mt-2.5 inline-flex h-8 items-center rounded-full bg-destructive px-4 text-xs font-bold text-destructive-foreground">
              {label("Retry microphone", "إعادة محاولة الميكروفون")}
            </button>
          </div>
        )}
        {actionError && <p role="alert" className="mt-4 w-full max-w-xs rounded-2xl bg-destructive/20 px-4 py-2.5 text-xs font-semibold">{actionError}</p>}
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-sm pb-2">
        {!live ? (
          <Link
            to="/voice/messages"
            search={messagesSearch}
            className="mx-auto flex h-13 w-full max-w-xs items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground shadow-lg"
          >
            {label("Back to messages", "العودة للمحادثات")}
          </Link>
        ) : incomingUnanswered ? (
          <div className="flex items-center justify-around gap-8">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onEnd}
                aria-label={label("Decline", "رفض")}
                className="grid h-16 w-16 place-items-center rounded-full bg-destructive text-destructive-foreground shadow-lg transition active:scale-95 disabled:opacity-60"
              >
                <PhoneOff className="h-7 w-7" />
              </button>
              <span className="text-xs font-semibold opacity-80">{label("Decline", "رفض")}</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                disabled={joining}
                onClick={onAnswer}
                aria-label={label("Answer", "رد")}
                className="grid h-16 w-16 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/40 transition active:scale-95 disabled:opacity-60"
              >
                {joining ? <Loader2 className="h-7 w-7 animate-spin" /> : <Phone className="h-7 w-7" />}
              </button>
              <span className="text-xs font-semibold opacity-80">{label("Answer", "رد")}</span>
            </div>
          </div>
        ) : (
          <div className="mx-auto flex flex-col items-center gap-3">
            <div className="flex items-center gap-2 rounded-full border border-[var(--sports-header-chip)] bg-[var(--sports-header-chip)]/60 px-3.5 py-1.5 text-[0.66rem] font-bold uppercase tracking-[0.16em] backdrop-blur-xl transition-colors duration-300">
              <Bluetooth className={`h-3.5 w-3.5 shrink-0 transition-colors duration-300 ${audio.bluetooth ? "text-primary" : "opacity-45"}`} />
              <span className="truncate">{audio.bluetooth ? `${label("Bluetooth", "بلوتوث")} · ${audio.bluetooth.label}` : label("Bluetooth not connected", "لا يوجد بلوتوث متصل")}</span>
            </div>
            <div className="mx-auto flex items-center justify-center gap-6 rounded-[2rem] border border-[var(--sports-header-chip)] bg-[var(--sports-header-chip)]/60 px-6 py-4 backdrop-blur-xl">
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-pressed={muted}
                  aria-label={muted ? label("Unmute microphone", "إلغاء كتم الصوت") : label("Mute microphone", "كتم الصوت")}
                  className={`grid h-15 w-15 place-items-center rounded-full shadow-lg transition-all duration-300 active:scale-95 ${muted ? "bg-destructive text-destructive-foreground shadow-destructive/30" : "bg-primary text-primary-foreground shadow-primary/30"}`}
                >
                  {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
                </button>
                <span className="text-[0.7rem] font-semibold opacity-85">{muted ? label("Muted", "مكتوم") : label("Microphone on", "الميكروفون يعمل")}</span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={audio.toggleSpeaker}
                  aria-pressed={audio.speakerOn}
                  aria-label={audio.speakerOn ? label("Turn speaker off", "إيقاف مكبر الصوت") : label("Turn speaker on", "تشغيل مكبر الصوت")}
                  className={`grid h-15 w-15 place-items-center rounded-full shadow-lg transition-all duration-300 active:scale-95 ${audio.speakerOn ? "bg-primary text-primary-foreground shadow-primary/30" : "bg-foreground/15 text-[var(--sports-header-foreground)] ring-1 ring-primary/50"}`}
                >
                  {audio.speakerOn ? <Volume2 className="h-6 w-6" /> : <VolumeX className="h-6 w-6" />}
                </button>
                <span className="text-[0.7rem] font-semibold opacity-85">{audio.speakerOn ? label("Speaker on", "مكبر الصوت يعمل") : label("Speaker off", "مكبر الصوت متوقف")}</span>
              </div>
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={onEnd}
                  aria-label={label("End call", "إنهاء المكالمة")}
                  className="grid h-15 w-15 place-items-center rounded-full bg-destructive text-destructive-foreground shadow-lg shadow-destructive/30 transition-all duration-300 active:scale-95 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-6 w-6 animate-spin" /> : <PhoneOff className="h-6 w-6" />}
                </button>
                <span className="text-[0.7rem] font-semibold opacity-85">{label("End", "إنهاء")}</span>
              </div>
            </div>
            {!audio.supported && <p className="text-[0.66rem] font-semibold opacity-60">{label("Install the latest app update to switch speaker/earpiece directly", "حدّث التطبيق لتبديل مكبر الصوت وسماعة الأذن مباشرة")}</p>}
          </div>
        )}
      </footer>
    </div>
  );
}