import { useState } from "react";
import { History, LayoutDashboard, Landmark, ScanLine, Ticket, UsersRound, type LucideIcon } from "lucide-react";
import { TicketsPanel } from "../tickets-panel";
import { ScannersPanel } from "../scanners-panel";
import { TicketingOverview } from "./overview";
import { StadiumsManager } from "./stadiums";
import { TicketingStaff } from "./staff";
import { TicketingAudit } from "./audit";

type View = "overview" | "tickets" | "stadiums" | "scanners" | "staff" | "audit";

/**
 * One home for everything about ticketing. Each entry appears only for people the database
 * lets use it, so nobody is shown a screen that would refuse them.
 */
export function TicketingHub({ needsApproval, isOwner, canTickets, permissions }: { needsApproval: boolean; isOwner: boolean; canTickets: boolean; permissions: string[] }) {
  const can = (permission: string) => isOwner || permissions.includes(permission);
  const items: { key: View; label: string; icon: LucideIcon; show: boolean }[] = [
    { key: "overview", label: "Overview", icon: LayoutDashboard, show: canTickets || can("view_orders") },
    { key: "tickets", label: "Tickets", icon: Ticket, show: canTickets },
    { key: "stadiums", label: "Stadiums", icon: Landmark, show: canTickets || can("edit_stadiums") },
    { key: "scanners", label: "Gate scanners", icon: ScanLine, show: isOwner },
    { key: "staff", label: "Staff & permissions", icon: UsersRound, show: isOwner },
    { key: "audit", label: "Audit log", icon: History, show: can("view_audit") },
  ];
  const shown = items.filter((item) => item.show);
  const [view, setView] = useState<View>(shown[0]?.key ?? "overview");
  const active = shown.some((item) => item.key === view) ? view : shown[0]?.key;

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-6">
      <nav aria-label="Ticketing" className="-mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
        {shown.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" aria-current={active === key ? "page" : undefined} onClick={() => setView(key)}
            className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 text-xs font-bold transition active:scale-[0.97] lg:w-full lg:justify-start ${active === key ? "bg-primary text-primary-foreground shadow-sm" : "border border-border bg-card text-muted-foreground hover:bg-accent lg:border-transparent lg:bg-transparent"}`}>
            <Icon className="h-4 w-4 shrink-0" /> <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="min-w-0">
        {active === "overview" && <TicketingOverview />}
        {active === "tickets" && <TicketsPanel needsApproval={needsApproval} />}
        {active === "stadiums" && <StadiumsManager canEdit={can("edit_stadiums")} />}
        {active === "scanners" && <ScannersPanel />}
        {active === "staff" && <TicketingStaff />}
        {active === "audit" && <TicketingAudit />}
      </div>
    </div>
  );
}
