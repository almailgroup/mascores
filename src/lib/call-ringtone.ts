import { isNativeApp, nativeNotify } from "@/lib/native-notify";

/**
 * Repeating phone ringtone & haptic pulse for private audio calls.
 * Works across web, iPhone (WKWebView) and Android (WebView) without external audio files.
 */
export function startCallRingtone(mode: "incoming" | "outgoing" = "incoming"): () => void {
  if (typeof window === "undefined") return () => {};
  let stopped = false;
  let ctx: AudioContext | null = null;

  const playBurst = () => {
    if (stopped) return;
    try {
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!ctx || ctx.state === "closed") ctx = new AudioCtx();
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      if (mode === "incoming") {
        // Classic crisp double-chime ring cadence
        const notes = [
          { f1: 587.33, f2: 880, at: 0, dur: 0.32 },
          { f1: 659.25, f2: 987.77, at: 0.36, dur: 0.36 },
          { f1: 587.33, f2: 880, at: 0.9, dur: 0.32 },
          { f1: 659.25, f2: 987.77, at: 1.26, dur: 0.4 },
        ];
        for (const n of notes) {
          for (const freq of [n.f1, n.f2]) {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, now + n.at);
            gain.gain.setValueAtTime(0.0001, now + n.at);
            gain.gain.linearRampToValueAtTime(0.08, now + n.at + 0.025);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + n.at + n.dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + n.at);
            osc.stop(now + n.at + n.dur + 0.03);
          }
        }
      } else {
        // Soft outgoing ringback tone while waiting for the recipient to answer
        for (const freq of [440, 480]) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(0.035, now + 0.04);
          gain.gain.setValueAtTime(0.035, now + 0.85);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 1.0);
        }
      }
    } catch {
      /* audio blocked until first user gesture */
    }

    if (mode === "incoming") {
      try { navigator.vibrate?.([350, 180, 350]); } catch { /* unsupported */ }
      if (isNativeApp()) {
        void import("@capacitor/haptics")
          .then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Medium }))
          .catch(() => {});
      }
    }
  };

  playBurst();
  const interval = window.setInterval(playBurst, mode === "incoming" ? 2600 : 3200);
  const unlock = () => { if (!stopped) playBurst(); };
  window.addEventListener("pointerdown", unlock, { once: true });

  return () => {
    stopped = true;
    window.clearInterval(interval);
    window.removeEventListener("pointerdown", unlock);
    try { navigator.vibrate?.(0); } catch { /* ignore */ }
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
    ctx = null;
  };
}

/** Fires an immediate native local notification on Android and iPhone when a call arrives. */
export function notifyIncomingCallNative(callId: string, callerName: string, lang: "en" | "ar") {
  if (!isNativeApp()) return;
  const title = lang === "ar" ? `${callerName} يتصل بك…` : `${callerName} is calling…`;
  const body = lang === "ar" ? "اضغط للرد على المكالمة الصوتية الخاصة" : "Tap to answer the private audio call";
  void nativeNotify(title, body, `private-call-${callId}`, `/voice/${callId}`);
}