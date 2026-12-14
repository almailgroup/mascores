import { describe, expect, it } from "vitest";
import { isListOnlyLineup } from "./lineup-mode";

describe("isListOnlyLineup", () => {
  it("treats the list mode as list only", () => {
    expect(isListOnlyLineup("list")).toBe(true);
  });

  it("keeps the pitch for formation and unset modes", () => {
    expect(isListOnlyLineup("formation")).toBe(false);
    expect(isListOnlyLineup(null)).toBe(false);
    expect(isListOnlyLineup(undefined)).toBe(false);
  });
});
