import { createHmac, timingSafeEqual } from "node:crypto";

export type StudioTokenPayload = {
  sessionId: string;
  exp: number;
  channelKey: string;
  allowSponsor: boolean;
};

const STUDIO_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function studioSigningSecret(): string {
  const seed =
    process.env["ADMIN_UNLOCK_PASSWORD"] ||
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!seed) throw new Error("Studio signing secret unavailable");
  return createHmac("sha256", seed).update("mas-broadcast-studio-v1").digest("hex");
}

export function deriveStudioChannelKey(sessionId: string): string {
  return createHmac("sha256", studioSigningSecret()).update(`studio-channel:${sessionId}`).digest("hex").slice(0, 22);
}

export function signStudioToken(
  sessionId: string,
  allowSponsor: boolean,
  nowMs = Date.now(),
): { token: string; channelKey: string; expiresAt: number } {
  const expiresAt = nowMs + STUDIO_TOKEN_TTL_MS;
  const channelKey = deriveStudioChannelKey(sessionId);
  const payload: StudioTokenPayload = { sessionId, exp: expiresAt, channelKey, allowSponsor };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", studioSigningSecret()).update(encoded).digest("base64url");
  return { token: `${encoded}.${sig}`, channelKey, expiresAt };
}

export function verifyStudioToken(
  token: string,
  expectedSessionId: string,
  nowMs = Date.now(),
): { valid: true; payload: StudioTokenPayload } | { valid: false } {
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false };
  const [encoded, suppliedSig] = parts;
  if (!encoded || !suppliedSig) return { valid: false };
  try {
    const expectedSig = createHmac("sha256", studioSigningSecret()).update(encoded).digest("base64url");
    const a = Buffer.from(suppliedSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { valid: false };
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<StudioTokenPayload>;
    if (
      typeof parsed.sessionId !== "string" ||
      parsed.sessionId !== expectedSessionId ||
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
        sessionId: parsed.sessionId,
        exp: parsed.exp,
        channelKey: parsed.channelKey,
        allowSponsor: parsed.allowSponsor === true,
      },
    };
  } catch {
    return { valid: false };
  }
}