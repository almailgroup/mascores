import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

const EVERY_MS = 5 * 60_000;
let lastSent = 0;

/** True when enough time has passed since the last report; keeps page changes from writing on every screen. */
export function shouldReportActivity(lastSentAt: number, now: number, minGapMs = 60_000): boolean {
  return now - lastSentAt >= minGapMs;
}

/** Tells the backend this signed-in person is using the app: on open, on return to the app, and every few minutes while it is in view. */
export function useLastActiveHeartbeat(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    const report = () => {
      if (document.visibilityState !== "visible" || !shouldReportActivity(lastSent, Date.now())) return;
      lastSent = Date.now();
      void supabase.rpc("touch_last_active").then(({ error }) => { if (error) lastSent = 0; });
    };
    report();
    const timer = window.setInterval(report, EVERY_MS);
    document.addEventListener("visibilitychange", report);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", report); };
  }, [userId]);
}
