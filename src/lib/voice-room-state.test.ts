import { describe, expect, it } from "vitest";
import { clearVoiceRoomDismissed, isRoomAlreadyGoneError, isVoiceRoomDismissed, markVoiceRoomDismissed, shouldHideVoiceHubNav, shouldShowVoiceNav } from "./voice-room-state";

describe("voice room dismissal state", () => {
  it("remembers deleted rooms across back navigation in the same session", () => {
    clearVoiceRoomDismissed();
    expect(isVoiceRoomDismissed("room-1")).toBe(false);
    markVoiceRoomDismissed("room-1");
    expect(isVoiceRoomDismissed("room-1")).toBe(true);
    clearVoiceRoomDismissed("room-1");
    expect(isVoiceRoomDismissed("room-1")).toBe(false);
  });

  it("recognizes already-deleted room errors so deletion never loops", () => {
    expect(isRoomAlreadyGoneError("Only the room host can delete this room")).toBe(true);
    expect(isRoomAlreadyGoneError("Network timeout")).toBe(false);
  });
});

describe("voice tab bar visibility", () => {
  it("hides the Voice tab bar while a call is running", () => {
    expect(shouldShowVoiceNav({ live: true, joined: true })).toBe(false);
  });

  it("keeps the Voice tab bar while listening or after the room ends", () => {
    expect(shouldShowVoiceNav({ live: true, joined: false })).toBe(true);
    expect(shouldShowVoiceNav({ live: false, joined: true })).toBe(true);
    expect(shouldShowVoiceNav({ live: false, joined: false })).toBe(true);
  });

  it("hides the Voice hub bottom bar while creating a new room", () => {
    expect(shouldHideVoiceHubNav({ creating: true, section: "live", inConversation: false })).toBe(true);
    expect(shouldHideVoiceHubNav({ creating: false, section: "live", inConversation: false })).toBe(false);
  });

  it("hides the Voice hub bottom bar inside a direct-message conversation", () => {
    expect(shouldHideVoiceHubNav({ creating: false, section: "messages", inConversation: true })).toBe(true);
    expect(shouldHideVoiceHubNav({ creating: false, section: "messages", inConversation: false })).toBe(false);
  });
});