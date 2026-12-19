import { useInfiniteQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Empty, PanelHead, Pill, Spinner, actionBtn, card, when } from "../kit";

const PAGE = 30;
const TABLES: Record<string, string> = { venues: "Stadium", stadium_gates: "Gate", stadium_stands: "Stand", stadium_sections: "Section", ticket_offers: "Ticket", ticketing_staff: "Staff role", ticketing_role_permissions: "Role permission" };
const ACTIONS: Record<string, { label: string; tone: "success" | "primary" | "danger" }> = { insert: { label: "Added", tone: "success" }, update: { label: "Changed", tone: "primary" }, delete: { label: "Removed", tone: "danger" } };
type Entry = { id: number; actor_id: string | null; action: string; table_name: string; label: string | null; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; created_at: string; actor: string | null };

const show = (value: unknown) => value === null || value === undefined || value === "" ? "empty" : typeof value === "object" ? JSON.stringify(value) : String(value);

/** Who changed what in ticketing. Written by the database itself and never editable. */
export function TicketingAudit() {
  const q = useInfiniteQuery({
    queryKey: ["admin", "ticketing-audit"],
    initialPageParam: null as number | null,
    queryFn: async ({ pageParam }): Promise<Entry[]> => {
      let query = supabase.from("ticketing_audit_log").select("id,actor_id,action,table_name,label,old_data,new_data,created_at").order("id", { ascending: false }).limit(PAGE);
      if (pageParam !== null) query = query.lt("id", pageParam);
      const { data, error } = await query;
      if (error) throw error;
      const ids = [...new Set((data ?? []).map((row) => row.actor_id).filter((id): id is string => !!id))];
      const { data: people } = ids.length ? await supabase.rpc("ticketing_audit_actors", { _ids: ids }) : { data: [] };
      const name = new Map((people ?? []).map((p) => [p.id, p.display_name]));
      return (data ?? []).map((row) => ({ ...row, old_data: row.old_data as Entry["old_data"], new_data: row.new_data as Entry["new_data"], actor: row.actor_id ? name.get(row.actor_id) ?? null : null }));
    },
    getNextPageParam: (last) => last.length === PAGE ? last[last.length - 1]?.id ?? undefined : undefined,
  });
  const rows = q.data?.pages.flat() ?? [];
  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={History} title="Audit log" subtitle="Every change to stadiums, sections, tickets, staff and permissions, with who made it." />
      {q.isLoading && <Spinner />}
      {q.isError && <Empty icon={History} title="Could not load the audit log" />}
      {!q.isLoading && !q.isError && rows.length === 0 && <Empty icon={History} title="Nothing recorded yet" hint="Changes appear here from now on." />}
      <div className="space-y-2">
        {rows.map((row) => {
          const action = ACTIONS[row.action] ?? { label: row.action, tone: "primary" as const };
          const changed = row.action === "update" ? Object.keys(row.new_data ?? {}) : [];
          return (
            <div key={row.id} className={`${card} !p-3`}>
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={action.tone}>{action.label}</Pill>
                <span className="min-w-0 truncate text-sm font-bold">{TABLES[row.table_name] ?? row.table_name}{row.label ? ` · ${row.label}` : ""}</span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{row.actor ?? (row.actor_id ? "A staff member" : "System")} · {when(row.created_at)}</div>
              {changed.length > 0 && (
                <dl className="mt-2 space-y-1 border-t border-border pt-2 text-xs">
                  {changed.map((key) => (
                    <div key={key} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                      <dt className="truncate font-semibold text-muted-foreground">{key.replace(/_/g, " ")}</dt>
                      <dd className="min-w-0 break-words"><span className="text-muted-foreground line-through">{show(row.old_data?.[key])}</span> → <span className="font-semibold">{show(row.new_data?.[key])}</span></dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          );
        })}
      </div>
      {q.hasNextPage && <button type="button" className={`${actionBtn} mt-3 w-full`} disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Load more</button>}
    </div>
  );
}
