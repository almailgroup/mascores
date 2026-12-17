import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCheck, Ticket, UserPen, X } from "lucide-react";
import { toast } from "sonner";
import { Empty, PanelHead, Pill, Spinner, actionDanger, actionPrimary, card, useConfirm, when } from "./kit";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { listChangeRequests, decideChangeRequest } from "@/lib/review.functions";

/**
 * Work from the owner's admins that is waiting for a yes: players, teams and matches
 * they added or removed, and tickets they created. News and Rabta are approved in
 * their own sections.
 */
export function ApprovalsPanel() {
  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={CheckCheck} title="Admin work" subtitle="Changes your admins made that need your yes. Nothing here goes live until you approve it. News articles are approved in News, Rabta posts in Rabta." />
      <PendingChanges />
      <div className="mt-8"><PendingTickets /></div>
    </div>
  );
}

type PendingOffer = {
  id: string; name: string; stand: string | null; price: number; currency: string; is_free: boolean;
  capacity: number | null; match_id: string; created_at: string;
};

/** Tickets a limited admin created — they stay off sale until the owner says yes. */
function PendingTickets() {
  const qc = useQueryClient();
  const offers = useQuery({
    queryKey: ["approval-tickets"],
    queryFn: async () =>
      ((await supabase
        .from("ticket_offers")
        .select("id,name,stand,price,currency,is_free,capacity,match_id,created_at")
        .eq("approval_status", "pending")
        .order("created_at", { ascending: false })).data ?? []) as PendingOffer[],
  });
  const matches = useQuery({
    queryKey: ["approval-ticket-matches"],
    queryFn: async () =>
      (await supabase.from("matches").select("id, kickoff_at, home:home_team_id(name), away:away_team_id(name)").limit(500)).data ?? [],
  });
  const matchLabel = (id: string) => {
    const m = (matches.data ?? []).find((row) => row.id === id) as { home?: { name?: string } | null; away?: { name?: string } | null; kickoff_at?: string | null } | undefined;
    if (!m) return "Match";
    return `${m.home?.name ?? "TBD"} vs ${m.away?.name ?? "TBD"}${m.kickoff_at ? ` · ${new Date(m.kickoff_at).toLocaleString()}` : ""}`;
  };

  const [ask, confirmDialog] = useConfirm();
  const decide = async (id: string, approve: boolean) => {
    if (!(await ask(approve ? { title: "Approve this ticket?", body: "It goes on sale straight away.", action: "Approve" } : { title: "Reject this ticket?", body: "It stays off sale.", action: "Reject", danger: true }))) return;
    await supabase
      .from("ticket_offers")
      .update(approve ? { approval_status: "approved", is_active: true } : { approval_status: "rejected", is_active: false })
      .eq("id", id);
    toast.success(approve ? "Ticket approved" : "Ticket rejected");
    qc.invalidateQueries({ queryKey: ["approval-tickets"] });
    qc.invalidateQueries({ queryKey: ["admin-ticket-offers"] });
    qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] });
  };

  return (
    <div>
      <h3 className="mb-2 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground">Tickets they created</h3>
      {offers.isLoading && <Spinner />}
      <div className="space-y-2.5">
        {(offers.data ?? []).map((offer) => (
          <div key={offer.id} className={card}>
            <div className="flex flex-wrap items-center gap-1.5"><Pill tone="primary">Ticket</Pill><Pill tone="warning">Waiting</Pill><span className="ms-auto text-[0.68rem] text-muted-foreground">{when(offer.created_at)}</span></div>
            <div className="mt-2 text-sm font-bold">{offer.name}{offer.stand ? ` · ${offer.stand}` : ""}</div>
            <div className="text-xs text-muted-foreground">{matchLabel(offer.match_id)}</div>
            <div className="mt-1 text-xs"><b>{offer.is_free ? "Free" : `${offer.price} ${offer.currency}`}</b>{offer.capacity ? ` · ${offer.capacity} places` : ""}</div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className={actionPrimary} onClick={() => void decide(offer.id, true)}><Check className="h-4 w-4" /> Approve</button>
              <button className={actionDanger} onClick={() => void decide(offer.id, false)}><X className="h-4 w-4" /> Reject</button>
            </div>
          </div>
        ))}
      </div>
      {!offers.isLoading && (offers.data ?? []).length === 0 && <Empty icon={Ticket} title="No tickets waiting" />}
      {confirmDialog}
    </div>
  );
}


const ENTITY_LABEL: Record<string, string> = { player: "Player", team: "Team", match: "Match", competition_team: "Team in competition" };

/** Additions and removals a limited admin asked for: players, teams and matches. */
function PendingChanges() {
  const qc = useQueryClient();
  const list = useServerFn(listChangeRequests);
  const decideFn = useServerFn(decideChangeRequest);
  const [error, setError] = useState<string | null>(null);
  const requests = useQuery({ queryKey: ["approval-changes"], queryFn: () => list({}) });

  const [ask, confirmDialog] = useConfirm();
  const decide = async (id: string, approve: boolean) => {
    if (!(await ask(approve ? { title: "Approve this change?", body: "It is applied to the app straight away.", action: "Approve" } : { title: "Reject this change?", body: "Nothing changes in the app.", action: "Reject", danger: true }))) return;
    setError(null);
    try {
      await decideFn({ data: { id, approve } });
      toast.success(approve ? "Change approved" : "Change rejected");
      qc.invalidateQueries({ queryKey: ["approval-changes"] });
      qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save that.");
    }
  };

  return (
    <div>
      <h3 className="mb-2 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground">Players, teams and matches</h3>
      {error && <p className="mb-2 text-xs font-semibold text-destructive">{error}</p>}
      {requests.isLoading && <Spinner />}
      <div className="space-y-2.5">
        {(requests.data ?? []).map((row) => (
          <div key={row.id} className={card}>
            <div className="flex flex-wrap items-center gap-1.5">
              <Pill tone="primary">{ENTITY_LABEL[row.entity] ?? row.entity}</Pill>
              <Pill tone={row.action === "create" ? "success" : "danger"}>{row.action === "create" ? "Wants to add" : "Wants to remove"}</Pill>
              <span className="ms-auto text-[0.68rem] text-muted-foreground">{when(row.created_at)}</span>
            </div>
            <div className="mt-2 text-sm font-bold">{row.label}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">Asked by <b className="text-foreground">{row.requester_email ?? "an admin"}</b></div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button className={actionPrimary} onClick={() => void decide(row.id, true)}><Check className="h-4 w-4" /> Approve</button>
              <button className={actionDanger} onClick={() => void decide(row.id, false)}><X className="h-4 w-4" /> Reject</button>
            </div>
          </div>
        ))}
      </div>
      {!requests.isLoading && (requests.data ?? []).length === 0 && <Empty icon={UserPen} title="Nothing is waiting" hint="When an admin adds or removes something that needs your yes, it shows here." />}
      {confirmDialog}
    </div>
  );
}
