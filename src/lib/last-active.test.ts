import { describe, expect, it } from "vitest";
import { shouldReportActivity } from "./last-active";

describe("shouldReportActivity", () => {
  it("reports the first time and again after a minute", () => {
    expect(shouldReportActivity(0, 1_000_000)).toBe(true);
    expect(shouldReportActivity(1_000_000, 1_060_000)).toBe(true);
  });
  it("does not report twice within the same minute", () => {
    expect(shouldReportActivity(1_000_000, 1_030_000)).toBe(false);
  });
});
