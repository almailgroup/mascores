import { useState } from "react";
import { Camera, Film, Plus, Radio, Trash2, Tv, Video } from "lucide-react";
import {
  resolveCameraByCode,
  TEST_MATCH_VIDEO_URL,
  type BroadcastStudioState,
  type StudioBackdrop,
} from "@/lib/broadcast-studio";
import { toast } from "sonner";

const fieldCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-base text-foreground outline-none focus:border-primary sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs";

export function StudioCameraVideoPanel({
  state,
  update,
  onSelectCamera,
}: {
  state: BroadcastStudioState;
  update: (fn: (cur: BroadcastStudioState) => BroadcastStudioState) => void;
  onSelectCamera: (camId: string, withWipe?: boolean) => void;
}) {
  const [codeInput, setCodeInput] = useState("");
  const [editCams, setEditCams] = useState(false);
  const [clipName, setClipName] = useState("");
  const [clipUrl, setClipUrl] = useState("");

  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    const found = resolveCameraByCode(state.cameras, codeInput);
    if (!found) {
      toast.error(`No camera matches code "${codeInput}". Try c1, c2, c3, c4, var, or rep.`);
      return;
    }
    const needsWipe = found.code === "rep" || found.code === "var";
    onSelectCamera(found.id, needsWipe);
    setCodeInput("");
  };

  const addClip = () => {
    const url = clipUrl.trim();
    if (!url) {
      toast.error("Paste an MP4, HLS (.m3u8), or YouTube link first.");
      return;
    }
    const id = `clip-${Date.now()}`;
    const name = clipName.trim() || `Video Clip ${state.videoFeed.clips.length + 1}`;
    update((cur) => ({
      ...cur,
      backdrop: "video",
      videoFeed: {
        ...cur.videoFeed,
        mode: "test",
        activeClipId: id,
        clips: [...cur.videoFeed.clips, { id, name, url }],
      },
    }));
    setClipName("");
    setClipUrl("");
    toast.success(`Switched feed to "${name}"`);
  };

  const backdropModes: { id: StudioBackdrop; label: string }[] = [
    { id: "camera", label: "Live Camera (App)" },
    { id: "video", label: "Simulation Video" },
    { id: "transparent", label: "Transparent OBS" },
    { id: "dark", label: "Dark Studio" },
    { id: "chroma", label: "Chroma Green" },
  ];

  return (
    <div className="space-y-4">
      {/* Camera Switcher Engine */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Camera className="h-3.5 w-3.5 text-primary" /> Camera Switcher (Codes & Hotkeys)
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, showCameraBug: !c.graphics.showCameraBug } }))}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${state.graphics.showCameraBug ? "bg-primary text-primary-foreground" : "border border-border bg-background"}`}
            >
              Camera Bug: {state.graphics.showCameraBug ? "ON" : "OFF (Outro)"}
            </button>
            <button
              type="button"
              onClick={() => setEditCams((v) => !v)}
              className="rounded-full border border-border bg-background px-2.5 py-1 text-xs font-semibold hover:bg-accent"
            >
              {editCams ? "Done" : "Edit Cams"}
            </button>
          </div>
        </div>

        {/* Code Switcher Input */}
        <form onSubmit={submitCode} className="flex flex-wrap items-center gap-2">
          <input
            className="min-w-[180px] flex-1 rounded-xl border border-border bg-background px-3 py-2 font-mono text-base text-foreground outline-none focus:border-primary sm:rounded-lg sm:py-1.5 sm:text-xs"
            placeholder="Type camera code (c1, c2, c3, c4, bench, var, rep) & press Enter…"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            aria-label="Camera switch code"
          />
          <button
            type="submit"
            className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
          >
            Switch Code
          </button>
          <button
            type="button"
            onClick={() => {
              const rep = state.cameras.find((c) => c.code === "rep");
              if (rep) onSelectCamera(rep.id, true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-accent"
          >
            <Radio className="h-3.5 w-3.5 text-destructive" /> Replay Wipe (R)
          </button>
          <button
            type="button"
            onClick={() => {
              const v = state.cameras.find((c) => c.code === "var");
              if (v) onSelectCamera(v.id, true);
            }}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-accent"
          >
            VAR Wipe (V)
          </button>
        </form>

        {/* Camera Hotkey Buttons */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {state.cameras.map((cam) => {
            const active = state.activeCameraId === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => onSelectCamera(cam.id, cam.code === "rep" || cam.code === "var")}
                className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 text-left transition ${
                  active ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:border-primary/40"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-foreground">
                      {cam.code}
                    </span>
                    <span className="truncate text-xs font-bold">{cam.badge}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-muted-foreground">{cam.label}</div>
                </div>
                <kbd className="shrink-0 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-muted-foreground">
                  {cam.hotkey}
                </kbd>
              </button>
            );
          })}
        </div>

        {editCams && (
          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-[11px] text-muted-foreground">
              Attach an optional video stream URL (MP4 / HLS / YouTube) per camera, or leave blank to use the active studio angle.
            </p>
            {state.cameras.map((cam, idx) => (
              <div key={cam.id} className="grid gap-1.5 rounded-lg border border-border bg-background p-2 sm:grid-cols-4">
                <input
                  className={fieldCls}
                  value={cam.code}
                  placeholder="Code"
                  onChange={(e) =>
                    update((c) => {
                      const next = [...c.cameras];
                      next[idx] = { ...cam, code: e.target.value.toLowerCase().trim() };
                      return { ...c, cameras: next };
                    })
                  }
                />
                <input
                  className={fieldCls}
                  value={cam.label}
                  placeholder="Label EN"
                  onChange={(e) =>
                    update((c) => {
                      const next = [...c.cameras];
                      next[idx] = { ...cam, label: e.target.value };
                      return { ...c, cameras: next };
                    })
                  }
                />
                <input
                  className={`${fieldCls} sm:col-span-2`}
                  value={cam.videoUrl}
                  placeholder="Optional camera feed URL (MP4 / .m3u8 / YouTube)"
                  onChange={(e) =>
                    update((c) => {
                      const next = [...c.cameras];
                      next[idx] = { ...cam, videoUrl: e.target.value };
                      return { ...c, cameras: next };
                    })
                  }
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Video Layer & Clip Switcher */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Video className="h-3.5 w-3.5 text-primary" /> Video Feed & Clip Switcher
          </div>
          <div className="flex flex-wrap gap-1">
            {backdropModes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => update((c) => ({ ...c, backdrop: m.id }))}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  state.backdrop === m.id ? "bg-primary text-primary-foreground" : "border border-border bg-background hover:bg-accent"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Direct Custom Live Feed */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="min-w-[200px] flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary"
            placeholder="Paste live HLS (.m3u8), MP4, or YouTube URL to preview under graphics…"
            value={state.videoFeed.customUrl}
            onChange={(e) =>
              update((c) => ({ ...c, videoFeed: { ...c.videoFeed, customUrl: e.target.value } }))
            }
          />
          <button
            type="button"
            onClick={() =>
              update((c) => ({
                ...c,
                backdrop: "video",
                videoFeed: { ...c.videoFeed, mode: c.videoFeed.customUrl.trim() ? "custom" : "test" },
              }))
            }
            className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
          >
            <Tv className="h-3.5 w-3.5" /> Load Live Feed
          </button>
        </div>

        {/* Switchable Clip Bank */}
        <div className="space-y-2 border-t border-border pt-3">
          <div className="text-[11px] font-semibold text-muted-foreground">Switchable Video Clips (Pre-Match / Live / Halftime)</div>
          <div className="flex flex-wrap gap-1.5">
            {state.videoFeed.clips.map((clip) => {
              const active = state.videoFeed.mode === "test" && state.videoFeed.activeClipId === clip.id;
              return (
                <div
                  key={clip.id}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${
                    active ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border bg-background"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      update((c) => ({
                        ...c,
                        backdrop: "video",
                        videoFeed: { ...c.videoFeed, mode: "test", activeClipId: clip.id },
                      }))
                    }
                    className="inline-flex items-center gap-1"
                  >
                    <Film className="h-3 w-3" /> {clip.name}
                  </button>
                  {clip.url !== TEST_MATCH_VIDEO_URL && (
                    <button
                      type="button"
                      aria-label={`Remove ${clip.name}`}
                      onClick={() =>
                        update((c) => {
                          const next = c.videoFeed.clips.filter((x) => x.id !== clip.id);
                          return {
                            ...c,
                            videoFeed: {
                              ...c.videoFeed,
                              clips: next,
                              activeClipId: c.videoFeed.activeClipId === clip.id ? (next[0]?.id ?? "clip-test") : c.videoFeed.activeClipId,
                            },
                          };
                        })
                      }
                      className="ms-1 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              className={fieldCls}
              placeholder="Clip label (e.g. Pre-Match Intro)"
              value={clipName}
              onChange={(e) => setClipName(e.target.value)}
            />
            <input
              className={fieldCls}
              placeholder="Clip URL (MP4 / .m3u8 / YouTube)"
              value={clipUrl}
              onChange={(e) => setClipUrl(e.target.value)}
            />
            <button
              type="button"
              onClick={addClip}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold hover:bg-accent"
            >
              <Plus className="h-3.5 w-3.5" /> Add & Switch Clip
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}