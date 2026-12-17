import { describe, expect, it } from "vitest";
import { staffShortcuts } from "./staff-shortcuts";

const keys = (isMainAdmin: boolean, scopes: string[]) => staffShortcuts(isMainAdmin, scopes).map((link) => link.key);

describe("staffShortcuts", () => {
  it("gives the main admin Admin, Rabta, Scanner in that order", () => {
    expect(keys(true, [])).toEqual(["admin", "rabta", "scanner"]);
  });
  it("gives everyone else only what their access covers", () => {
    expect(keys(false, [])).toEqual([]);
    expect(keys(false, ["rabta"])).toEqual(["rabta"]);
    expect(keys(false, ["scanner"])).toEqual(["scanner"]);
    expect(keys(false, ["news", "rabta"])).toEqual(["admin", "rabta"]);
    expect(keys(false, ["tickets"])).toEqual(["admin", "scanner"]);
  });
});
