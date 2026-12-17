import { useAdminAbility } from "@/lib/admin-ability";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, Landmark, Loader2, Pencil, Plus, Radio, Sparkles, Trash2 } from "lucide-react";
import { supabase, type Venue } from "@/lib/db";
import { CountrySelect } from "@/components/country-select";
import { Field, Modal, ImageInput, inputCls } from "./ui";
import { uploadMedia } from "./upload";
import type { Database } from "@/integrations/supabase/types";
import { createVenueDraftWithAlmail } from "@/lib/almail-ai.functions";
import { ArabicNameField } from "./arabic-name-field";
import { readAiImages, type AiImageInput } from "@/lib/image-files";
import { toast } from "sonner";
import { Empty, PanelHead, SearchField, Spinner, actionPrimary, card, useConfirm } from "./kit";

type Channel = Database["public"]["Tables"]["broadcast_channels"]["Row"];

/** One row of a saved library: tap the row to edit, bin on the right to delete. */
function LibraryRow({ title, subtitle, image, fallback, onEdit, onDelete }: { title: string; subtitle?: string; image?: string | null; fallback: React.ReactNode; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className={`${card} flex min-w-0 items-center gap-3 !p-2.5`}>
      <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted text-muted-foreground">
          {image ? <img src={image} alt="" loading="lazy" className="h-full w-full object-cover" /> : fallback}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">{title}</span>
          {subtitle && <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>}
        </span>
        <Pencil className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      <button type="button" aria-label={`Delete ${title}`} onClick={onDelete} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button>
    </div>
  );
}

export function VenuesPanel() {
  const { isOwner } = useAdminAbility();
  const qc = useQueryClient();
  const [form, setForm] = useState<Partial<Venue> | null>(null);
  const [search, setSearch] = useState("");
  const [aiText, setAiText] = useState("");
  const [aiImages, setAiImages] = useState<AiImageInput[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const createVenueDraft = useServerFn(createVenueDraftWithAlmail);
  const q = useQuery({ queryKey: ["admin", "venues"], queryFn: async () => (await supabase.from("venues").select("*").order("name")).data as Venue[] ?? [] });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "venues"] });
  const save = async () => {
    if (!form || saving) return;
    if (!form.name?.trim()) { toast.error("Add the stadium name first"); return; }
    setSaving(true);
    const { error } = form.id ? await supabase.from("venues").update(form).eq("id", form.id) : await supabase.from("venues").insert(form as never);
    setSaving(false);
    if (error) { toast.error("Could not save stadium. Please try again."); return; }
    toast.success(form.id ? "Stadium saved" : "Stadium added");
    setForm(null); setAiText(""); setAiImages([]);
    void refresh();
  };
  const generate = async () => {
    if (!aiText.trim() && aiImages.length === 0) return;
    setAiBusy(true);
    try { const draft = await createVenueDraft({ data: { notes: aiText, images: aiImages } }); setForm((current) => ({ ...current, ...draft })); }
    catch { toast.error("Could not read that. Fill the boxes yourself."); }
    finally { setAiBusy(false); }
  };
  const remove = async (venue: Venue) => {
    if (!(await ask({ title: `Delete ${venue.name}?`, body: "It moves to the Recycle bin.", action: "Delete", danger: true }))) return;
    await supabase.from("venues").delete().eq("id", venue.id);
    void refresh();
  };
  const rows = filterByText(q.data, search, (v) => [v.name, v.city, v.country]);
  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={Landmark} title="Stadiums" subtitle="Save a stadium once and reuse it in every match."
        action={<button className={actionPrimary} onClick={() => setForm({})}><Plus className="h-4 w-4" /> Add stadium</button>} />
      <SearchField value={search} onChange={setSearch} placeholder="Search stadiums" />
      {q.isLoading && <Spinner />}
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
        {rows.map((v) => <LibraryRow key={v.id} title={v.name} image={v.image_url} fallback={<Landmark className="h-5 w-5" />}
          subtitle={[v.city, v.country, v.capacity ? `${v.capacity.toLocaleString()} seats` : null].filter(Boolean).join(" · ")}
          onEdit={() => setForm(v)} onDelete={() => void remove(v)} />)}
      </div>
      {!q.isLoading && rows.length === 0 && <Empty icon={Landmark} title={search ? "No stadium matches" : "No stadiums yet"} hint="Tap Add stadium at the top." />}

      {form && (
        <Modal open fullPage title={form.id ? `Edit · ${form.name || "Stadium"}` : "New stadium"} onClose={() => setForm(null)} onSave={() => void save()}>
          <div className="mx-auto max-w-2xl space-y-4 pb-10">
            {isOwner && !form.id && (
              <details className="rounded-2xl border border-primary/25 bg-primary/5 p-3.5">
                <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold"><Sparkles className="h-4 w-4 text-primary" /> Fill it in from text or photos</summary>
                <textarea className={`${inputCls} mt-3`} rows={3} placeholder="Paste the stadium name, city, country, capacity…" value={aiText} onChange={(e) => setAiText(e.target.value)} />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-3 text-xs font-semibold">
                    <ImagePlus className="h-4 w-4" /> {aiImages.length ? `${aiImages.length} photo(s)` : "Add photos"}
                    <input type="file" accept="image/*" multiple className="sr-only" onChange={async (e) => { if (e.target.files?.length) setAiImages(await readAiImages(e.target.files)); e.target.value = ""; }} />
                  </label>
                  <button className={actionPrimary} disabled={aiBusy || (!aiText.trim() && aiImages.length === 0)} onClick={() => void generate()}>{aiBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Fill the boxes</button>
                </div>
              </details>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Stadium name"><input autoFocus={!form.id} className={inputCls} value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <ArabicNameField englishName={form.name} />
              <Field label="City"><input className={inputCls} value={form.city ?? ""} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
              <Field label="Country"><CountrySelect value={form.country} onChange={(name, country) => setForm({ ...form, country: name, country_code: country?.code ?? null })} /></Field>
              <Field label="Capacity"><input type="number" className={inputCls} value={form.capacity ?? ""} onChange={(e) => setForm({ ...form, capacity: e.target.value ? Number(e.target.value) : null })} /></Field>
              <Field label="Photo"><ImageInput value={form.image_url ?? null} onChange={(image_url) => setForm({ ...form, image_url })} onFile={async (file) => { const image_url = await uploadMedia("competition-logos", file); if (image_url) setForm((current) => ({ ...current, image_url })); }} /></Field>
              <Field label="Description"><textarea className={inputCls} value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
              <Field label="Map link (Google or Apple Maps)"><input className={inputCls} placeholder="https://maps.app.goo.gl/…" value={form.map_url ?? ""} onChange={(e) => setForm({ ...form, map_url: e.target.value || null })} /></Field>
            </div>
            <button className={`${actionPrimary} h-12 w-full text-sm`} disabled={saving} onClick={() => void save()}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} {form.id ? "Save stadium" : "Add stadium"}</button>
          </div>
        </Modal>
      )}
      {confirmDialog}
    </div>
  );
}

export function ChannelsPanel() {
  const qc = useQueryClient();
  const [form, setForm] = useState<Partial<Channel> | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const q = useQuery({ queryKey: ["admin", "channels"], queryFn: async () => (await supabase.from("broadcast_channels").select("*").order("name")).data as Channel[] ?? [] });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "channels"] });
  const save = async () => {
    if (!form || saving) return;
    if (!form.name?.trim()) { toast.error("Add the channel name first"); return; }
    setSaving(true);
    const { error } = form.id ? await supabase.from("broadcast_channels").update(form).eq("id", form.id) : await supabase.from("broadcast_channels").insert(form as never);
    setSaving(false);
    if (error) { toast.error("Could not save the channel. Please try again."); return; }
    toast.success(form.id ? "Channel saved" : "Channel added");
    setForm(null);
    void refresh();
  };
  const remove = async (channel: Channel) => {
    if (!(await ask({ title: `Delete ${channel.name}?`, body: "It is removed from every match it was attached to.", action: "Delete", danger: true }))) return;
    await supabase.from("broadcast_channels").delete().eq("id", channel.id);
    void refresh();
  };
  const rows = filterByText(q.data, search, (c) => [c.name, c.country_code]);
  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={Radio} title="Channels" subtitle="TV and streaming channels you attach to matches."
        action={<button className={actionPrimary} onClick={() => setForm({})}><Plus className="h-4 w-4" /> Add channel</button>} />
      <SearchField value={search} onChange={setSearch} placeholder="Search channels" />
      {q.isLoading && <Spinner />}
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
        {rows.map((c) => <LibraryRow key={c.id} title={c.name} subtitle={c.country_code ?? "Global"} image={c.logo_url} fallback={<Radio className="h-5 w-5" />} onEdit={() => setForm(c)} onDelete={() => void remove(c)} />)}
      </div>
      {!q.isLoading && rows.length === 0 && <Empty icon={Radio} title={search ? "No channel matches" : "No channels yet"} hint="Tap Add channel at the top." />}
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? form.name || "Edit channel" : "New channel"}>
          <div className="grid gap-3">
            <Field label="Channel name"><input autoFocus={!form.id} className={inputCls} value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Country"><CountrySelect value={form.country_code} onChange={(_, country) => setForm({ ...form, country_code: country?.code ?? null })} /></Field>
            <Field label="Logo"><ImageInput value={form.logo_url ?? null} onChange={(logo_url) => setForm({ ...form, logo_url })} onFile={async (file) => { const logo_url = await uploadMedia("competition-logos", file); if (logo_url) setForm((current) => ({ ...current, logo_url })); }} /></Field>
            <button className={`${actionPrimary} h-12 w-full text-sm`} disabled={saving} onClick={() => void save()}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} {form.id ? "Save channel" : "Add channel"}</button>
          </div>
        </Modal>
      )}
      {confirmDialog}
    </div>
  );
}

/** Shared admin search input — every long library list gets one. */
export function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <SearchField value={value} onChange={onChange} placeholder={placeholder} />;
}

/** Filter any admin list by a free-text term across the given fields. */
export function filterByText<T>(rows: T[] | undefined, term: string, fields: (row: T) => (string | null | undefined)[]): T[] {
  const q = term.trim().toLowerCase();
  if (!q) return rows ?? [];
  return (rows ?? []).filter((row) => fields(row).some((f) => (f ?? "").toLowerCase().includes(q)));
}
