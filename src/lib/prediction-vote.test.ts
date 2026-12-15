import { describe, expect, it } from "vitest";
import { applyOptimisticVote, isVotingOpen } from "./prediction-vote";

describe("optimistic match prediction votes", () => {
  it("adds a first vote immediately", () => {
    const res = applyOptimisticVote({ tally: [{ choice: "home", votes: 4 }, { choice: "away", votes: 2 }], mine: undefined }, "home");
    expect(res.action).toBe("upsert");
    expect(res.nextState.mine).toBe("home");
    expect(res.nextState.tally.find((r) => r.choice === "home")?.votes).toBe(5);
  });

  it("switches a vote cleanly without double counting", () => {
    const res = applyOptimisticVote({ tally: [{ choice: "home", votes: 5 }, { choice: "draw", votes: 1 }], mine: "home" }, "draw");
    expect(res.action).toBe("upsert");
    expect(res.nextState.mine).toBe("draw");
    expect(res.nextState.tally.find((r) => r.choice === "home")?.votes).toBe(4);
    expect(res.nextState.tally.find((r) => r.choice === "draw")?.votes).toBe(2);
  });

  it("removes the vote when tapping the active pick again", () => {
    const res = applyOptimisticVote({ tally: [{ choice: "away", votes: 3 }], mine: "away" }, "away");
    expect(res.action).toBe("delete");
    expect(res.nextState.mine).toBeUndefined();
    expect(res.nextState.tally.find((r) => r.choice === "away")?.votes).toBe(2);
  });
});

describe("prediction voting window", () => {
  it("stays open before kick-off", () => {
    expect(isVotingOpen("scheduled")).toBe(true);
    expect(isVotingOpen("postponed")).toBe(true);
  });

  it("locks once the match has started or finished", () => {
    for (const status of ["live", "ht", "ft", "aet", "pen", "etwait", "awarded", "interrupted"]) expect(isVotingOpen(status)).toBe(false);
  });
});
