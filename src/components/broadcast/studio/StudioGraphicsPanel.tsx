import { useState } from "react";
import { Flame, Mic, Paperclip, Sparkles, Trash2, Upload, X } from "lucide-react";
import { uploadMedia } from "@/components/admin/upload";
import {
  computeStudioClockSeconds,
  type AttachmentPlacement,
  type BroadcastStudioState,
  type GoalStingerStyle,
} from "@/lib/broadcast-studio";
import { toast } from "sonner";

const fieldCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2 text-base text-foreground outline-none focus:border-primary sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs";

export function StudioGraphicsPanel({
  state,
  update,
  onFireGoal,
  onToggleCommentator,
  onTriggerAttachment,
}: {
  state: BroadcastStudioState;
  update: (fn: (cur: BroadcastStudioState) => BroadcastStudioState) => void;
  onFireGoal: (payload: {
    style: GoalStingerStyle;
    side: "home" | "away";
    scorer: string;
    number: string;
    assist: string;
    minute: string;
    autoHideSec: number;
    addScore: boolean;
  }) => void;
  onToggleCommentator: (show: boolean) => void;
  onTriggerAttachment: (id: string | null) => void;
}) {
  const currentMin = String(Math.max(1, Math.ceil(computeStudioClockSeconds(state.clock, Date.now()) / 60)));

  /* Goal Stinger Form */
  const [goalSide, setGoalSide] = useState<"home" | "away">("home");
  const [goalStyle, setGoalStyle] = useState<GoalStingerStyle>("wipe-burst");
  const [scorer, setScorer] = useState(state.home.starters[9]?.name ?? "Yousef Nasser");
  const [scorerNum, setScorerNum] = useState(String(state.home.starters[9]?.number ?? 9));
  const [assist, setAssist] = useState(state.home.starters[8]?.name ?? "Mohammad Daham");
  const [goalMin, setGoalMin] = useState(currentMin);
  const [goalHideSec, setGoalHideSec] = useState(6);
  const [addScore, setAddScore] = useState(true);

  /* Event Lower-Third Form */
  const [ltKind, setLtKind] = useState<"substitution" | "card" | "custom">("substitution");
  const [ltSide, setLtSide] = useState<"home" | "away">("home");
  const [subIn, setSubIn] = useState("Faisal Zaid");
  const [subInNum, setSubInNum] = useState("14");
  const [subOut, setSubOut] = useState("Amr Abdelfattah");
  const [subOutNum, setSubOutNum] = useState("10");
  const [cardType, setCardType] = useState<"yellow" | "red">("yellow");
  const [cardPlayer, setCardPlayer] = useState("Fahad Al Hajeri");
  const [cardNum, setCardNum] = useState("4");
  const [customKicker, setCustomKicker] = useState("MATCH STAT");
  const [customTitle, setCustomTitle] = useState("Possession: 61% — 39%");
  const [customSub, setCustomSub] = useState("Shots on Target: 6 — 3");
  const [customTone, setCustomTone] = useState<"blue" | "red" | "amber">("blue");

  /* Custom Animation Attachment Form */
  const [attName, setAttName] = useState("");
  const [attUrl, setAttUrl] = useState("");
  const [attPlacement, setAttPlacement] = useState<AttachmentPlacement>("fullscreen");
  const [attAutoHide, setAttAutoHide] = useState(6);
  const [uploading, setUploading] = useState<string | null>(null);

  const goalTeam = goalSide === "home" ? state.home : state.away;
  const goalRoster = [...goalTeam.starters, ...goalTeam.bench];

  const uploadCommentatorPhoto = async (file: File) => {
    setUploading("commentator");
    try {
      const url = await uploadMedia("player-photos", file, "broadcast");
      if (url) update((c) => ({ ...c, commentator: { ...c.commentator, photoUrl: url } }));
      toast.success("Commentator photo uploaded");
    } catch {
      toast.error("Photo upload failed");
    } finally {
      setUploading(null);
    }
  };

  const uploadAttachmentFile = async (file: File) => {
    setUploading("attachment");
    try {
      const isVideo = file.type.startsWith("video/");
      const bucket = isVideo ? "voice-recordings" : "news-covers";
      const url = await uploadMedia(bucket, file, "broadcast-attachments");
      if (!url) return;
      setAttUrl(url);
      if (!attName.trim()) setAttName(file.name.replace(/\.[^.]+$/, ""));
      toast.success("Attachment uploaded — click Save Attachment");
    } catch {
      toast.error("Attachment upload failed");
    } finally {
      setUploading(null);
    }
  };

  const saveAttachment = () => {
    const url = attUrl.trim();
    if (!url) {
      toast.error("Upload or paste an animation URL (WebM, MP4, GIF, PNG) first.");
      return;
    }
    const isVideo = /\.(webm|mp4|mov)(\?.*)?$/i.test(url);
    const id = `att-${Date.now()}`;
    update((c) => ({
      ...c,
      attachments: [
        ...c.attachments,
        {
          id,
          name: attName.trim() || `Graphic ${c.attachments.length + 1}`,
          url,
          mediaType: isVideo ? "video" : "image",
          placement: attPlacement,
          autoHideSec: attAutoHide,
        },
      ],
    }));
    setAttName("");
    setAttUrl("");
    toast.success("Custom animation saved to your deck");
  };

  const fireLowerThird = () => {
    const id = `lt-${Date.now()}`;
    if (ltKind === "substitution") {
      update((c) => ({
        ...c,
        graphics: {
          ...c.graphics,
          activeLowerThird: {
            id,
            kind: "substitution",
            side: ltSide,
            playerIn: subIn.trim() || "Player In",
            playerInNumber: subInNum.trim(),
            playerOut: subOut.trim() || "Player Out",
            playerOutNumber: subOutNum.trim(),
            minute: currentMin,
          },
        },
      }));
      return;
    }
    if (ltKind === "card") {
      update((c) => ({
        ...c,
        graphics: {
          ...c.graphics,
          activeLowerThird: {
            id,
            kind: "card",
            side: ltSide,
            cardType,
            playerName: cardPlayer.trim() || "Player",
            playerNumber: cardNum.trim(),
            minute: currentMin,
          },
        },
      }));
      return;
    }
    update((c) => ({
      ...c,
      graphics: {
        ...c.graphics,
        activeLowerThird: {
          id,
          kind: "custom",
          kicker: customKicker.trim(),
          title: customTitle.trim() || "Match Update",
          subtitle: customSub.trim(),
          tone: customTone,
        },
      },
    }));
  };

  return (
    <div className="space-y-4">
      {/* 1. Goal Stingers */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Flame className="h-3.5 w-3.5 text-primary" /> Goal Stinger Animation
          </div>
          {state.graphics.activeGoalStinger && (
            <button
              type="button"
              onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, activeGoalStinger: null } }))}
              className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1 text-xs font-semibold text-destructive"
            >
              <X className="h-3.5 w-3.5" /> Dismiss (Outro Wipe)
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {([
            ["wipe-burst", "Wipe Burst"],
            ["stadium-ribbon", "Stadium Ribbon"],
            ["broadcast-flash", "TV Flash"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setGoalStyle(id)}
              className={`rounded-lg border px-2 py-1.5 text-xs font-semibold ${
                goalStyle === id ? "border-primary bg-primary/10 text-primary" : "border-border bg-background"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="flex gap-1.5">
            {(["home", "away"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setGoalSide(s);
                  const t = s === "home" ? state.home : state.away;
                  if (t.starters[9]) {
                    setScorer(t.starters[9].name);
                    setScorerNum(String(t.starters[9].number));
                  }
                }}
                className={`flex-1 rounded-lg border py-1.5 text-xs font-semibold ${
                  goalSide === s ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"
                }`}
              >
                {s === "home" ? state.home.name : state.away.name}
              </button>
            ))}
          </div>
          <select
            value=""
            onChange={(e) => {
              const p = goalRoster.find((x) => x.id === e.target.value);
              if (p) {
                setScorer(state.lang === "ar" ? p.nameAr || p.name : p.name);
                setScorerNum(String(p.number));
              }
            }}
            className={fieldCls}
            aria-label="Pick scorer from lineup"
          >
            <option value="">Pick scorer from lineup…</option>
            {goalRoster.map((p) => (
              <option key={p.id} value={p.id}>
                #{p.number} {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input className={`${fieldCls} sm:col-span-2`} placeholder="Scorer name" value={scorer} onChange={(e) => setScorer(e.target.value)} />
          <input className={fieldCls} placeholder="Shirt #" value={scorerNum} onChange={(e) => setScorerNum(e.target.value)} />
          <input className={fieldCls} placeholder="Minute" value={goalMin} onChange={(e) => setGoalMin(e.target.value)} />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <input className={fieldCls} placeholder="Assist (optional)" value={assist} onChange={(e) => setAssist(e.target.value)} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={addScore} onChange={(e) => setAddScore(e.target.checked)} />
              Auto +1 Score
            </label>
            <select
              value={goalHideSec}
              onChange={(e) => setGoalHideSec(Number(e.target.value))}
              className="rounded-lg border border-border bg-background px-2 py-1 text-xs"
              aria-label="Goal stinger hold time"
            >
              <option value={0}>Manual outro</option>
              <option value={5}>Auto outro 5s</option>
              <option value={6}>Auto outro 6s</option>
              <option value={9}>Auto outro 9s</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onFireGoal({
              style: goalStyle,
              side: goalSide,
              scorer,
              number: scorerNum,
              assist,
              minute: goalMin,
              autoHideSec: goalHideSec,
              addScore,
            })
          }
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground"
        >
          <Sparkles className="h-4 w-4" /> FIRE GOAL STINGER ON AIR
        </button>
      </div>

      {/* 2. Commentator & Analyst Lower-Third */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Mic className="h-3.5 w-3.5 text-primary" /> Commentator Lower-Third
          </div>
          <button
            type="button"
            onClick={() => onToggleCommentator(!state.graphics.showCommentator)}
            className={`rounded-full px-3.5 py-1 text-xs font-semibold ${
              state.graphics.showCommentator ? "bg-primary text-primary-foreground" : "border border-border bg-background hover:bg-accent"
            }`}
          >
            {state.graphics.showCommentator ? "Hide (Outro)" : "Show Commentator"}
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            className={fieldCls}
            placeholder="Lead commentator (EN)"
            value={state.commentator.leadName}
            onChange={(e) => update((c) => ({ ...c, commentator: { ...c.commentator, leadName: e.target.value } }))}
          />
          <input
            className={fieldCls}
            dir="rtl"
            placeholder="المعلق (AR)"
            value={state.commentator.leadNameAr}
            onChange={(e) => update((c) => ({ ...c, commentator: { ...c.commentator, leadNameAr: e.target.value } }))}
          />
          <input
            className={fieldCls}
            placeholder="Co-host / analyst (EN)"
            value={state.commentator.coHostName}
            onChange={(e) => update((c) => ({ ...c, commentator: { ...c.commentator, coHostName: e.target.value } }))}
          />
          <input
            className={fieldCls}
            dir="rtl"
            placeholder="المحلل المشارك (AR)"
            value={state.commentator.coHostNameAr}
            onChange={(e) => update((c) => ({ ...c, commentator: { ...c.commentator, coHostNameAr: e.target.value } }))}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            className={fieldCls}
            placeholder="Handle (@mascoreslive)"
            value={state.commentator.handle}
            onChange={(e) => update((c) => ({ ...c, commentator: { ...c.commentator, handle: e.target.value } }))}
          />
          <select
            value={state.commentator.autoHideSec}
            onChange={(e) => update((c) => ({ ...c, commentator: { ...c.commentator, autoHideSec: Number(e.target.value) } }))}
            className={fieldCls}
            aria-label="Commentator auto dismiss"
          >
            <option value={0}>Manual hide</option>
            <option value={6}>Auto outro 6s</option>
            <option value={8}>Auto outro 8s</option>
            <option value={12}>Auto outro 12s</option>
          </select>
          <label className="inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold hover:bg-accent">
            <Upload className="h-3.5 w-3.5" />
            {uploading === "commentator" ? "Uploading…" : "Commentator Photo"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadCommentatorPhoto(f);
              }}
            />
          </label>
        </div>
      </div>

      {/* 3. Match Event Lower-Thirds (Sub / Card / Custom) */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Event & Breaking Lower-Third</span>
          {state.graphics.activeLowerThird && (
            <button
              type="button"
              onClick={() => update((c) => ({ ...c, graphics: { ...c.graphics, activeLowerThird: null } }))}
              className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1 text-xs font-semibold text-destructive"
            >
              <X className="h-3.5 w-3.5" /> Clear (Outro)
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["substitution", "card", "custom"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setLtKind(k)}
              className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                ltKind === k ? "bg-primary text-primary-foreground" : "border border-border bg-background"
              }`}
            >
              {k}
            </button>
          ))}
          {ltKind !== "custom" && (
            <select
              value={ltSide}
              onChange={(e) => setLtSide(e.target.value as "home" | "away")}
              className="rounded-full border border-border bg-background px-2.5 py-1 text-xs"
            >
              <option value="home">{state.home.name}</option>
              <option value="away">{state.away.name}</option>
            </select>
          )}
        </div>

        {ltKind === "substitution" && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input className={fieldCls} placeholder="Player IN" value={subIn} onChange={(e) => setSubIn(e.target.value)} />
            <input className={fieldCls} placeholder="IN #" value={subInNum} onChange={(e) => setSubInNum(e.target.value)} />
            <input className={fieldCls} placeholder="Player OUT" value={subOut} onChange={(e) => setSubOut(e.target.value)} />
            <input className={fieldCls} placeholder="OUT #" value={subOutNum} onChange={(e) => setSubOutNum(e.target.value)} />
          </div>
        )}

        {ltKind === "card" && (
          <div className="grid grid-cols-3 gap-2">
            <select value={cardType} onChange={(e) => setCardType(e.target.value as "yellow" | "red")} className={fieldCls}>
              <option value="yellow">Yellow Card</option>
              <option value="red">Red Card</option>
            </select>
            <input className={fieldCls} placeholder="Player name" value={cardPlayer} onChange={(e) => setCardPlayer(e.target.value)} />
            <input className={fieldCls} placeholder="Shirt #" value={cardNum} onChange={(e) => setCardNum(e.target.value)} />
          </div>
        )}

        {ltKind === "custom" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <input className={fieldCls} placeholder="Kicker (e.g. MATCH STAT)" value={customKicker} onChange={(e) => setCustomKicker(e.target.value)} />
            <select value={customTone} onChange={(e) => setCustomTone(e.target.value as "blue" | "red" | "amber")} className={fieldCls}>
              <option value="blue">Blue Brand Accent</option>
              <option value="red">Red Alert Accent</option>
              <option value="amber">Gold Highlight Accent</option>
            </select>
            <input className={fieldCls} placeholder="Headline" value={customTitle} onChange={(e) => setCustomTitle(e.target.value)} />
            <input className={fieldCls} placeholder="Subtitle" value={customSub} onChange={(e) => setCustomSub(e.target.value)} />
          </div>
        )}

        <button
          type="button"
          onClick={fireLowerThird}
          className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
        >
          Show Lower-Third On Air
        </button>
      </div>

      {/* 4. Custom Animation & Media Attachments */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          <Paperclip className="h-3.5 w-3.5 text-primary" /> Custom Attached Animations (WebM / MP4 / GIF / PNG)
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <input className={fieldCls} placeholder="Attachment name (e.g. Sponsor Stinger)" value={attName} onChange={(e) => setAttName(e.target.value)} />
          <div className="flex gap-1.5">
            <input className={fieldCls} placeholder="Media URL or upload →" value={attUrl} onChange={(e) => setAttUrl(e.target.value)} />
            <label className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold hover:bg-accent">
              <Upload className="h-3.5 w-3.5" />
              {uploading === "attachment" ? "…" : "File"}
              <input
                type="file"
                accept="image/*,video/webm,video/mp4"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadAttachmentFile(f);
                }}
              />
            </label>
          </div>
          <select value={attPlacement} onChange={(e) => setAttPlacement(e.target.value as AttachmentPlacement)} className={fieldCls}>
            <option value="fullscreen">Fullscreen Overlay / Stinger</option>
            <option value="top-right">Top-Right Corner Graphic</option>
            <option value="bottom-center">Bottom Center Banner</option>
            <option value="lower-third">Lower-Third Slot</option>
          </select>
          <div className="flex items-center gap-2">
            <select value={attAutoHide} onChange={(e) => setAttAutoHide(Number(e.target.value))} className={fieldCls}>
              <option value={0}>Manual outro</option>
              <option value={4}>Auto outro 4s</option>
              <option value={6}>Auto outro 6s</option>
              <option value={10}>Auto outro 10s</option>
            </select>
            <button
              type="button"
              onClick={saveAttachment}
              className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
            >
              Save
            </button>
          </div>
        </div>

        {state.attachments.length > 0 && (
          <div className="space-y-1.5 border-t border-border pt-2">
            {state.attachments.map((att) => {
              const active = state.graphics.activeAttachmentId === att.id;
              return (
                <div key={att.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{att.name}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {att.mediaType.toUpperCase()} · {att.placement}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTriggerAttachment(active ? null : att.id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                      active ? "bg-destructive text-destructive-foreground" : "bg-primary text-primary-foreground"
                    }`}
                  >
                    {active ? "Hide (Outro)" : "Show On Air"}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${att.name}`}
                    onClick={() => {
                      if (active) onTriggerAttachment(null);
                      update((c) => ({ ...c, attachments: c.attachments.filter((x) => x.id !== att.id) }));
                    }}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}