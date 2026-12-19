export type OfferLocation = { offer_id: string; stand_name: string | null; section_name: string | null; section_code: string; gate_name: string | null };

export function isTestTicket(offer: Pick<OfferRow, "name" | "event_competition">): boolean {
  return offer.name.startsWith("TEST ONLY") && !!offer.event_competition?.startsWith("TEST ONLY");
}

/** Separate offers for the same hand-typed event are alternative stands, not separate matches. */
export function ticketEventKey(offer: OfferRow): string {
  if (offer.match_id) return offer.match_id;
  const info = offerEvent(offer);
  if (!info.kickoff || info.home === "TBD" || info.away === "TBD") return offer.id;
  return JSON.stringify([info.home, info.away, info.competition, info.venue, info.kickoff]);
}

export function canContinueStand(selected: string | null, availability: Record<string, number>, loading: boolean, failed: boolean): boolean {
  return selected !== null && !loading && !failed && (availability[selected] ?? 0) > 0;
}

export type OfferRow = {
  id: string;
  match_id: string | null;
  name: string;
  stand: string | null;
  price: number;
  currency: string;
  is_free: boolean;
  capacity: number | null;
  notes: string | null;
  event_home: string | null;
  event_away: string | null;
  event_competition: string | null;
  event_venue: string | null;
  event_kickoff_at: string | null;
  match: {
    id: string;
    kickoff_at: string | null;
    status: string;
    venue: string | null;
    home: { name: string; logo_url: string | null } | null;
    away: { name: string; logo_url: string | null } | null;
    competition: { name: string; slug: string; logo_url: string | null } | null;
  } | null;
};

export type MyTicket = {
  id: string;
  code: string;
  status: string;
  row_label: string | null;
  seat_label: string | null;
  holder_name: string | null;
  price_paid: number;
  currency: string;
  used_at: string | null;
  for_sale: boolean;
  sale_price: number | null;
  match_id: string | null;
  is_hidden: boolean;
  offer: {
    name: string;
    stand: string | null;
    event_home: string | null;
    event_away: string | null;
    event_competition: string | null;
    event_venue: string | null;
    event_kickoff_at: string | null;
  } | null;
  match: {
    kickoff_at: string | null;
    venue: string | null;
    home: { name: string; logo_url?: string | null } | null;
    away: { name: string; logo_url?: string | null } | null;
    competition: { name: string } | null;
  } | null;
};

export type EventInfo = {
  home: string;
  away: string;
  competition: string | null;
  venue: string | null;
  kickoff: string | null;
};

export const TICKET_SELECT =
  "id, code, status, row_label, seat_label, holder_name, price_paid, currency, used_at, created_at, for_sale, sale_price, is_hidden, match_id, offer:offer_id(name, stand, event_home, event_away, event_competition, event_venue, event_kickoff_at), match:match_id(kickoff_at, venue, home:home_team_id(name, logo_url), away:away_team_id(name, logo_url), competition:competition_id(name))";

/** Details saved on the ticket itself win, so a deleted match never empties a pass. */
export function offerEvent(offer: OfferRow): EventInfo {
  return {
    home: offer.event_home || offer.match?.home?.name || "TBD",
    away: offer.event_away || offer.match?.away?.name || "TBD",
    competition: offer.event_competition || offer.match?.competition?.name || null,
    venue: offer.event_venue || offer.match?.venue || null,
    kickoff: offer.event_kickoff_at || offer.match?.kickoff_at || null,
  };
}

export function ticketEvent(ticket: MyTicket): EventInfo {
  return {
    home: ticket.offer?.event_home || ticket.match?.home?.name || "TBD",
    away: ticket.offer?.event_away || ticket.match?.away?.name || "TBD",
    competition: ticket.offer?.event_competition || ticket.match?.competition?.name || null,
    venue: ticket.offer?.event_venue || ticket.match?.venue || null,
    kickoff: ticket.offer?.event_kickoff_at || ticket.match?.kickoff_at || null,
  };
}

/** A pass stops working three hours after kickoff. */
export function isExpired(kickoff: string | null | undefined): boolean {
  if (!kickoff) return false;
  return Date.now() - new Date(kickoff).getTime() > 3 * 60 * 60 * 1000;
}

/** Reselling closes ten minutes before kickoff — the pass itself stays valid. */
export function sellingClosed(kickoff: string | null | undefined): boolean {
  if (!kickoff) return false;
  return Date.now() > new Date(kickoff).getTime() - 10 * 60 * 1000;
}