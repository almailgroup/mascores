import { describe, expect, it } from "vitest";
import {
  canEditDirectMessage,
  canStartPrivateCall,
  canUnsendDirectMessage,
  directMessageSchema,
  editDirectMessageSchema,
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

  it("removes deleted chats completely from the list until a newer message arrives", () => {
    const rows: DirectMessage[] = [
      { id: "1", sender_id: "me", recipient_id: "peer-a", body: "old", created_at: "2026-12-03T08:00:00Z", read_at: null },
      { id: "2", sender_id: "peer-b", recipient_id: "me", body: "before delete", created_at: "2026-12-03T08:05:00Z", read_at: null },
      { id: "3", sender_id: "peer-b", recipient_id: "me", body: "after delete", created_at: "2026-12-03T09:10:00Z", read_at: null },
    ];
    const deletions = { "peer-a": "2026-12-03T08:30:00Z", "peer-b": "2026-12-03T08:30:00Z" };

    expect(visibleDirectMessages(rows, "me", deletions).map((r) => r.id)).toEqual(["3"]);
    expect(latestConversations(rows, "me", deletions).map((r) => r.id)).toEqual(["3"]);
    expect(latestConversations(rows, "me", { "peer-a": "2026-12-03T08:30:00Z", "peer-b": "2026-12-03T09:15:00Z" })).toEqual([]);
  });

  it("allows private calls only when both people follow each other and neither is blocked", () => {
    expect(canStartPrivateCall({ callerId: "me", peerId: "you", blocked: false, iFollowPeer: true, peerFollowsMe: true })).toBe(true);
    expect(canStartPrivateCall({ callerId: "me", peerId: "you", blocked: false, iFollowPeer: true, peerFollowsMe: false })).toBe(false);
    expect(canStartPrivateCall({ callerId: "me", peerId: "you", blocked: false, iFollowPeer: false, peerFollowsMe: true })).toBe(false);
    expect(canStartPrivateCall({ callerId: "me", peerId: "you", blocked: false, iFollowPeer: false, peerFollowsMe: false })).toBe(false);
    expect(canStartPrivateCall({ callerId: "me", peerId: "you", blocked: true, iFollowPeer: true, peerFollowsMe: true })).toBe(false);
    expect(canStartPrivateCall({ callerId: "me", peerId: "me", blocked: false, iFollowPeer: true, peerFollowsMe: true })).toBe(false);
  });
});