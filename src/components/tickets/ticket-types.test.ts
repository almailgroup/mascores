import { describe, expect, it } from "vitest";
import { canContinueStand, ticketEventKey, type OfferRow } from "./ticket-types";

const offer: OfferRow = {
  id: "left-offer", match_id: null, name: "Ticket", stand: "Left Stand", price: 2.5, currency: "KWD",
  is_free: false, capacity: 2, notes: null, event_home: "Team A", event_away: "Team B",
  event_competition: "Preview", event_venue: "Test Stadium", event_kickoff_at: "2026-12-26T16:00:00Z", match: null,
};

describe("buyer stand selection", () => {
  it("requires the fan to choose a stand before continuing", () => {
    expect(canContinueStand(null, { left: 2 }, false, false)).toBe(false);
    expect(canContinueStand("left", { left: 2 }, false, false)).toBe(true);
  });
  it("prevents continuing with a sold-out or unchecked stand", () => {
    expect(canContinueStand("left", { left: 0 }, false, false)).toBe(false);
    expect(canContinueStand("left", {}, false, false)).toBe(false);
    expect(canContinueStand("left", { left: 2 }, true, false)).toBe(false);
    expect(canContinueStand("left", { left: 2 }, false, true)).toBe(false);
  });
  it("offers the stands for one hand-typed event together but separates different kickoffs", () => {
    expect(ticketEventKey(offer)).toBe(ticketEventKey({ ...offer, id: "right-offer", stand: "Right Stand" }));
    expect(ticketEventKey(offer)).not.toBe(ticketEventKey({ ...offer, event_kickoff_at: "2026-12-27T16:00:00Z" }));
  });
});