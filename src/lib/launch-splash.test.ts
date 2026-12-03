import { describe, expect, it } from "vitest";
import { NATIVE_LAUNCH_SPLASH_MS, remainingLaunchSplashMs, shouldShowBottomNav } from "./launch-splash";

describe("launch splash bottom-bar gating", () => {
  it("waits out the remaining native launch splash window on fast cold starts", () => {
    expect(NATIVE_LAUNCH_SPLASH_MS).toBe(1600);
    expect(remainingLaunchSplashMs(400, true, false)).toBe(1200);
    expect(remainingLaunchSplashMs(0, true, false)).toBe(1600);
    expect(remainingLaunchSplashMs(1600, true, false)).toBe(0);
    expect(remainingLaunchSplashMs(2200, true, false)).toBe(0);
  });

  it("does not wait on the website or after the launch splash already finished", () => {
    expect(remainingLaunchSplashMs(100, false, false)).toBe(0);
    expect(remainingLaunchSplashMs(100, true, true)).toBe(0);
  });

  it("hides the liquid glass bar until intro, language hydration, loading, and first-run setup finish", () => {
    const readyState = {
      mounted: true,
      langHydrated: true,
      translationReady: true,
      languageSwitching: false,
      launchSplashReady: true,
      onPrimary: true,
      firstRunActive: false,
      suspended: false,
    };
    expect(shouldShowBottomNav(readyState)).toBe(true);
    expect(shouldShowBottomNav({ ...readyState, launchSplashReady: false })).toBe(false);
    expect(shouldShowBottomNav({ ...readyState, langHydrated: false })).toBe(false);
    expect(shouldShowBottomNav({ ...readyState, translationReady: false })).toBe(false);
    expect(shouldShowBottomNav({ ...readyState, languageSwitching: true })).toBe(false);
    expect(shouldShowBottomNav({ ...readyState, firstRunActive: true })).toBe(false);
    expect(shouldShowBottomNav({ ...readyState, suspended: true })).toBe(false);
    expect(shouldShowBottomNav({ ...readyState, onPrimary: false })).toBe(false);
  });
});