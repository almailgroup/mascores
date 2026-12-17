const RECENT_MS = 14 * 24 * 3600_000;

/** A reply counts as new when it is recent and newer than the last one this device showed. */
export function isUnseenReply(repliedAt: string | null | undefined, seenAt: string | null, now = Date.now()): boolean {
  if (!repliedAt) return false;
  const time = new Date(repliedAt).getTime();
  if (!Number.isFinite(time) || now - time > RECENT_MS) return false;
  return !seenAt || time > new Date(seenAt).getTime();
}
