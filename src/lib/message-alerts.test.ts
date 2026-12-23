import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(new URL("../../drizzle/migrations/0098_message_and_admin_message_push.sql", import.meta.url), "utf8");
const [, direct = "", admin = ""] = migration.split(/CREATE OR REPLACE FUNCTION public\./);

describe("message phone alerts", () => {
  it("alerts the recipient of every new private message and opens that chat", () => {
    expect(migration).toContain("AFTER INSERT ON public.voice_direct_messages");
    expect(direct).toContain("'user', NEW.recipient_id, NEW.sender_id");
    expect(direct).toContain("'/voice/messages?to=' || NEW.sender_id");
  });
  it("never lets an alert problem stop the message", () => {
    expect(direct).toMatch(/EXCEPTION WHEN others THEN[\s\S]*RETURN NEW;/);
  });
  it("hooks admin messages to an alert (who is alerted: admin-messages.test.ts)", () => {
    expect(migration).toContain("AFTER INSERT ON public.admin_messages");
  });
});
