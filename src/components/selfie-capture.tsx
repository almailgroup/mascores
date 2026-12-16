import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFullScreenOverlay } from "@/lib/overlay-store";

/**
 * In-app selfie camera. The system camera sheet can reload the app on phones, losing
 * the form, so the photo is taken from a live preview inside the page instead.
 * Falls back to choosing a photo when the camera is unavailable.
 */
export function SelfieCapture({ file, onChange }: { file: File | null; onChange: (file: File | null) => void }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // The iPhone app draws its bottom bar above the page, which would sit on top of the shutter button.
  useFullScreenOverlay(open);

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); return; }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) { video.srcObject = stream; await video.play().catch(() => {}); }
      } catch {
        if (!cancelled) { setFailed(true); setOpen(false); }
      }
    })();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [open]);

  const snap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      onChange(new File([blob], "selfie.jpg", { type: "image/jpeg" }));
      setOpen(false);
    }, "image/jpeg", 0.9);
  };

  return (
    <div className="mt-1">
      <div className="flex items-center gap-3">
        {preview && <img src={preview} alt="Your verification selfie" className="h-16 w-16 shrink-0 rounded-xl border border-border object-cover" />}
        <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => { setFailed(false); setOpen(true); }}>
          {file ? <RefreshCw className="h-4 w-4" /> : <Camera className="h-4 w-4" />} {file ? "Retake selfie" : "Take selfie"}
        </Button>
      </div>
      {failed && (
        <div className="mt-2">
          <p className="mb-1 text-xs text-muted-foreground">The camera could not be opened here. Choose a photo instead.</p>
          <input type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-base" onChange={(event) => onChange(event.target.files?.[0] ?? null)} />
        </div>
      )}
      {open && typeof document !== "undefined" && createPortal(
        <div data-no-gesture role="dialog" aria-modal="true" aria-label="Take selfie" className="fixed inset-0 z-[200] flex flex-col bg-black">
          <video ref={videoRef} playsInline muted autoPlay className="min-h-0 w-full flex-1 -scale-x-100 object-cover" />
          <div className="flex shrink-0 items-center justify-between gap-4 px-6 pt-4" style={{ paddingBottom: "max(1.5rem, var(--sa-bottom))" }}>
            <Button type="button" variant="secondary" size="icon" aria-label="Close camera" className="h-12 w-12 rounded-full" onClick={() => setOpen(false)}><X className="h-5 w-5" /></Button>
            <button type="button" aria-label="Take photo" onClick={snap} className="h-18 w-18 rounded-full border-4 border-white bg-white/90 active:scale-95" />
            <span className="h-12 w-12" />
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
