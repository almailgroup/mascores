import { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Mic, Radio } from "lucide-react";
import { TeamCrest } from "@/components/team-crest";
import type { BroadcastStudioState } from "@/lib/broadcast-studio";
import { useGraphicPresence } from "./use-graphic-presence";

export function BroadcastCameraBug({ state }: { state: BroadcastStudioState }) {
  const activeCamera = state.cameras.find((c) => c.id === state.activeCameraId) ?? state.cameras[0] ?? null;
  const { mounted, phase, current } = useGraphicPresence(
    state.graphics.showCameraBug && activeCamera !== null,
    activeCamera,
    280,
  );
  if (!mounted || !current) return null;

  const ar = state.lang === "ar";
  const toneBg =
    current.tone === "red"
      ? "var(--bs-red)"
      : current.tone === "amber"
        ? "var(--bs-gold)"
        : "var(--bs-accent)";
  const toneInk = current.tone === "amber" ? "var(--bs-surface-strong)" : "var(--bs-ink)";
  const animCls = phase === "exiting" ? "bs-bug-out" : "bs-bug-in";

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-2 py-1 [box-shadow:var(--bs-shadow)] backdrop-blur-md sm:gap-2 sm:px-2.5 ${animCls}`}
    >
      <span
        className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider sm:text-[10px]"
        style={{ backgroundColor: toneBg, color: toneInk }}
      >
        {current.tone === "red" && <span className="broadcast-live-dot h-1.5 w-1.5 rounded-full [background:var(--bs-ink)]" />}
        {current.badge}
      </span>
      <span className="hidden text-[10px] font-bold tracking-wide [color:var(--bs-ink)] sm:inline">
        {ar ? current.labelAr || current.label : current.label}
      </span>
    </div>
  );
}

export function BroadcastTvWipe({
  wipeToken,
  label,
  tone,
}: {
  wipeToken: number;
  label: string;
  tone: "blue" | "red" | "amber";
}) {
  const [visibleToken, setVisibleToken] = useState(0);

  useEffect(() => {
    if (wipeToken <= 0) return;
    setVisibleToken(wipeToken);
    const t = window.setTimeout(() => setVisibleToken(0), 820);
    return () => window.clearTimeout(t);
  }, [wipeToken]);

  if (visibleToken === 0) return null;

  const bg =
    tone === "red"
      ? "linear-gradient(110deg, var(--bs-surface-strong), var(--bs-red), var(--bs-surface-strong))"
      : tone === "amber"
        ? "linear-gradient(110deg, var(--bs-surface-strong), var(--bs-gold), var(--bs-surface-strong))"
        : "linear-gradient(110deg, var(--bs-surface-strong), var(--bs-accent), var(--bs-surface-strong))";

  return (
    <div key={visibleToken} className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
      <div
        className="bs-tv-wipe flex h-full w-full items-center justify-center"
        style={{ background: bg }}
      >
        <div className="flex items-center gap-3 rounded-2xl border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-6 py-3">
          <Radio className="h-5 w-5 [color:var(--bs-accent-bright)]" />
          <span className="text-xl font-black uppercase tracking-[0.25em] [color:var(--bs-ink)]">{label}</span>
        </div>
      </div>
    </div>
  );
}

export function BroadcastCommentatorCard({ state }: { state: BroadcastStudioState }) {
  const { mounted, phase, current } = useGraphicPresence(
    state.graphics.showCommentator,
    state.commentator,
    340,
  );
  if (!mounted || !current) return null;

  const ar = state.lang === "ar";
  const lead = ar ? current.leadNameAr || current.leadName : current.leadName;
  const coHost = ar ? current.coHostNameAr || current.coHostName : current.coHostName;
  const animCls = phase === "exiting" ? "bs-lower-out" : "bs-lower-in";

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none flex max-w-[390px] items-center gap-3 overflow-hidden rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface)] p-2.5 [box-shadow:var(--bs-shadow)] backdrop-blur-md ${animCls}`}
    >
      <div className="h-11 w-1.5 shrink-0 rounded-full [background:var(--bs-accent)]" />
      {current.photoUrl ? (
        <img
          src={current.photoUrl}
          alt={lead}
          className="h-11 w-11 shrink-0 rounded-full border [border-color:var(--bs-border)] object-cover"
        />
      ) : (
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full [background:var(--bs-accent)] [color:var(--bs-ink)]">
          <Mic className="h-5 w-5" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-black uppercase tracking-widest [color:var(--bs-accent-bright)]">
            {ar ? "التعليق الصوتي" : "COMMENTARY"}
          </span>
          {current.handle && (
            <span className="rounded px-1.5 py-0.5 font-mono text-[9px] font-bold [background:var(--bs-surface-strong)] [color:var(--bs-ink-muted)]">
              {current.handle}
            </span>
          )}
        </div>
        <div className="truncate text-sm font-black [color:var(--bs-ink)]">
          {ar ? `تعليق: ${lead}` : lead}
        </div>
        {coHost && (
          <div className="truncate text-[11px] font-medium [color:var(--bs-ink-muted)]">{coHost}</div>
        )}
      </div>
    </div>
  );
}

export function BroadcastEventLowerThird({ state }: { state: BroadcastStudioState }) {
  const item = state.graphics.activeLowerThird;
  const { mounted, phase, current } = useGraphicPresence(item !== null, item, 340);
  if (!mounted || !current) return null;

  const ar = state.lang === "ar";
  const animCls = phase === "exiting" ? "bs-lower-out" : "bs-lower-in";

  if (current.kind === "substitution") {
    const team = current.side === "home" ? state.home : state.away;
    return (
      <div
        dir={ar ? "rtl" : "ltr"}
        className={`pointer-events-none flex max-w-[420px] items-center gap-3 overflow-hidden rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface)] p-2.5 [box-shadow:var(--bs-shadow)] backdrop-blur-md ${animCls}`}
      >
        <TeamCrest logo={team.logoUrl} name={team.name} className="h-10 w-10 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest [color:var(--bs-accent-bright)]">
              {ar ? "تبديل" : "SUBSTITUTION"} · {ar ? team.nameAr || team.name : team.name}
            </span>
            {current.minute && <span className="font-mono text-[10px] font-bold [color:var(--bs-ink-muted)]">{current.minute}'</span>}
          </div>
          <div className="flex items-center gap-1.5 text-xs font-extrabold [color:var(--bs-ink)]">
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 [color:var(--bs-accent-bright)]" />
            <span className="truncate">
              {current.playerInNumber ? `#${current.playerInNumber} ` : ""}{current.playerIn}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-semibold [color:var(--bs-ink-muted)]">
            <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 [color:var(--bs-red)]" />
            <span className="truncate">
              {current.playerOutNumber ? `#${current.playerOutNumber} ` : ""}{current.playerOut}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (current.kind === "card") {
    const team = current.side === "home" ? state.home : state.away;
    const isRed = current.cardType === "red";
    return (
      <div
        dir={ar ? "rtl" : "ltr"}
        className={`pointer-events-none flex max-w-[380px] items-center gap-3 overflow-hidden rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface)] p-2.5 [box-shadow:var(--bs-shadow)] backdrop-blur-md ${animCls}`}
      >
        <span
          className="h-10 w-6 shrink-0 rounded-sm shadow-sm"
          style={{ backgroundColor: isRed ? "var(--bs-red)" : "var(--bs-yellow)" }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest [color:var(--bs-ink-muted)]">
            <span>{isRed ? (ar ? "بطاقة حمراء" : "RED CARD") : ar ? "بطاقة صفراء" : "YELLOW CARD"}</span>
            {current.minute && <span className="font-mono">{current.minute}'</span>}
          </div>
          <div className="truncate text-sm font-black [color:var(--bs-ink)]">
            {current.playerNumber ? `#${current.playerNumber} ` : ""}{current.playerName}
          </div>
          <div className="truncate text-[11px] font-medium [color:var(--bs-ink-muted)]">
            {ar ? team.nameAr || team.name : team.name}
          </div>
        </div>
        <TeamCrest logo={team.logoUrl} name={team.name} className="h-8 w-8 shrink-0" />
      </div>
    );
  }

  const toneBar =
    current.tone === "red" ? "var(--bs-red)" : current.tone === "amber" ? "var(--bs-gold)" : "var(--bs-accent)";

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`pointer-events-none flex max-w-[440px] items-center gap-3 overflow-hidden rounded-xl border [border-color:var(--bs-border)] [background:var(--bs-surface)] p-3 [box-shadow:var(--bs-shadow)] backdrop-blur-md ${animCls}`}
    >
      <div className="h-10 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: toneBar }} />
      <div className="min-w-0 flex-1">
        {current.kicker && (
          <div className="text-[10px] font-black uppercase tracking-widest [color:var(--bs-accent-bright)]">
            {current.kicker}
          </div>
        )}
        <div className="truncate text-sm font-black [color:var(--bs-ink)]">{current.title}</div>
        {current.subtitle && (
          <div className="truncate text-xs font-medium [color:var(--bs-ink-muted)]">{current.subtitle}</div>
        )}
      </div>
    </div>
  );
}

export function BroadcastAttachmentOverlay({ state }: { state: BroadcastStudioState }) {
  const active =
    state.attachments.find((a) => a.id === state.graphics.activeAttachmentId) ?? null;
  const { mounted, phase, current } = useGraphicPresence(active !== null, active, 360);
  if (!mounted || !current) return null;

  const animCls = phase === "exiting" ? "bs-attach-out" : "bs-attach-in";
  const placementCls =
    current.placement === "fullscreen"
      ? "inset-0 flex items-center justify-center p-4"
      : current.placement === "top-right"
        ? "end-4 top-14 max-w-[220px]"
        : current.placement === "lower-third"
          ? "bottom-12 start-4 max-w-[360px]"
          : "bottom-8 left-1/2 -translate-x-1/2 max-w-[460px]";

  return (
    <div className={`pointer-events-none absolute z-30 ${placementCls}`}>
      <div className={`overflow-hidden rounded-xl ${animCls}`}>
        {current.mediaType === "video" ? (
          <video
            src={current.url}
            autoPlay
            loop
            muted
            playsInline
            className={current.placement === "fullscreen" ? "max-h-[82%] max-w-full rounded-xl object-contain" : "max-h-40 w-auto rounded-xl object-contain"}
          />
        ) : (
          <img
            src={current.url}
            alt={current.name}
            className={current.placement === "fullscreen" ? "max-h-[82%] max-w-full rounded-xl object-contain" : "max-h-40 w-auto rounded-xl object-contain"}
          />
        )}
      </div>
    </div>
  );
}