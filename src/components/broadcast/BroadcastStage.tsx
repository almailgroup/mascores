import { useEffect, useState } from "react";
import logoDark from "@/assets/logo-mark-dark.png";
import type { BroadcastStudioState } from "@/lib/broadcast-studio";
import { BroadcastVideoLayer } from "./BroadcastVideoLayer";
import { BroadcastScorebug } from "./BroadcastScorebug";
import { BroadcastTacticalLineup } from "./BroadcastTacticalLineup";
import { BroadcastGoalStinger } from "./BroadcastGoalStinger";
import { BroadcastNewsTicker, BroadcastPenaltyBar, BroadcastStatsCard } from "./BroadcastProOverlays";
import {
  BroadcastAttachmentOverlay,
  BroadcastCameraBug,
  BroadcastCommentatorCard,
  BroadcastEventLowerThird,
  BroadcastTvWipe,
} from "./BroadcastLowerThirds";

export function BroadcastStage({
  state,
  allowSponsor,
  showVideoControls = false,
  forceBackdrop,
  liveStream = null,
  cameraZoom = 1,
  muteStream = true,
  className = "",
}: {
  state: BroadcastStudioState;
  allowSponsor: boolean;
  showVideoControls?: boolean;
  forceBackdrop?: BroadcastStudioState["backdrop"];
  liveStream?: MediaStream | null;
  cameraZoom?: number;
  muteStream?: boolean;
  className?: string;
}) {
  const [nowMs, setNowMs] = useState<number>(state.clock.startedAt ?? 0);

  useEffect(() => {
    setNowMs(Date.now());
    if (!state.clock.running) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [state.clock.running, state.clock.startedAt, state.clock.seconds]);

  const vertical = state.format === "9x16";
  const ar = state.lang === "ar";

  return (
    <div
      data-bs-theme={state.theme}
      dir={ar ? "rtl" : "ltr"}
      className={`broadcast-studio-stage relative overflow-hidden select-none ${
        vertical ? "aspect-[9/16]" : "aspect-video"
      } ${className}`}
    >
      {/* Layer 0: Simulated test match video / custom feed / transparent OBS alpha */}
      <BroadcastVideoLayer
        state={state}
        showControls={showVideoControls}
        liveStream={liveStream}
        cameraZoom={cameraZoom}
        muteStream={muteStream}
        {...(forceBackdrop ? { forceBackdrop } : {})}
      />

      {/* Layer 1: Top HUD (Scorebug + Camera/Replay Bug) */}
      <div
        className={`pointer-events-none absolute inset-x-2 top-2 z-20 flex gap-1.5 sm:inset-x-5 sm:top-4 sm:gap-2 ${
          vertical ? "flex-col items-center" : "items-start justify-between"
        }`}
      >
        <div className={`flex max-w-full flex-col gap-1.5 ${vertical ? "items-center" : "items-start"}`}>
          <BroadcastScorebug state={state} nowMs={nowMs} allowSponsor={allowSponsor} />
          <BroadcastPenaltyBar state={state} />
        </div>
        <BroadcastCameraBug state={state} />
      </div>

      {/* Layer 2: Tactical Lineup Pitch / Split XI / Scrolling Ticker */}
      <BroadcastTacticalLineup state={state} />
      <BroadcastStatsCard state={state} />

      {/* Layer 3: Lower-Thirds Stack (Commentator & Match Events) */}
      <div
        className={`pointer-events-none absolute z-20 flex flex-col gap-2 ${
          showVideoControls || state.graphics.showTicker ? "bottom-12" : "bottom-3 sm:bottom-4"
        } ${vertical ? "inset-x-2.5 items-center" : "start-2.5 items-start sm:start-5"}`}
      >
        <BroadcastEventLowerThird state={state} />
        <BroadcastCommentatorCard state={state} />
      </div>

      {/* Layer 3.5: Breaking News / Live Ticker */}
      <BroadcastNewsTicker state={state} raised={showVideoControls} />

      {/* Layer 4: Watermark */}
      {state.graphics.showWatermark && (
        <div
          className={`pointer-events-none absolute z-10 flex items-center gap-1.5 rounded-full border [border-color:var(--bs-border)] [background:var(--bs-surface-strong)] px-2.5 py-1 opacity-85 ${
            showVideoControls || state.graphics.showTicker ? "bottom-12 end-2.5 sm:end-3" : "bottom-3 end-3 sm:bottom-4 sm:end-4"
          }`}
        >
          <img src={logoDark} alt="MaScores" className="h-3.5 w-3.5 object-contain" />
          <span className="text-[10px] font-black tracking-wider [color:var(--bs-ink)]">MaScores</span>
        </div>
      )}

      {/* Layer 5: Custom Attached Media / Animation */}
      <BroadcastAttachmentOverlay state={state} />

      {/* Layer 6: Goal Stinger Takeover */}
      <BroadcastGoalStinger state={state} />

      {/* Layer 7: Replay / VAR / Camera TV Wipe Transition */}
      <BroadcastTvWipe
        wipeToken={state.graphics.wipeToken}
        label={state.graphics.wipeLabel}
        tone={state.graphics.wipeTone}
      />
    </div>
  );
}