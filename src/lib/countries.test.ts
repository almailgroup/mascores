import { describe, expect, it } from "vitest";
import { findCountry } from "./countries";

describe("owner's country names", () => {
  it("shows Jewish Occupied Territories wherever a source says Israel", () => {
    expect(findCountry("Israel")?.name).toBe("Jewish Occupied Territories");
    expect(findCountry("IL")?.name).toBe("Jewish Occupied Territories");
    expect(findCountry("Jewish Occupied Territories")?.code).toBe("IL");
  });

  it("shows فلسطين المحتلة as the Arabic name", () => {
    expect(findCountry("IL")?.nameAr).toBe("فلسطين المحتلة");
    expect(findCountry("Israel")?.nameAr).toBe("فلسطين المحتلة");
  });
});
