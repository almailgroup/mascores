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
  message_origin?: string | null;
};

export function isForwardedNote(message: DirectMessage): boolean {
  return message.message_origin === "admin_note";
}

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

/** Private 1-on-1 calls are only available when both people follow each other and neither blocked the other. */
export function canStartPrivateCall(state: {
  callerId?: string | null;
  peerId?: string | null;
  blocked: boolean;
  iFollowPeer: boolean;
  peerFollowsMe: boolean;
}): boolean {
  return Boolean(
    state.callerId
    && state.peerId
    && state.callerId !== state.peerId
    && !state.blocked
    && state.iFollowPeer
    && state.peerFollowsMe,
  );
}

/** Hides messages from conversations deleted at or after each message's timestamp. */
export function visibleDirectMessages(messages: DirectMessage[], userId: string, deletions?: Record<string, string>) {
  if (!deletions) return messages;
  return messages.filter((message) => {
    const cutoff = deletions[conversationPeer(message, userId)];
    return !cutoff || message.created_at > cutoff;
  });
}

export type ConversationRow = { peer: string; message: DirectMessage; deleted: boolean };

/** A conversation counts as deleted while its newest message predates the owner's deletion. */
export function isConversationDeleted(latestMessage: DirectMessage, cutoff?: string) {
  return !!cutoff && latestMessage.created_at <= cutoff;
}

/** Newest message per peer, keeping deleted chats listed so they can read "Deleted message". */
export function conversationRows(messages: DirectMessage[], userId: string, deletions?: Record<string, string>): ConversationRow[] {
  const latest = new Map<string, DirectMessage>();
  for (const message of messages) {
    const peer = conversationPeer(message, userId);
    const current = latest.get(peer);
    if (!current || message.created_at > current.created_at) latest.set(peer, message);
  }
  return [...latest.entries()]
    .map(([peer, message]) => ({ peer, message, deleted: isConversationDeleted(message, deletions?.[peer]) }))
    .sort((a, b) => b.message.created_at.localeCompare(a.message.created_at));
}

/** True when some of this peer's messages are hidden behind the deletion cutoff. */
export function hasDeletedMessages(messages: DirectMessage[], userId: string, peer: string, cutoff?: string) {
  if (!cutoff) return false;
  return messages.some((message) => conversationPeer(message, userId) === peer && message.created_at <= cutoff);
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