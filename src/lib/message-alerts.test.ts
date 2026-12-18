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
  it("alerts about admin messages only when the recipient is a main admin", () => {
    expect(migration).toContain("AFTER INSERT ON public.admin_messages");
    expect(admin.indexOf("IF NOT public.is_main_admin(NEW.recipient_id) THEN RETURN NEW;")).toBeGreaterThan(-1);
    expect(admin.indexOf("IF NOT public.is_main_admin(NEW.recipient_id) THEN RETURN NEW;")).toBeLessThan(admin.indexOf("INSERT INTO public.push_broadcasts"));
  });
});
