import { describe, expect, it } from "vitest";
import { isUsernameTakenError, isValidUsername, needsUsername, normalizeUsername } from "./username";

describe("username onboarding", () => {
  it("requires generated and missing usernames but leaves custom names alone", () => {
    expect(needsUsername("fan8e345b4e")).toBe(true);
    expect(needsUsername("FAN8E345B4E")).toBe(true);
    expect(needsUsername(null)).toBe(true);
    expect(needsUsername("SyedAnwar")).toBe(false);
    expect(needsUsername("mansour.almail")).toBe(false);
  });

  it("normalizes pasted names to lowercase and removes unsupported characters", () => {
    expect(normalizeUsername("  @Mansour.Al-Mail! ")).toBe("mansour.almail");
    expect(normalizeUsername("Ahmad_99")).toBe("ahmad_99");
    expect(normalizeUsername("abcdefghijklmnopqrstu")).toBe("abcdefghijklmnopqrst");
  });

  it("accepts 3–20 valid characters and rejects invalid boundaries", () => {
    expect(isValidUsername("abc")).toBe(true);
    expect(isValidUsername("a.b_c9")).toBe(true);
    expect(isValidUsername("abcdefghijklmnopqrst")).toBe(true);
    expect(isValidUsername("ab")).toBe(false);
    expect(isValidUsername("abcdefghijklmnopqrstu")).toBe(false);
    expect(isValidUsername(".abc")).toBe(false);
    expect(isValidUsername("abc_")).toBe(false);
    expect(isValidUsername("two words")).toBe(false);
  });

  it("recognizes the database's case-insensitive uniqueness rejection", () => {
    expect(isUsernameTakenError({ code: "23505" })).toBe(true);
    expect(isUsernameTakenError({ message: "duplicate key value violates unique constraint \"profiles_username_lower_unique_idx\"" })).toBe(true);
    expect(isUsernameTakenError({ code: "P0001", message: "USERNAME_COOLDOWN" })).toBe(false);
  });
});
