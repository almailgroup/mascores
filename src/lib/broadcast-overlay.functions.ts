import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { canViewKuwaitAirways } from "./kuwait-airways-visibility";

const matchIdSchema = z.object({ matchId: z.string().uuid() });
const verifyTokenSchema = z.object({ matchId: z.string().uuid(), token: z.string().min(10).max(1024) });

/** Issues a 24-hour signed OBS Browser Source token after verifying the caller is an admin. */
export const createBroadcastOverlayAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => matchIdSchema.parse(input))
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

    const { signBroadcastOverlayToken } = await import("./broadcast-overlay.server");
    const signed = signBroadcastOverlayToken(data.matchId, allowSponsor);
    return { ...signed, allowSponsor };
  });

/** Validates an OBS Browser Source token so signed-out OBS instances can display an admin-authorized match overlay. */
export const verifyBroadcastOverlayAccess = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => verifyTokenSchema.parse(input))
  .handler(async ({ data }) => {
    const { verifyBroadcastOverlayToken } = await import("./broadcast-overlay.server");
    const result = verifyBroadcastOverlayToken(data.token, data.matchId);
    if (!result.valid) return { valid: false as const, channelKey: null, allowSponsor: false };
    return {
      valid: true as const,
      channelKey: result.payload.channelKey,
      allowSponsor: result.payload.allowSponsor,
    };
  });