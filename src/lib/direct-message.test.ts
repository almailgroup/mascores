import { describe, expect, it } from "vitest";
import { directMessageSchema, latestConversations, type DirectMessage } from "./direct-message";
describe("private messaging", () => {
  it("rejects blank text and trims submitted text", () => {
    expect(directMessageSchema.safeParse({ recipientId: "00000000-0000-4000-8000-000000000001", body: "  " }).success).toBe(false);
    expect(directMessageSchema.parse({ recipientId: "00000000-0000-4000-8000-000000000001", body: " hello " }).body).toBe("hello");
  });
  it("combines incoming and outgoing messages into one conversation", () => {
    const rows: DirectMessage[] = [
      { id: "1", sender_id: "me", recipient_id: "you", body: "hello", created_at: "2026-12-02T15:00:00Z", read_at: null },
      { id: "2", sender_id: "you", recipient_id: "me", body: "hi", created_at: "2026-12-02T15:01:00Z", read_at: null },
    ];
    expect(latestConversations(rows, "me").map(row => row.id)).toEqual(["2"]);
  });
});