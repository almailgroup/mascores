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


const conversations = readFileSync(new URL("../../drizzle/migrations/0112_admin_note_replies_and_conversations.sql", import.meta.url), "utf8");
const reply = conversations.split("CREATE FUNCTION public.reply_admin_note")[1]?.split("REVOKE ALL")[0] ?? "";
const chat = conversations.split("CREATE FUNCTION public.send_admin_chat")[1]?.split("REVOKE ALL")[0] ?? "";

describe("written admin replies and conversations", () => {
  it("only lets the main-admin recipient write an answer to a note", () => {
    expect(reply).toContain("NOT public.is_main_admin(uid)");
    expect(reply).toContain("recipient_id=uid AND message_kind='note'");
    expect(reply).toContain("reply_text=btrim(_body)");
    expect(reply).not.toContain("UPDATE public.admin_notes");
  });
  it("stores chat messages separately and never sends them to Notes or Voice", () => {
    expect(chat).toContain("btrim(_body),'chat'");
    expect(chat).not.toContain("admin_notes");
    expect(chat).not.toContain("voice_direct_messages");
  });
  it("refuses a helper's attempt to message anyone except the main admin", () => {
    expect(chat).toContain("_recipient IS NOT NULL AND NOT public.is_main_admin(_recipient)");
    expect(chat).toContain("public.is_admin(uid) OR public.has_grant(uid,'notes',NULL)");
  });
  it("keeps reading participant-only and marking read recipient-only", () => {
    expect(conversations).toContain("recipient_id=(SELECT auth.uid()) OR sender_id=(SELECT auth.uid())");
    const update = conversations.split('ALTER POLICY "recipient marks admin messages read"')[1]?.split("CREATE FUNCTION")[0] ?? "";
    expect(update).toContain("recipient_id=(SELECT auth.uid())");
    expect(update).not.toContain("sender_id=");
    expect(conversations).not.toContain("GRANT INSERT");
  });
});
