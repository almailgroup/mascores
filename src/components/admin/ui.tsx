import { portraitSource } from "@/lib/portrait-source";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X } from "lucide-react";
import { useFullScreenOverlay } from "@/lib/overlay-store";
import { ImageCropper } from "@/components/image-cropper";

let openModalCount = 0;
let originalBodyOverflow = "";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 break-words">
      <div className="mb-1 text-[0.65rem] font-semibold uppercase tracking-widest text-muted-foreground">{label}</div>
      {children}
    </label>
  );
}

// 16px minimum font-size on touch widths keeps iOS Safari from auto-zooming on focus.
export const inputCls = "min-w-0 w-full max-w-full rounded-lg border border-border bg-background px-3 py-2.5 text-base outline-none focus:border-primary sm:py-2 sm:text-sm";
export const btnPrimary = "inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow disabled:opacity-60 sm:h-9";
export const btnGhost = "inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-border bg-background px-3 text-xs font-medium hover:bg-accent sm:h-9";
export const btnDanger = "inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-destructive/40 bg-destructive/10 px-3 text-xs font-medium text-destructive hover:bg-destructive/20 sm:h-9";

export function Modal({ open, onClose, title, children, wide, fullPage, onSave }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; fullPage?: boolean; onSave?: () => void }) {
  // Rendered through a portal so a sheet opened from inside another sheet
  // (e.g. editing an event while the match manager is open) is never trapped
  // by the parent's scroll container or stacking context — that was why
  // "Edit event" appeared to do nothing on iPhone.
  const [mounted, setMounted] = useState(false);
  const scroller = useRef<HTMLDivElement | null>(null);
  useEffect(() => setMounted(true), []);
  // Opening a sheet always starts at the top, so the editor is right there
  // instead of somewhere below the previous scroll position.
  useEffect(() => {
    if (open && scroller.current) scroller.current.scrollTop = 0;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    if (openModalCount++ === 0) {
      originalBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    return () => {
      if (--openModalCount === 0) document.body.style.overflow = originalBodyOverflow;
    };
  }, [open]);
  useFullScreenOverlay(open && !!fullPage);
  if (!open || !mounted || typeof document === "undefined") return null;
  // A full page keeps its title bar fixed and scrolls only its own content, so
  // pulling the list never drags the whole sheet down and shows the page behind.
  if (fullPage) {
    return createPortal(
      <div role="dialog" aria-modal="true" aria-label={title} className="mas-admin-page fixed inset-0 z-[70] flex min-w-0 flex-col bg-card text-card-foreground">
        <div className="flex shrink-0 items-center gap-1 border-b border-border bg-card/95 px-2 pb-1.5 backdrop-blur-xl" style={{ paddingTop: "calc(0.375rem + var(--sa-top))" }}>
          <button onClick={onClose} aria-label="Back" className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-accent"><ChevronLeft className="h-6 w-6 rtl:rotate-180" /></button>
          <h3 className="min-w-0 flex-1 truncate text-center text-base font-bold">{title}</h3>
          {onSave ? <button type="button" onClick={onSave} className={`${btnPrimary} me-1`}>Save</button> : <span className="w-11 shrink-0" />}
        </div>
        <div ref={scroller} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-4 sm:p-6" style={{ paddingBottom: "calc(1.5rem + var(--sa-bottom))", WebkitOverflowScrolling: "touch" }}>
          <div className="mx-auto min-w-0 max-w-5xl overflow-x-clip [&>*]:min-w-0 [&_*]:max-w-full">{children}</div>
        </div>
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div
      ref={scroller}
      className="fixed inset-0 z-[70] flex items-start justify-center overflow-x-hidden overflow-y-auto overscroll-contain bg-foreground/60 p-2 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      style={{ WebkitOverflowScrolling: "touch" }}
    >
      <div
        role="dialog" aria-modal="true" aria-label={title}
        className={`my-3 ${wide ? "max-w-4xl" : "max-w-lg"} w-full min-w-0 max-w-full break-words rounded-3xl border border-border bg-card p-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200 sm:my-8 sm:p-6`}
        style={{ marginTop: "calc(0.75rem + var(--sa-top))", paddingBottom: "calc(1rem + var(--sa-bottom))" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 -mx-4 mb-4 flex items-center justify-between border-b border-border bg-card px-4 pb-2 pt-1 sm:-mx-6 sm:px-6">
          <h3 className="min-w-0 truncate text-base font-bold sm:text-lg">{title}</h3>
          {onSave && <button type="button" onClick={onSave} className={`${btnPrimary} ms-auto me-2`}>Save</button>}
          <button onClick={onClose} aria-label="Close" className="-me-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm text-muted-foreground hover:bg-accent"><X className="h-5 w-5" /></button>
        </div>
        <div className="min-w-0 max-w-full [&>*]:min-w-0 [&_*]:max-w-full">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function ImageInput({ value, onChange, onFile, placeholder, aspect = 1 }: { value: string | null; onChange: (v: string | null) => void; onFile: (f: File) => Promise<void>; placeholder?: string; aspect?: number }) {
  const [cropExisting, setCropExisting] = useState(false);
  const [pending, setPending] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bgBusy, setBgBusy] = useState<"transparent" | "white" | null>(null);
  const cleanBackground = async (mode: "transparent" | "white") => {
    if (!value) return;
    setBgBusy(mode); setError(null);
    try {
      const { supabase } = await import("@/integrations/supabase/client");
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/remove-bg", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` }, body: JSON.stringify({ imageUrl: value, mode }) });
      const json = (await res.json()) as { b64?: string; error?: string };
      if (!res.ok || !json.b64) throw new Error(json.error ?? "Background change failed.");
      const bytes = Uint8Array.from(atob(json.b64), (c) => c.charCodeAt(0));
      await finish(new File([bytes], `photo-${mode}.png`, { type: "image/png" }));
    } catch (e) { setError(e instanceof Error ? e.message : "Background change failed."); }
    finally { setBgBusy(null); }
  };
  const finish = async (file: File) => {
    setUploading(true);
    setError(null);
    try { await onFile(file); } catch { setError("Upload failed. Please try again."); }
    finally { setUploading(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40">
        {value ? <img src={portraitSource(value)} alt="" className="h-full w-full object-contain" /> : <span className="text-[0.6rem] text-muted-foreground">img</span>}
      </div>
       <label className="inline-flex h-10 cursor-pointer items-center rounded-full border border-border bg-background px-3 text-xs font-medium">
         {uploading ? "Uploading…" : "Choose image"}
         <input type="file" accept="image/*" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setPending(f); }} className="sr-only" />
       </label>
      {value && <button type="button" onClick={() => setCropExisting(true)} className="text-xs font-semibold text-primary">Crop</button>}
      {value && <button type="button" disabled={!!bgBusy} onClick={() => cleanBackground("transparent")} className="text-xs font-semibold text-primary disabled:opacity-50">{bgBusy === "transparent" ? "Removing…" : "Remove bg"}</button>}
      {value && <button type="button" disabled={!!bgBusy} onClick={() => cleanBackground("white")} className="text-xs font-semibold text-primary disabled:opacity-50">{bgBusy === "white" ? "Whitening…" : "White background"}</button>}
      {value && <button type="button" onClick={() => onChange(null)} className="text-xs text-muted-foreground hover:text-destructive">{placeholder ?? "Clear"}</button>}
      {/* A freshly chosen picture opens the crop box first; skipping it keeps the original. */}
      {pending && (
        <ImageCropper
          file={pending}
          aspect={aspect}
          cancelLabel="Skip crop"
          onCancel={async () => { const original = pending; setPending(null); if (original) await finish(original); }}
          onDone={async (f) => { setPending(null); await finish(f); }}
        />
      )}
      {cropExisting && value && (
         <ImageCropper src={value} aspect={aspect} onCancel={() => setCropExisting(false)} onDone={async (f) => { await finish(f); setCropExisting(false); }} />
      )}
       {error && <span className="basis-full text-xs text-destructive">{error}</span>}
    </div>
  );
}