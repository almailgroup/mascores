/** Statuses that represent a match still being played in the Voice match picker. */
export function isVoiceLiveStatus(status: string) {
  return status === "live" || status === "ht" || status === "et";
}

export function isVoiceFinishedStatus(status: string) {
  return status === "finished" || status === "ft" || status === "aet" || status === "pen" || status === "pen_ft" || status === "awarded";
}
