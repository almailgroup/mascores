import { describe, expect, it } from "vitest";
import { pullRefreshSettings } from "./pull-refresh";

describe("pull refresh settings", () => {
  it("uses an easy, consistent pull threshold across home, match, club and competition pages", () => {
    for (const path of ["/", "/matches/example", "/matches/example/", "/clubs/example", "/competitions/example", "/voice/messages"]) {
      const settings = pullRefreshSettings(path);
      expect(settings).toEqual({ threshold: 72, resistance: 120, topTolerance: 4 });
      expect(80 >= settings.threshold).toBe(true);
      expect(60 >= settings.threshold).toBe(false);
    }
  });
});