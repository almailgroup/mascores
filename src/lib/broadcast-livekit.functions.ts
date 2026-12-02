import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

const sessionSchema = z.object({
  sessionId: z.string().regex(/^[a-zA-Z0-9_-]{3,64}$/),
});

const b64url = (bytes: Uint8Array | string) => {
  const raw = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let s = "";
  raw.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function signLiveKitJwt(opts: {
  key: string;
  secret: string;
  identity: string;
  room: string;
  canPublish: boolean;
  sources?: string[];
}) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({
    iss: opts.key,
    sub: opts.identity,
    nbf: now - 10,
    exp: now + 6 * 3600,
    video: {
      room: opts.room,
      roomJoin: true,
      canPublish: opts.canPublish,
      canSubscribe: true,
      canPublishData: false,
      ...(opts.sources ? { canPublishSources: opts.sources } : {}),
    },
  }));
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(opts.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(`${header}.${payload}`)),
  );
  return `${header}.${payload}.${b64url(sig)}`;
}

/** Admin-only: issues a LiveKit camera + microphone publisher token for direct in-app broadcasting. */
export const getBroadcastPublishToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => sessionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const url = process.env["LIVEKIT_URL"];
    const key = process.env["LIVEKIT_API_KEY"];
    const secret = process.env["LIVEKIT_API_SECRET"];
    if (!url || !key || !secret) {
      return { ok: false as const, error: "Live streaming service is not configured." };
    }
    const { data: adminRow, error } = await context.supabase
      .from("admins")
      .select("user_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error || !adminRow) return { ok: false as const, error: "Admin access required." };

    const token = await signLiveKitJwt({
      key,
      secret,
      identity: `host-${context.userId}`,
      room: `broadcast-${data.sessionId}`,
      canPublish: true,
      sources: ["camera", "microphone", "screen_share", "screen_share_audio"],
    });
    return { ok: true as const, url, token };
  });

/** Public viewer endpoint: issues a subscribe-only LiveKit token for an active live broadcast. */
export const getBroadcastWatchToken = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => sessionSchema.parse(input))
  .handler(async ({ data }) => {
    const url = process.env["LIVEKIT_URL"];
    const key = process.env["LIVEKIT_API_KEY"];
    const secret = process.env["LIVEKIT_API_SECRET"];
    if (!url || !key || !secret) {
      return { ok: false as const, error: "Live streaming service is not configured." };
    }
    const supaUrl = process.env["SUPABASE_URL"];
    const supaKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!supaUrl || !supaKey) {
      return { ok: false as const, error: "Broadcast database unavailable." };
    }
    const supabasePublic = createClient<Database>(supaUrl, supaKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (supaKey.startsWith("sb_") && h.get("Authorization") === `Bearer ${supaKey}`) h.delete("Authorization");
          h.set("apikey", supaKey);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data: liveRow } = await supabasePublic
      .from("live_broadcasts")
      .select("session_id, status")
      .eq("session_id", data.sessionId)
      .eq("status", "live")
      .maybeSingle();
    if (!liveRow) return { ok: false as const, error: "This broadcast is currently offline." };

    const viewerId = `viewer-${crypto.randomUUID().slice(0, 12)}`;
    const token = await signLiveKitJwt({
      key,
      secret,
      identity: viewerId,
      room: `broadcast-${data.sessionId}`,
      canPublish: false,
    });
    return { ok: true as const, url, token };
  });