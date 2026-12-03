import { describe, expect, it } from "vitest";
import { shouldUseIOSGlass } from "./native-notify";

describe("iOS-app-only liquid glass", () => {
  it("enables glass for the installed iOS app, including older wrappers reporting web", () => {
    expect(shouldUseIOSGlass(true, "ios", "iPhone")).toBe(true);
    expect(shouldUseIOSGlass(true, "web", "iPhone")).toBe(true);
  });

  it("keeps Safari and the website on standard navigation", () => {
    expect(shouldUseIOSGlass(false, "web", "iPhone")).toBe(false);
    expect(shouldUseIOSGlass(false, "web", "Macintosh")).toBe(false);
    expect(shouldUseIOSGlass(false, "ios", "iPhone")).toBe(false);
  });

  it("excludes Android even when its wrapper reports a different platform", () => {
    expect(shouldUseIOSGlass(true, "android", "Mobile")).toBe(false);
    expect(shouldUseIOSGlass(true, "web", "Mozilla/5.0 (Linux; Android 16)")).toBe(false);
    expect(shouldUseIOSGlass(true, "ios", "ANDROID")).toBe(false);
  });
});