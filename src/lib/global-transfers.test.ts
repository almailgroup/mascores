import { describe, expect, it } from "vitest";
import { filterGlobalTransfers, topActiveClubs, transferMarketPulse } from "./global-transfers";
import type { Transfer } from "./db";

function makeTransfer(over: Partial<Transfer>): Transfer {
  return {
    id: over.id ?? "t1",
    hidden: over.hidden ?? false,
    person_id: over.person_id ?? "p1",
    person_type: over.person_type ?? "player",
    from_club: over.from_club ?? null,
    from_club_logo_url: over.from_club_logo_url ?? null,
    to_club: over.to_club ?? null,
    to_club_logo_url: over.to_club_logo_url ?? null,
    moved_on: over.moved_on ?? "2026-08-15",
    season: over.season ?? "2026/2027",
    transfer_type: over.transfer_type ?? "Transfer",
    fee: over.fee ?? null,
    sort_order: over.sort_order ?? 0,
    created_at: over.created_at ?? "2026-08-15T00:00:00Z",
  };
}

describe("global-transfers", () => {
  const rows = [
    makeTransfer({ id: "1", from_club: "Al Qadsia SC", to_club: "Kuwait SC", season: "2026/2027", fee: "$450K", moved_on: "2026-09-01" }),
    makeTransfer({ id: "2", from_club: "Free agent", to_club: "Kuwait SC", season: "2026/2027", transfer_type: "Loan", moved_on: "2026-08-20" }),
    makeTransfer({ id: "3", person_type: "coach", from_club: "Al Arabi SC", to_club: "Al Qadsia SC", season: "2025/2026", moved_on: "2025-10-10" }),
    makeTransfer({ id: "4", from_club: "Kuwait SC", to_club: "Al Salmiya SC", season: "2026/2027", transfer_type: "Loan return", moved_on: "2027-06-30" }),
  ];

  it("filters by season, club, and role", () => {
    expect(filterGlobalTransfers(rows, { season: "2026/2027", club: "all", role: "all" }).map((r) => r.id)).toEqual(["4", "1", "2"]);
    expect(filterGlobalTransfers(rows, { season: "all", club: "Al Qadsia SC", role: "coach" }).map((r) => r.id)).toEqual(["3"]);
    expect(filterGlobalTransfers(rows, { season: "2026/2027", club: "Kuwait SC", role: "player" }).map((r) => r.id)).toEqual(["4", "1", "2"]);
  });

  it("ranks most active clubs excluding free-agent labels", () => {
    const active = topActiveClubs(rows.filter((r) => r.season === "2026/2027"));
    expect(active[0]?.name).toBe("Kuwait SC");
    expect(active[0]?.total).toBe(3);
    expect(active[0]?.arrivals).toBe(2);
    expect(active[0]?.departures).toBe(1);
    expect(active.some((c) => c.name.toLowerCase() === "free agent")).toBe(false);
  });

  it("computes market pulse counts with confirmed vs scheduled moves", () => {
    const pulse = transferMarketPulse(rows, "2026-12-01");
    expect(pulse.confirmed).toBe(3);
    expect(pulse.scheduled).toBe(1);
    expect(pulse.loans).toBe(2);
    expect(pulse.feeMoves).toBe(1);
    expect(pulse.topFeeMove?.id).toBe("1");
  });
});