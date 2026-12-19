import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ArrowDown, ArrowLeft, ArrowUp, Copy, DoorOpen, Landmark, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase, type Venue } from "@/lib/db";
import type { Database } from "@/integrations/supabase/types";
import { formatKwd, moveItem, rowSeats } from "@/lib/ticketing";
import { Empty, PanelHead, Pill, SearchField, Segmented, Spinner, actionBtn, actionPrimary, card, useConfirm } from "../kit";
import { Field, ImageInput, Modal, inputCls } from "../ui";
import { uploadMedia } from "../upload";
import { ArabicNameField } from "../arabic-name-field";

type Gate = Database["public"]["Tables"]["stadium_gates"]["Row"];
type Stand = Database["public"]["Tables"]["stadium_stands"]["Row"];
type Section = Database["public"]["Tables"]["stadium_sections"]["Row"];
type Layout = { gates: Gate[]; stands: Stand[]; sections: Section[] };

const KINDS = [["standard", "Standard"], ["vip", "VIP"], ["hospitality", "Hospitality"], ["family", "Family"], ["accessible", "Accessible seating"], ["press", "Press and media"], ["restricted", "Restricted area"]] as const;
const SIDES = [["neutral", "Neutral"], ["home", "Home supporters"], ["away", "Away supporters"]] as const;
const SALES = [["open", "On sale"], ["paused", "Paused"], ["closed", "Closed"]] as const;
const kindLabel = (kind: string) => KINDS.find(([key]) => key === kind)?.[1] ?? kind;
const iconBtn = "grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-accent active:scale-95 disabled:opacity-30";

/** Stadiums for ticketing: details, gates, stands and sections. Viewing is open to admins; changing needs "Edit stadiums". */
export function StadiumsManager({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"active" | "archived">("active");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["admin", "ticketing-stadiums"],
    queryFn: async () => {
      const [venues, sections] = await Promise.all([
        supabase.from("venues").select("*").order("name"),
        supabase.from("stadium_sections").select("venue_id"),
      ]);
      if (venues.error) throw venues.error;
      const counts = new Map<string, number>();
      for (const row of sections.data ?? []) counts.set(row.venue_id, (counts.get(row.venue_id) ?? 0) + 1);
      return { venues: (venues.data ?? []) as Venue[], counts };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "ticketing-stadiums"] });
  const open = q.data?.venues.find((venue) => venue.id === openId) ?? null;
  if (open) return <StadiumDetail venue={open} canEdit={canEdit} onBack={() => setOpenId(null)} onChanged={refresh} onOpen={setOpenId} />;

  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    const { data, error } = await supabase.from("venues").insert({ name: name.trim() }).select("id").single();
    setBusy(false);
    if (error || !data) { toast.error("Could not add the stadium."); return; }
    toast.success("Stadium added");
    setAdding(false); setName("");
    await refresh();
    setOpenId(data.id);
  };
  const term = search.trim().toLowerCase();
  const rows = (q.data?.venues ?? []).filter((venue) => (filter === "active") === venue.is_active && (!term || [venue.name, venue.city, venue.country].some((text) => text?.toLowerCase().includes(term))));
  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={Landmark} title="Stadiums" subtitle="Open a stadium to set its gates, stands and sections."
        action={canEdit ? <button type="button" className={actionPrimary} onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add stadium</button> : undefined} />
      <Segmented value={filter} onChange={setFilter} options={[{ key: "active", label: "Active" }, { key: "archived", label: "Archived" }]} />
      <SearchField value={search} onChange={setSearch} placeholder="Search stadiums" />
      {q.isLoading && <Spinner />}
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
        {rows.map((venue) => {
          const count = q.data?.counts.get(venue.id) ?? 0;
          return (
            <button key={venue.id} type="button" onClick={() => setOpenId(venue.id)} className={`${card} flex min-w-0 items-center gap-3 !p-2.5 text-start transition hover:border-primary/40 active:scale-[0.98]`}>
              <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-muted-foreground">
                {venue.image_url ? <img src={venue.image_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Landmark className="h-5 w-5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">{venue.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{[venue.city, venue.capacity ? `${venue.capacity.toLocaleString()} seats` : null].filter(Boolean).join(" · ") || "No details yet"}</span>
              </span>
              <Pill tone={count > 0 ? "primary" : "muted"}>{count} {count === 1 ? "section" : "sections"}</Pill>
            </button>
          );
        })}
      </div>
      {!q.isLoading && rows.length === 0 && <Empty icon={Landmark} title={term ? "No stadium matches" : filter === "archived" ? "No archived stadiums" : "No stadiums yet"} />}
      <Modal open={adding} title="New stadium" onClose={() => setAdding(false)}>
        <form onSubmit={(e) => { e.preventDefault(); void create(); }} className="space-y-3">
          <Field label="Stadium name"><input autoFocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <button type="submit" className={`${actionPrimary} h-12 w-full text-sm`} disabled={!name.trim() || busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Add stadium</button>
        </form>
      </Modal>
    </div>
  );
}

function StadiumDetail({ venue, canEdit, onBack, onChanged, onOpen }: { venue: Venue; canEdit: boolean; onBack: () => void; onChanged: () => Promise<unknown>; onOpen: (id: string) => void }) {
  const [tab, setTab] = useState<"sections" | "gates" | "details">("sections");
  const key = ["admin", "ticketing-layout", venue.id];
  const layout = useQuery({
    queryKey: key,
    queryFn: async (): Promise<Layout> => {
      const [gates, stands, sections] = await Promise.all([
        supabase.from("stadium_gates").select("*").eq("venue_id", venue.id).order("display_order").order("created_at"),
        supabase.from("stadium_stands").select("*").eq("venue_id", venue.id).order("display_order").order("created_at"),
        supabase.from("stadium_sections").select("*").eq("venue_id", venue.id).order("display_order").order("created_at"),
      ]);
      if (gates.error || stands.error || sections.error) throw gates.error ?? stands.error ?? sections.error;
      return { gates: gates.data ?? [], stands: stands.data ?? [], sections: sections.data ?? [] };
    },
  });
  const qc = useQueryClient();
  const reload = async () => { await Promise.all([qc.invalidateQueries({ queryKey: key }), onChanged()]); };
  const total = (layout.data?.sections ?? []).reduce((sum, section) => sum + section.capacity, 0);
  return (
    <div className="mx-auto max-w-3xl">
      <button type="button" onClick={onBack} className={`${actionBtn} mb-3`}><ArrowLeft className="h-4 w-4 rtl:rotate-180" /> All stadiums</button>
      <div className={`${card} mb-4 flex min-w-0 items-center gap-3`}>
        <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-muted-foreground">
          {venue.image_url ? <img src={venue.image_url} alt="" className="h-full w-full object-cover" /> : <Landmark className="h-6 w-6" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-bold">{venue.name}</div>
          <div className="truncate text-xs text-muted-foreground">{[venue.city, venue.capacity ? `${venue.capacity.toLocaleString()} seats` : "Capacity not set"].filter(Boolean).join(" · ")}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Pill tone={venue.is_active ? "success" : "muted"}>{venue.is_active ? "Active" : "Archived"}</Pill>
            <Pill tone={venue.capacity && total > venue.capacity ? "danger" : "primary"}>{total.toLocaleString()} in sections</Pill>
          </div>
        </div>
      </div>
      {!!venue.capacity && total > venue.capacity && <p className="mb-3 rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">The sections hold {(total - venue.capacity).toLocaleString()} more people than the stadium capacity.</p>}
      {!canEdit && <p className="mb-3 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">You can view this stadium. Changing it needs the “Edit stadiums” permission.</p>}
      <Segmented value={tab} onChange={setTab} options={[{ key: "sections", label: "Stands & sections" }, { key: "gates", label: "Gates", icon: DoorOpen }, { key: "details", label: "Details" }]} />
      {layout.isLoading && <Spinner />}
      {layout.data && tab === "sections" && <SectionsTab venueId={venue.id} layout={layout.data} canEdit={canEdit} cacheKey={key} reload={reload} />}
      {layout.data && tab === "gates" && <GatesTab venueId={venue.id} layout={layout.data} canEdit={canEdit} cacheKey={key} reload={reload} />}
      {tab === "details" && <DetailsTab venue={venue} canEdit={canEdit} onChanged={onChanged} onOpen={onOpen} />}
    </div>
  );
}

/** Saves a hand-picked order: the list moves at once, then the database stores it in one call. */
function useReorder(cacheKey: (string | null)[], field: keyof Layout, kind: "stands" | "sections" | "gates", reload: () => Promise<unknown>) {
  const qc = useQueryClient();
  return async (ordered: { id: string }[]) => {
    const order = new Map(ordered.map((item, index) => [item.id, index + 1]));
    qc.setQueryData<Layout>(cacheKey, (current) => {
      if (!current) return current;
      const rows = current[field].map((row) => order.has(row.id) ? { ...row, display_order: order.get(row.id)! } : row).sort((a, b) => a.display_order - b.display_order);
      return { ...current, [field]: rows };
    });
    const { error } = await supabase.rpc("reorder_stadium_items", { _kind: kind, _ids: ordered.map((item) => item.id) });
    if (error) { toast.error("Could not save the new order."); await reload(); }
  };
}

function MoveButtons({ index, count, label, onMove }: { index: number; count: number; label: string; onMove: (to: number) => void }) {
  return (
    <span className="flex shrink-0">
      <button type="button" aria-label={`Move ${label} up`} className={iconBtn} disabled={index === 0} onClick={() => onMove(index - 1)}><ArrowUp className="h-4 w-4" /></button>
      <button type="button" aria-label={`Move ${label} down`} className={iconBtn} disabled={index === count - 1} onClick={() => onMove(index + 1)}><ArrowDown className="h-4 w-4" /></button>
    </span>
  );
}

type TabProps = { venueId: string; layout: Layout; canEdit: boolean; cacheKey: (string | null)[]; reload: () => Promise<unknown> };

function GatesTab({ venueId, layout, canEdit, cacheKey, reload }: TabProps) {
  const [form, setForm] = useState<Partial<Gate> | null>(null);
  const [saving, setSaving] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const reorder = useReorder(cacheKey, "gates", "gates", reload);
  const save = async () => {
    if (!form?.name?.trim() || saving) return;
    setSaving(true);
    const values = { name: form.name.trim(), name_ar: form.name_ar?.trim() || null, notes: form.notes?.trim() || null };
    const { error } = form.id ? await supabase.from("stadium_gates").update(values).eq("id", form.id) : await supabase.from("stadium_gates").insert({ ...values, venue_id: venueId, display_order: layout.gates.length + 1 });
    setSaving(false);
    if (error) { toast.error("Could not save the gate."); return; }
    toast.success("Gate saved"); setForm(null); await reload();
  };
  const remove = async (gate: Gate) => {
    if (!(await ask({ title: `Delete ${gate.name}?`, body: "Sections using this gate keep everything else and lose only their gate.", action: "Delete", danger: true }))) return;
    const { error } = await supabase.from("stadium_gates").delete().eq("id", gate.id);
    if (error) toast.error("Could not delete the gate."); else await reload();
  };
  return (
    <div>
      {canEdit && <button type="button" className={`${actionPrimary} mb-3`} onClick={() => setForm({})}><Plus className="h-4 w-4" /> Add gate</button>}
      <div className="space-y-2">
        {layout.gates.map((gate, index) => (
          <div key={gate.id} className={`${card} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 !p-2.5`}>
            <div className="min-w-0 ps-1">
              <div className="truncate text-sm font-bold">{gate.name}</div>
              <div className="truncate text-xs text-muted-foreground">{[gate.name_ar, gate.notes, `${layout.sections.filter((s) => s.gate_id === gate.id).length} sections`].filter(Boolean).join(" · ")}</div>
            </div>
            {canEdit && (
              <span className="flex shrink-0 items-center">
                <MoveButtons index={index} count={layout.gates.length} label={gate.name} onMove={(to) => void reorder(moveItem(layout.gates, index, to))} />
                <button type="button" aria-label={`Edit ${gate.name}`} className={iconBtn} onClick={() => setForm(gate)}><Pencil className="h-4 w-4" /></button>
                <button type="button" aria-label={`Delete ${gate.name}`} className={`${iconBtn} text-destructive`} onClick={() => void remove(gate)}><Trash2 className="h-4 w-4" /></button>
              </span>
            )}
          </div>
        ))}
      </div>
      {layout.gates.length === 0 && <Empty icon={DoorOpen} title="No gates yet" hint="Add the stadium's entrances, then give each section its gate." />}
      <Modal open={!!form} title={form?.id ? "Edit gate" : "New gate"} onClose={() => setForm(null)}>
        {form && (
          <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-3">
            <Field label="Gate name or number"><input autoFocus className={inputCls} placeholder="Gate 3" value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Arabic name"><input dir="rtl" className={inputCls} value={form.name_ar ?? ""} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} /></Field>
            <Field label="Note for fans"><input className={inputCls} placeholder="Next to the main car park" value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            <button type="submit" className={`${actionPrimary} h-12 w-full text-sm`} disabled={!form.name?.trim() || saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Save gate</button>
          </form>
        )}
      </Modal>
      {confirmDialog}
    </div>
  );
}

function SectionsTab({ venueId, layout, canEdit, cacheKey, reload }: TabProps) {
  const [standForm, setStandForm] = useState<Partial<Stand> | null>(null);
  const [sectionForm, setSectionForm] = useState<Partial<Section> | null>(null);
  const [saving, setSaving] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const reorderStands = useReorder(cacheKey, "stands", "stands", reload);
  const reorderSections = useReorder(cacheKey, "sections", "sections", reload);
  const gateName = new Map(layout.gates.map((gate) => [gate.id, gate.name]));

  const saveStand = async () => {
    if (!standForm?.name?.trim() || saving) return;
    setSaving(true);
    const values = { name: standForm.name.trim(), name_ar: standForm.name_ar?.trim() || null, color: standForm.color || null };
    const { error } = standForm.id ? await supabase.from("stadium_stands").update(values).eq("id", standForm.id) : await supabase.from("stadium_stands").insert({ ...values, venue_id: venueId, display_order: layout.stands.length + 1 });
    setSaving(false);
    if (error) { toast.error("Could not save the stand."); return; }
    toast.success("Stand saved"); setStandForm(null); await reload();
  };
  const removeStand = async (stand: Stand) => {
    if (!(await ask({ title: `Delete ${stand.name}?`, body: "Its sections are kept and move to “No stand”.", action: "Delete", danger: true }))) return;
    const { error } = await supabase.from("stadium_stands").delete().eq("id", stand.id);
    if (error) toast.error("Could not delete the stand."); else await reload();
  };
  const saveSection = async () => {
    const form = sectionForm;
    if (!form?.code?.trim() || saving) return;
    setSaving(true);
    const seats = rowSeats(form.row_count, form.seats_per_row);
    const values = {
      code: form.code.trim(), name: form.name?.trim() || null, name_ar: form.name_ar?.trim() || null,
      stand_id: form.stand_id || null, gate_id: form.gate_id || null,
      kind: form.kind ?? "standard", seating_mode: form.seating_mode ?? "general", supporters: form.supporters ?? "neutral",
      // A reserved section with full rows holds exactly rows × seats.
      capacity: form.seating_mode === "reserved" && seats !== null ? seats : Math.max(0, Math.round(Number(form.capacity ?? 0))),
      row_count: form.row_count ?? null, seats_per_row: form.seats_per_row ?? null,
      default_price: Math.max(0, Number(form.default_price ?? 0)), color: form.color || null,
      is_visible: form.is_visible ?? true, sales_status: form.sales_status ?? "open",
      accessibility_info: form.accessibility_info?.trim() || null, description: form.description?.trim() || null, restrictions: form.restrictions?.trim() || null,
    };
    const { error } = form.id ? await supabase.from("stadium_sections").update(values).eq("id", form.id)
      : await supabase.from("stadium_sections").insert({ ...values, venue_id: venueId, display_order: layout.sections.filter((s) => s.stand_id === values.stand_id).length + 1 });
    setSaving(false);
    if (error) { toast.error(error.code === "23505" ? "Another section in this stadium already uses that code." : "Could not save the section."); return; }
    toast.success("Section saved"); setSectionForm(null); await reload();
  };
  const removeSection = async (section: Section) => {
    if (!(await ask({ title: `Delete section ${section.code}?`, action: "Delete", danger: true }))) return;
    const { error } = await supabase.from("stadium_sections").delete().eq("id", section.id);
    if (error) toast.error("Could not delete the section."); else await reload();
  };

  const loose = layout.sections.filter((section) => !section.stand_id || !layout.stands.some((stand) => stand.id === section.stand_id));
  const groups: { stand: Stand | null; sections: Section[] }[] = [
    ...layout.stands.map((stand) => ({ stand, sections: layout.sections.filter((section) => section.stand_id === stand.id) })),
    ...(loose.length ? [{ stand: null, sections: loose }] : []),
  ];
  const set = (patch: Partial<Section>) => setSectionForm((current) => ({ ...current, ...patch }));
  const number = (value: string) => value === "" ? null : Math.max(0, Math.round(Number(value)));
  const f = sectionForm;

  return (
    <div>
      {canEdit && (
        <div className="mb-3 flex flex-wrap gap-2">
          <button type="button" className={actionPrimary} onClick={() => setSectionForm({ stand_id: layout.stands[0]?.id ?? null })}><Plus className="h-4 w-4" /> Add section</button>
          <button type="button" className={actionBtn} onClick={() => setStandForm({})}><Plus className="h-4 w-4" /> Add stand</button>
        </div>
      )}
      <p className="mb-3 px-1 text-xs text-muted-foreground">Fans will see stands and sections in exactly this order. Use the arrows to move them; nothing is sorted by name.</p>
      <div className="space-y-3">
        {groups.map(({ stand, sections }, standIndex) => (
          <div key={stand?.id ?? "none"} className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border bg-muted/40 py-1.5 pe-1.5 ps-3.5">
              <div className="flex min-w-0 items-center gap-2">
                {stand?.color && <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: stand.color }} />}
                <span className="truncate text-sm font-bold">{stand?.name ?? "No stand"}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{sections.reduce((sum, s) => sum + s.capacity, 0).toLocaleString()}</span>
              </div>
              {canEdit && stand ? (
                <span className="flex shrink-0 items-center">
                  <MoveButtons index={standIndex} count={layout.stands.length} label={stand.name} onMove={(to) => void reorderStands(moveItem(layout.stands, standIndex, to))} />
                  <button type="button" aria-label={`Edit ${stand.name}`} className={iconBtn} onClick={() => setStandForm(stand)}><Pencil className="h-4 w-4" /></button>
                  <button type="button" aria-label={`Delete ${stand.name}`} className={`${iconBtn} text-destructive`} onClick={() => void removeStand(stand)}><Trash2 className="h-4 w-4" /></button>
                </span>
              ) : <span className="h-9" />}
            </div>
            {sections.length === 0 && <p className="px-3.5 py-3 text-xs text-muted-foreground">No sections in this stand yet.</p>}
            <ul className="divide-y divide-border">
              {sections.map((section, index) => (
                <li key={section.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1.5 pe-1.5 ps-3.5">
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-black text-primary-foreground" style={{ backgroundColor: section.color ?? stand?.color ?? "var(--primary)" }}>{section.code}</span>
                      <span className="truncate text-sm font-semibold">{section.name ?? kindLabel(section.kind)}</span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      {[`${section.capacity.toLocaleString()} ${section.seating_mode === "reserved" ? "seats" : "standing/free seating"}`, formatKwd(section.default_price), section.gate_id ? gateName.get(section.gate_id) : null, section.supporters !== "neutral" ? `${section.supporters} fans` : null, !section.is_visible ? "hidden" : null, section.sales_status !== "open" ? section.sales_status : null].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  {canEdit && (
                    <span className="flex shrink-0 items-center">
                      <MoveButtons index={index} count={sections.length} label={`section ${section.code}`} onMove={(to) => void reorderSections(moveItem(sections, index, to))} />
                      <button type="button" aria-label={`Edit section ${section.code}`} className={iconBtn} onClick={() => setSectionForm(section)}><Pencil className="h-4 w-4" /></button>
                      <button type="button" aria-label={`Delete section ${section.code}`} className={`${iconBtn} text-destructive`} onClick={() => void removeSection(section)}><Trash2 className="h-4 w-4" /></button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {groups.length === 0 && <Empty icon={Landmark} title="No stands or sections yet" hint="Add a stand such as Left Stand, then its sections such as L1 and L2." />}

      <Modal open={!!standForm} title={standForm?.id ? "Edit stand" : "New stand"} onClose={() => setStandForm(null)}>
        {standForm && (
          <form onSubmit={(e) => { e.preventDefault(); void saveStand(); }} className="space-y-3">
            <Field label="Stand name"><input autoFocus className={inputCls} placeholder="Left Stand" value={standForm.name ?? ""} onChange={(e) => setStandForm({ ...standForm, name: e.target.value })} /></Field>
            <Field label="Arabic name"><input dir="rtl" className={inputCls} value={standForm.name_ar ?? ""} onChange={(e) => setStandForm({ ...standForm, name_ar: e.target.value })} /></Field>
            <Field label="Colour"><input type="color" className="h-11 w-20 rounded-lg border border-border bg-background p-1" value={standForm.color ?? "#2563eb"} onChange={(e) => setStandForm({ ...standForm, color: e.target.value })} /></Field>
            <button type="submit" className={`${actionPrimary} h-12 w-full text-sm`} disabled={!standForm.name?.trim() || saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Save stand</button>
          </form>
        )}
      </Modal>

      <Modal open={!!f} fullPage title={f?.id ? `Section ${f.code ?? ""}` : "New section"} onClose={() => setSectionForm(null)} onSave={() => void saveSection()}>
        {f && (
          <div className="mx-auto max-w-2xl space-y-4 pb-10">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Section code"><input autoFocus={!f.id} className={inputCls} placeholder="L1" value={f.code ?? ""} onChange={(e) => set({ code: e.target.value })} /></Field>
              <Field label="Stand"><select className={inputCls} value={f.stand_id ?? ""} onChange={(e) => set({ stand_id: e.target.value || null })}><option value="">No stand</option>{layout.stands.map((stand) => <option key={stand.id} value={stand.id}>{stand.name}</option>)}</select></Field>
              <Field label="Name in English"><input className={inputCls} placeholder="Lower left" value={f.name ?? ""} onChange={(e) => set({ name: e.target.value })} /></Field>
              <Field label="Name in Arabic"><input dir="rtl" className={inputCls} value={f.name_ar ?? ""} onChange={(e) => set({ name_ar: e.target.value })} /></Field>
              <Field label="Type"><select className={inputCls} value={f.kind ?? "standard"} onChange={(e) => set({ kind: e.target.value })}>{KINDS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
              <Field label="Supporters"><select className={inputCls} value={f.supporters ?? "neutral"} onChange={(e) => set({ supporters: e.target.value })}>{SIDES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
              <Field label="Gate"><select className={inputCls} value={f.gate_id ?? ""} onChange={(e) => set({ gate_id: e.target.value || null })}><option value="">No gate</option>{layout.gates.map((gate) => <option key={gate.id} value={gate.id}>{gate.name}</option>)}</select></Field>
              <Field label="Default price (KWD)"><input type="number" inputMode="decimal" step="0.001" min="0" className={inputCls} value={f.default_price ?? ""} onChange={(e) => set({ default_price: e.target.value === "" ? 0 : Number(e.target.value) })} /></Field>
            </div>
            <div>
              <div className="mb-1 text-[0.65rem] font-semibold uppercase tracking-widest text-muted-foreground">How fans get a place</div>
              <Segmented className="!mb-0" value={(f.seating_mode ?? "general") as "general" | "reserved"} onChange={(mode) => set({ seating_mode: mode })} options={[{ key: "general", label: "General admission" }, { key: "reserved", label: "Reserved seats" }]} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Rows"><input type="number" inputMode="numeric" min="0" className={inputCls} value={f.row_count ?? ""} onChange={(e) => set({ row_count: number(e.target.value) })} /></Field>
              <Field label="Seats per row"><input type="number" inputMode="numeric" min="0" className={inputCls} value={f.seats_per_row ?? ""} onChange={(e) => set({ seats_per_row: number(e.target.value) })} /></Field>
              <Field label="Capacity">
                {f.seating_mode === "reserved" && rowSeats(f.row_count, f.seats_per_row) !== null
                  ? <div className={`${inputCls} bg-muted font-bold`}>{rowSeats(f.row_count, f.seats_per_row)?.toLocaleString()}</div>
                  : <input type="number" inputMode="numeric" min="0" className={inputCls} value={f.capacity ?? ""} onChange={(e) => set({ capacity: number(e.target.value) ?? 0 })} />}
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Sales"><select className={inputCls} value={f.sales_status ?? "open"} onChange={(e) => set({ sales_status: e.target.value })}>{SALES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
              <Field label="Colour"><input type="color" className="h-11 w-20 rounded-lg border border-border bg-background p-1" value={f.color ?? "#2563eb"} onChange={(e) => set({ color: e.target.value })} /></Field>
            </div>
            <button type="button" role="switch" aria-checked={f.is_visible ?? true} onClick={() => set({ is_visible: !(f.is_visible ?? true) })} className={`${card} grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-start`}>
              <span className="min-w-0"><span className="block text-sm font-bold">Show to fans</span><span className="block text-xs text-muted-foreground">Turn off to keep this section out of the booking list.</span></span>
              <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${(f.is_visible ?? true) ? "bg-primary" : "bg-muted"}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-background shadow transition-all ${(f.is_visible ?? true) ? "start-[1.375rem]" : "start-0.5"}`} /></span>
            </button>
            <Field label="Description"><textarea className={inputCls} rows={2} value={f.description ?? ""} onChange={(e) => set({ description: e.target.value })} /></Field>
            <Field label="Accessibility"><textarea className={inputCls} rows={2} value={f.accessibility_info ?? ""} onChange={(e) => set({ accessibility_info: e.target.value })} /></Field>
            <Field label="Restrictions"><textarea className={inputCls} rows={2} placeholder="Families only, no away colours…" value={f.restrictions ?? ""} onChange={(e) => set({ restrictions: e.target.value })} /></Field>
            <button type="button" className={`${actionPrimary} h-12 w-full text-sm`} disabled={!f.code?.trim() || saving} onClick={() => void saveSection()}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} Save section</button>
          </div>
        )}
      </Modal>
      {confirmDialog}
    </div>
  );
}

function DetailsTab({ venue, canEdit, onChanged, onOpen }: { venue: Venue; canEdit: boolean; onChanged: () => Promise<unknown>; onOpen: (id: string) => void }) {
  const [form, setForm] = useState<Venue>(venue);
  const [facilities, setFacilities] = useState(venue.facilities.join(", "));
  const [busy, setBusy] = useState<"save" | "copy" | "archive" | null>(null);
  const [ask, confirmDialog] = useConfirm();
  const text = (field: "address" | "parking_info" | "accessibility_info" | "regulations" | "description" | "city" | "map_url", value: string) => setForm({ ...form, [field]: value || null });
  const save = async () => {
    if (!form.name.trim() || busy) return;
    setBusy("save");
    const { error } = await supabase.from("venues").update({
      name: form.name.trim(), city: form.city, capacity: form.capacity, image_url: form.image_url, map_url: form.map_url, description: form.description,
      address: form.address, parking_info: form.parking_info, accessibility_info: form.accessibility_info, regulations: form.regulations,
      facilities: facilities.split(",").map((item) => item.trim()).filter(Boolean),
    }).eq("id", venue.id);
    setBusy(null);
    if (error) { toast.error("Could not save the stadium."); return; }
    toast.success("Stadium saved"); await onChanged();
  };
  const duplicate = async () => {
    if (busy || !(await ask({ title: `Duplicate ${venue.name}?`, body: "A copy is made with its gates, stands and sections. It starts archived so fans never see it by mistake.", action: "Duplicate" }))) return;
    setBusy("copy");
    const { data, error } = await supabase.rpc("duplicate_stadium", { _venue: venue.id });
    setBusy(null);
    if (error || !data) { toast.error("Could not duplicate the stadium."); return; }
    toast.success("Copy made"); await onChanged(); onOpen(data);
  };
  const archive = async () => {
    const next = !venue.is_active;
    if (busy || !(await ask(next ? { title: `Bring ${venue.name} back?`, action: "Make active" } : { title: `Archive ${venue.name}?`, body: "Nothing is deleted. It only leaves the active list.", action: "Archive", danger: true }))) return;
    setBusy("archive");
    const { error } = await supabase.from("venues").update({ is_active: next }).eq("id", venue.id);
    setBusy(null);
    if (error) { toast.error("Could not change the stadium."); return; }
    toast.success(next ? "Stadium is active" : "Stadium archived"); await onChanged();
  };
  return (
    <fieldset disabled={!canEdit} className="min-w-0 space-y-4 pb-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Stadium name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        {canEdit && <ArabicNameField englishName={venue.name} />}
        <Field label="City"><input className={inputCls} value={form.city ?? ""} onChange={(e) => text("city", e.target.value)} /></Field>
        <Field label="Total capacity"><input type="number" inputMode="numeric" min="0" className={inputCls} value={form.capacity ?? ""} onChange={(e) => setForm({ ...form, capacity: e.target.value ? Math.max(0, Math.round(Number(e.target.value))) : null })} /></Field>
        <Field label="Address"><input className={inputCls} value={form.address ?? ""} onChange={(e) => text("address", e.target.value)} /></Field>
        <Field label="Map link (Google or Apple Maps)"><input className={inputCls} placeholder="https://maps.app.goo.gl/…" value={form.map_url ?? ""} onChange={(e) => text("map_url", e.target.value)} /></Field>
      </div>
      {canEdit && <Field label="Photo"><ImageInput value={form.image_url} onChange={(image_url) => setForm({ ...form, image_url })} onFile={async (file) => { const image_url = await uploadMedia("competition-logos", file); if (image_url) setForm((current) => ({ ...current, image_url })); }} /></Field>}
      <Field label="Facilities (separate with commas)"><input className={inputCls} placeholder="Prayer room, Food stalls, Toilets" value={facilities} onChange={(e) => setFacilities(e.target.value)} /></Field>
      <Field label="Description"><textarea className={inputCls} rows={2} value={form.description ?? ""} onChange={(e) => text("description", e.target.value)} /></Field>
      <Field label="Parking"><textarea className={inputCls} rows={2} value={form.parking_info ?? ""} onChange={(e) => text("parking_info", e.target.value)} /></Field>
      <Field label="Accessibility"><textarea className={inputCls} rows={2} value={form.accessibility_info ?? ""} onChange={(e) => text("accessibility_info", e.target.value)} /></Field>
      <Field label="Stadium rules"><textarea className={inputCls} rows={3} value={form.regulations ?? ""} onChange={(e) => text("regulations", e.target.value)} /></Field>
      {canEdit && (
        <>
          <button type="button" className={`${actionPrimary} h-12 w-full text-sm`} disabled={!!busy || !form.name.trim()} onClick={() => void save()}>{busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />} Save stadium</button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={actionBtn} disabled={!!busy} onClick={() => void duplicate()}>{busy === "copy" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />} Duplicate</button>
            <button type="button" className={actionBtn} disabled={!!busy} onClick={() => void archive()}>{venue.is_active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />} {venue.is_active ? "Archive" : "Make active"}</button>
          </div>
        </>
      )}
      {confirmDialog}
    </fieldset>
  );
}
