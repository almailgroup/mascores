import { z } from "zod";

export const directMessageSchema = z.object({
  recipientId: z.string().uuid(),
  body: z.string().trim().min(1).max(2000),
});

export const editDirectMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export type DirectMessage = {
  id: string; sender_id: string; recipient_id: string; body: string;
  created_at: string; read_at: string | null;
  edited_at?: string | null;
  attachment_path?: string | null;
  attachment_kind?: "image" | "audio" | null;
  attachment_duration_seconds?: number | null;
};

export function conversationPeer(message: DirectMessage, userId: string) {
  return message.sender_id === userId ? message.recipient_id : message.sender_id;
}

/** Only the sender can edit their own text message (attachments cannot be edited). */
export function canEditDirectMessage(message: DirectMessage, userId: string | undefined): boolean {
  return !!userId && message.sender_id === userId && !message.attachment_path;
}

/** Only the sender can unsend their own message. */
export function canUnsendDirectMessage(message: DirectMessage, userId: string | undefined): boolean {
  return !!userId && message.sender_id === userId;
}

/** Hides messages from conversations deleted at or after each message's timestamp. */
export function visibleDirectMessages(messages: DirectMessage[], userId: string, deletions?: Record<string, string>) {
  if (!deletions) return messages;
  return messages.filter((message) => {
    const cutoff = deletions[conversationPeer(message, userId)];
    return !cutoff || message.created_at > cutoff;
  });
}

export function latestConversations(messages: DirectMessage[], userId: string, deletions?: Record<string, string>) {
  const latest = new Map<string, DirectMessage>();
  for (const message of visibleDirectMessages(messages, userId, deletions)) {
    const peer = conversationPeer(message, userId);
    const current = latest.get(peer);
    if (!current || message.created_at > current.created_at) latest.set(peer, message);
  }
  return [...latest.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}