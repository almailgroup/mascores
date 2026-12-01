import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { canViewKuwaitAirways } from "./kuwait-airways-visibility";

const sessionSchema = z.object({
  sessionId: z.string().regex(/^[a-zA-Z0-9_-]{3,64}$/),
});

const verifySchema = z.object({
  sessionId: z.string().regex(/^[a-zA-Z0-9_-]{3,64}$/),
  token: z.string().min(10).max(1024),
});

/** Issues a 24-hour signed OBS Browser Source token for the standalone Broadcast Studio. */
export const createStudioAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => sessionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: adminRow, error } = await context.supabase
      .from("admins")
      .select("user_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error || !adminRow) throw new Error("Admin access required.");

    const [{ data: isMainAdmin }, { data: authData }] = await Promise.all([
      context.supabase.rpc("is_main_admin", { _uid: context.userId }),
      context.supabase.auth.getUser(),
    ]);
    const verifiedUser = authData.user
      ? {
          ...(authData.user.email ? { email: authData.user.email } : {}),
          ...(authData.user.email_confirmed_at ? { email_confirmed_at: authData.user.email_confirmed_at } : {}),
        }
      : null;
    const allowSponsor = canViewKuwaitAirways(verifiedUser, Boolean(isMainAdmin));

    const { signStudioToken } = await import("./broadcast-studio.server");
    const signed = signStudioToken(data.sessionId, allowSponsor);
    return { ...signed, allowSponsor };
  });

/** Verifies a standalone Broadcast Studio OBS Browser Source token. */
export const verifyStudioAccess = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => verifySchema.parse(input))
  .handler(async ({ data }) => {
    const { verifyStudioToken } = await import("./broadcast-studio.server");
    const result = verifyStudioToken(data.token, data.sessionId);
    if (!result.valid) return { valid: false as const, channelKey: null, allowSponsor: false };
    return {
      valid: true as const,
      channelKey: result.payload.channelKey,
      allowSponsor: result.payload.allowSponsor,
    };
  });