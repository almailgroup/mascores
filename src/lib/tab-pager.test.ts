import { describe, expect, it } from "vitest";
import {
  decideSwipeStep,
  dragToProgress,
  interpolateIndicator,
  panelSlotOffsetPercent,
  trackTranslatePx,
} from "./tab-pager";

describe("tab-pager math", () => {
  it("maps LTR left drag to positive progress and tracks 1:1", () => {
    const p = dragToProgress(-100, 400, 1, 4, false);
    expect(p).toBeCloseTo(0.25);
    expect(trackTranslatePx(p, 400, false)).toBeCloseTo(-100);
    expect(panelSlotOffsetPercent(1, false)).toBe(100);
    expect(panelSlotOffsetPercent(-1, false)).toBe(-100);
  });

  it("mirrors drag direction and panel placement in RTL (Arabic)", () => {
    const p = dragToProgress(100, 400, 1, 4, true);
    expect(p).toBeCloseTo(0.25);
    expect(trackTranslatePx(p, 400, true)).toBeCloseTo(100);
    expect(panelSlotOffsetPercent(1, true)).toBe(-100);
    expect(panelSlotOffsetPercent(-1, true)).toBe(100);
  });

  it("rubber-bands when dragging past first or last tab", () => {
    const pastStart = dragToProgress(200, 400, 0, 4, false);
    expect(pastStart).toBeLessThan(0);
    expect(pastStart).toBeGreaterThan(-0.22);

    const pastEnd = dragToProgress(-200, 400, 3, 4, false);
    expect(pastEnd).toBeGreaterThan(0);
    expect(pastEnd).toBeLessThan(0.22);
  });

  it("commits on sufficient distance or quick flick and snaps back otherwise", () => {
    expect(decideSwipeStep(0.36, 0, 1, 4, false)).toBe(1);
    expect(decideSwipeStep(0.1, -0.5, 1, 4, false)).toBe(1);
    expect(decideSwipeStep(0.15, 0, 1, 4, false)).toBe(0);
    expect(decideSwipeStep(-0.36, 0, 0, 4, false)).toBe(0);
    expect(decideSwipeStep(0.1, 0.5, 1, 4, true)).toBe(1);
  });

  it("smoothly interpolates indicator left and width across LTR and RTL tabs", () => {
    const ltr = [
      { left: 0, width: 80 },
      { left: 84, width: 100 },
      { left: 188, width: 120 },
    ];
    const mid = interpolateIndicator(ltr, 0.5, 8);
    expect(mid).toEqual({ left: 42 + 8, width: 90 - 16 });

    const rtl = [
      { left: 220, width: 80 },
      { left: 116, width: 100 },
      { left: 0, width: 112 },
    ];
    const rtlMid = interpolateIndicator(rtl, 0.5, 6);
    expect(rtlMid).toEqual({ left: 168 + 6, width: 90 - 12 });
  });
});