import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Ticket as TicketIcon, CheckCircle2, Clock, ChevronRight, X, CalendarPlus, EyeOff, Eye, Tag, Loader2, Wallet, MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { listTicketForSale, unlistTicket } from "@/lib/tickets.functions";
import { useDates, useNum, useTx } from "@/lib/auto-translate";
import { QrCode } from "@/components/qr-code";
import { TicketOverlay } from "@/components/ticket-overlay";
import { Button } from "@/components/ui/button";
import { isExpired, sellingClosed, ticketEvent, type MyTicket } from "./ticket-types";

/** Compact stadium-pass row: tap to reveal the full QR entry pass. */
export function TicketRow({ ticket, onOpen }: { ticket: MyTicket; onOpen: () => void }) {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const info = ticketEvent(ticket);
  const used = ticket.status === "used";
  const expired = !used && isExpired(info.kickoff);
  const inactive = used || expired;

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group flex w-full items-stretch overflow-hidden rounded-2xl border text-start transition active:scale-[0.99] ${
        inactive
          ? "border-border bg-muted/30 opacity-80"
          : "border-border bg-card shadow-sm hover:border-primary/50"
      }`}
    >
      <span className={`w-1.5 shrink-0 ${inactive ? "bg-muted-foreground/30" : "bg-primary"}`} />
      <div className="flex min-w-0 flex-1 items-center gap-3 p-3.5">
        <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${inactive ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>
          <TicketIcon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          {info.competition && (
            <div className="truncate text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">
              {tx(info.competition)}
            </div>
          )}
          <div className="truncate text-sm font-bold text-foreground">
            {tx(info.home)} <span className="font-normal text-muted-foreground">{tx("vs")}</span> {tx(info.away)}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.7rem] text-muted-foreground">
            {info.kickoff && <span>{num(dates.kickoff(info.kickoff))}</span>}
            {ticket.offer?.stand && <span>· {tx(ticket.offer.stand)}</span>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.65rem] font-bold ${
              inactive ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"
            }`}>
              {used ? tx("Scanned") : expired ? tx("Expired") : tx("Tap to open QR pass")}
            </span>
            {ticket.for_sale && !inactive && (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/5 px-2 py-0.5 text-[0.65rem] font-bold text-primary">
                {tx("Listed")} · {num(Number(ticket.sale_price ?? 0))} {ticket.currency}
              </span>
            )}
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:rotate-180" />
      </div>
    </button>
  );
}

/** Full pass with the QR code, opened from a ticket row. */
export function TicketSheet({ ticket, onClose }: { ticket: MyTicket; onClose: () => void }) {
  const tx = useTx();
  return (
    <TicketOverlay>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tx("Your ticket")}
        className="fixed inset-0 z-[90] flex items-end justify-center bg-foreground/60 backdrop-blur-[2px] sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="max-h-[calc(100dvh-var(--sa-top)-1rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl border border-border bg-background p-4 pb-[calc(2rem+var(--sa-bottom))] shadow-2xl sm:max-h-[88dvh] sm:rounded-3xl sm:p-5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-[0.18em] text-muted-foreground">{tx("Matchday pass")}</h3>
            <Button variant="ghost" size="icon" aria-label={tx("Close ticket")} onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
          <TicketCard ticket={ticket} />
        </div>
      </div>
    </TicketOverlay>
  );
}

/** Digital stadium entry pass: dark-blue branded header, match details, perforated QR stub. */
export function TicketCard({ ticket }: { ticket: MyTicket }) {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const used = ticket.status === "used";
  const info = ticketEvent(ticket);
  const expired = !used && isExpired(info.kickoff);
  const inactive = used || expired;

  return (
    <div className={`relative overflow-hidden rounded-2xl border shadow-md ${inactive ? "border-border bg-muted/30" : "border-primary/30 bg-card"}`}>
      <div className="flex items-center justify-between gap-2 bg-[var(--sports-header-surface)] px-4 py-3 text-[var(--sports-header-foreground)]">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-primary" />
          <span className="text-[0.65rem] font-black uppercase tracking-[0.2em]">{tx("Official entry pass")}</span>
        </div>
        <span className="rounded-full bg-[var(--sports-header-chip)] px-2.5 py-0.5 text-[0.68rem] font-bold tabular-nums">
          {ticket.price_paid > 0 ? `${num(ticket.price_paid)} ${ticket.currency}` : tx("Free")}
        </span>
      </div>

      <div className="p-4">
        <div className="text-[0.65rem] font-bold uppercase tracking-widest text-primary">
          {info.competition ? tx(info.competition) : tx("Match")}
        </div>
        <div className="mt-1 text-lg font-black leading-tight text-foreground">
          {tx(info.home)} <span className="font-semibold text-muted-foreground">{tx("vs")}</span> {tx(info.away)}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {info.kickoff && <span>{num(dates.kickoff(info.kickoff))}</span>}
          {info.venue && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 shrink-0" />
              {tx(info.venue)}
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-muted/30 p-3 text-xs">
          <Cell label={tx("Category")} value={ticket.offer ? tx(ticket.offer.name) : "—"} />
          <Cell label={tx("Stand")} value={ticket.offer?.stand ? tx(ticket.offer.stand) : "—"} />
          <Cell label={tx("Holder")} value={ticket.holder_name || "—"} />
          <Cell label={tx("Gate status")} value={used ? tx("Scanned") : expired ? tx("Expired") : tx("Valid")} />
          {ticket.row_label && <Cell label={tx("Row")} value={num(ticket.row_label)} />}
          {ticket.seat_label && <Cell label={tx("Seat")} value={num(ticket.seat_label)} />}
        </div>

        <div className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.68rem] font-bold ${
          inactive ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"
        }`}>
          {inactive ? <Clock className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
          {used ? tx("Already scanned at gate") : expired ? tx("Expired") : tx("Valid — scan once at the gate")}
        </div>

        <TicketActions ticket={ticket} />
      </div>

      <div className="relative flex flex-col items-center justify-center gap-2.5 border-t border-dashed border-border bg-muted/25 px-4 py-5">
        <span aria-hidden="true" className="absolute -start-2.5 -top-2.5 h-5 w-5 rounded-full border border-border bg-background" />
        <span aria-hidden="true" className="absolute -end-2.5 -top-2.5 h-5 w-5 rounded-full border border-border bg-background" />
        <div className="rounded-xl border border-border bg-background p-2.5 shadow-sm">
          <QrCode value={ticket.code} size={132} className={inactive ? "opacity-35" : ""} />
        </div>
        <div className="break-all text-center font-mono text-xs font-semibold tracking-wider text-muted-foreground">
          {ticket.code}
        </div>
      </div>
    </div>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[0.62rem] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-0.5 break-words font-bold text-foreground">{value}</div>
    </div>
  );
}

/** Sell / stop selling, calendar export, wallet badge, and hide/restore. */
function TicketActions({ ticket }: { ticket: MyTicket }) {
  const tx = useTx();
  const num = useNum();
  const qc = useQueryClient();
  const unlist = useServerFn(unlistTicket);
  const [busy, setBusy] = useState(false);
  const [sellOpen, setSellOpen] = useState(false);
  const info = ticketEvent(ticket);
  const closed = sellingClosed(info.kickoff);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["my-tickets"] });
    await qc.invalidateQueries({ queryKey: ["resale-tickets"] });
  };

  const addToCalendar = () => {
    const start = info.kickoff ? new Date(info.kickoff) : new Date();
    const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    const title = `${info.home} vs ${info.away}`;
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mansour Almail Scores//Tickets//EN", "BEGIN:VEVENT",
      `UID:${ticket.id}`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(new Date(start.getTime() + 2 * 3600000))}`, `SUMMARY:${title}`,
      `LOCATION:${info.venue ?? ""}`, `DESCRIPTION:Ticket code ${ticket.code}`, "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${ticket.code}.ics`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  if (ticket.status !== "valid") return null;

  const pill = "inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[0.7rem] font-bold text-foreground transition hover:border-primary/50";

  return (
    <div className="mt-3.5 flex flex-wrap items-center gap-2">
      {ticket.for_sale ? (
        <>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary/15 px-3 text-[0.7rem] font-bold text-primary">
            <Tag className="h-3 w-3" /> {tx("For sale")} · {num(Number(ticket.sale_price ?? 0))} {ticket.currency}
          </span>
          <button
            type="button"
            disabled={busy}
            className={pill}
            onClick={async () => {
              setBusy(true);
              try { await unlist({ data: { ticketId: ticket.id } }); await refresh(); }
              finally { setBusy(false); }
            }}
          >
            {tx("Stop selling")}
          </button>
        </>
      ) : closed ? (
        <span className="inline-flex items-center rounded-full border border-dashed border-border px-3 py-1 text-[0.68rem] font-semibold text-muted-foreground">
          {tx("Selling closed — your ticket still works at the gate")}
        </span>
      ) : (
        <button type="button" className={pill} onClick={() => setSellOpen(true)}>
          <Tag className="h-3 w-3 text-primary" /> {tx("Sell this ticket")}
        </button>
      )}
      <button type="button" className={pill} onClick={addToCalendar}>
        <CalendarPlus className="h-3 w-3 text-primary" /> {tx("Add to calendar")}
      </button>
      <span className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-[0.7rem] font-semibold text-muted-foreground">
        <Wallet className="h-3 w-3" /> {tx("Wallet")} · {tx("Soon")}
      </span>
      <button
        type="button"
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-[0.7rem] font-bold text-muted-foreground transition hover:text-foreground"
        onClick={async () => {
          await supabase.from("tickets").update({ is_hidden: !ticket.is_hidden }).eq("id", ticket.id);
          await refresh();
        }}
      >
        {ticket.is_hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
        {ticket.is_hidden ? tx("Restore") : tx("Hide")}
      </button>
      {sellOpen && (
        <SellSheet
          ticket={ticket}
          onClose={() => setSellOpen(false)}
          onDone={async () => { setSellOpen(false); await refresh(); }}
        />
      )}
    </div>
  );
}

/** Portalled sheet for listing a pass on the supporter resale board. */
function SellSheet({ ticket, onClose, onDone }: { ticket: MyTicket; onClose: () => void; onDone: () => void }) {
  const tx = useTx();
  const sell = useServerFn(listTicketForSale);
  const [price, setPrice] = useState(String(ticket.price_paid || 0));
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim();
    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) return setError("Please enter a valid non-negative price.");
    if (cleanPhone.length < 6) return setError("Please add a phone number buyers can reach you on.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return setError("Please add a valid email address.");
    setBusy(true); setError(null);
    try {
      await sell({ data: { ticketId: ticket.id, price: parsedPrice, phone: cleanPhone, email: cleanEmail } });
      onDone();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not list this ticket."); }
    finally { setBusy(false); }
  };

  const field = "mt-1 h-11 w-full rounded-xl border border-border bg-background px-3 text-base outline-none focus:border-primary sm:text-sm";
  return (
    <TicketOverlay>
      <div className="fixed inset-0 z-[130] flex items-end justify-center bg-foreground/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
        <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl border border-border bg-card p-5 pb-[calc(1.25rem+var(--sa-bottom))] shadow-2xl sm:rounded-3xl sm:pb-5" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black">{tx("Sell this ticket")}</h3>
            <button type="button" aria-label={tx("Close")} className="grid h-8 w-8 place-items-center rounded-full border border-border" onClick={onClose}>
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{tx("Buyers will see your price and contact details. A new QR code is issued when purchased.")}</p>
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">{tx("Price")} ({ticket.currency})</span>
              <input className={field} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
            <label className="block">
              <span className="text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">{tx("Your phone number")}</span>
              <input className={field} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+965 ..." />
            </label>
            <label className="block">
              <span className="text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">{tx("Your email")}</span>
              <input className={field} inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" />
            </label>
          </div>
          {error && <p className="mt-3 text-xs font-semibold text-destructive">{tx(error)}</p>}
          <button
            type="button"
            disabled={busy}
            className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50"
            onClick={submit}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {tx("List for sale")}
          </button>
        </div>
      </div>
    </TicketOverlay>
  );
}