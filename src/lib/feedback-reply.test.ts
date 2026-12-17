import { describe, expect, it } from "vitest";
import { isUnseenReply } from "./feedback-reply";

const now = new Date("2026-12-18T12:00:00Z").getTime();

describe("feedback reply pop-up", () => {
  it("shows a fresh reply that this device has not shown yet", () => {
    expect(isUnseenReply("2026-12-18T10:00:00Z", null, now)).toBe(true);
    expect(isUnseenReply("2026-12-18T10:00:00Z", "2026-12-17T10:00:00Z", now)).toBe(true);
  });
  it("stays quiet once the reply was shown, when there is no reply, or when it is old", () => {
    expect(isUnseenReply("2026-12-18T10:00:00Z", "2026-12-18T10:00:00Z", now)).toBe(false);
    expect(isUnseenReply(null, null, now)).toBe(false);
    expect(isUnseenReply("2026-11-01T10:00:00Z", null, now)).toBe(false);
  });
});
