import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Ticket as TicketIcon, ArrowRight, CalendarDays, MapPin, QrCode as QrIcon, RefreshCw, ShieldCheck, RotateCcw } from "lucide-react";
import { AppShell, SwipeTabGroup, SwipeTabPanels, SwipeTabs } from "@/components/app-shell";
import { SportsHeaderBackground } from "@/components/sports-header-background";
import { TeamCrest } from "@/components/team-crest";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { ticketAvailability, listResaleTickets } from "@/lib/tickets.functions";
import { useDates, useNum, useTx } from "@/lib/auto-translate";
import { isExpired, isTestTicket, ticketEventKey, offerEvent, TICKET_SELECT, type MyTicket, type OfferRow } from "@/components/tickets/ticket-types";
import { TicketRow, TicketSheet } from "@/components/tickets/ticket-pass";
import { CheckoutModal, ResaleMarket } from "@/components/tickets/ticket-checkout";
import { StandPicker } from "@/components/tickets/stand-picker";

export const Route = createFileRoute("/tickets")({
  head: () => ({
    meta: [
      { title: "Match tickets — MaScores" },
      { name: "description", content: "Browse tickets for upcoming football matches, see prices and stands, and keep your QR ticket ready for the gate." },
      { property: "og:title", content: "Match tickets — MaScores" },
      { property: "og:description", content: "Tickets for upcoming matches with instant QR entry passes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TicketsPage,
});

const TABS = ["box-office", "my-passes", "resale"] as const;
type Tab = (typeof TABS)[number];

function TicketsPage() {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("box-office");
  const [checkout, setCheckout] = useState<OfferRow | null>(null);
  const [choosing, setChoosing] = useState<OfferRow[] | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [openTicket, setOpenTicket] = useState<MyTicket | null>(null);
  const availability = useServerFn(ticketAvailability);
  const loadResale = useServerFn(listResaleTickets);

  const offers = useQuery({
    queryKey: ["ticket-offers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ticket_offers")
        .select("id, match_id, name, stand, price, currency, is_free, capacity, notes, event_home, event_away, event_competition, event_venue, event_kickoff_at, match:match_id(id, kickoff_at, status, venue, home:home_team_id(name, logo_url), away:away_team_id(name, logo_url), competition:competition_id(name, slug, logo_url))")
        .eq("is_active", true)
        .eq("approval_status", "approved")
        .order("sort_order");
      if (error) throw error;
      return (data ?? []) as unknown as OfferRow[];
    },
  });

  const offerIds = (offers.data ?? []).map((o) => o.id);
  const left = useQuery({
    enabled: offerIds.length > 0,
    queryKey: ["ticket-availability", offerIds.join(",")],
    queryFn: async () => await availability({ data: { offerIds } }),
  });

  const locations = useQuery({
    enabled: offerIds.length > 0,
    queryKey: ["ticket-offer-locations", offerIds.join(",")],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("ticket_offer_locations", { _offer_ids: offerIds });
      if (error) throw error;
      return data ?? [];
    },
  });

  const mine = useQuery({
    enabled: !!user,
    queryKey: ["my-tickets", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("tickets")
        .select(TICKET_SELECT)
        .eq("user_id", user!.id)
        .neq("status", "pool")
        .order("created_at", { ascending: false });
      return (data ?? []) as unknown as MyTicket[];
    },
  });

  const resaleCount = useQuery({
    queryKey: ["resale-tickets"],
    queryFn: () => loadResale({}),
    select: (rows) => rows.length,
  });

  const grouped = new Map<string, OfferRow[]>();
  for (const offer of offers.data ?? []) {
    if (isExpired(offerEvent(offer).kickoff)) continue;
    const key = ticketEventKey(offer);
    const list = grouped.get(key) ?? [];
    list.push(offer);
    grouped.set(key, list);
  }

  const activePasses = (mine.data ?? []).filter((t) => !t.is_hidden);
  const hiddenPasses = (mine.data ?? []).filter((t) => t.is_hidden);
  const visiblePasses = showHidden ? hiddenPasses : activePasses;

  const tabMeta: { id: Tab; label: string; count?: number }[] = [
    { id: "box-office", label: tx("Buy tickets"), count: grouped.size },
    { id: "my-passes", label: tx("My tickets"), count: user ? activePasses.length : undefined },
    { id: "resale", label: tx("Resale"), count: resaleCount.data },
  ];

  return (
    <AppShell>
      <SwipeTabGroup tabs={TABS} value={tab} onChange={setTab}>
      <div className="sports-header club-profile-header relative -mx-4 mb-5 px-4 pb-0 sm:-mx-6 sm:px-6">
        <SportsHeaderBackground start="var(--primary)" end="var(--sports-header-surface)" />
        <div className="relative pt-3 pb-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--sports-header-chip)] px-3 py-1 text-[0.65rem] font-bold uppercase tracking-[0.2em]">
            <TicketIcon className="h-3.5 w-3.5 text-primary" />
            {tx("Tickets")}
          </div>
          <h1 className="mt-2.5 text-2xl font-black tracking-tight sm:text-3xl">{tx("Match tickets")}</h1>
          <p className="mt-1 max-w-xl text-xs leading-relaxed opacity-75 sm:text-sm">
            {tx("Pick a match to get your QR ticket right away, or buy and sell tickets with other fans.")}
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2 sm:max-w-md">
            <div className="sports-header-chip rounded-xl px-3 py-2">
              <div className="text-base font-black tabular-nums leading-none">{num(grouped.size)}</div>
              <div className="mt-1 text-[0.65rem] font-semibold opacity-70">{tx("Available")}</div>
            </div>
            <div className="sports-header-chip rounded-xl px-3 py-2">
              <div className="text-base font-black tabular-nums leading-none">{user ? num(activePasses.length) : "—"}</div>
              <div className="mt-1 text-[0.65rem] font-semibold opacity-70">{tx("My tickets")}</div>
            </div>
            <div className="sports-header-chip rounded-xl px-3 py-2">
              <div className="text-base font-black tabular-nums leading-none">{num(resaleCount.data ?? 0)}</div>
              <div className="mt-1 text-[0.65rem] font-semibold opacity-70">{tx("Resale")}</div>
            </div>
          </div>
        </div>

        <div className="club-tabs-strip border-t">
          <SwipeTabs tabs={TABS} value={tab} onChange={setTab} indicatorClassName="bg-current" indicatorInset={10} className="gap-1">
            {tabMeta.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`club-tab inline-flex shrink-0 items-center gap-2 px-4 py-3 text-xs font-bold transition ${active ? "club-tab-active" : ""}`}
                >
                  <span>{item.label}</span>
                  {item.count != null && item.count > 0 && (
                    <span className="rounded-full bg-[var(--sports-header-chip)] px-1.5 py-0.5 text-[0.62rem] font-bold tabular-nums">
                      {num(item.count)}
                    </span>
                  )}
                </button>
              );
            })}
          </SwipeTabs>
        </div>
      </div>

      <SwipeTabPanels
        renderPanel={(panelTab: Tab) => {
          if (panelTab === "box-office") {
            return (
          <section className="space-y-4">
            {offers.isLoading ? (
              <div className="space-y-3">
                <div className="h-44 animate-pulse rounded-2xl border border-border bg-card/60" />
                <div className="h-44 animate-pulse rounded-2xl border border-border bg-card/60" />
              </div>
            ) : offers.isError ? (
              <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-6 text-center">
                <div className="text-sm font-bold text-destructive">{tx("Tickets could not be loaded.")}</div>
                <p className="mt-1 text-xs text-muted-foreground">{tx("Check your connection and try again.")}</p>
                <button
                  type="button"
                  onClick={() => void offers.refetch()}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> {tx("Try again")}
                </button>
              </div>
            ) : grouped.size === 0 ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-border bg-card p-8 text-center">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary">
                    <TicketIcon className="h-6 w-6" />
                  </div>
                  <h2 className="mt-3 text-base font-black text-foreground">{tx("No tickets on sale right now")}</h2>
                  <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                    {tx("Tickets for upcoming matches will show up here once they go on sale.")}
                  </p>
                  <Link
                    to="/"
                    className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground transition hover:brightness-110"
                  >
                    {tx("See upcoming matches")} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                  </Link>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <FeatureTile icon={QrIcon} title={tx("Instant QR ticket")} body={tx("Your QR ticket appears right away as soon as you confirm.")} />
                  <FeatureTile icon={ShieldCheck} title={tx("Scan at the gate")} body={tx("Show your QR code at the stadium entrance to get in.")} />
                  <FeatureTile icon={RefreshCw} title={tx("Safe fan resale")} body={tx("When someone buys your ticket, they get a brand new QR code.")} />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {[...grouped.entries()].map(([key, list]) => {
                  const first = list[0]!;
                  const info = offerEvent(first);
                  return (
                    <article key={key} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                      <div className="border-b border-border/70 bg-muted/30 px-4 py-3.5">
                        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                          <div className="flex min-w-0 items-center gap-2">
                            {first.match?.competition?.logo_url && (
                              <img src={first.match.competition.logo_url} alt="" className="h-5 w-5 shrink-0 object-contain" />
                            )}
                            <span className="truncate text-[0.68rem] font-bold uppercase tracking-wider text-primary">
                              {info.competition ? tx(info.competition) : tx("Match")}
                            </span>
                          </div>
                          {first.match?.id && (
                            <Link
                              to="/matches/$id"
                              params={{ id: first.match.id }}
                              className="shrink-0 text-xs font-bold text-primary hover:underline"
                            >
                              {tx("View match")}
                            </Link>
                          )}
                        </div>

                        <div className="mt-2.5 flex items-center gap-2.5">
                          <TeamCrest name={info.home} logo={first.match?.home?.logo_url} className="h-8 w-8 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <h2 className="truncate text-base font-black text-foreground">
                              {tx(info.home)} <span className="font-semibold text-muted-foreground">{tx("vs")}</span> {tx(info.away)}
                            </h2>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                              {info.kickoff && (
                                <span className="inline-flex items-center gap-1">
                                  <CalendarDays className="h-3.5 w-3.5 shrink-0 text-primary" />
                                  {num(dates.kickoff(info.kickoff))}
                                </span>
                              )}
                              {info.venue && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                                  {tx(info.venue)}
                                </span>
                              )}
                            </div>
                          </div>
                          <TeamCrest name={info.away} logo={first.match?.away?.logo_url} className="h-8 w-8 shrink-0" />
                        </div>
                      </div>

                      <div className="divide-y divide-border/70">
                        {list.map((offer) => {
                          const remaining = left.data?.[offer.id] ?? 0;
                          const soldOut = !left.isLoading && remaining === 0;
                          return (
                            <div key={offer.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 sm:flex sm:flex-wrap">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate text-sm font-bold text-foreground">{tx(offer.name)}</span>
                                  {offer.stand && (
                                    <span className="rounded-md bg-muted px-2 py-0.5 text-[0.65rem] font-bold text-muted-foreground">
                                      {tx(offer.stand)}
                                    </span>
                                  )}
                                </div>
                                {offer.notes && <p className="mt-0.5 truncate text-xs text-muted-foreground">{tx(offer.notes)}</p>}
                                <div className={`mt-1 text-[0.7rem] font-bold ${soldOut ? "text-muted-foreground" : "text-primary"}`}>
                                  {left.isLoading
                                    ? tx("Checking…")
                                    : remaining > 0
                                      ? `${num(remaining)} ${tx("left")}`
                                      : tx("Sold out")}
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-3">
                                <div className="text-end">
                                  <div className="text-base font-black tabular-nums text-foreground">
                                    {isTestTicket(offer) ? `${num(Number(offer.price).toFixed(3))}` : offer.is_free ? tx("Free") : `${num(offer.price)}`}
                                  </div>
                                  {(!offer.is_free || isTestTicket(offer)) && (
                                    <div className="text-[0.62rem] font-bold uppercase tracking-wider text-muted-foreground">{offer.currency}{isTestTicket(offer) ? ` · ${tx("Test price")}` : ""}</div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={remaining === 0}
                                  onClick={() => setChoosing(list)}
                                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground transition hover:brightness-110 disabled:opacity-45"
                                >
                                  {tx("Choose stand")}
                                  <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
            );
          }
          if (panelTab === "my-passes") {
            return (
          <section className="space-y-4">
            {user && (
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  {showHidden ? tx("Hidden tickets") : tx("Your tickets")}
                </h2>
                <div className="inline-flex rounded-full border border-border bg-card p-0.5 text-[0.7rem] font-bold">
                  <button
                    type="button"
                    onClick={() => setShowHidden(false)}
                    className={`rounded-full px-3 py-1 transition ${!showHidden ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {tx("Active")} ({num(activePasses.length)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHidden(true)}
                    className={`rounded-full px-3 py-1 transition ${showHidden ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {tx("Hidden")} ({num(hiddenPasses.length)})
                  </button>
                </div>
              </div>
            )}

            {!user ? (
              <div className="rounded-2xl border border-border bg-card p-8 text-center">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <QrIcon className="h-5 w-5" />
                </div>
                <h3 className="mt-3 text-base font-bold text-foreground">{tx("Sign in to see your tickets")}</h3>
                <p className="mx-auto mt-1 max-w-xs text-xs text-muted-foreground">
                  {tx("Your QR tickets stay saved in your account.")}
                </p>
                <Link to="/auth" className="mt-4 inline-flex h-10 items-center rounded-full bg-primary px-6 text-xs font-bold text-primary-foreground">
                  {tx("Sign in")}
                </Link>
              </div>
            ) : mine.isLoading ? (
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="h-24 animate-pulse rounded-2xl border border-border bg-card/60" />
                <div className="h-24 animate-pulse rounded-2xl border border-border bg-card/60" />
              </div>
            ) : visiblePasses.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-8 text-center">
                <div className="text-sm font-bold text-foreground">
                  {showHidden ? tx("No hidden tickets") : tx("You have no tickets yet")}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {showHidden ? tx("Hidden tickets appear here so you can bring them back anytime.") : tx("Tickets you buy will show up here.")}
                </p>
              </div>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {visiblePasses.map((ticket) => (
                  <TicketRow key={ticket.id} ticket={ticket} onOpen={() => setOpenTicket(ticket)} />
                ))}
              </div>
            )}
          </section>
            );
          }
          if (panelTab === "resale") return <ResaleMarket />;
          return null;
        }}
      />
      </SwipeTabGroup>

      {openTicket && <TicketSheet ticket={openTicket} onClose={() => setOpenTicket(null)} />}

      {choosing && <StandPicker offers={choosing} locations={locations.data ?? []} availability={left.data ?? {}}
        loading={left.isLoading || locations.isLoading} failed={left.isError || locations.isError}
        onClose={() => setChoosing(null)} onContinue={(offer) => { setChoosing(null); setCheckout(offer); }} />}

      {checkout && (
        <CheckoutModal
          offer={checkout}
          location={locations.data?.find((item) => item.offer_id === checkout.id)}
          remaining={left.data?.[checkout.id] ?? 0}
          onClose={() => { setCheckout(null); void left.refetch(); }}
        />
      )}
    </AppShell>
  );
}

function FeatureTile({ icon: Icon, title, body }: { icon: typeof QrIcon; title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="mt-2.5 text-xs font-bold text-foreground">{title}</div>
      <p className="mt-1 text-[0.72rem] leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}
