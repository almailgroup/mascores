import type { Transfer } from "@/lib/db";
import { isScheduledMove, sortClubTransfers, transferSeasonKey } from "@/lib/club-transfers";
import { seasonIdentity } from "@/lib/season-stats";

export type GlobalTransferRole = "all" | "player" | "coach";

const UNATTACHED = new Set(["no club", "free agent", "without club", "none", "-", "—"]);

export function cleanClubName(name: string | null | undefined): string | null {
  const trimmed = name?.trim() ?? "";
  if (!trimmed || UNATTACHED.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

export function filterGlobalTransfers<T extends Transfer>(
  rows: T[],
  opts: { season: string; club: string; role: GlobalTransferRole },
): T[] {
  const seasonKey = opts.season && opts.season !== "all" ? seasonIdentity(opts.season) : "";
  const clubKey = opts.club && opts.club !== "all" ? opts.club.trim().toLowerCase() : "";
  const filtered = rows.filter((row) => {
    if (opts.role !== "all" && row.person_type !== opts.role) return false;
    if (seasonKey && transferSeasonKey(row) !== seasonKey) return false;
    if (clubKey) {
      const from = (cleanClubName(row.from_club) ?? "").toLowerCase();
      const to = (cleanClubName(row.to_club) ?? "").toLowerCase();
      if (from !== clubKey && to !== clubKey) return false;
    }
    return true;
  });
  return sortClubTransfers(filtered);
}

export type ActiveClubStat = {
  name: string;
  logoUrl: string | null;
  arrivals: number;
  departures: number;
  total: number;
};

/** Distinct clubs active in the given transfer set, ordered by total moves descending. */
export function topActiveClubs(
  rows: Pick<Transfer, "from_club" | "to_club" | "from_club_logo_url" | "to_club_logo_url">[],
  clubLogos: Record<string, string | null> = {},
): ActiveClubStat[] {
  const map = new Map<string, ActiveClubStat>();
  const touch = (name: string, fallbackLogo: string | null | undefined, dir: "in" | "out") => {
    const key = name.toLowerCase();
    const existing = map.get(key) ?? {
      name,
      logoUrl: clubLogos[key] ?? fallbackLogo ?? null,
      arrivals: 0,
      departures: 0,
      total: 0,
    };
    if (!existing.logoUrl && fallbackLogo) existing.logoUrl = fallbackLogo;
    if (dir === "in") existing.arrivals += 1;
    else existing.departures += 1;
    existing.total += 1;
    map.set(key, existing);
  };
  for (const row of rows) {
    const from = cleanClubName(row.from_club);
    const to = cleanClubName(row.to_club);
    if (from) touch(from, row.from_club_logo_url, "out");
    if (to) touch(to, row.to_club_logo_url, "in");
  }
  return [...map.values()].sort((a, b) => b.total - a.total || b.arrivals - a.arrivals || a.name.localeCompare(b.name));
}

export function transferMarketPulse<T extends Transfer>(rows: T[], todayIso?: string) {
  let confirmed = 0;
  let loans = 0;
  let feeMoves = 0;
  let scheduled = 0;
  let topFeeMove: T | null = null;
  for (const row of rows) {
    if (isScheduledMove(row.moved_on, todayIso)) scheduled += 1;
    else confirmed += 1;
    if (/loan/i.test(row.transfer_type ?? "")) loans += 1;
    const fee = row.fee?.trim() ?? "";
    if (fee && !/^(free|-|—|0)$/i.test(fee)) {
      feeMoves += 1;
      if (!topFeeMove) topFeeMove = row;
    }
  }
  return { total: rows.length, confirmed, scheduled, loans, feeMoves, topFeeMove };
}