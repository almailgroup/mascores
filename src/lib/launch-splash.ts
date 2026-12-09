import { useEffect, useState } from "react";

/**
 * Matches Capacitor's iOS launch splash (`launchShowDuration: 1200` +
 * `fadeOutDuration: 200`) plus a small transition margin so the native liquid
 * glass bar never appears while the launch intro is still visible.
 */
export const NATIVE_LAUNCH_SPLASH_MS = 1600;

const LAUNCH_DONE_KEY = "mas.launch.splash.done";

/** Milliseconds left before the native launch splash intro has finished. */
export function remainingLaunchSplashMs(elapsedMs: number, nativeApp: boolean, alreadyDone = false): number {
  if (!nativeApp || alreadyDone) return 0;
  const safeElapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  return Math.max(0, Math.ceil(NATIVE_LAUNCH_SPLASH_MS - safeElapsed));
}

/** Single source of truth for whether the bottom navigation bar may appear. */
export function shouldShowBottomNav(state: {
  mounted: boolean;
  langHydrated: boolean;
  translationReady: boolean;
  languageSwitching: boolean;
  launchSplashReady: boolean;
  onPrimary: boolean;
  firstRunActive: boolean;
  suspended: boolean;
}): boolean {
  return (
    state.mounted &&
    state.langHydrated &&
    state.translationReady &&
    !state.languageSwitching &&
    state.launchSplashReady &&
    state.onPrimary &&
    !state.firstRunActive &&
    !state.suspended
  );
}

/**
 * True immediately on the website. Inside the native app, stays false on cold
 * launch until the native splash intro window has elapsed once per session.
 */
let launchReadyOnce = false;

export function useLaunchSplashReady(mounted: boolean, nativeApp: boolean): boolean {
  const [ready, setReady] = useState(() => launchReadyOnce);
  useEffect(() => { if (ready) launchReadyOnce = true; }, [ready]);

  useEffect(() => {
    if (!mounted) return;
    if (!nativeApp) {
      setReady(true);
      return;
    }
    let alreadyDone = false;
    try {
      alreadyDone = sessionStorage.getItem(LAUNCH_DONE_KEY) === "1";
    } catch {
      /* storage may be unavailable */
    }
    const waitMs = remainingLaunchSplashMs(typeof performance !== "undefined" ? performance.now() : 0, true, alreadyDone);
    const markDone = () => {
      try {
        sessionStorage.setItem(LAUNCH_DONE_KEY, "1");
      } catch {
        /* storage may be unavailable */
      }
      setReady(true);
    };
    if (waitMs === 0) {
      markDone();
      return;
    }
    const timer = window.setTimeout(markDone, waitMs);
    return () => window.clearTimeout(timer);
  }, [mounted, nativeApp]);

  return ready;
}