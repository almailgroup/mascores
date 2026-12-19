/** Shared wording and small rules for the ticketing admin. The database enforces the same role and permission names. */
export const TICKETING_ROLES = [
  { key: "ticketing_admin", label: "Ticketing administrator", hint: "Runs ticketing day to day" },
  { key: "stadium_manager", label: "Stadium manager", hint: "Stadiums, gates, stands and sections" },
  { key: "club_admin", label: "Club administrator", hint: "A club's own matches and tickets" },
  { key: "event_organizer", label: "Event organizer", hint: "Sets up ticketed events" },
  { key: "finance_manager", label: "Finance manager", hint: "Money reports and refunds" },
  { key: "customer_support", label: "Customer support", hint: "Looks up orders for fans" },
  { key: "gate_supervisor", label: "Gate supervisor", hint: "Leads the gate team" },
  { key: "ticket_scanner", label: "Ticket scanner", hint: "Only scans at the gate" },
  { key: "analyst", label: "Read-only analyst", hint: "Sees numbers, changes nothing" },
] as const;
export type TicketingRole = (typeof TICKETING_ROLES)[number]["key"];

/** `live` marks the permissions that already decide something in the app today. */
export const TICKETING_PERMISSIONS = [
  { key: "edit_stadiums", label: "Edit stadiums", live: true },
  { key: "scan_tickets", label: "Scan tickets", live: true },
  { key: "view_orders", label: "View orders", live: true },
  { key: "view_audit", label: "View audit log", live: true },
  { key: "create_tickets", label: "Create tickets", live: false },
  { key: "modify_prices", label: "Modify prices", live: false },
  { key: "issue_complimentary", label: "Issue complimentary tickets", live: false },
  { key: "process_refunds", label: "Process refunds", live: false },
  { key: "export_customers", label: "Export customer information", live: false },
  { key: "view_finance", label: "View financial reports", live: false },
] as const;
export type TicketingPermission = (typeof TICKETING_PERMISSIONS)[number]["key"];

export const roleLabel = (role: string) => TICKETING_ROLES.find((r) => r.key === role)?.label ?? role;

/** Kuwaiti dinars always show three decimals. */
export function formatKwd(amount: number | string | null | undefined): string {
  const value = Number(amount ?? 0);
  return `${(Number.isFinite(value) ? value : 0).toFixed(3)} KWD`;
}

/** Moves one item to a new place; out-of-range moves leave the list as it was. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from === to || from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/** Seats a reserved section holds when it has full rows; null until both numbers are set. */
export function rowSeats(rows: number | null | undefined, perRow: number | null | undefined): number | null {
  if (!rows || !perRow) return null;
  return rows * perRow;
}
