import type { Transfer } from "@/lib/db";
import { seasonIdentity } from "@/lib/season-stats";

export type ClubTransferDirection = "in" | "out";
export type ClubTransferFilter = "all" | ClubTransferDirection;

const UNATTACHED_LABELS = new Set(["no club", "free agent", "without club", "none", "-", "—"]);

function normalizeClub(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase();
}

/** Infer a football season key (YYYY/YYYY) from a row's season or move date. */
export function transferSeasonKey(row: Pick<Transfer, "season" | "moved_on">): string {
  const normalized = seasonIdentity(row.season?.trim());
  if (normalized) return normalized;
  if (row.moved_on) {
    const match = row.moved_on.match(/^(\d{4})-(\d{2})/);
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const start = month >= 7 ? year : year - 1;
      return `${start}/${start + 1}`;
    }
  }
  return "";
}

/** Classify whether a transfer brings a person into the club or out of it. */
export function classifyClubTransfer(row: Pick<Transfer, "from_club" | "to_club">, clubName: string): ClubTransferDirection | null {
  const target = normalizeClub(clubName);
  if (!target) return null;
  if (normalizeClub(row.to_club) === target) return "in";
  if (normalizeClub(row.from_club) === target) return "out";
  return null;
}

/** Return the other club involved in a club transfer, or null for free-agent/retired moves. */
export function counterpartyClub(
  row: Pick<Transfer, "from_club" | "to_club" | "from_club_logo_url" | "to_club_logo_url">,
  direction: ClubTransferDirection,
): { name: string | null; logoUrl: string | null } {
  const rawName = direction === "in" ? row.from_club : row.to_club;
  const rawLogo = direction === "in" ? row.from_club_logo_url : row.to_club_logo_url;
  const trimmed = rawName?.trim() ?? "";
  if (!trimmed || UNATTACHED_LABELS.has(trimmed.toLowerCase())) {
    return { name: null, logoUrl: null };
  }
  return { name: trimmed, logoUrl: rawLogo ?? null };
}

/** Distinct normalized seasons across a club's transfer list, newest first. */
export function transferSeasons(rows: Pick<Transfer, "season" | "moved_on">[]): string[] {
  return [...new Set(rows.map(transferSeasonKey).filter(Boolean))].sort((a, b) => b.localeCompare(a));
}

/** Chronological sort: newest date first, undated moves last. */
export function sortClubTransfers<T extends Pick<Transfer, "moved_on" | "sort_order" | "created_at">>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const aDate = a.moved_on ?? "";
    const bDate = b.moved_on ?? "";
    if (aDate !== bDate) {
      if (!aDate) return 1;
      if (!bDate) return -1;
      return bDate.localeCompare(aDate);
    }
    const orderDiff = (a.sort_order ?? 0) - (b.sort_order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return (b.created_at ?? "").localeCompare(a.created_at ?? "");
  });
}

/** True when a move date is strictly after today (e.g., scheduled end-of-season loan return). */
export function isScheduledMove(movedOn: string | null | undefined, todayIso?: string): boolean {
  if (!movedOn) return false;
  const today = todayIso ?? new Date().toISOString().slice(0, 10);
  return movedOn > today;
}

/** Group a club's transfers by direction for the active season filter. */
export function groupClubTransfers<T extends Transfer>(
  rows: T[],
  clubName: string,
  seasonFilter: string,
): { arrivals: T[]; departures: T[]; total: number } {
  const scoped = seasonFilter === "all" || !seasonFilter
    ? rows
    : rows.filter((row) => transferSeasonKey(row) === seasonIdentity(seasonFilter));
  const arrivals: T[] = [];
  const departures: T[] = [];
  for (const row of scoped) {
    const direction = classifyClubTransfer(row, clubName);
    if (direction === "in") arrivals.push(row);
    else if (direction === "out") departures.push(row);
  }
  return {
    arrivals: sortClubTransfers(arrivals),
    departures: sortClubTransfers(departures),
    total: arrivals.length + departures.length,
  };
}