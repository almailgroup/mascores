/** Tracks rooms ended or deleted in this session so Back navigation never reopens a stale live room. */
const dismissedRoomIds = new Set<string>();

export function markVoiceRoomDismissed(roomId: string) {
  if (roomId) dismissedRoomIds.add(roomId);
}

export function isVoiceRoomDismissed(roomId: string) {
  return dismissedRoomIds.has(roomId);
}

export function clearVoiceRoomDismissed(roomId?: string) {
  if (roomId) dismissedRoomIds.delete(roomId);
  else dismissedRoomIds.clear();
}

/** Detect server errors returned when deleting/ending a room that was already deleted. */
export function isRoomAlreadyGoneError(message?: string | null) {
  if (!message) return false;
  const m = message.toLowerCase();
  return m.includes("only the room host can delete this room") || m.includes("only the room host can end this room") || m.includes("not found");
}

/** The Voice tab bar steps aside while a call is running so the room's own controls own the bottom. */
export function shouldShowVoiceNav({ live, joined }: { live: boolean; joined: boolean }) {
  return !(live && joined);
}

/** Hide the Voice bottom bar while creating a room or inside a direct-message conversation. */
export function shouldHideVoiceHubNav({ creating, section, inConversation }: { creating: boolean; section: string; inConversation: boolean }) {
  return creating || (section === "messages" && inConversation);
}