import { describe, expect, it } from "vitest";
import { shouldShowTeamSignInReminder } from "./team-sign-in-reminder";

const guest = { signedIn: false, authLoading: false, favoritesReady: true, teamCount: 1, setupActive: false, languageReady: true, pathname: "/", pendingEntry: true };

describe("team notification sign-in reminder", () => {
  it("shows for a signed-out user with a chosen team on entry", () => {
    expect(shouldShowTeamSignInReminder(guest)).toBe(true);
  });
  it("does not show when no team was chosen", () => {
    expect(shouldShowTeamSignInReminder({ ...guest, teamCount: 0 })).toBe(false);
  });
  it("stops after signing in", () => {
    expect(shouldShowTeamSignInReminder({ ...guest, signedIn: true })).toBe(false);
  });
  it("waits until account, teams, setup and language are ready", () => {
    for (const change of [{ authLoading: true }, { favoritesReady: false }, { setupActive: true }, { languageReady: false }]) {
      expect(shouldShowTeamSignInReminder({ ...guest, ...change })).toBe(false);
    }
  });
  it("never interrupts sign-in or its callback", () => {
    for (const pathname of ["/auth", "/auth/", "/auth/callback", "/auth/native"]) {
      expect(shouldShowTeamSignInReminder({ ...guest, pathname })).toBe(false);
    }
  });
  it("stays dismissed across page changes but returns on the next entry", () => {
    expect(shouldShowTeamSignInReminder({ ...guest, pathname: "/favorites", pendingEntry: false })).toBe(false);
    expect(shouldShowTeamSignInReminder({ ...guest, pathname: "/favorites", pendingEntry: true })).toBe(true);
  });
});