import { describe, expect, it } from "vitest";
import { possessionPair, possessionValue, stepStat } from "./stat-stepper";

describe("match statistic controls", () => {
  it("gives the other team the rest of the possession", () => {
    expect(possessionPair(80)).toEqual({ home: "80%", away: "20%" });
    expect(possessionPair(0)).toEqual({ home: "0%", away: "100%" });
    expect(possessionPair(140)).toEqual({ home: "100%", away: "0%" });
  });

  it("reads stored possession and falls back to an even split", () => {
    expect(possessionValue("63%")).toBe(63);
    expect(possessionValue(null)).toBe(50);
  });

  it("adds and removes one at a time without going below zero", () => {
    expect(stepStat("4", 1)).toBe("5");
    expect(stepStat("4", -1)).toBe("3");
    expect(stepStat("0", -1)).toBe("0");
    expect(stepStat("", 1)).toBe("1");
  });

  it("keeps the unit and respects the step and the maximum", () => {
    expect(stepStat("99%", 1, 1, 100)).toBe("100%");
    expect(stepStat("100%", 1, 1, 100)).toBe("100%");
    expect(stepStat("420", 1, 5)).toBe("425");
    expect(stepStat("see notes", 1)).toBeNull();
  });
});
