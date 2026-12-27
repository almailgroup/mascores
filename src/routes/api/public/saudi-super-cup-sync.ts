import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

const inputSchema = z.object({
  competition: z.literal("saudi-super-cup"),
  force: z.boolean().optional(),
  match: z.string().uuid().optional(),
}).strict();

export const Route = createFileRoute("/api/public/saudi-super-cup-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authError = await authenticateCronRequest(request);
        if (authError) return authError;
        let input: z.infer<typeof inputSchema>;
        try {
          input = inputSchema.parse(await request.json());
        } catch {
          return Response.json({ ok: false, error: "Invalid request" }, { status: 400 });
        }
        try {
          const [{ supabaseAdmin }, { runSaudiSuperCupSync }] = await Promise.all([
            import("@/integrations/supabase/client.server"),
            import("@/lib/saudi-super-cup-sync.server"),
          ]);
          const result = await runSaudiSuperCupSync(supabaseAdmin, { ...(input.force == null ? {} : { force: input.force }), ...(input.match ? { matchId: input.match } : {}) });
          return Response.json({ ok: result.errors === 0, ...result });
        } catch (error) {
          console.error("[saudi-sync] Scheduled run failed", error instanceof Error ? error.message : error);
          return Response.json({ ok: false, error: "Sync unavailable" }, { status: 502 });
        }
      },
    },
  },
});
