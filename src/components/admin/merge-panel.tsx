import { portraitSource } from "@/lib/portrait-source";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { mergeRecords } from "@/lib/owner-records.functions";
import { Empty, PanelHead, Pill, Segmented, Spinner, actionBtn as btnGhost, actionPrimary as btnPrimary, card, useConfirm } from "./kit";
import { toast } from "sonner";
import { GitMerge, Sparkles, ArrowRight, X } from "lucide-react";

type Kind = "player" | "team";
type Pick = { id: string; name: string; sub?: string | null };

function RecordSearch({ kind, value, onPick, label, danger = false }: { kind: Kind; value: Pick | null; onPick: (p: Pick | null) => void; label: string; danger?: boolean }) {
  const [term, setTerm] = useState("");
  const q = useQuery({
    queryKey: ["merge-search", kind, term], enabled: term.trim().length > 1,
    queryFn: async () => {
      const t = `%${term.trim()}%`;
      if (kind === "player") {
        const { data } = await supabase.from("players").select("id,name,team:team_id(name)").or(`name.ilike.${t},name_ar.ilike.${t}`).limit(15);
        return (data ?? []).map((p) => ({ id: p.id, name: p.name, sub: (p.team as { name: string } | null)?.name ?? "Free agent" }));
      }
      const { data } = await supabase.from("teams").select("id,name,country").or(`name.ilike.${t},name_ar.ilike.${t}`).limit(15);
      return (data ?? []).map((x) => ({ id: x.id, name: x.name, sub: x.country }));
    },
  });
  return (
    <div className={`${card} flex-1 ${danger ? "border-destructive/30" : "border-primary/30"}`}>
      <div className={`mb-2 text-[0.6rem] font-black uppercase tracking-widest ${danger ? "text-destructive" : "text-primary"}`}>{label}</div>
      {value ? (
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span className="min-w-0 flex-1 break-words">{value.name}{value.sub ? <span className="font-normal text-muted-foreground"> · {value.sub}</span> : null}</span>
          <button onClick={() => onPick(null)} aria-label="Clear"><X className="h-4 w-4" /></button>
        </div>
      ) : (
        <>
          <input className="h-11 w-full rounded-xl border border-border bg-muted/50 px-3 text-base outline-hidden focus:border-primary sm:text-sm" placeholder={kind === "player" ? "Search a player…" : "Search a team…"} value={term} onChange={(e) => setTerm(e.target.value)} />
          <div className="mt-1 max-h-48 overflow-y-auto">
            {(q.data ?? []).map((r) => (
              <button key={r.id} className="block w-full break-words rounded-lg px-2 py-1.5 text-start text-sm hover:bg-accent" onClick={() => { onPick(r); setTerm(""); }}>
                {r.name} <span className="text-xs text-muted-foreground">· {r.sub ?? ""}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Owner-only: combine duplicate players or teams, with automatically detected duplicate suggestions. */
export function MergePanel() {
  const qc = useQueryClient();
  const runMerge = useServerFn(mergeRecords);
  const [kind, setKind] = useState<Kind>("player");
  const [keep, setKeep] = useState<Pick | null>(null);
  const [drop, setDrop] = useState<Pick | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [ask, confirmDialog] = useConfirm();
  const suggestions = useQuery({
    queryKey: ["merge-suggestions", kind],
    queryFn: async () => {
      const [{ data, error }, dismissed] = await Promise.all([
        supabase.rpc("merge_suggestions", { _kind: kind, _limit: 80 }),
        supabase.from("merge_dismissals").select("a_id,b_id").eq("kind", kind),
      ]);
      if (error) throw error;
      // Pairs marked "Not the same" never come back.
      const skip = new Set((dismissed.data ?? []).map((d) => `${d.a_id}|${d.b_id}`));
      return (data ?? []).filter((s) => !skip.has(pairKey(s.a_id, s.b_id))).slice(0, 20);
    },
  });
  const switchKind = (k: Kind) => { setKind(k); setKeep(null); setDrop(null); setMsg(null); };
  const merge = async () => {
    if (!keep || !drop) return;
    if (!(await ask({ title: `Merge “${drop.name}” into “${keep.name}”?`, body: `Everything linked to “${drop.name}” moves to “${keep.name}”. It can be restored from the Recycle bin.`, action: "Merge" }))) return;
    setBusy(true); setMsg(null);
    try {
      await runMerge({ data: { kind, keepId: keep.id, dropId: drop.id } });
      toast.success(`Merged into ${keep.name}`);
      setKeep(null); setDrop(null);
      void qc.invalidateQueries();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Could not merge.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={GitMerge} title="Merge duplicates" subtitle="Combine two players or teams into one. Matches, squads, stats and followers move to the one you keep." />
      <Segmented value={kind} onChange={switchKind} options={[{ key: "player", label: "Players" }, { key: "team", label: "Teams" }]} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
        <RecordSearch kind={kind} value={drop} onPick={setDrop} label="Remove this duplicate" danger />
        <ArrowRight className="mx-auto h-5 w-5 shrink-0 self-center text-muted-foreground max-sm:rotate-90" />
        <RecordSearch kind={kind} value={keep} onPick={setKeep} label="Keep this one" />
      </div>
      <button className={`${btnPrimary} mt-3 h-12 w-full text-sm`} disabled={!keep || !drop || busy} onClick={merge}><GitMerge className="h-4 w-4" /> {busy ? "Merging…" : "Merge these two"}</button>
      {msg && <p className="mt-2 text-sm text-destructive">{msg}</p>}

      <h3 className="mb-2 mt-7 flex items-center gap-1.5 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground"><Sparkles className="h-3.5 w-3.5 text-primary" /> Possible duplicates found for you</h3>
      {suggestions.isLoading && <Spinner />}
      {suggestions.error && <p className="text-xs text-destructive">{(suggestions.error as Error).message}</p>}
      {suggestions.data?.length === 0 && <Empty icon={Sparkles} title="No likely duplicates" hint="Names that look alike will be suggested here." />}
      <div className="grid gap-2.5">
        {(suggestions.data ?? []).map((s) => (
          <SuggestionCard key={`${s.a_id}-${s.b_id}`} kind={kind} s={s} />
        ))}
      </div>
      {confirmDialog}
    </div>
  );
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

type Sug = { a_id: string; a_name: string; b_id: string; b_name: string; score: number };
function Profile({ kind, id, name }: { kind: Kind; id: string; name: string }) {
  const q = useQuery({
    queryKey: ["merge-profile", kind, id],
    queryFn: async () => {
      if (kind === "player") {
        const { data } = await supabase.from("players").select("name,name_ar,position,nationality,dob,shirt_number,photo_url,team:team_id(name)").eq("id", id).maybeSingle();
        const d = data as Record<string, unknown> | null;
        return d ? { img: d.photo_url as string | null, lines: [d.name_ar, (d.team as { name: string } | null)?.name ?? "Free agent", d.position, d.nationality, d.dob, d.shirt_number != null ? `No. ${d.shirt_number}` : null] } : null;
      }
      const { data } = await supabase.from("teams").select("name,name_ar,short_name,country,logo_url").eq("id", id).maybeSingle();
      const d = data as Record<string, unknown> | null;
      return d ? { img: d.logo_url as string | null, lines: [d.name_ar, d.short_name, d.country] } : null;
    },
  });
  const href = kind === "player" ? `/players/${id}` : `/teams/${id}`;
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0 rounded-xl border border-border bg-background p-2.5">
      <div className="mb-1 flex items-center gap-2">
        {q.data?.img ? <img src={portraitSource(q.data.img)} alt="" className="h-9 w-9 shrink-0 rounded-full bg-muted object-cover" /> : <div className="h-9 w-9 shrink-0 rounded-full bg-muted" />}
        <b className="min-w-0 break-words text-sm leading-tight">{name}</b>
      </div>
      <div className="space-y-0.5 text-xs text-muted-foreground">
        {(q.data?.lines ?? []).filter(Boolean).map((l, i) => <div key={i} className="break-words">{String(l)}</div>)}
      </div>
      <button type="button" onClick={() => setOpen(true)} className="mt-1 inline-block text-xs font-semibold text-primary">Open profile</button>
      {open && createPortal(
        <div className="fixed inset-0 z-[200] flex flex-col bg-background">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 pb-3" style={{ paddingTop: "max(0.75rem, var(--sa-top))" }}>
            <b className="min-w-0 truncate text-sm">{name}</b>
            <button type="button" onClick={() => setOpen(false)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted" aria-label="Close profile"><X className="h-5 w-5" /></button>
          </div>
          <iframe src={href} title={name} className="min-h-0 w-full flex-1 border-0" />
        </div>,
        document.body,
      )}
    </div>
  );
}
function SuggestionCard({ kind, s }: { kind: Kind; s: Sug }) {
  const qc = useQueryClient();
  const runMerge = useServerFn(mergeRecords);
  const [hidden, setHidden] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ask, confirmDialog] = useConfirm();
  if (hidden) return null;
  const label = kind === "player" ? "Merge players" : "Merge teams";
  const doMerge = async (keepId: string, keepName: string, dropId: string, dropName: string) => {
    if (!(await ask({ title: `Merge “${dropName}” into “${keepName}”?`, body: "It can be restored from the Recycle bin.", action: "Merge" }))) return;
    setBusy(true); setErr(null);
    try {
      await runMerge({ data: { kind, keepId, dropId } });
      setHidden(true);
      void qc.invalidateQueries();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not merge.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`${card} text-sm`}>
      <div className="mb-2"><Pill tone={s.score > 0.8 ? "danger" : "warning"}>{Math.round(s.score * 100)}% similar</Pill></div>
      <div className="grid grid-cols-2 gap-2">
        <Profile kind={kind} id={s.a_id} name={s.a_name} />
        <Profile kind={kind} id={s.b_id} name={s.b_name} />
      </div>
      {choosing ? (
        <div className="mt-2 rounded-lg border border-primary/30 bg-primary/5 p-2">
          <p className="mb-2 text-xs font-semibold">{kind === "player" ? "Which photo should be kept for his face?" : "Which logo should be kept?"}</p>
          <div className="grid grid-cols-2 gap-2">
            <button className={btnPrimary} disabled={busy} onClick={() => doMerge(s.a_id, s.a_name, s.b_id, s.b_name)}>Keep left photo</button>
            <button className={btnPrimary} disabled={busy} onClick={() => doMerge(s.b_id, s.b_name, s.a_id, s.a_name)}>Keep right photo</button>
          </div>
          <button className={`${btnGhost} mt-2`} disabled={busy} onClick={() => setChoosing(false)}>Cancel</button>
          {busy && <p className="mt-1 text-xs text-muted-foreground">Merging…</p>}
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button className={btnPrimary} onClick={() => setChoosing(true)}><GitMerge className="h-3.5 w-3.5" /> {label}</button>
          <button className={btnGhost} disabled={busy} onClick={async () => {
            setHidden(true);
            const [a_id, b_id] = s.a_id < s.b_id ? [s.a_id, s.b_id] : [s.b_id, s.a_id];
            const { error } = await supabase.from("merge_dismissals").upsert({ kind, a_id, b_id }, { onConflict: "kind,a_id,b_id", ignoreDuplicates: true });
            if (error) { setHidden(false); setErr("Could not save. Try again."); return; }
            void qc.invalidateQueries({ queryKey: ["merge-suggestions", kind] });
          }}><X className="h-4 w-4" /> Not the same</button>
        </div>
      )}
      {err && <p className="mt-1 text-xs text-destructive">{err}</p>}
      {confirmDialog}
    </div>
  );
}
