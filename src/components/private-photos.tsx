import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useFullScreenOverlay } from "@/lib/overlay-store";
import { supabase } from "@/lib/db";

/** Thumbnails for privately stored photos, opened through short-lived links only the allowed viewer can create. */
export function PrivatePhotos({ bucket, paths, className = "" }: { bucket: string; paths: string[] | null | undefined; className?: string }) {
  const list = paths ?? [];
  const urls = useQuery({
    enabled: list.length > 0,
    queryKey: ["private-photos", bucket, list.join("|")],
    staleTime: 20 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.storage.from(bucket).createSignedUrls(list, 60 * 30);
      return (data ?? []).map((item) => item.signedUrl).filter((url): url is string => Boolean(url));
    },
  });
  const [open, setOpen] = useState<number | null>(null);
  useFullScreenOverlay(open !== null);
  useEffect(() => {
    if (open === null) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (list.length === 0 || !urls.data?.length) return null;
  const photos = urls.data;
  const current = open === null ? null : photos[open] ?? null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {photos.map((url, index) => (
        <button key={url} type="button" onClick={() => setOpen(index)} aria-label="Open photo" className="block h-20 w-20 overflow-hidden rounded-xl border border-border bg-muted">
          <img src={url} alt="Attached photo" loading="lazy" className="h-full w-full object-cover" />
        </button>
      ))}
      {/* Photos open inside the app, never in the browser. */}
      {current && createPortal(
        <div data-no-gesture role="dialog" aria-modal="true" aria-label="Photo" onClick={() => setOpen(null)}
          className="fixed inset-0 z-[200] flex flex-col bg-black/92 pb-[var(--sa-bottom)] pt-[var(--sa-top)] backdrop-blur-sm">
          <div className="flex items-center justify-between px-4 py-3 text-white">
            <span className="text-xs font-semibold tabular-nums opacity-80">{photos.length > 1 ? `${(open ?? 0) + 1} / ${photos.length}` : ""}</span>
            <button type="button" aria-label="Close photo" onClick={() => setOpen(null)} className="grid size-10 place-items-center rounded-full bg-white/15"><X className="size-5" /></button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center px-3">
            <img src={current} alt="Attached photo" onClick={(event) => event.stopPropagation()} className="max-h-full max-w-full rounded-xl object-contain" />
          </div>
          {photos.length > 1 && (
            <div className="flex items-center justify-center gap-3 py-4" onClick={(event) => event.stopPropagation()}>
              <button type="button" aria-label="Previous photo" disabled={open === 0} onClick={() => setOpen((value) => Math.max(0, (value ?? 0) - 1))} className="grid size-11 place-items-center rounded-full bg-white/15 text-white disabled:opacity-30"><ChevronLeft className="size-5" /></button>
              <button type="button" aria-label="Next photo" disabled={open === photos.length - 1} onClick={() => setOpen((value) => Math.min(photos.length - 1, (value ?? 0) + 1))} className="grid size-11 place-items-center rounded-full bg-white/15 text-white disabled:opacity-30"><ChevronRight className="size-5" /></button>
            </div>
          )}
        </div>, document.body)}
    </div>
  );
}

/** Uploads images to a private bucket folder and returns the stored paths. */
export async function uploadPrivatePhotos(bucket: string, folder: string, files: File[]): Promise<string[]> {
  const out: string[] = [];
  for (const file of files) {
    if (!file.type.startsWith("image/")) continue;
    const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type });
    if (error) throw new Error(error.message);
    out.push(path);
  }
  return out;
}
