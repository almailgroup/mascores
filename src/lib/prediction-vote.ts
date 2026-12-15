export type PredictionChoice = "home" | "draw" | "away";
export type PredictionTallyRow = { choice: string; votes: number };
export type PredictionVoteState = { tally: PredictionTallyRow[]; mine: PredictionChoice | undefined };

/** Pure optimistic vote transition so tapping a prediction updates counts and bars in 0ms. */
export function applyOptimisticVote(
  current: PredictionVoteState | undefined,
  nextChoice: PredictionChoice,
): { nextState: PredictionVoteState; action: "delete" | "upsert" } {
  const prevMine = current?.mine;
  const counts: Record<PredictionChoice, number> = { home: 0, draw: 0, away: 0 };
  for (const row of current?.tally ?? []) {
    if (row.choice === "home" || row.choice === "draw" || row.choice === "away") {
      counts[row.choice] = Math.max(0, Number(row.votes) || 0);
    }
  }

  if (prevMine === nextChoice) {
    counts[prevMine] = Math.max(0, counts[prevMine] - 1);
    return {
      action: "delete",
      nextState: {
        mine: undefined,
        tally: [
          { choice: "home", votes: counts.home },
          { choice: "draw", votes: counts.draw },
          { choice: "away", votes: counts.away },
        ],
      },
    };
  }

  if (prevMine) counts[prevMine] = Math.max(0, counts[prevMine] - 1);
  counts[nextChoice] += 1;

  return {
    action: "upsert",
    nextState: {
      mine: nextChoice,
      tally: [
        { choice: "home", votes: counts.home },
        { choice: "draw", votes: counts.draw },
        { choice: "away", votes: counts.away },
      ],
    },
  };
}

/** Predictions can be added, changed or removed only before the match starts. */
export function isVotingOpen(status: string | null | undefined): boolean {
  return status === "scheduled" || status === "postponed";
}
