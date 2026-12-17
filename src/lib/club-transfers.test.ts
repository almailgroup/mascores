import { describe, expect, it } from "vitest";
import type { Transfer } from "@/lib/db";
import {
  classifyClubTransfer,
  counterpartyClub,
  groupClubTransfers,
  isScheduledMove,
  transferSeasonKey,
  transferSeasons,
} from "./club-transfers";

function makeTransfer(overrides: Partial<Transfer>): Transfer {
  return {
    id: "t-1",
    hidden: false,
    person_type: "player",
    person_id: "p-1",
    from_club: null,
    to_club: null,
    from_club_logo_url: null,
    to_club_logo_url: null,
    moved_on: "2026-09-10",
    fee: null,
    transfer_type: "Transfer",
    sort_order: 0,
    created_at: "2026-09-10T00:00:00Z",
    season: "26/27",
    ...overrides,
  };
}

describe("club transfer organization", () => {
  it("classifies arrivals and departures relative to the club", () => {
    expect(classifyClubTransfer(makeTransfer({ from_club: "Al Qadsia SC", to_club: "Sulaibikhat FC" }), "Sulaibikhat FC")).toBe("in");
    expect(classifyClubTransfer(makeTransfer({ from_club: "Sulaibikhat FC", to_club: null }), "Sulaibikhat FC")).toBe("out");
    expect(classifyClubTransfer(makeTransfer({ from_club: "Al Arabi SC", to_club: "Kazma SC" }), "Sulaibikhat FC")).toBeNull();
  });

  it("resolves counterparty club and normalizes unattached labels to null", () => {
    const arrival = makeTransfer({ from_club: "Al Seeb FC", to_club: "Al Qadsia SC", from_club_logo_url: "seeb.png" });
    expect(counterpartyClub(arrival, "in")).toEqual({ name: "Al Seeb FC", logoUrl: "seeb.png" });
    expect(counterpartyClub(makeTransfer({ from_club: "No Club", to_club: "Al Qadsia SC" }), "in")).toEqual({ name: null, logoUrl: null });
    expect(counterpartyClub(makeTransfer({ from_club: "Al Qadsia SC", to_club: null }), "out")).toEqual({ name: null, logoUrl: null });
  });

  it("extracts and normalizes seasons including fallback from move date", () => {
    expect(transferSeasonKey({ season: "26/27", moved_on: null })).toBe("2026/2027");
    expect(transferSeasonKey({ season: null, moved_on: "2026-08-29" })).toBe("2026/2027");
    expect(transferSeasonKey({ season: null, moved_on: "2026-02-15" })).toBe("2025/2026");
    expect(transferSeasons([
      { season: "24/25", moved_on: "2024-08-01" },
      { season: "26/27", moved_on: "2026-09-01" },
      { season: "2026/2027", moved_on: "2026-10-01" },
    ])).toEqual(["2026/2027", "2024/2025"]);
  });

  it("groups by season and direction with newest moves first", () => {
    const rows = [
      makeTransfer({ id: "old-in", from_club: "Al Arabi SC", to_club: "Sulaibikhat FC", moved_on: "2026-08-29", season: "26/27" }),
      makeTransfer({ id: "new-in", from_club: null, to_club: "Sulaibikhat FC", moved_on: "2026-10-25", season: "26/27" }),
      makeTransfer({ id: "out-1", from_club: "Sulaibikhat FC", to_club: null, moved_on: "2026-10-26", season: "26/27" }),
      makeTransfer({ id: "prev-season", from_club: "Kazma SC", to_club: "Sulaibikhat FC", moved_on: "2025-08-10", season: "25/26" }),
    ];
    const grouped = groupClubTransfers(rows, "Sulaibikhat FC", "2026/2027");
    expect(grouped.arrivals.map((r) => r.id)).toEqual(["new-in", "old-in"]);
    expect(grouped.departures.map((r) => r.id)).toEqual(["out-1"]);
    expect(grouped.total).toBe(3);
  });

  it("flags future-dated moves as scheduled", () => {
    expect(isScheduledMove("2027-06-30", "2026-12-01")).toBe(true);
    expect(isScheduledMove("2026-10-26", "2026-12-01")).toBe(false);
    expect(isScheduledMove(null, "2026-12-01")).toBe(false);
  });
});