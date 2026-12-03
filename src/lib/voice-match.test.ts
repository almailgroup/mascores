import { describe, expect, it } from "vitest";
import { isVoiceFinishedStatus, isVoiceLiveStatus } from "./voice-match";

describe("Voice match picker statuses", () => {
  it("does not label completed penalty results as live", () => {
    expect(isVoiceLiveStatus("pen")).toBe(false);
    expect(isVoiceFinishedStatus("pen")).toBe(true);
  });

  it("keeps active play and interval states live", () => {
    expect(isVoiceLiveStatus("live")).toBe(true);
    expect(isVoiceLiveStatus("ht")).toBe(true);
    expect(isVoiceLiveStatus("et")).toBe(true);
    expect(isVoiceLiveStatus("ft")).toBe(false);
  });
});
