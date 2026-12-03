import { describe, expect, it } from "vitest";
import {
  canEditDirectMessage,
  canUnsendDirectMessage,
  conversationRows,
  directMessageSchema,
  editDirectMessageSchema,
  hasDeletedMessages,
  latestConversations,
  visibleDirectMessages,
  type DirectMessage,
} from "./direct-message";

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

  it("allows only the sender to edit text messages and unsend any of their own messages", () => {
    const myText: DirectMessage = { id: "1", sender_id: "me", recipient_id: "you", body: "hi", created_at: "2026-12-03T09:00:00Z", read_at: null };
    const myPhoto: DirectMessage = { id: "2", sender_id: "me", recipient_id: "you", body: "", attachment_path: "me/a.jpg", attachment_kind: "image", created_at: "2026-12-03T09:01:00Z", read_at: null };
    const theirText: DirectMessage = { id: "3", sender_id: "you", recipient_id: "me", body: "yo", created_at: "2026-12-03T09:02:00Z", read_at: null };

    expect(canEditDirectMessage(myText, "me")).toBe(true);
    expect(canEditDirectMessage(myPhoto, "me")).toBe(false);
    expect(canEditDirectMessage(theirText, "me")).toBe(false);

    expect(canUnsendDirectMessage(myText, "me")).toBe(true);
    expect(canUnsendDirectMessage(myPhoto, "me")).toBe(true);
    expect(canUnsendDirectMessage(theirText, "me")).toBe(false);

    expect(editDirectMessageSchema.safeParse({ body: "   " }).success).toBe(false);
    expect(editDirectMessageSchema.parse({ body: " updated " }).body).toBe("updated");
  });

  it("hides deleted chats until a newer message arrives", () => {
    const rows: DirectMessage[] = [
      { id: "1", sender_id: "me", recipient_id: "peer-a", body: "old", created_at: "2026-12-03T08:00:00Z", read_at: null },
      { id: "2", sender_id: "peer-b", recipient_id: "me", body: "before delete", created_at: "2026-12-03T08:05:00Z", read_at: null },
      { id: "3", sender_id: "peer-b", recipient_id: "me", body: "after delete", created_at: "2026-12-03T09:10:00Z", read_at: null },
    ];
    const deletions = { "peer-a": "2026-12-03T08:30:00Z", "peer-b": "2026-12-03T08:30:00Z" };

    expect(visibleDirectMessages(rows, "me", deletions).map((r) => r.id)).toEqual(["3"]);
    expect(latestConversations(rows, "me", deletions).map((r) => r.id)).toEqual(["3"]);
  });

  it("keeps a deleted chat listed as deleted until a newer message arrives", () => {
    const rows: DirectMessage[] = [
      { id: "1", sender_id: "me", recipient_id: "peer-a", body: "old", created_at: "2026-12-03T08:00:00Z", read_at: null },
      { id: "2", sender_id: "peer-b", recipient_id: "me", body: "before delete", created_at: "2026-12-03T08:05:00Z", read_at: null },
      { id: "3", sender_id: "peer-b", recipient_id: "me", body: "after delete", created_at: "2026-12-03T09:10:00Z", read_at: null },
    ];
    const deletions = { "peer-a": "2026-12-03T08:30:00Z", "peer-b": "2026-12-03T08:30:00Z" };

    const listed = conversationRows(rows, "me", deletions);
    expect(listed.map((row) => row.peer)).toEqual(["peer-b", "peer-a"]);
    expect(listed.find((row) => row.peer === "peer-a")?.deleted).toBe(true);
    expect(listed.find((row) => row.peer === "peer-b")?.deleted).toBe(false);
    expect(listed.find((row) => row.peer === "peer-b")?.message.id).toBe("3");
  });

  it("reports hidden messages only for the conversation whose history was deleted", () => {
    const rows: DirectMessage[] = [
      { id: "1", sender_id: "me", recipient_id: "peer-a", body: "old", created_at: "2026-12-03T08:00:00Z", read_at: null },
      { id: "3", sender_id: "peer-b", recipient_id: "me", body: "after delete", created_at: "2026-12-03T09:10:00Z", read_at: null },
    ];
    const deletions = { "peer-a": "2026-12-03T08:30:00Z", "peer-b": "2026-12-03T08:30:00Z" };

    expect(hasDeletedMessages(rows, "me", "peer-a", deletions["peer-a"])).toBe(true);
    expect(hasDeletedMessages(rows, "me", "peer-b", deletions["peer-b"])).toBe(false);
    expect(hasDeletedMessages(rows, "me", "peer-a", undefined)).toBe(false);
  });
});