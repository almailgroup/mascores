import { describe, expect, it } from "vitest";
import { nextHeaderCollapse } from "@/hooks/use-collapsing-header";

describe("collapsing header scroll rules", () => {
  it("keeps the header the exact same size during programmatic jumps to a round", () => {
    expect(
      nextHeaderCollapse({ collapse: 0, deltaY: 3800, scrollY: 3800, distance: 160, preserved: true }),
    ).toBe(0);
    expect(
      nextHeaderCollapse({ collapse: 0.75, deltaY: -3800, scrollY: 0, distance: 160, preserved: true }),
    ).toBe(0.75);
  });

  it("shrinks smoothly when swiping up (scrolling down) and grows larger when swiping down (scrolling up) from a deep round", () => {
    const halfSmall = nextHeaderCollapse({ collapse: 0, deltaY: 80, scrollY: 3880, distance: 160, preserved: false });
    expect(halfSmall).toBeCloseTo(0.5);

    const fullSmall = nextHeaderCollapse({ collapse: halfSmall, deltaY: 120, scrollY: 4000, distance: 160, preserved: false });
    expect(fullSmall).toBe(1);

    const halfBig = nextHeaderCollapse({ collapse: fullSmall, deltaY: -80, scrollY: 3920, distance: 160, preserved: false });
    expect(halfBig).toBeCloseTo(0.5);

    const fullBig = nextHeaderCollapse({ collapse: halfBig, deltaY: -80, scrollY: 3840, distance: 160, preserved: false });
    expect(fullBig).toBe(0);
  });

  it("always expands fully at the very top of the page", () => {
    expect(
      nextHeaderCollapse({ collapse: 0.6, deltaY: -10, scrollY: 0, distance: 160, preserved: false }),
    ).toBe(0);
  });
});