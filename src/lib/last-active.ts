import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

const EVERY_MS = 5 * 60_000;
let lastSent = 0;

/** True when enough time has passed since the last report; keeps page changes from writing on every screen. */
export function shouldReportActivity(lastSentAt: number, now: number, minGapMs = 60_000): boolean {
  return now - lastSentAt >= minGapMs;
}

/**
 * Tells the backend a signed-in person has the app open. Runs once for the whole app, on every page,
 * and counts simply opening it: on launch, on sign-in, on coming back to the app, and every few minutes in view.
 */
export function useLastActiveHeartbeat() {
  useEffect(() => {
    let signedIn = false;
    const report = () => {
      if (!signedIn || document.visibilityState === "hidden" || !shouldReportActivity(lastSent, Date.now())) return;
      lastSent = Date.now();
      void supabase.rpc("touch_last_active").then(({ error }) => { if (error) lastSent = 0; });
    };
    void supabase.auth.getSession().then(({ data }) => { signedIn = !!data.session; report(); });
    const { data: auth } = supabase.auth.onAuthStateChange((_event, session) => {
      const was = signedIn;
      signedIn = !!session;
      if (signedIn && !was) lastSent = 0;
      // Deferred: the auth callback must not await another backend call.
      window.setTimeout(report, 0);
    });
    const timer = window.setInterval(report, EVERY_MS);
    document.addEventListener("visibilitychange", report);
    window.addEventListener("focus", report);
    window.addEventListener("pageshow", report);
    document.addEventListener("resume", report);
    return () => {
      auth.subscription.unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", report);
      window.removeEventListener("focus", report);
      window.removeEventListener("pageshow", report);
      document.removeEventListener("resume", report);
    };
  }, []);
}
