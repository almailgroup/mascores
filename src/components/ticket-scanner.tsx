import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Ban, Camera, CheckCircle2, CircleHelp, Keyboard, Loader2, QrCode, ScanLine, XCircle } from "lucide-react";
import { useTx } from "@/lib/auto-translate";
import { scanTicket } from "@/lib/tickets.functions";
import { openScannerCamera } from "@/lib/scanner-camera";

type ScanResult = {
  result: string;
  ticket?: { code: string; holder_name: string | null; row_label: string | null; seat_label: string | null };
};

const VERDICTS: Record<string, { title: string; text: string; tone: "ok" | "bad" | "warn" }> = {
  valid: { title: "Entry allowed", text: "Valid ticket. This code is now used.", tone: "ok" },
  already_used: { title: "Already scanned", text: "This ticket was used before. Do not let it in again.", tone: "bad" },
  void: { title: "Cancelled ticket", text: "This ticket was cancelled.", tone: "bad" },
  not_found: { title: "Unknown code", text: "No ticket matches this code.", tone: "bad" },
  not_sold: { title: "Not bought yet", text: "This code has not been purchased.", tone: "warn" },
  no_camera: { title: "Camera blocked", text: "Allow the camera for this page, or type the code instead.", tone: "warn" },
  error: { title: "Could not check", text: "Check the connection and scan again.", tone: "warn" },
};
const TONES = {
  ok: { box: "border-success/40 bg-success/10", icon: "bg-success text-success-foreground", Icon: CheckCircle2 },
  bad: { box: "border-destructive/40 bg-destructive/10", icon: "bg-destructive text-destructive-foreground", Icon: XCircle },
  warn: { box: "border-warning/40 bg-warning/10", icon: "bg-warning text-warning-foreground", Icon: CircleHelp },
} as const;

/** The four corner marks of the viewfinder. */
function Corners() {
  const corner = "absolute h-9 w-9 border-primary";
  return (
    <>
      <span className={`${corner} left-0 top-0 rounded-tl-2xl border-l-4 border-t-4`} />
      <span className={`${corner} right-0 top-0 rounded-tr-2xl border-r-4 border-t-4`} />
      <span className={`${corner} bottom-0 left-0 rounded-bl-2xl border-b-4 border-l-4`} />
      <span className={`${corner} bottom-0 right-0 rounded-br-2xl border-b-4 border-r-4`} />
    </>
  );
}

/** Gate scanning: reads a QR code with the camera, or checks a typed code. */
export function TicketScanner() {
  const tx = useTx();
  const scan = useServerFn(scanTicket);
  const [code, setCode] = useState("");
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [camera, setCamera] = useState(false);
  const [tally, setTally] = useState({ allowed: 0, refused: 0 });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const busyRef = useRef(false);

  const check = async (value: string) => {
    if (!value.trim() || busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setResult(null);
    let outcome: ScanResult;
    try { outcome = await scan({ data: { code: value.trim() } }) as ScanResult; }
    catch { outcome = { result: "error" }; }
    setResult(outcome);
    if (outcome.result === "valid") setTally((t) => ({ ...t, allowed: t.allowed + 1 }));
    else if (outcome.result !== "error") setTally((t) => ({ ...t, refused: t.refused + 1 }));
    try { navigator.vibrate?.(outcome.result === "valid" ? 60 : [80, 60, 80]); } catch { /* no vibration on this device */ }
    busyRef.current = false; setBusy(false); setCode("");
  };

  // Live QR scanning with jsQR, so any phone or laptop camera works.
  useEffect(() => {
    if (!camera) return;
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");

    (async () => {
      const jsQR = (await import("jsqr")).default;
      try {
        stream = await openScannerCamera();
      } catch { setCamera(false); setResult({ result: "no_camera" }); return; }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
      const video = videoRef.current;
      if (!video) { stream.getTracks().forEach((t) => t.stop()); return; }
      video.srcObject = stream;
      await video.play().catch(() => {});
      const tick = () => {
        if (stopped) return;
        const v = videoRef.current;
        if (v && v.readyState === v.HAVE_ENOUGH_DATA) {
          canvas.width = v.videoWidth;
          canvas.height = v.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx && canvas.width && canvas.height) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const found = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
            if (found?.data) {
              stopped = true;
              setCamera(false);
              void check(found.data);
              return;
            }
          }
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    })();

    return () => { stopped = true; cancelAnimationFrame(frame); stream?.getTracks().forEach((t) => t.stop()); };
  }, [camera]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => { setResult(null); setTyping(false); setCamera(true); };
  const verdict = result ? VERDICTS[result.result] ?? { title: result.result, text: "", tone: "warn" as const } : null;
  const tone = verdict ? TONES[verdict.tone] : null;

  return (
    <div className="mx-auto max-w-xl space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-border bg-card p-3 text-center"><div className="text-2xl font-black tabular-nums text-success">{tally.allowed}</div><div className="text-[0.68rem] font-semibold text-muted-foreground">{tx("Let in")}</div></div>
        <div className="rounded-2xl border border-border bg-card p-3 text-center"><div className="text-2xl font-black tabular-nums text-destructive">{tally.refused}</div><div className="text-[0.68rem] font-semibold text-muted-foreground">{tx("Refused")}</div></div>
      </div>

      <div className="overflow-hidden rounded-3xl border border-border bg-card">
        <div className="relative aspect-square w-full overflow-hidden bg-muted">
          {camera && <video ref={videoRef} muted playsInline autoPlay className="absolute inset-0 h-full w-full object-cover" />}
          {!camera && !busy && !verdict && (
            <div className="absolute inset-0 grid place-items-center [background:radial-gradient(circle_at_50%_40%,color-mix(in_oklab,var(--primary)_16%,transparent),transparent_70%)]">
              <QrCode className="h-28 w-28 text-foreground/15" strokeWidth={1.2} />
            </div>
          )}
          {/* The viewfinder: corner marks and a light bar that sweeps while it looks for a code. */}
          {!verdict && (
            <div className="pointer-events-none absolute inset-[14%]">
              <Corners />
              {!busy && <span className="scan-sweep absolute inset-x-2 h-0.5 rounded-full bg-primary shadow-[0_0_18px_4px_color-mix(in_oklab,var(--primary)_60%,transparent)]" />}
            </div>
          )}
          {busy && (
            <div role="status" className="absolute inset-0 grid place-items-center bg-background/70 backdrop-blur-sm">
              <div className="text-center">
                <span className="relative mx-auto grid h-20 w-20 place-items-center">
                  <span className="scan-ring absolute inset-0 rounded-full border-2 border-primary" />
                  <span className="grid h-16 w-16 place-items-center rounded-full bg-primary text-primary-foreground"><Loader2 className="h-7 w-7 animate-spin" /></span>
                </span>
                <div className="mt-3 text-base font-black">{tx("Checking the ticket…")}</div>
                <div className="text-xs text-muted-foreground">{tx("Code read. Looking it up.")}</div>
              </div>
            </div>
          )}
          {verdict && tone && (
            <div role="status" aria-live="assertive" className={`scan-result absolute inset-0 grid place-items-center border-b ${tone.box} p-5 text-center`}>
              <div className="min-w-0 max-w-full">
                <span className={`mx-auto grid h-20 w-20 place-items-center rounded-full ${tone.icon}`}><tone.Icon className="h-11 w-11" /></span>
                <div className="mt-3 text-2xl font-black tracking-tight">{tx(verdict.title)}</div>
                <div className="mt-1 text-sm text-muted-foreground">{tx(verdict.text)}</div>
                {result?.ticket && (
                  <div className="mx-auto mt-4 max-w-xs rounded-2xl bg-card p-3 text-start text-sm shadow-xs">
                    <div className="font-mono text-base font-black tracking-wide">{result.ticket.code}</div>
                    {result.ticket.holder_name && <div className="mt-0.5 truncate font-semibold">{result.ticket.holder_name}</div>}
                    {(result.ticket.row_label || result.ticket.seat_label) && (
                      <div className="mt-0.5 text-xs text-muted-foreground">{[result.ticket.row_label ? `${tx("Row")} ${result.ticket.row_label}` : null, result.ticket.seat_label ? `${tx("Seat")} ${result.ticket.seat_label}` : null].filter(Boolean).join(" · ")}</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          {camera && <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center"><span className="inline-flex items-center gap-1.5 rounded-full bg-background/85 px-3 py-1.5 text-xs font-bold shadow"><ScanLine className="h-3.5 w-3.5 text-primary" /> {tx("Hold the QR code inside the frame")}</span></div>}
        </div>

        <div className="space-y-2 p-4">
          {camera ? (
            <button type="button" onClick={() => setCamera(false)} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-background text-base font-bold transition active:scale-[0.98]"><Ban className="h-5 w-5" /> {tx("Stop camera")}</button>
          ) : (
            <button type="button" disabled={busy} onClick={start} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-base font-bold text-primary-foreground shadow-sm transition active:scale-[0.98] disabled:opacity-60">
              <Camera className="h-5 w-5" /> {tx(verdict ? "Scan next ticket" : "Scan a ticket")}
            </button>
          )}
          {!typing ? (
            <button type="button" onClick={() => { setTyping(true); setCamera(false); }} className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-muted-foreground"><Keyboard className="h-4 w-4" /> {tx("Type the code instead")}</button>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void check(code); }} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <input autoFocus aria-label={tx("Ticket code")} autoCapitalize="characters" autoComplete="off" className="h-12 min-w-0 rounded-xl border border-border bg-background px-3.5 font-mono text-base uppercase outline-hidden focus:border-primary" placeholder="MAS-XXXXXXXX" value={code} onChange={(e) => setCode(e.target.value)} />
              <button type="submit" disabled={busy || !code.trim()} className="h-12 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50">{tx("Check")}</button>
            </form>
          )}
        </div>
      </div>
      <p className="px-2 text-center text-xs text-muted-foreground">{tx("Each ticket works once. A second scan of the same code is refused.")}</p>
    </div>
  );
}
