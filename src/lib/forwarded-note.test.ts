import { describe, expect, it } from "vitest";
import { isForwardedNote, type DirectMessage } from "./direct-message";

const message: DirectMessage = {
  id: "message", sender_id: "helper", recipient_id: "owner", body: "A note",
  created_at: "2026-12-18T09:47:00Z", read_at: null,
};

describe("forwarded notes in Messages", () => {
  it("identifies forwarded text notes", () => {
    expect(isForwardedNote({ ...message, message_origin: "admin_note" })).toBe(true);
  });
  it("identifies forwarded note photos even without text", () => {
    expect(isForwardedNote({ ...message, body: "", attachment_kind: "image", attachment_path: "helper/photo.jpg", message_origin: "admin_note" })).toBe(true);
  });
  it("leaves ordinary and existing messages unchanged, regardless of text", () => {
    expect(isForwardedNote(message)).toBe(false);
    expect(isForwardedNote({ ...message, body: "From notes", message_origin: null })).toBe(false);
  });
});