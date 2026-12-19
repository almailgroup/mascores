import { describe, expect, it } from "vitest";
import { formatKwd, moveItem, rowSeats } from "./ticketing";

describe("ticketing rules", () => {
  it("shows Kuwaiti dinars with three decimals", () => {
    expect(formatKwd(3)).toBe("3.000 KWD");
    expect(formatKwd("2.5")).toBe("2.500 KWD");
    expect(formatKwd(null)).toBe("0.000 KWD");
  });
  it("keeps the admin's own section order instead of sorting by name", () => {
    expect(moveItem(["L1", "L2", "L3", "L4"], 2, 0)).toEqual(["L3", "L1", "L2", "L4"]);
    expect(moveItem(["L1", "L2"], 0, 5)).toEqual(["L1", "L2"]);
  });
  it("counts reserved seats from rows and seats per row", () => {
    expect(rowSeats(10, 24)).toBe(240);
    expect(rowSeats(10, null)).toBeNull();
  });
});
