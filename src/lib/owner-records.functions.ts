import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const restoreDeletedBatchSchema = z.object({
  batchId: z.number().int().positive(),
});

export const mergeRecordsSchema = z
  .object({
    kind: z.enum(["player", "team"]),
    keepId: z.string().uuid(),
    dropId: z.string().uuid(),
  })
  .refine((v) => v.keepId !== v.dropId, { message: "Pick two different records" });

/** Verifies main-admin access through the caller's own session before loading the privileged client. */
async function requireMainAdminClient(
  supabase: {
    rpc: (
      fn: "is_main_admin",
      args: { _uid: string },
    ) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;
  },
  userId: string,
) {
  const { data: allowed, error } = await supabase.rpc("is_main_admin", { _uid: userId });
  if (error || !allowed) throw new Error("Owner access only.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Restores a single recycle-bin deletion batch on the server after verifying main-admin ownership. */
export const restoreDeletedBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => restoreDeletedBatchSchema.parse(input))
  .handler(async ({ data, context }) => {
    const admin = await requireMainAdminClient(context.supabase, context.userId);
    const { data: count, error } = await admin.rpc("restore_deleted_batch", { _batch_id: data.batchId });
    if (error) throw new Error(error.message);
    return { count: count ?? 0 };
  });

/** Merges two duplicate player or team records on the server after verifying main-admin ownership. */
export const mergeRecords = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => mergeRecordsSchema.parse(input))
  .handler(async ({ data, context }) => {
    const admin = await requireMainAdminClient(context.supabase, context.userId);
    const { error } = await admin.rpc("merge_records", {
      _kind: data.kind,
      _keep: data.keepId,
      _drop: data.dropId,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const purgeDeletedSchema = z.object({
  /** One deletion to erase for good; leave out to empty the whole bin. */
  batchId: z.number().int().positive().optional(),
});

/** Erases recycle-bin entries for good, so they can never be restored. Main admin only. */
export const purgeDeleted = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => purgeDeletedSchema.parse(input))
  .handler(async ({ data, context }) => {
    const admin = await requireMainAdminClient(context.supabase, context.userId);
    const query = admin.from("deleted_records").delete({ count: "exact" });
    const { error, count } = data.batchId ? await query.eq("batch_id", data.batchId) : await query.gt("id", 0);
    if (error) throw new Error(error.message);
    return { count: count ?? 0 };
  });
