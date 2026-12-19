import { useQuery } from "@tanstack/react-query";
import { LayoutDashboard, RefreshCw, Ticket } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatKickoff } from "@/lib/db";
import { formatKwd } from "@/lib/ticketing";
import { Empty, PanelHead, Pill, Spinner, actionBtn, card } from "../kit";

type EventRow = { id: string; name: string; is_active: boolean; is_free: boolean; price: number; capacity: number | null; home: string | null; away: string | null; kickoff: string | null; issued: number; available: number; checked_in: number; value: number };
type Overview = { issued: number; value: number; available: number; free: number; checked_in: number; cancelled: number; resale: number; stadiums: number; sections: number; events: EventRow[] };

/** Live numbers counted in the database over every ticket. Nothing here is estimated. */
export function TicketingOverview() {
  const q = useQuery({
    queryKey: ["admin", "ticketing-overview"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("ticketing_overview");
      if (error) throw error;
      return data as unknown as Overview;
    },
  });
  const d = q.data;
  const stats: { label: string; value: string }[] = d ? [
    { label: "Tickets issued", value: d.issued.toLocaleString() },
    { label: "Still available", value: d.available.toLocaleString() },
    { label: "Checked in", value: d.checked_in.toLocaleString() },
    { label: "Free tickets", value: d.free.toLocaleString() },
    { label: "Listed for resale", value: d.resale.toLocaleString() },
    { label: "Cancelled", value: d.cancelled.toLocaleString() },
    { label: "Active stadiums", value: d.stadiums.toLocaleString() },
    { label: "Stadium sections", value: d.sections.toLocaleString() },
  ] : [];
  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={LayoutDashboard} title="Overview" subtitle="Real numbers from every ticket saved in MaScores."
        action={<button type="button" className={actionBtn} disabled={q.isFetching} onClick={() => void q.refetch()}><RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Refresh</button>} />
      {q.isLoading && <Spinner />}
      {q.isError && <Empty icon={LayoutDashboard} title="Could not load the numbers" hint="Tap Refresh to try again." />}
      {d && (
        <>
          <div className={`${card} mb-3`}>
            <div className="text-[0.68rem] font-semibold uppercase tracking-widest text-muted-foreground">Ticket value issued</div>
            <div className="mt-1 text-3xl font-black tabular-nums tracking-tight">{formatKwd(d.value)}</div>
            <p className="mt-1 text-xs text-muted-foreground">Online payment is not connected yet, so this is the listed price of issued tickets, not money received.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {stats.map((stat) => (
              <div key={stat.label} className={`${card} !p-3`}>
                <div className="text-xl font-black tabular-nums leading-none">{stat.value}</div>
                <div className="mt-1.5 text-[0.68rem] font-semibold text-muted-foreground">{stat.label}</div>
              </div>
            ))}
          </div>
          <h3 className="mb-2 mt-6 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground">By ticket</h3>
          {d.events.length === 0 && <Empty icon={Ticket} title="No tickets created yet" hint="Create one under Tickets." />}
          <div className="space-y-2">
            {d.events.map((event) => {
              const total = event.issued + event.available;
              const filled = total > 0 ? Math.round((event.issued / total) * 100) : 0;
              return (
                <div key={event.id} className={`${card} !p-3`}>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold">{[event.home, event.away].filter(Boolean).join(" vs ") || event.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{[event.name, event.kickoff ? formatKickoff(event.kickoff) : null].filter(Boolean).join(" · ")}</div>
                    </div>
                    <Pill tone={event.is_active ? "success" : "muted"}>{event.is_active ? "On sale" : "Hidden"}</Pill>
                  </div>
                  <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={filled} aria-valuemin={0} aria-valuemax={100} aria-label="Tickets issued">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${filled}%` }} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span><b className="text-foreground">{event.issued}</b> issued</span>
                    <span><b className="text-foreground">{event.available}</b> left</span>
                    <span><b className="text-foreground">{event.checked_in}</b> checked in</span>
                    <span><b className="text-foreground">{event.is_free ? "Free" : formatKwd(event.price)}</b> each</span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
