import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  teamBroadcastCode,
  countTeamRedCards,
  formatOverlayClock,
  buildBroadcastOverlayUrl,
  parseBroadcastOverlayParams,
  DEFAULT_BROADCAST_CONFIG,
} from "./broadcast-overlay";
import { signBroadcastOverlayToken, verifyBroadcastOverlayToken } from "./broadcast-overlay.server";

describe("broadcast overlay helpers", () => {
  it("builds clean 3-letter TV team codes from club names and short names", () => {
    expect(teamBroadcastCode({ name: "Al Qadsia", name_ar: "القادسية", short_name: null }, "en")).toBe("QAD");
    expect(teamBroadcastCode({ name: "Kuwait SC", name_ar: "الكويت", short_name: null }, "en")).toBe("KUW");
    expect(teamBroadcastCode({ name: "Al Arabi", name_ar: "العربي", short_name: "ARB" }, "en")).toBe("ARB");
    expect(teamBroadcastCode({ name: "Al Arabi", name_ar: "العربي", short_name: "ARB" }, "ar")).toBe("العربي");
  });

  it("counts active red cards and subtracts cancelled reds", () => {
    const events = [
      { team_id: "h", type: "red" },
      { team_id: "h", type: "second_yellow" },
      { team_id: "h", type: "red_cancelled" },
      { team_id: "a", type: "yellow" },
      { team_id: "a", type: "red_cancelled" },
    ];
    expect(countTeamRedCards(events, "h")).toBe(1);
    expect(countTeamRedCards(events, "a")).toBe(0);
  });

  it("formats live stoppage time and status labels accurately", () => {
    const stoppage = formatOverlayClock({ status: "live", period: "1h", kickoff_at: null, timer_running: true }, 2765, "en");
    expect(stoppage).toEqual({ clock: "45+2'", badge: "1ST", isLive: true, isStoppage: true });
    const ht = formatOverlayClock({ status: "ht", period: "1h", kickoff_at: null, timer_running: false }, 2700, "ar");
    expect(ht.clock).toBe("شوط");
    expect(ht.isLive).toBe(false);
  });

  it("round-trips OBS overlay URL configuration parameters", () => {
    const url = buildBroadcastOverlayUrl(
      "https://mascores.live",
      "11111111-1111-4111-8111-111111111111",
      { ...DEFAULT_BROADCAST_CONFIG, format: "9x16", card: "lineups", lineupSide: "home", lang: "ar", showSponsor: true },
      "tok.sig",
    );
    const parsed = parseBroadcastOverlayParams(new URL(url).search);
    expect(parsed.token).toBe("tok.sig");
    expect(parsed.config.format).toBe("9x16");
    expect(parsed.config.card).toBe("lineups");
    expect(parsed.config.lineupSide).toBe("home");
    expect(parsed.config.lang).toBe("ar");
    expect(parsed.config.showSponsor).toBe(true);
  });
});

describe("broadcast overlay signed tokens", () => {
  const prevSecret = process.env["ADMIN_UNLOCK_PASSWORD"];
  beforeEach(() => { process.env["ADMIN_UNLOCK_PASSWORD"] = "test-secret-key"; });
  afterEach(() => {
    if (prevSecret === undefined) delete process.env["ADMIN_UNLOCK_PASSWORD"];
    else process.env["ADMIN_UNLOCK_PASSWORD"] = prevSecret;
  });

  it("accepts a valid token for its match and rejects wrong match, tampering, or expiry", () => {
    const matchId = "11111111-1111-4111-8111-111111111111";
    const otherId = "22222222-2222-4222-8222-222222222222";
    const now = 1_700_000_000_000;
    const signed = signBroadcastOverlayToken(matchId, true, now);
    const ok = verifyBroadcastOverlayToken(signed.token, matchId, now + 60_000);
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.payload.channelKey).toBe(signed.channelKey);
      expect(ok.payload.allowSponsor).toBe(true);
    }
    expect(verifyBroadcastOverlayToken(signed.token, otherId, now + 60_000).valid).toBe(false);
    expect(verifyBroadcastOverlayToken(`${signed.token}x`, matchId, now + 60_000).valid).toBe(false);
    expect(verifyBroadcastOverlayToken(signed.token, matchId, now + 25 * 60 * 60 * 1000).valid).toBe(false);
  });
});