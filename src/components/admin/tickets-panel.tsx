import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, Loader2, Pencil, Plus, QrCode as QrIcon, Ticket, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Empty, PanelHead, Pill, SearchField, Segmented, Spinner, actionBtn, actionPrimary, card } from "./kit";
import { supabase } from "@/integrations/supabase/client";
import { QrCode } from "@/components/qr-code";
import { generateTicketPool, scanTicket } from "@/lib/tickets.functions";
import { formatKickoff } from "@/lib/db";
import { Field, inputCls, btnPrimary, Modal } from "./ui";
import { ConfirmDelete } from "@/components/confirm-delete";
import { TicketScanner } from "@/components/ticket-scanner";

type MatchOption = {
  id: string; kickoff_at: string | null; venue: string | null;
  home: { name: string } | null; away: { name: string } | null; competition: { name: string } | null;
};

type Offer = {
  id: string; match_id: string | null; name: string; stand: string | null; price: number; currency: string; resale_max_price: number | null;
  is_free: boolean; capacity: number | null; show_row: boolean; show_seat: boolean; notes: string | null; is_active: boolean;
  approval_status?: string | null;
  event_home?: string | null; event_away?: string | null; event_competition?: string | null;
  event_venue?: string | null; event_kickoff_at?: string | null;
};

const emptyOffer = {
  name: "General admission", stand: "", price: "3", currency: "KWD", is_free: false, resale_max_price: "",
  capacity: "100", show_row: true, show_seat: true, notes: "", is_active: true,
  event_home: "", event_away: "", event_competition: "", event_venue: "", event_kickoff: "",
};

/** ISO timestamp ⇄ the value an <input type="datetime-local"> expects. */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** What this ticket is for, taken from its own saved details first. */
export function offerEventLabel(offer: Offer): string {
  const teams = [offer.event_home, offer.event_away].filter(Boolean).join(" vs ");
  return [teams || null, offer.event_competition, offer.event_kickoff_at ? formatKickoff(offer.event_kickoff_at) : null, offer.event_venue]
    .filter(Boolean).join(" · ");
}



/**
 * Admin ticketing: create ticket types per match, issue passes and scan QR codes.
 * When the owner asked for approval, new tickets are held back until he says yes.
 */
export function TicketsPanel({ needsApproval = false }: { needsApproval?: boolean }) {
  const [view, setView] = useState<"offers" | "sellers" | "scan">("offers");
  const label = { offers: "Tickets", sellers: "Sellers", scan: "Scan QR code" } as const;
  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={Ticket} title="Tickets" subtitle={view === "offers" ? "Create a ticket for a match, then follow how many are sold." : view === "sellers" ? "People who put a ticket they bought up for resale." : "Point the camera at a ticket's QR code to let the fan in."} />
      <Segmented value={view} onChange={setView} options={[{ key: "offers", label: label.offers, icon: Ticket }, { key: "sellers", label: label.sellers, icon: Users }, { key: "scan", label: "Scan", icon: QrIcon }]} />
      {view === "offers" ? <OffersView needsApproval={needsApproval} /> : view === "sellers" ? <SellersView /> : <TicketScanner />}
    </div>
  );
}

/** Everyone reselling a pass right now, with the phone and email they gave buyers. */
function SellersView() {
  const sellers = useQuery({
    queryKey: ["admin-ticket-sellers"],
    queryFn: async () => {
      const { data } = await supabase
        .from("tickets")
        .select("id, code, sale_price, price_paid, currency, seller_phone, seller_email, holder_name, holder_email, holder_phone, row_label, seat_label, updated_at, offer:offer_id(name, stand, event_home, event_away, event_competition, event_venue, event_kickoff_at), match:match_id(kickoff_at, home:home_team_id(name), away:away_team_id(name), competition:competition_id(name))")
        .eq("for_sale", true)
        .eq("status", "valid")
        .order("updated_at", { ascending: false })
        .limit(300);
      return data ?? [];
    },
  });

  if (sellers.isLoading) return <Spinner />;
  if ((sellers.data ?? []).length === 0) return <Empty icon={Users} title="Nobody is reselling right now" hint="When a fan lists a ticket for resale, their contact details appear here." />;
  return (
    <div className="space-y-2">
      {(sellers.data ?? []).map((row) => {
        const match = row.match as { kickoff_at?: string | null; home?: { name?: string } | null; away?: { name?: string } | null; competition?: { name?: string } | null } | null;
        const offer = row.offer as { name?: string; stand?: string | null; event_home?: string | null; event_away?: string | null; event_competition?: string | null; event_venue?: string | null; event_kickoff_at?: string | null } | null;
        const home = offer?.event_home || match?.home?.name || "TBD";
        const away = offer?.event_away || match?.away?.name || "TBD";
        const kickoff = offer?.event_kickoff_at || match?.kickoff_at || null;
        return (
          <div key={row.id} className="rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{home} vs {away}</span>
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[0.6rem] font-bold text-amber-700 dark:text-amber-400">Asking {Number(row.sale_price ?? 0)} {row.currency}</span>
              <span className="text-[0.6rem] text-muted-foreground">Paid {Number(row.price_paid ?? 0)} {row.currency}</span>
              <span className="font-mono tracking-wider text-muted-foreground">{row.code}</span>
            </div>
            <div className="mt-1 text-muted-foreground">
              {[offer?.name, offer?.stand, offer?.event_competition || match?.competition?.name, offer?.event_venue, kickoff ? formatKickoff(kickoff) : null].filter(Boolean).join(" · ")}
            </div>
            <div className="mt-1 font-semibold">
              Seller: {[row.seller_phone, row.seller_email].filter(Boolean).join(" · ") || "No contact details"}
            </div>
            <div className="mt-0.5 text-muted-foreground">
              Ticket holder: {[row.holder_name, row.holder_phone, row.holder_email].filter(Boolean).join(" · ") || "not given"}
            </div>
          </div>
        );
      })}
    </div>
  );
}



function OffersView({ needsApproval }: { needsApproval: boolean }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [matchId, setMatchId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyOffer });
  const [editing, setEditing] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [deleteOffer, setDeleteOffer] = useState<Offer | null>(null);
  const [issueOffer, setIssueOffer] = useState<Offer | null>(null);
  const [buyersOffer, setBuyersOffer] = useState<Offer | null>(null);
  const makePool = useServerFn(generateTicketPool);

  const counts = useQuery({
    queryKey: ["admin-ticket-counts"],
    queryFn: async () => {
      const { data } = await supabase.from("tickets").select("offer_id, status").limit(20000);
      const map: Record<string, { pool: number; sold: number }> = {};
      for (const row of data ?? []) {
        if (!row.offer_id) continue;
        const entry = (map[row.offer_id] ??= { pool: 0, sold: 0 });
        if (row.status === "pool") entry.pool += 1; else entry.sold += 1;
      }
      return map;
    },
  });


  const matches = useQuery({
    queryKey: ["admin-ticket-matches"],
    queryFn: async () => {
      const { data } = await supabase
        .from("matches")
        .select("id, kickoff_at, venue, home:home_team_id(name), away:away_team_id(name), competition:competition_id(name)")
        .order("kickoff_at", { ascending: true })
        .limit(400);
      return (data ?? []) as unknown as MatchOption[];
    },
  });

  const offers = useQuery({
    queryKey: ["admin-ticket-offers"],
    queryFn: async () => {
      const { data } = await supabase.from("ticket_offers").select("*").order("created_at", { ascending: false });
      return (data ?? []) as unknown as Offer[];
    },
  });

  const label = (m: MatchOption) => `${m.home?.name ?? "TBD"} vs ${m.away?.name ?? "TBD"} — ${m.competition?.name ?? ""} ${formatKickoff(m.kickoff_at)}`;
  const filtered = (matches.data ?? []).filter((m) => label(m).toLowerCase().includes(search.trim().toLowerCase()));

  /** Picking a match copies its details in; they are then editable and kept forever. */
  const pickMatch = (id: string | null) => {
    setMatchId(id);
    const m = (matches.data ?? []).find((item) => item.id === id);
    if (!m) return;
    setForm((prev) => ({
      ...prev,
      event_home: m.home?.name ?? "",
      event_away: m.away?.name ?? "",
      event_competition: m.competition?.name ?? "",
      event_venue: m.venue ?? "",
      event_kickoff: toLocalInput(m.kickoff_at),
    }));
  };

  const save = async () => {
    if (!form.event_home.trim() && !matchId && !editing) return;
    const capacity = Number(form.capacity);
    if (!Number.isFinite(capacity) || capacity < 1) return;
    setBusy(true);
    const payload = {
      match_id: editing ? editing.match_id : matchId,
      event_home: form.event_home.trim() || null,
      event_away: form.event_away.trim() || null,
      event_competition: form.event_competition.trim() || null,
      event_venue: form.event_venue.trim() || null,
      event_kickoff_at: fromLocalInput(form.event_kickoff),

      name: form.name.trim() || "General admission",
      stand: form.stand.trim() || null,
      price: form.is_free ? 0 : Number(form.price || 0),
      resale_max_price: form.resale_max_price ? Number(form.resale_max_price) : null,
      currency: form.currency.trim() || "KWD",
      is_free: form.is_free,
      capacity,
      show_row: form.show_row,
      show_seat: form.show_seat,
      notes: form.notes.trim() || null,
      // A ticket that still needs a yes never goes on sale on its own.
      is_active: needsApproval ? false : form.is_active,
      approval_status: needsApproval ? "pending" : "approved",
    };
    let offerId = editing?.id ?? null;
    if (editing) await supabase.from("ticket_offers").update(payload).eq("id", editing.id);
    else {
      const { data: me } = await supabase.auth.getUser();
      const { data } = await supabase.from("ticket_offers").insert({ ...payload, created_by: me.user?.id ?? null }).select("id").maybeSingle();
      offerId = data?.id ?? null;
    }
    if (offerId) {
      try { await makePool({ data: { offerId, capacity } }); }
      catch { /* codes can be topped up again by saving the ticket */ }
    }
    await qc.invalidateQueries({ queryKey: ["admin-ticket-offers"] });
    await qc.invalidateQueries({ queryKey: ["admin-ticket-counts"] });
    setForm({ ...emptyOffer });
    setEditing(null);

    setBusy(false);
  };

  const closeForm = () => { setFormOpen(false); setEditing(null); setForm({ ...emptyOffer }); setMatchId(null); setSearch(""); };
  const stepTitle = (n: number, title: string, hint: string) => (
    <div className="mb-3 flex items-start gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-black text-primary-foreground">{n}</span>
      <div><div className="text-sm font-bold">{title}</div><div className="text-xs text-muted-foreground">{hint}</div></div>
    </div>
  );
  const toggle = (key: "is_free" | "show_row" | "show_seat" | "is_active", text: string, hint: string) => (
    <button key={key} type="button" role="switch" aria-checked={form[key]} onClick={() => setForm({ ...form, [key]: !form[key] })} className="flex w-full items-center gap-3 px-3.5 py-3 text-start">
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{text}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${form[key] ? "bg-primary" : "bg-muted-foreground/30"}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-background shadow transition-all ${form[key] ? "start-[1.375rem]" : "start-0.5"}`} /></span>
    </button>
  );

  return (
    <div>
      <button className={`${actionPrimary} mb-3 h-12 w-full text-sm`} onClick={() => { setEditing(null); setForm({ ...emptyOffer }); setMatchId(null); setFormOpen(true); }}><Plus className="h-4 w-4" /> New ticket</button>
      <div className="mb-4 grid grid-cols-3 gap-2 text-center text-[0.68rem] text-muted-foreground">
        {[["1", "Create a ticket for a match"], ["2", "Fans buy it in the app"], ["3", "Scan their QR at the gate"]].map(([n, text]) => (
          <div key={n} className="rounded-2xl bg-muted/50 p-2.5"><div className="mx-auto mb-1 grid h-6 w-6 place-items-center rounded-full bg-card text-xs font-black text-foreground">{n}</div>{text}</div>
        ))}
      </div>

      <div className="space-y-2.5">
        {offers.isLoading && <Spinner />}
        {(offers.data ?? []).map((offer) => {
          const m = (matches.data ?? []).find((item) => item.id === offer.match_id);
          const sold = counts.data?.[offer.id]?.sold ?? 0;
          const left = counts.data?.[offer.id]?.pool ?? 0;
          const total = Math.max(1, sold + left);
          const state = offer.approval_status === "pending" ? <Pill tone="warning">Waiting for approval</Pill> : offer.approval_status === "rejected" ? <Pill tone="danger">Turned down</Pill> : offer.is_active ? <Pill tone="success">On sale</Pill> : <Pill>Hidden</Pill>;
          return (
            <div key={offer.id} className={card}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{[offer.event_home, offer.event_away].filter(Boolean).join(" vs ") || (m ? `${m.home?.name ?? "TBD"} vs ${m.away?.name ?? "TBD"}` : "No match set")}</div>
                  <div className="truncate text-xs text-muted-foreground">{[offer.event_competition, offer.event_kickoff_at ? formatKickoff(offer.event_kickoff_at) : null, offer.event_venue].filter(Boolean).join(" · ") || "No date set"}</div>
                </div>
                {state}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2">
                <div className="min-w-0"><div className="truncate text-xs font-bold">{offer.name}{offer.stand ? ` · ${offer.stand}` : ""}</div><div className="text-[0.68rem] text-muted-foreground">{sold} sold · {left} left</div></div>
                <div className="shrink-0 text-base font-black">{offer.is_free ? "Free" : `${offer.price} ${offer.currency}`}</div>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(sold / total) * 100}%` }} /></div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button className={actionBtn} onClick={() => setBuyersOffer(offer)}><Users className="h-4 w-4" /> Buyers</button>
                <button className={actionBtn} onClick={() => setIssueOffer(offer)}><QrIcon className="h-4 w-4" /> Give a pass</button>
                <button className={actionBtn} onClick={async () => { await supabase.from("ticket_offers").update({ is_active: !offer.is_active }).eq("id", offer.id); await qc.invalidateQueries({ queryKey: ["admin-ticket-offers"] }); }}>{offer.is_active ? <><EyeOff className="h-4 w-4" /> Stop selling</> : <><Eye className="h-4 w-4" /> Put on sale</>}</button>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <button className={actionBtn} onClick={() => { setEditing(offer); setForm({ name: offer.name, stand: offer.stand ?? "", price: String(offer.price), currency: offer.currency, is_free: offer.is_free, capacity: offer.capacity ? String(offer.capacity) : "", show_row: offer.show_row, show_seat: offer.show_seat, notes: offer.notes ?? "", is_active: offer.is_active, resale_max_price: offer.resale_max_price != null ? String(offer.resale_max_price) : "", event_home: offer.event_home ?? "", event_away: offer.event_away ?? "", event_competition: offer.event_competition ?? "", event_venue: offer.event_venue ?? "", event_kickoff: toLocalInput(offer.event_kickoff_at) }); setFormOpen(true); }}><Pencil className="h-4 w-4" /> Edit</button>
                  <button className="grid h-10 w-10 place-items-center rounded-xl text-destructive hover:bg-destructive/10" aria-label={`Delete ${offer.name}`} onClick={() => setDeleteOffer(offer)}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            </div>
          );
        })}
        {!offers.isLoading && (offers.data ?? []).length === 0 && <Empty icon={Ticket} title="No tickets yet" hint="Tap New ticket to create the first one." />}
      </div>

      {formOpen && (
        <Modal open fullPage title={editing ? "Edit ticket" : "New ticket"} onClose={closeForm}>
          <div className="mx-auto max-w-xl space-y-7 pb-6">
            <section>
              {stepTitle(1, "Which match is it for?", editing ? "These details are printed on the ticket." : "Pick a match to fill the details in, or type them yourself.")}
              {!editing && (
                <div className="mb-3">
                  <SearchField value={search} onChange={setSearch} placeholder="Search a match by club" />
                  <div className="max-h-56 space-y-1 overflow-y-auto rounded-2xl border border-border p-1.5">
                    {filtered.slice(0, 40).map((m) => (
                      <button key={m.id} type="button" onClick={() => pickMatch(m.id)} className={`flex w-full flex-col rounded-xl px-3 py-2 text-start ${matchId === m.id ? "bg-primary/10 text-primary" : "hover:bg-accent"}`}>
                        <span className="truncate text-sm font-semibold">{m.home?.name ?? "TBD"} vs {m.away?.name ?? "TBD"}</span>
                        <span className="truncate text-[0.68rem] text-muted-foreground">{[m.competition?.name, formatKickoff(m.kickoff_at)].filter(Boolean).join(" · ")}</span>
                      </button>
                    ))}
                    {filtered.length === 0 && <p className="p-3 text-xs text-muted-foreground">No match found — type the details below.</p>}
                  </div>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Home team"><input className={inputCls} value={form.event_home} onChange={(e) => setForm({ ...form, event_home: e.target.value })} placeholder="Al Arabi" /></Field>
                <Field label="Away team"><input className={inputCls} value={form.event_away} onChange={(e) => setForm({ ...form, event_away: e.target.value })} placeholder="Kuwait SC" /></Field>
                <Field label="Competition"><input className={inputCls} value={form.event_competition} onChange={(e) => setForm({ ...form, event_competition: e.target.value })} placeholder="Premier League" /></Field>
                <Field label="Stadium"><input className={inputCls} value={form.event_venue} onChange={(e) => setForm({ ...form, event_venue: e.target.value })} placeholder="Sabah Al Salem" /></Field>
                <Field label="Date & time"><input type="datetime-local" className={inputCls} value={form.event_kickoff} onChange={(e) => setForm({ ...form, event_kickoff: e.target.value })} /></Field>
              </div>
            </section>

            <section>
              {stepTitle(2, "The ticket", "What it is called, what it costs and how many exist.")}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Ticket name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
                <Field label="Stand / section (optional)"><input className={inputCls} value={form.stand} onChange={(e) => setForm({ ...form, stand: e.target.value })} placeholder="West stand" /></Field>
                <Field label="How many tickets"><input className={inputCls} inputMode="numeric" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} placeholder="100" /></Field>
                {!form.is_free && <Field label="Price"><div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2"><input className={inputCls} inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /><input className={inputCls} aria-label="Currency" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} /></div></Field>}
                {!form.is_free && <Field label="Highest resale price (optional)"><input className={inputCls} inputMode="decimal" value={form.resale_max_price} onChange={(e) => setForm({ ...form, resale_max_price: e.target.value })} placeholder="Same as price" /></Field>}
                <Field label="Note on the ticket (optional)"><input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Gate A opens 2h before" /></Field>
              </div>
            </section>

            <section>
              {stepTitle(3, "Options", "Switch on what applies.")}
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {toggle("is_free", "Free ticket", "Fans get it without paying")}
                {toggle("show_row", "Row number", "Print a row on each pass")}
                {toggle("show_seat", "Seat number", "Print a seat on each pass")}
                {toggle("is_active", "On sale now", "Off keeps it hidden until you put it on sale")}
              </div>
              {needsApproval && <p className="mt-2 rounded-xl bg-warning/10 p-3 text-xs font-semibold text-warning">This ticket goes to the site owner first. It only goes on sale once he approves it.</p>}
            </section>

            <div>
              <button className={`${actionPrimary} h-12 w-full text-sm`} disabled={busy || (!editing && !matchId && !form.event_home.trim()) || !form.capacity.trim()} onClick={async () => { if (!(Number(form.capacity) >= 1)) { toast.error("Type how many tickets there are"); return; } const wasEditing = !!editing; await save(); setFormOpen(false); toast.success(wasEditing ? "Ticket saved" : "Ticket created"); }}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} {editing ? "Save ticket" : "Create ticket"}
              </button>
              <p className="mt-2 text-center text-[0.7rem] text-muted-foreground">One unique QR code is made for every ticket. The match details stay on the ticket even if the match is deleted later.</p>
            </div>
          </div>
        </Modal>
      )}

      <ConfirmDelete
        open={!!deleteOffer}
        title={`Delete ${deleteOffer?.name ?? "ticket"}`}
        description="This removes the ticket type. Passes already issued from it stay valid but lose their ticket details."
        confirmWord="DELETE"
        actionLabel="Delete ticket"
        onCancel={() => setDeleteOffer(null)}
        onConfirm={async () => { await supabase.from("ticket_offers").delete().eq("id", deleteOffer!.id); setDeleteOffer(null); await qc.invalidateQueries({ queryKey: ["admin-ticket-offers"] }); }}
      />
      {issueOffer && <PassesModal offer={issueOffer} onClose={() => setIssueOffer(null)} />}
      {buyersOffer && <BuyersModal offer={buyersOffer} onClose={() => setBuyersOffer(null)} />}
    </div>
  );
}

type TicketRow = {
  id: string; code: string; status: string; holder_name: string | null; row_label: string | null;
  seat_label: string | null; used_at: string | null; issued_with_admin_code: boolean; created_at: string;
};

function PassesModal({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const qc = useQueryClient();
  const [holder, setHolder] = useState("");
  const [row, setRow] = useState("");
  const [seat, setSeat] = useState("");
  const [busy, setBusy] = useState(false);

  const tickets = useQuery({
    queryKey: ["admin-tickets", offer.id],
    queryFn: async () => {
      const { data } = await supabase.from("tickets").select("id, code, status, holder_name, row_label, seat_label, used_at, issued_with_admin_code, created_at").eq("offer_id", offer.id).order("created_at", { ascending: false });
      return (data ?? []) as TicketRow[];
    },
  });

  const issue = async () => {
    setBusy(true);
    const code = `MAS-${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
    await supabase.from("tickets").insert({
      offer_id: offer.id, match_id: offer.match_id, code,
      holder_name: holder.trim() || null,
      row_label: offer.show_row ? (row.trim() || null) : null,
      seat_label: offer.show_seat ? (seat.trim() || null) : null,
      price_paid: offer.is_free ? 0 : offer.price, currency: offer.currency,
      issued_with_admin_code: true,
    });
    setHolder(""); setRow(""); setSeat("");
    await qc.invalidateQueries({ queryKey: ["admin-tickets", offer.id] });
    setBusy(false);
  };

  return (
    <Modal open onClose={onClose} title={`${offer.name} passes`} wide>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Holder (optional)"><input className={inputCls} value={holder} onChange={(e) => setHolder(e.target.value)} /></Field>
        {offer.show_row && <Field label="Row"><input className={inputCls} value={row} onChange={(e) => setRow(e.target.value)} /></Field>}
        {offer.show_seat && <Field label="Seat"><input className={inputCls} value={seat} onChange={(e) => setSeat(e.target.value)} /></Field>}
        <div className="flex items-end"><button className={btnPrimary} disabled={busy} onClick={issue}>{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Generate pass</button></div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {(tickets.data ?? []).map((ticket) => (
          <div key={ticket.id} className="flex gap-3 rounded-2xl border border-border p-3">
            <QrCode value={ticket.code} size={92} className={ticket.status === "used" ? "opacity-40" : ""} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{ticket.holder_name ?? "Open pass"}</div>
              <div className="text-[0.65rem] text-muted-foreground">{[ticket.row_label ? `Row ${ticket.row_label}` : null, ticket.seat_label ? `Seat ${ticket.seat_label}` : null].filter(Boolean).join(" · ") || "No seat assigned"}</div>
              <div className="mt-1 font-mono text-[0.65rem] tracking-wider">{ticket.code}</div>
              <div className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[0.6rem] font-bold ${ticket.status === "used" ? "bg-muted text-muted-foreground" : ticket.status === "void" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}>{ticket.status}</div>
              <div className="mt-2 flex gap-2">
                {ticket.status !== "valid" && <button className="text-[0.65rem] font-semibold text-primary" onClick={async () => { await supabase.from("tickets").update({ status: "valid", used_at: null }).eq("id", ticket.id); await qc.invalidateQueries({ queryKey: ["admin-tickets", offer.id] }); }}>Reactivate</button>}
                <button className="text-[0.65rem] font-semibold text-destructive" onClick={async () => { await supabase.from("tickets").delete().eq("id", ticket.id); await qc.invalidateQueries({ queryKey: ["admin-tickets", offer.id] }); }}>Delete</button>
              </div>
            </div>
          </div>
        ))}
        {(tickets.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">No passes generated yet.</p>}
      </div>
    </Modal>
  );
}

/** Who bought passes for this ticket, with the contact details they entered. */
function BuyersModal({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const buyers = useQuery({
    queryKey: ["admin-ticket-buyers", offer.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("tickets")
        .select("id, code, status, holder_name, holder_email, holder_phone, price_paid, currency, created_at, used_at")
        .eq("offer_id", offer.id)
        .neq("status", "pool")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });
  return (
    <Modal open onClose={onClose} title={`${offer.name} buyers`} wide>
      {buyers.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (buyers.data ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody has bought this ticket yet.</p>
      ) : (
        <div className="space-y-2">
          {(buyers.data ?? []).map((row) => (
            <div key={row.id} className="rounded-xl border border-border p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">{row.holder_name ?? "No name given"}</span>
                <span className={`rounded-full px-2 py-0.5 text-[0.6rem] font-bold ${row.status === "used" ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>{row.status}</span>
                <span className="font-mono tracking-wider text-muted-foreground">{row.code}</span>
              </div>
              <div className="mt-1 text-muted-foreground">
                {[row.holder_email, row.holder_phone, `${row.price_paid} ${row.currency}`, new Date(row.created_at).toLocaleString()].filter(Boolean).join(" · ")}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
