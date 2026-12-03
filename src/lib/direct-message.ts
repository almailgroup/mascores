import { z } from "zod";

export const directMessageSchema = z.object({
  recipientId: z.string().uuid(),
  body: z.string().trim().min(1).max(2000),
});

export type DirectMessage = {
  id: string; sender_id: string; recipient_id: string; body: string;
  created_at: string; read_at: string | null;
  attachment_path?: string | null;
  attachment_kind?: "image" | "audio" | null;
  attachment_duration_seconds?: number | null;
};

export function conversationPeer(message: DirectMessage, userId: string) {
  return message.sender_id === userId ? message.recipient_id : message.sender_id;
}

export function latestConversations(messages: DirectMessage[], userId: string) {
  const latest = new Map<string, DirectMessage>();
  for (const message of messages) {
    const peer = conversationPeer(message, userId);
    const current = latest.get(peer);
    if (!current || message.created_at > current.created_at) latest.set(peer, message);
  }
  return [...latest.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}