import { describe, expect, it } from "vitest";
import { isAdminAreaPath } from "./admin-view";

describe("hidden tournaments show only in the admin area", () => {
  it("treats the admin screens as the admin area", () => {
    for (const path of ["/admin", "/admin/broadcast", "/adminrabta", "/secretadminsafha"]) expect(isAdminAreaPath(path)).toBe(true);
  });
  it("treats the main page and public pages as public", () => {
    for (const path of ["/", "/competitions/laliga", "/matches/abc", "/administer"]) expect(isAdminAreaPath(path)).toBe(false);
  });
});
