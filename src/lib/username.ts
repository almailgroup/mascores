export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$/;
const GENERATED_USERNAME_PATTERN = /^fan[0-9a-f]{8}$/i;

/** Keeps typing, pasting and Settings saves on the same lowercase username rules. */
export function normalizeUsername(value: string): string {
  return value
    .trim()
    .replace(/^@+/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, "")
    .slice(0, USERNAME_MAX_LENGTH);
}

export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value);
}

/** Only automatic fan + eight hex characters names need replacing, not custom names. */
export function needsUsername(value: string | null | undefined): boolean {
  const username = value?.trim() ?? "";
  return !username || GENERATED_USERNAME_PATTERN.test(username);
}

export function isUsernameTakenError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: string; message?: string };
  return candidate.code === "23505" || (candidate.message ?? "").includes("profiles_username_lower_unique_idx");
}
