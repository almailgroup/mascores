import { createHmac, timingSafeEqual } from "node:crypto";

export type BroadcastTokenPayload = {
  matchId: string;
  exp: number;
  channelKey: string;
  allowSponsor: boolean;
};

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function signingSecret(): string {
  const seed =
    process.env["ADMIN_UNLOCK_PASSWORD"] ||
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!seed) throw new Error("Broadcast signing secret unavailable");
  return createHmac("sha256", seed).update("mas-broadcast-overlay-v1").digest("hex");
}

/** Deterministic private channel key per match so OBS and Admin Studio share one unguessable control topic. */
export function deriveBroadcastChannelKey(matchId: string): string {
  return createHmac("sha256", signingSecret()).update(`channel:${matchId}`).digest("hex").slice(0, 20);
}

export function signBroadcastOverlayToken(matchId: string, allowSponsor: boolean, nowMs = Date.now()): {
  token: string;
  channelKey: string;
  expiresAt: number;
} {
  const expiresAt = nowMs + TOKEN_TTL_MS;
  const channelKey = deriveBroadcastChannelKey(matchId);
  const payload: BroadcastTokenPayload = { matchId, exp: expiresAt, channelKey, allowSponsor };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", signingSecret()).update(encoded).digest("base64url");
  return { token: `${encoded}.${sig}`, channelKey, expiresAt };
}

export function verifyBroadcastOverlayToken(
  token: string,
  expectedMatchId: string,
  nowMs = Date.now(),
): { valid: true; payload: BroadcastTokenPayload } | { valid: false } {
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false };
  const [encoded, suppliedSig] = parts;
  if (!encoded || !suppliedSig) return { valid: false };
  try {
    const expectedSig = createHmac("sha256", signingSecret()).update(encoded).digest("base64url");
    const a = Buffer.from(suppliedSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { valid: false };
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<BroadcastTokenPayload>;
    if (
      typeof parsed.matchId !== "string" ||
      parsed.matchId !== expectedMatchId ||
      typeof parsed.exp !== "number" ||
      parsed.exp < nowMs ||
      typeof parsed.channelKey !== "string" ||
      parsed.channelKey.length < 8
    ) {
      return { valid: false };
    }
    return {
      valid: true,
      payload: {
        matchId: parsed.matchId,
        exp: parsed.exp,
        channelKey: parsed.channelKey,
        allowSponsor: parsed.allowSponsor === true,
      },
    };
  } catch {
    return { valid: false };
  }
}