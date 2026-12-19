import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Minus, Plus, RefreshCw, ShieldCheck, X, Phone, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { claimTicket, listResaleTickets } from "@/lib/tickets.functions";
import { useDates, useNum, useTx } from "@/lib/auto-translate";
import { TicketOverlay } from "@/components/ticket-overlay";
import { TeamCrest } from "@/components/team-crest";
import { TicketCard } from "./ticket-pass";
import { isTestTicket, offerEvent, TICKET_SELECT, type MyTicket, type OfferRow, type OfferLocation } from "./ticket-types";

/** Supporter-to-supporter resale list. Buying transfers ownership and issues a fresh QR code. */
export function ResaleMarket() {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const load = useServerFn(listResaleTickets);
  const error: string | null = null;
  const list = useQuery({ queryKey: ["resale-tickets"], queryFn: () => load({}) });

  if (list.isLoading) {
    return (
      <div className="space-y-3">
        <div className="h-28 animate-pulse rounded-2xl border border-border bg-card/60" />
        <div className="h-28 animate-pulse rounded-2xl border border-border bg-card/60" />
      </div>
    );
  }

  const items = list.data ?? [];
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
          <RefreshCw className="h-5 w-5" />
        </div>
        <h3 className="mt-3 text-base font-bold text-foreground">{tx("No resale tickets right now")}</h3>
        <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
          {tx("When fans put a ticket up for sale, it shows up here with a brand new QR code for the buyer.")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs font-semibold text-destructive">
          {tx(error)}
        </div>
      )}
      {items.map((item) => {
        const offer = item.offer as {
          name?: string; stand?: string | null; price?: number | null;
          event_home?: string | null; event_away?: string | null;
          event_competition?: string | null; event_venue?: string | null; event_kickoff_at?: string | null;
        } | null;
        const home = offer?.event_home || item.match?.home?.name || "TBD";
        const away = offer?.event_away || item.match?.away?.name || "TBD";
        const kickoff = offer?.event_kickoff_at || item.match?.kickoff_at || null;
        const face = Number(offer?.price ?? 0);

        return (
          <div key={item.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b border-border/70 p-4">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[0.65rem] font-bold uppercase tracking-wider text-primary">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tx("Resale ticket · New QR code")}</span>
                </div>
                <div className="mt-1 truncate text-sm font-black text-foreground">
                  {tx(home)} <span className="font-semibold text-muted-foreground">{tx("vs")}</span> {tx(away)}
                </div>
                <div className="mt-1 truncate text-xs text-muted-foreground">
                  {[offer?.name ? tx(offer.name) : null, offer?.stand ? tx(offer.stand) : null, offer?.event_competition ? tx(offer.event_competition) : null, kickoff ? num(dates.kickoff(kickoff)) : null].filter(Boolean).join(" · ")}
                </div>
                <div className="mt-1.5 text-[0.7rem] text-muted-foreground">
                  {tx("Original price")}: <span className="font-bold text-foreground">{face > 0 ? `${num(face)} ${item.currency}` : tx("Free")}</span>
                </div>
              </div>
              <div className="shrink-0 rounded-xl bg-primary/10 px-3 py-2 text-end">
                <div className="text-[0.6rem] font-bold uppercase tracking-wider text-primary">{tx("Price")}</div>
                <div className="text-lg font-black leading-tight tabular-nums text-foreground">
                  {num(Number(item.sale_price ?? 0))} <span className="text-xs font-bold text-muted-foreground">{item.currency}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/25 px-4 py-3">
              <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                <div className="text-[0.62rem] font-bold uppercase tracking-wider text-muted-foreground">{tx("Seller contact")}</div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold text-foreground">
                  {item.seller_phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3 text-primary" />{item.seller_phone}</span>}
                  {item.seller_email && <span className="inline-flex items-center gap-1 break-all"><Mail className="h-3 w-3 text-primary" />{item.seller_email}</span>}
                  {!item.seller_phone && !item.seller_email && <span className="text-muted-foreground">{tx("No contact given")}</span>}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {item.seller_phone && (
                  <a href={`https://wa.me/${item.seller_phone.replace(/[^0-9]/g, "")}`} target="_blank" rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground transition active:scale-95">
                    <Phone className="h-3.5 w-3.5" /> {tx("Contact seller")}
                  </a>
                )}
                {item.seller_email && (
                  <a href={`mailto:${item.seller_email}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-primary/40 px-4 text-xs font-bold text-primary transition active:scale-95">
                    <Mail className="h-3.5 w-3.5" /> {tx("Email seller")}
                  </a>
                )}
              </div>
              <p className="w-full text-[0.68rem] text-muted-foreground">{tx("Agree the price and payment directly with the seller. The ticket moves to you only after the seller transfers it.")}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

type Step = "quantity" | "details" | "payment" | "issuing" | "done";
type Holder = { name: string; email: string; phone: string };

/** Full-screen portalled booking modal: Quantity → Holder details (paid) → Confirm → Issued QR passes. */
export function CheckoutModal({ offer, remaining, location, onClose }: { offer: OfferRow; remaining: number; location?: OfferLocation | undefined; onClose: () => void }) {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const { user } = useAuth();
  const qc = useQueryClient();
  const claim = useServerFn(claimTicket);
  const [step, setStep] = useState<Step>("quantity");
  const [quantity, setQuantity] = useState(1);
  const [holders, setHolders] = useState<Holder[]>([{ name: "", email: user?.email ?? "", phone: "" }]);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<MyTicket[]>([]);
  const max = Math.max(1, Math.min(10, remaining));
  const info = offerEvent(offer);

  const setQty = (q: number) => {
    const next = Math.max(1, Math.min(max, q));
    setQuantity(next);
    setHolders((prev) => Array.from({ length: next }, (_, i) => prev[i] ?? { name: "", email: user?.email ?? "", phone: "" }));
  };

  const issue = async () => {
    setStep("issuing");
    setError(null);
    try {
      const res = await claim({
        data: {
          offerId: offer.id,
          quantity,
          holders: offer.is_free ? undefined : holders.map((h) => ({ name: h.name, email: h.email, phone: h.phone })),
          accessCode: code.trim() || undefined,
          skipPayment: true,
        },
      });
      if (!res.ok) {
        setError(res.reason === "sold_out" ? tx("There are not enough tickets left.") : tx("This ticket is no longer available."));
        setStep("payment");
        return;
      }
      await qc.invalidateQueries({ queryKey: ["my-tickets"] });
      const { data } = await supabase.from("tickets").select(TICKET_SELECT).in("id", res.ticketIds);
      setIssued((data ?? []) as unknown as MyTicket[]);
      setStep("done");
    } catch {
      setError(tx("Something went wrong. Please try again."));
      setStep("payment");
    }
  };

  const stepIndex = step === "quantity" ? 1 : step === "details" ? 2 : 3;
  const totalSteps = offer.is_free ? 2 : 3;
  const displayStep = offer.is_free && stepIndex === 3 ? 2 : stepIndex;

  return (
    <TicketOverlay>
      <div className="fixed inset-0 z-[120] overflow-y-auto overscroll-contain bg-background">
        <div className="sticky top-0 z-10 border-b border-border bg-background/95 pt-[var(--sa-top)] backdrop-blur-xl">
          <div className="mx-auto flex w-full max-w-lg items-center gap-3 px-4 py-3 sm:px-5">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-bold text-foreground transition hover:border-primary/50"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {tx("Back")}
            </button>
            <div className="min-w-0 flex-1 text-center">
              <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                {step === "done" ? tx("Confirmed") : `${tx("Step")} ${num(displayStep)} / ${num(totalSteps)}`}
              </span>
            </div>
            <button type="button" aria-label={tx("Close")} onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted">
              <X className="h-4 w-4" />
            </button>
          </div>
          {step !== "done" && (
            <div className="h-0.5 w-full bg-muted">
              <div className="h-full bg-primary transition-all duration-300" style={{ width: `${(displayStep / totalSteps) * 100}%` }} />
            </div>
          )}
        </div>

        <div className="mx-auto w-full max-w-lg px-4 pb-[calc(6rem+var(--sa-bottom))] pt-5 sm:px-5">
          <div className="mb-5 overflow-hidden rounded-2xl border border-border bg-[var(--sports-header-surface)] p-4 text-[var(--sports-header-foreground)]">
            <div className="flex items-center justify-between gap-2 text-[0.65rem] font-bold uppercase tracking-widest opacity-80">
              <span className="truncate">{tx(offer.name)}{offer.stand ? ` · ${tx(offer.stand)}` : ""}</span>
              <span className="shrink-0 tabular-nums">{offer.is_free ? tx("Free") : `${num(offer.price)} ${offer.currency}`}</span>
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <TeamCrest name={info.home} logo={offer.match?.home?.logo_url} className="h-7 w-7 shrink-0" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-base font-black leading-tight">
                  {tx(info.home)} <span className="font-semibold opacity-60">{tx("vs")}</span> {tx(info.away)}
                </h2>
                <div className="mt-0.5 truncate text-xs opacity-75">
                  {[info.kickoff ? num(dates.kickoff(info.kickoff)) : null, info.venue ? tx(info.venue) : null].filter(Boolean).join(" · ")}
                </div>
              </div>
              <TeamCrest name={info.away} logo={offer.match?.away?.logo_url} className="h-7 w-7 shrink-0" />
            </div>
          </div>

          {location && <div className="mb-4 rounded-2xl border border-border bg-card p-4 text-sm">
            <div className="font-bold">{tx(location.stand_name || offer.stand || offer.name)}</div>
            <div className="mt-1 text-xs text-muted-foreground">{tx("Section")}: {location.section_code} · {tx("Gate")}: {tx(location.gate_name || "Not specified")}</div>
          </div>}
          {isTestTicket(offer) && <div className="mb-4 rounded-2xl border border-primary/25 bg-primary/5 p-4 text-xs leading-relaxed">
            <p className="font-bold text-primary">{tx("Test price")}: {num(Number(offer.price).toFixed(3))} {offer.currency}</p>
            <p className="mt-1">{tx("TEST ONLY — sample price. No payment is taken. Not valid for stadium entry.")}</p>
          </div>}

          {!user ? (
            <div className="rounded-2xl border border-border bg-card p-6 text-center">
              <div className="text-sm font-bold text-foreground">{tx("Sign in to get tickets")}</div>
              <p className="mt-1 text-xs text-muted-foreground">{tx("Your QR tickets will be saved in your account.")}</p>
              <Link to="/auth" className="mt-4 inline-flex h-10 items-center rounded-full bg-primary px-6 text-xs font-bold text-primary-foreground">
                {tx("Sign in")}
              </Link>
            </div>
          ) : step === "quantity" ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-card p-5">
                <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tx("How many tickets?")}</div>
                <div className="mt-4 flex items-center justify-between">
                  <button type="button" aria-label={tx("Decrease quantity")} onClick={() => setQty(quantity - 1)} className="grid h-11 w-11 place-items-center rounded-full border border-border bg-background transition hover:border-primary">
                    <Minus className="h-4 w-4" />
                  </button>
                  <div className="text-4xl font-black tabular-nums text-foreground">{num(quantity)}</div>
                  <button type="button" aria-label={tx("Increase quantity")} onClick={() => setQty(quantity + 1)} className="grid h-11 w-11 place-items-center rounded-full border border-border bg-background transition hover:border-primary">
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-3 text-center text-xs font-medium text-muted-foreground">
                  {num(remaining)} {tx("tickets available")}
                </div>
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-border bg-muted/35 px-4 py-3.5 text-sm font-bold">
                <span className="text-muted-foreground">{tx("Total")}</span>
                <span className="text-base font-black tabular-nums text-foreground">
                  {offer.is_free ? tx("Free") : `${num((Number(offer.price) * quantity).toFixed(2))} ${offer.currency}`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStep(offer.is_free ? "payment" : "details")}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground transition hover:brightness-110"
              >
                {tx("Continue")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            </div>
          ) : step === "details" ? (
            <div className="space-y-4">
              {holders.map((holder, index) => (
                <div key={index} className="space-y-3 rounded-2xl border border-border bg-card p-4">
                  <div className="text-[0.68rem] font-black uppercase tracking-widest text-primary">
                    {tx("Ticket")} {num(index + 1)} {tx("of")} {num(quantity)}
                  </div>
                  <Labeled label={tx("Full name")}>
                    <input value={holder.name} className={fieldCls} placeholder={tx("Full name")}
                      onChange={(e) => setHolders(holders.map((h, i) => (i === index ? { ...h, name: e.target.value } : h)))} />
                  </Labeled>
                  <Labeled label={tx("Email")}>
                    <input value={holder.email} inputMode="email" className={fieldCls}
                      onChange={(e) => setHolders(holders.map((h, i) => (i === index ? { ...h, email: e.target.value } : h)))} />
                  </Labeled>
                  <Labeled label={tx("Phone")}>
                    <input value={holder.phone} inputMode="tel" className={fieldCls}
                      onChange={(e) => setHolders(holders.map((h, i) => (i === index ? { ...h, phone: e.target.value } : h)))} />
                  </Labeled>
                </div>
              ))}
              <Labeled label={tx("Admin code (optional)")}>
                <input value={code} onChange={(e) => setCode(e.target.value)} className={fieldCls} placeholder="MAMA2026" />
              </Labeled>
              <button
                type="button"
                disabled={holders.some((h) => !h.name.trim())}
                onClick={() => setStep("payment")}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50"
              >
                {tx("Continue")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </button>
              <button type="button" onClick={() => setStep("quantity")} className="h-9 w-full text-xs font-bold text-muted-foreground">
                {tx("Back")}
              </button>
            </div>
          ) : step === "payment" ? (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-border bg-card p-5">
                <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{tx("Amount due")}</div>
                <div className="mt-1 text-3xl font-black tabular-nums text-foreground">
                  {offer.is_free ? tx("Free") : `${num((Number(offer.price) * quantity).toFixed(2))} ${offer.currency}`}
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                  {tx("Online payment is coming soon. Confirm now to get your QR tickets right away.")}
                </p>
              </div>
              {error && <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive">{error}</div>}
              <button type="button" disabled className="inline-flex h-11 w-full items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">
                {tx("Pay online — coming soon")}
              </button>
              <button
                type="button"
                onClick={issue}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground transition hover:brightness-110"
              >
                {offer.is_free ? tx("Get free ticket") : tx("Confirm & get tickets")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </button>
              <button type="button" onClick={() => setStep(offer.is_free ? "quantity" : "details")} className="h-9 w-full text-xs font-bold text-muted-foreground">
                {tx("Back")}
              </button>
            </div>
          ) : step === "issuing" ? (
            <div className="flex flex-col items-center gap-3 py-14 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <div className="text-sm font-bold text-foreground">{tx("Getting your tickets ready…")}</div>
              <p className="text-xs text-muted-foreground">{tx("Creating your QR codes.")}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-xl bg-primary/10 px-4 py-3 text-sm font-bold text-primary">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {issued.length > 1 ? tx("Your tickets are ready") : tx("Your ticket is ready")}
              </div>
              {issued.map((ticket) => <TicketCard key={ticket.id} ticket={ticket} />)}
              <p className="text-center text-xs text-muted-foreground">
                {tx("Keep these QR codes safe — each ticket can only be scanned once at the gate.")}
              </p>
              <button type="button" onClick={onClose} className="inline-flex h-12 w-full items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                {tx("Done")}
              </button>
            </div>
          )}
        </div>
      </div>
    </TicketOverlay>
  );
}

const fieldCls = "h-11 w-full rounded-xl border border-border bg-background px-3 text-base outline-none focus:border-primary sm:text-sm";

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[0.68rem] font-bold uppercase tracking-wider text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}