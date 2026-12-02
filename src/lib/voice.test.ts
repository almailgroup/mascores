import { describe, expect, it } from "vitest";
import { extractInviteCode, isValidInviteCode } from "./voice";

describe("voice room invite code parsing", () => {
  it("accepts standard 6-character invite codes regardless of case or spacing", () => {
    expect(extractInviteCode("  ba522f  ")).toBe("BA522F");
    expect(extractInviteCode("ba5-22f")).toBe("BA522F");
    expect(isValidInviteCode("BA522F")).toBe(true);
  });

  it("extracts the code from full invite links", () => {
    expect(extractInviteCode("https://mascores.live/voice?code=28fb67")).toBe("28FB67");
    expect(extractInviteCode("https://mascores.live/voice/123?code=D2FC8C&ref=share")).toBe("D2FC8C");
    expect(isValidInviteCode("https://mascores.live/voice?code=28fb67")).toBe(true);
  });

  it("rejects empty or too-short codes", () => {
    expect(extractInviteCode("")).toBe("");
    expect(isValidInviteCode("ABC")).toBe(false);
    expect(isValidInviteCode("12345")).toBe(false);
  });
});