import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { purgeDeleted, restoreDeletedBatch } from "@/lib/owner-records.functions";
import { ConfirmDelete } from "@/components/confirm-delete";
import { Empty, PanelHead, Pill, SearchField, Segmented, Spinner, actionDanger, actionPrimary, card } from "./kit";

type Row = { id: number; batch_id: number; table_name: string; label: string | null; deleted_at: string; restored_at: string | null };

const KIND_LABEL: Record<string, string> = {
  matches: "Match", players: "Player", teams: "Team", competitions: "Competition", news_posts: "News post", venues: "Stadium",
  transfers: "Transfer", coaches: "Coach", match_events: "Match event", match_lineups: "Lineup player", broadcast_channels: "Channel",
};
const kindOf = (table: string) => KIND_LABEL[table] ?? table.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const dayOf = (iso: string) => {
  const date = new Date(iso); const today = new Date();
  const days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86400000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
};

/** Everything deleted from the app, grouped by the single action that removed it. */
export function RecycleBinPanel() {
  const qc = useQueryClient();
  const runRestore = useServerFn(restoreDeletedBatch);
  const runPurge = useServerFn(purgeDeleted);
  const [busy, setBusy] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"bin" | "restored">("bin");
  const [kind, setKind] = useState("");
  const [erase, setErase] = useState<{ batch: number | null; label: string } | null>(null);
  const q = useQuery({
    queryKey: ["recycle-bin"],
    queryFn: async () => {
      const { data, error } = await supabase.from("deleted_records")
        .select("id,batch_id,table_name,label,deleted_at,restored_at")
        .order("id", { ascending: false }).limit(1000);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const batches = useMemo(() => {
    const map = new Map<number, Row[]>();
    for (const r of q.data ?? []) map.set(r.batch_id, [...(map.get(r.batch_id) ?? []), r]);
    return [...map.entries()].flatMap(([batch, rows]) => {
      const main = rows[rows.length - 1];
      return main ? [{ batch, main, linked: rows.length - 1, restored: rows.every((r) => r.restored_at) }] : [];
    });
  }, [q.data]);
  const kinds = useMemo(() => [...new Set(batches.map((b) => b.main.table_name))].sort(), [batches]);
  const term = search.trim().toLowerCase();
  const visible = batches.filter((b) => b.restored === (view === "restored") && (!kind || b.main.table_name === kind) && (!term || (b.main.label ?? "").toLowerCase().includes(term) || kindOf(b.main.table_name).toLowerCase().includes(term)));
  const days = new Map<string, typeof visible>();
  for (const b of visible) { const key = dayOf(b.main.deleted_at); days.set(key, [...(days.get(key) ?? []), b]); }

  const restore = async (batch: number) => {
    setBusy(batch);
    try {
      const { count } = await runRestore({ data: { batchId: batch } });
      toast.success(`Restored ${count} item${count === 1 ? "" : "s"}`);
      void qc.invalidateQueries();
    } catch (error) {
      toast.error(`Could not restore: ${error instanceof Error ? error.message : "try again"}`);
    } finally { setBusy(null); }
  };
  const purge = async () => {
    if (!erase) return;
    try {
      const { count } = await runPurge({ data: erase.batch ? { batchId: erase.batch } : {} });
      toast.success(`Erased ${count} item${count === 1 ? "" : "s"} for good`);
      setErase(null);
      void qc.invalidateQueries({ queryKey: ["recycle-bin"] });
    } catch (error) {
      toast.error(`Could not erase: ${error instanceof Error ? error.message : "try again"}`);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={Trash2} title="Recycle bin" subtitle="Anything deleted in the app waits here. Restore brings it back with everything removed alongside it."
        action={batches.length > 0 ? <button className={actionDanger} onClick={() => setErase({ batch: null, label: "the whole recycle bin" })}><Trash2 className="h-4 w-4" /> Empty bin</button> : undefined} />
      <Segmented value={view} onChange={setView} options={[{ key: "bin", label: `In the bin · ${batches.filter((b) => !b.restored).length}` }, { key: "restored", label: "Already restored" }]} />
      <SearchField value={search} onChange={setSearch} placeholder="Search what was deleted" />
      {kinds.length > 1 && (
        <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {["", ...kinds].map((k) => (
            <button key={k || "all"} type="button" onClick={() => setKind(k)} className={`h-9 shrink-0 rounded-full px-3.5 text-xs font-bold ${kind === k ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground"}`}>{k ? kindOf(k) : "Everything"}</button>
          ))}
        </div>
      )}
      {q.isLoading && <Spinner />}
      {[...days.entries()].map(([day, items]) => (
        <section key={day} className="mb-4">
          <h3 className="mb-2 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground">{day}</h3>
          <div className="space-y-2">
            {items.map(({ batch, main, linked, restored }) => (
              <div key={batch} className={`${card} !p-3`}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold">{main.label ?? "Untitled"}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.68rem] text-muted-foreground">
                      <Pill tone="primary">{kindOf(main.table_name)}</Pill>
                      {linked > 0 && <Pill>+ {linked} linked</Pill>}
                      <span>{new Date(main.deleted_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span>
                    </div>
                  </div>
                  {restored && <Pill tone="success">Restored</Pill>}
                </div>
                <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  {restored ? <span /> : (
                    <button disabled={busy === batch} onClick={() => void restore(batch)} className={actionPrimary}>
                      {busy === batch ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} Restore
                    </button>
                  )}
                  <button className={actionDanger} onClick={() => setErase({ batch, label: main.label ?? "this item" })}><Trash2 className="h-4 w-4" /> Delete forever</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
      {!q.isLoading && visible.length === 0 && <Empty icon={Trash2} title={view === "bin" ? "The bin is empty" : "Nothing restored yet"} hint={term || kind ? "Try another search or filter." : undefined} />}
      <ConfirmDelete
        open={!!erase}
        title={erase?.batch ? `Delete “${erase.label}” forever` : "Empty the recycle bin"}
        description={erase?.batch ? "This erases it from the bin for good. It can never be restored afterwards." : "This erases everything in the bin for good, including items already restored from the list. Nothing here can be restored afterwards."}
        confirmWord={erase?.batch ? "DELETE" : "EMPTY BIN"}
        actionLabel="Delete forever"
        onCancel={() => setErase(null)}
        onConfirm={purge}
      />
    </div>
  );
}
