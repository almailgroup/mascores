import { describe, expect, it } from "vitest";
import {
  buildLiveWatchUrl,
  buildStudioOverlayUrl,
  computeStudioClockSeconds,
  createDefaultStudioState,
  detectVideoKind,
  FORMATION_COORDS,
  formatStudioClock,
  parseStudioOverlayParams,
  resolveCameraByCode,
  resolveCameraByHotkey,
  sanitizeStudioState,
  STUDIO_FORMATIONS,
} from "./broadcast-studio";
import { signStudioToken, verifyStudioToken } from "./broadcast-studio.server";

describe("Broadcast Production Studio rules", () => {
  it("provides 11 valid pitch coordinates for every supported formation", () => {
    for (const f of STUDIO_FORMATIONS) {
      const slots = FORMATION_COORDS[f];
      expect(slots).toHaveLength(11);
      for (const s of slots) {
        expect(s.x).toBeGreaterThanOrEqual(5);
        expect(s.x).toBeLessThanOrEqual(95);
        expect(s.y).toBeGreaterThanOrEqual(10);
        expect(s.y).toBeLessThanOrEqual(95);
      }
    }
  });

  it("resolves camera shortcodes (c1-c4, bench, var, rep) and keyboard hotkeys", () => {
    const { cameras } = createDefaultStudioState();
    expect(resolveCameraByCode(cameras, "c1")?.badge).toBe("CAM 1");
    expect(resolveCameraByCode(cameras, "BENCH")?.badge).toBe("BENCH");
    expect(resolveCameraByCode(cameras, "var")?.badge).toBe("VAR");
    expect(resolveCameraByCode(cameras, "rep")?.badge).toBe("REPLAY");
    expect(resolveCameraByCode(cameras, "replay")?.badge).toBe("REPLAY");
    expect(resolveCameraByCode(cameras, "unknown")).toBeNull();

    expect(resolveCameraByHotkey(cameras, "2")?.code).toBe("c2");
    expect(resolveCameraByHotkey(cameras, "V")?.code).toBe("var");
    expect(resolveCameraByHotkey(cameras, "R")?.code).toBe("rep");
  });

  it("computes live clock, stoppage time, and bilingual period badges", () => {
    const base = { seconds: 44 * 60 + 50, running: true, startedAt: 10_000, period: "1H" as const, stoppage: 3 };
    expect(computeStudioClockSeconds(base, 25_000)).toBe(45 * 60 + 5);
    const en = formatStudioClock(base, 25_000, "en");
    expect(en).toEqual({ clockText: "45:05", badge: "1ST", isLive: true, stoppageText: "+3" });
    const ar = formatStudioClock({ ...base, period: "HT", running: false }, 25_000, "ar");
    expect(ar.clockText).toBe("شوط");
    expect(ar.isLive).toBe(false);
  });

  it("detects YouTube, HLS (.m3u8), and direct MP4 video feeds", () => {
    const yt = detectVideoKind("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(yt?.kind).toBe("youtube");
    expect(yt?.src).toContain("youtube.com/embed/dQw4w9WgXcQ");

    expect(detectVideoKind("https://stream.example.com/live/master.m3u8")?.kind).toBe("hls");
    expect(detectVideoKind("/broadcast-test-match.mp4")?.kind).toBe("video");
    expect(detectVideoKind("   ")).toBeNull();
  });

  it("builds and parses standalone OBS overlay URLs safely", () => {
    const url = buildStudioOverlayUrl("https://mascores.live/", "pro-league-1", "tok123", "9x16", "ar", "transparent");
    expect(url).toBe("https://mascores.live/broadcast/overlay?session=pro-league-1&token=tok123&format=9x16&lang=ar");
    const parsed = parseStudioOverlayParams(url.split("?")[1] ?? "");
    expect(parsed).toEqual({
      sessionId: "pro-league-1",
      token: "tok123",
      format: "9x16",
      lang: "ar",
      backdrop: "transparent",
    });
  });

  it("sanitizes partial or corrupted saved states without losing defaults", () => {
    const cleaned = sanitizeStudioState({ home: { name: "Al Arabi", score: 2 }, theme: "gulf-classic" });
    expect(cleaned.home.name).toBe("Al Arabi");
    expect(cleaned.home.score).toBe(2);
    expect(cleaned.home.starters).toHaveLength(11);
    expect(cleaned.theme).toBe("gulf-classic");
    expect(cleaned.cameras.length).toBeGreaterThanOrEqual(6);
    expect(cleaned.stats.possessionHome).toBe(56);
    expect(cleaned.penalties.home).toHaveLength(5);
    expect(cleaned.ticker.label).toBe("LIVE DESK");
  });

  it("builds direct in-app live watch links without OBS parameters", () => {
    expect(buildLiveWatchUrl("https://mascores.live/", "match-live-1")).toBe("https://mascores.live/live/match-live-1");
  });

  it("signs and verifies standalone OBS tokens and rejects tampering or wrong sessions", () => {
    process.env["ADMIN_UNLOCK_PASSWORD"] = "test-studio-secret-only";
    const now = 1_700_000_000_000;
    const signed = signStudioToken("studio-main", true, now);
    const ok = verifyStudioToken(signed.token, "studio-main", now + 1000);
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.payload.allowSponsor).toBe(true);
      expect(ok.payload.channelKey).toBe(signed.channelKey);
    }
    expect(verifyStudioToken(signed.token, "other-session", now + 1000).valid).toBe(false);
    expect(verifyStudioToken(`${signed.token}x`, "studio-main", now + 1000).valid).toBe(false);
    expect(verifyStudioToken(signed.token, "studio-main", now + 48 * 60 * 60 * 1000).valid).toBe(false);
  });
});