import { useState } from "react";
import { ArrowRight, DoorOpen, LayoutGrid, Ticket } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useNum, useTx } from "@/lib/auto-translate";
import { canContinueStand, isTestTicket, offerEvent, type OfferLocation, type OfferRow } from "./ticket-types";

export function StandPicker({ offers, locations, availability, loading, failed, onClose, onContinue }: {
  offers: OfferRow[]; locations: OfferLocation[]; availability: Record<string, number>;
  loading: boolean; failed: boolean; onClose: () => void; onContinue: (offer: OfferRow) => void;
}) {
  const tx = useTx();
  const num = useNum();
  const [selected, setSelected] = useState<string | null>(null);
  const chosen = offers.find((offer) => offer.id === selected);
  const info = offers[0] ? offerEvent(offers[0]) : null;
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent data-no-gesture className="z-[130] w-[calc(100%_-_2rem)] max-w-lg rounded-3xl p-5" overlayClassName="z-[129]">
      <div className="pe-6">
        <DialogTitle className="text-xl font-black">{tx("Choose stand")}</DialogTitle>
        <DialogDescription className="mt-2">{tx("See the price, availability, section and gate before continuing.")}</DialogDescription>
        {info && <p className="mt-3 text-sm font-bold">{tx(info.home)} {tx("vs")} {tx(info.away)}</p>}
      </div>
      <div role="radiogroup" aria-label={tx("Stands")} className="max-h-[50dvh] space-y-3 overflow-y-auto overscroll-contain">
        {offers.map((offer) => {
          const location = locations.find((item) => item.offer_id === offer.id);
          const remaining = availability[offer.id] ?? 0;
          const test = isTestTicket(offer);
          const disabled = loading || failed || remaining <= 0;
          return <label key={offer.id} className={`block rounded-2xl border-2 p-4 transition ${selected === offer.id ? "border-primary bg-primary/5" : "border-border bg-card"} ${disabled ? "opacity-60" : "cursor-pointer"}`}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <input type="radio" name="ticket-stand" aria-label={tx(location?.stand_name || offer.stand || offer.name)} checked={selected === offer.id} disabled={disabled} onChange={() => setSelected(offer.id)} className="h-4 w-4 shrink-0 accent-primary" />
                  <span className="text-base font-black">{tx(location?.stand_name || offer.stand || offer.name)}</span>
                </div>
                <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground"><LayoutGrid className="h-4 w-4 shrink-0" /><span>{tx("Section")}: {location ? `${tx(location.section_name || location.section_code)} · ${location.section_code}` : tx("Not specified")}</span></div>
                <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><DoorOpen className="h-4 w-4 shrink-0" /><span>{tx("Gate")}: {location?.gate_name ? tx(location.gate_name) : tx("Not specified")}</span></div>
              </div>
              <div className="text-end">
                <p className="text-base font-black tabular-nums">{offer.is_free && !test ? tx("Free") : `${num(Number(offer.price).toFixed(3))} ${offer.currency}`}</p>
                {test && <span className="text-xs font-bold text-primary">{tx("Test price")}</span>}
              </div>
            </div>
            <p className="mt-3 flex items-center gap-2 text-xs font-bold text-primary"><Ticket className="h-4 w-4" />{loading ? tx("Checking…") : failed ? tx("Availability could not be loaded.") : remaining > 0 ? `${num(remaining)} ${tx(remaining === 1 ? "ticket available" : "tickets available")}` : tx("Sold out")}</p>
            {test && <p className="mt-3 rounded-xl bg-muted p-3 text-xs leading-relaxed text-muted-foreground">{tx("TEST ONLY — sample price. No payment is taken. Not valid for stadium entry.")}</p>}
          </label>;
        })}
      </div>
      <button type="button" disabled={!chosen || !canContinueStand(selected, availability, loading, failed)}
        onClick={() => { if (chosen) onContinue(chosen); }}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-45">
        {tx("Continue")} <ArrowRight className="h-4 w-4 rtl:rotate-180" />
      </button>
    </DialogContent>
  </Dialog>;
}