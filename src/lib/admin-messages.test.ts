import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(new URL("../../drizzle/migrations/0097_admin_messages_inbox.sql", import.meta.url), "utf8");
const forward = migration.split("CREATE OR REPLACE FUNCTION public.forward_admin_note")[1] ?? "";

describe("admin note delivery contract", () => {
  it("routes forwards to the admin inbox, never Voice", () => {
    expect(forward).toContain("INSERT INTO public.admin_messages");
    expect(forward).not.toContain("voice_direct_messages");
  });
  it("keeps note text and photos together in the same inbox message", () => {
    expect(forward).toContain("sender_avatar,body,photo_paths)");
    expect(forward).toContain("_avatar,_body,COALESCE(_photo_paths,'{}')");
    expect(forward).not.toContain("left(_body");
  });
  it("allows only the note owner to forward and recipients to read", () => {
    expect(forward).toContain("WHERE id = _note AND created_by = _uid");
    expect(migration).toContain('FOR SELECT TO authenticated USING (recipient_id = (SELECT auth.uid()) AND (SELECT public.is_main_admin((SELECT auth.uid()))))');
    expect(migration).toContain("GRANT UPDATE (read_at)");
    expect(migration).not.toContain("GRANT INSERT");
  });
});
