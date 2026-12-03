import { describe, expect, it } from "vitest";
import { shouldMinimizeForAndroidBack } from "./android-back";

describe("Android system back", () => {
  it("minimizes from Home even when the WebView has old in-app history", () => {
    expect(shouldMinimizeForAndroidBack("/", true)).toBe(true);
    expect(shouldMinimizeForAndroidBack("/", false)).toBe(true);
  });

  it("uses normal in-app back on detail pages when history exists", () => {
    expect(shouldMinimizeForAndroidBack("/voice", true)).toBe(false);
    expect(shouldMinimizeForAndroidBack("/matches/123", true)).toBe(false);
    expect(shouldMinimizeForAndroidBack("/matches/123", false)).toBe(true);
  });
});
