import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Eye, EyeOff, Repeat2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase, type Transfer } from "@/lib/db";
import { inputCls } from "./ui";
import { Empty, Face, PanelHead, Pill, SearchField, Segmented, Spinner, actionBtn, card, useConfirm } from "./kit";

type Row = Transfer & { personName: string; photo: string | null };

/**
 * Every transfer in the app. Moves are added from a player's or coach's own page;
 * here the owner decides which ones the public Transfers page shows.
 */
export function TransfersAdminPanel() {
  const qc = useQueryClient();
  const key = ["admin", "all-transfers"];
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"all" | "shown" | "hidden">("all");
  const [season, setSeason] = useState("");
  const [ask, confirmDialog] = useConfirm();

  const q = useQuery({
    queryKey: key,
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await supabase.from("transfers").select("*").order("moved_on", { ascending: false, nullsFirst: false }).limit(1000);
      if (error) throw error;
      const rows = (data ?? []) as Transfer[];
      const playerIds = [...new Set(rows.filter((r) => r.person_type === "player").map((r) => r.person_id))];
      const coachIds = [...new Set(rows.filter((r) => r.person_type === "coach").map((r) => r.person_id))];
      const [players, coaches] = await Promise.all([
        playerIds.length ? supabase.from("players").select("id,name,photo_url").in("id", playerIds) : Promise.resolve({ data: [] }),
        coachIds.length ? supabase.from("coaches").select("id,name,photo_url").in("id", coachIds) : Promise.resolve({ data: [] }),
      ]);
      const people = new Map([...(players.data ?? []), ...(coaches.data ?? [])].map((p) => [p.id, p]));
      return rows.map((r) => ({ ...r, personName: people.get(r.person_id)?.name ?? "Unknown person", photo: people.get(r.person_id)?.photo_url ?? null }));
    },
  });

  const seasons = useMemo(() => [...new Set((q.data ?? []).map((r) => r.season).filter((s): s is string => !!s))].sort().reverse(), [q.data]);
  const term = search.trim().toLowerCase();
  const rows = (q.data ?? []).filter((r) =>
    (view === "all" || (view === "hidden") === r.hidden) &&
    (!season || r.season === season) &&
    (!term || [r.personName, r.from_club, r.to_club, r.transfer_type].some((v) => (v ?? "").toLowerCase().includes(term))));
  const hiddenCount = (q.data ?? []).filter((r) => r.hidden).length;

  const setHidden = async (ids: string[], hidden: boolean) => {
    if (ids.length === 0) return;
    qc.setQueryData<Row[]>(key, (current) => (current ?? []).map((r) => (ids.includes(r.id) ? { ...r, hidden } : r)));
    const { error } = await supabase.from("transfers").update({ hidden }).in("id", ids);
    if (error) { toast.error("Could not save. Try again."); void qc.invalidateQueries({ queryKey: key }); return; }
    toast.success(ids.length === 1 ? (hidden ? "Hidden from the Transfers page" : "Showing on the Transfers page") : `${ids.length} transfers ${hidden ? "hidden" : "shown"}`);
    void qc.invalidateQueries({ queryKey: ["transfers-hub"] });
  };
  const bulk = async (hidden: boolean) => {
    const ids = rows.filter((r) => r.hidden !== hidden).map((r) => r.id);
    if (ids.length === 0) return;
    if (!(await ask({ title: `${hidden ? "Hide" : "Show"} ${ids.length} transfer${ids.length === 1 ? "" : "s"}?`, body: "This applies to everything in the list you are looking at now.", action: hidden ? "Hide all" : "Show all" }))) return;
    await setHidden(ids, hidden);
  };
  const remove = async (row: Row) => {
    if (!(await ask({ title: "Delete this transfer?", body: `${row.personName}: ${row.from_club ?? "Free agent"} → ${row.to_club ?? "—"}. It moves to the Recycle bin.`, action: "Delete", danger: true }))) return;
    await supabase.from("transfers").delete().eq("id", row.id);
    void qc.invalidateQueries({ queryKey: key });
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={Repeat2} title="Transfers" subtitle="Choose which moves people see on the Transfers page. To add a move, open the player or coach and use his transfer history." />
      <Segmented value={view} onChange={setView} options={[{ key: "all", label: `All · ${q.data?.length ?? 0}` }, { key: "shown", label: "Showing", icon: Eye }, { key: "hidden", label: `Hidden · ${hiddenCount}`, icon: EyeOff }]} />
      <SearchField value={search} onChange={setSearch} placeholder="Search a player, coach or club" />
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
        <select className={`${inputCls} h-10 !py-0`} value={season} onChange={(e) => setSeason(e.target.value)} aria-label="Season">
          <option value="">All seasons</option>
          {seasons.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className={actionBtn} onClick={() => void bulk(true)}><EyeOff className="h-4 w-4" /> Hide list</button>
        <button className={actionBtn} onClick={() => void bulk(false)}><Eye className="h-4 w-4" /> Show list</button>
      </div>
      {q.isLoading && <Spinner />}
      <div className="space-y-2">
        {rows.slice(0, 150).map((r) => (
          <div key={r.id} className={`${card} flex items-center gap-3 !p-2.5 ${r.hidden ? "opacity-60" : ""}`}>
            <Face src={r.photo} name={r.personName} className="h-11 w-11" />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-sm font-bold">{r.personName}</span>
                {r.person_type === "coach" && <Pill>Coach</Pill>}
                {r.hidden && <Pill tone="warning">Hidden</Pill>}
              </div>
              <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                <span className="truncate">{r.from_club ?? "Free agent"}</span><ArrowRight className="h-3 w-3 shrink-0 rtl:rotate-180" /><span className="truncate font-semibold text-foreground">{r.to_club ?? "—"}</span>
              </div>
              <div className="truncate text-[0.68rem] text-muted-foreground">{[r.moved_on, r.transfer_type, r.season].filter(Boolean).join(" · ")}</div>
            </div>
            <button type="button" role="switch" aria-checked={!r.hidden} aria-label={r.hidden ? `Show ${r.personName}'s transfer` : `Hide ${r.personName}'s transfer`} onClick={() => void setHidden([r.id], !r.hidden)}
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${r.hidden ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"}`}>
              {r.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
            <button type="button" aria-label="Delete transfer" onClick={() => void remove(r)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      {rows.length > 150 && <p className="mt-3 text-center text-xs text-muted-foreground">Showing the first 150 — search to narrow the list.</p>}
      {!q.isLoading && rows.length === 0 && <Empty icon={Repeat2} title="No transfers here" hint="Try another search or filter." />}
      {confirmDialog}
    </div>
  );
}
