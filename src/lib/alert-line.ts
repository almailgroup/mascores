/**
 * The score line of a match alert. A goal brackets the scoring side's score
 * ("Kuwait SC [3] - 0 Fahaheel SC"); any other club event brackets the club
 * ("[Kuwait SC] 2 - 2 Kazma SC"), so the club's name is never written twice.
 */
export function alertScoreLine(input: {
  home: string; away: string;
  homeScore: number | null | undefined; awayScore: number | null | undefined;
  /** The side the event belongs to; for a goal, the side that scored. */
  side: "home" | "away" | null;
  goal: boolean;
}): string {
  const { home, away, side, goal } = input;
  const hasScore = input.homeScore != null && input.awayScore != null;
  let h = hasScore ? String(input.homeScore) : "";
  let a = hasScore ? String(input.awayScore) : "";
  let hn = home;
  let an = away;
  if (goal && hasScore) {
    if (side === "home") h = `[${h}]`;
    else if (side === "away") a = `[${a}]`;
  } else if (side === "home") hn = `[${hn}]`;
  else if (side === "away") an = `[${an}]`;
  return hasScore ? `${hn} ${h} - ${a} ${an}` : `${hn} vs ${an}`;
}
