import { describe, expect, it } from "vitest";
import { pullRefreshSettings } from "./pull-refresh";

describe("match pull refresh", () => {
  it("triggers after a shorter pull on a match page", () => {
    expect(pullRefreshSettings("/matches/example").threshold).toBe(90);
    expect(100 >= pullRefreshSettings("/matches/example").threshold).toBe(true);
    expect(80 >= pullRefreshSettings("/matches/example").threshold).toBe(false);
  });
  it("moves more readily and tolerates fractional top scroll on matches", () => {
    const settings = pullRefreshSettings("/matches/example/");
    expect(settings.resistance).toBe(140);
    expect(settings.topTolerance).toBe(2);
  });
  it.each(["/", "/clubs/example", "/competitions/example", "/matches/example/chat"])(
    "preserves the existing refresh settings on %s", (path) => {
      expect(pullRefreshSettings(path)).toEqual({ threshold: 180, resistance: 230, topTolerance: 0 });
    },
  );
});