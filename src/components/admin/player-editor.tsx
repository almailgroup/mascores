import { autoShortName } from "@/lib/short-name";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAdminAbility } from "@/lib/admin-ability";
import { requestReview } from "@/lib/review";
import { supabase, POSITIONS, type Player, type Team } from "@/lib/db";
import { Field, ImageInput, inputCls, btnPrimary, btnGhost, btnDanger } from "./ui";
import { uploadMedia } from "./upload";
import { CountrySelect } from "@/components/country-select";
import { DateWheel } from "@/components/date-wheel";
import { TransfersEditor } from "./transfers-editor";
import { SocialLinksField } from "./social-links-field";
import { createPlayerDraftWithAlmail } from "@/lib/almail-ai.functions";
import { readAiImages, type AiImageInput } from "@/lib/image-files";
import { releasePlayerToFreeAgent, transferPlayerToClub, deletePlayerForever } from "@/lib/player-moves";
import { ConfirmDelete } from "@/components/confirm-delete";
import { MediaUrls } from "./media-urls";
import { TeamSelect } from "@/components/team-select";
import { ArrowLeft, ImagePlus, Loader2, Plus, Save, Sparkles, Trash2, UserMinus, X } from "lucide-react";

/** Full-page player editor: details, Almail AI assist, transfer history and squad moves. */
export function PlayerEditor({ player, teamId, teamName, onClose }: { player: Partial<Player>; teamId?: string | null; teamName?: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<Partial<Player>>(player);
  const [busy, setBusy] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiNotes, setAiNotes] = useState("");
  const [aiImages, setAiImages] = useState<AiImageInput[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const createAiDraft = useServerFn(createPlayerDraftWithAlmail);
  const { needsApproval, isOwner } = useAdminAbility();
  const [sentForReview, setSentForReview] = useState(false);

  const teams = useQuery({ queryKey: ["admin", "team-names"], queryFn: async () => ((await supabase.from("teams").select("id,name,logo_url,country").order("name")).data ?? []) as Pick<Team, "id" | "name" | "logo_url" | "country">[] });
  const currentTeam = useQuery({
    enabled: !!form.team_id,
    queryKey: ["admin", "player-team", form.team_id],
    queryFn: async () => ((await supabase.from("teams").select("id,name").eq("id", form.team_id!).maybeSingle()).data) as Pick<Team, "id" | "name"> | null,
  });
  const clubName = teamName ?? currentTeam.data?.name ?? null;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin", "players"] });
    qc.invalidateQueries({ queryKey: ["admin", "all-players"] });
  };

  const save = async () => {
    if (!form.name?.trim()) return;
    setBusy(true);
    const payload: Partial<Player> = { ...form, team_id: form.team_id ?? teamId ?? null };
    // A photo still uploading in the background saves itself; never store its local preview.
    if (payload.photo_url?.startsWith("blob:")) delete payload.photo_url;
    // A limited admin may fix existing players, but a brand new one is looked at first.
    if (!form.id && needsApproval) {
      await requestReview({ entity: "player", action: "create", label: `Add player ${form.name}`, payload: payload as Record<string, unknown> });
      setBusy(false); setSentForReview(true);
      return;
    }
    setSaveError(null);
    if (form.id) {
      const { error } = await supabase.from("players").update(payload).eq("id", form.id);
      if (error) { setBusy(false); setSaveError(error.message); return; }
    } else {
      const { data, error } = await supabase.from("players").insert(payload as never).select("*").maybeSingle();
      if (error) { setBusy(false); setSaveError(error.message); return; }
      if (data) setForm(data as Player);
    }
    setBusy(false); setSaved(true);
    invalidate();
  };

  const generateDraft = async () => {
    if (!aiNotes.trim() && aiImages.length === 0) return;
    setAiBusy(true); setAiError(null);
    try {
      const draft = await createAiDraft({ data: { notes: aiNotes, images: aiImages } });
      setForm({ ...form, ...Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== null && v !== "")) });
      setAiOpen(false);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "Almail AI could not read this player.");
    } finally { setAiBusy(false); }
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  if (typeof document === "undefined") return null;
  // Portalled so page transforms can never push the editor off-screen; opens at the top instantly.
  return createPortal(
    <div data-no-gesture className="fixed inset-0 z-[120] overflow-x-hidden overflow-y-auto overscroll-contain bg-background">
      <div className="sticky top-0 z-10 border-b border-border bg-background/95 px-4 pb-3 pt-[calc(0.75rem+var(--sa-top))] backdrop-blur lg:px-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
          <button className={btnGhost} onClick={onClose}><ArrowLeft className="h-3.5 w-3.5" /> Back</button>
          <button className={btnPrimary} disabled={busy || photoUploading || !form.name?.trim()} onClick={save}>
            {busy || photoUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {photoUploading ? "Uploading photo…" : form.id ? "Save" : needsApproval ? "Send for review" : "Create"}
          </button>
          <div className="order-first w-full min-w-0 truncate text-sm font-bold sm:order-none sm:w-auto sm:flex-1">{form.name || "New player"}{clubName ? ` · ${clubName}` : " · Free agent"}</div>
        </div>
      </div>
      <div className="mx-auto min-w-0 max-w-6xl space-y-5 px-4 py-5 lg:px-8 [&_*]:max-w-full">
        {isOwner && <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold"><Sparkles className="h-4 w-4 text-primary" /> Almail AI player assistant</div>
            <button className={btnGhost} onClick={() => { setAiError(null); setAiOpen(!aiOpen); }}>{aiOpen ? <X className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />} {aiOpen ? "Close" : "Edit with AI"}</button>
          </div>
          {aiOpen && (
            <div className="mt-3">
              <textarea className={inputCls} rows={4} maxLength={10000} placeholder="Paste player information or describe the attached photos…" value={aiNotes} onChange={(e) => setAiNotes(e.target.value)} />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className={`${btnGhost} cursor-pointer`}>
                  <ImagePlus className="h-3.5 w-3.5" /> Add photos
                  <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={async (e) => { if (e.target.files?.length) setAiImages(await readAiImages(e.target.files)); e.target.value = ""; }} />
                </label>
                {aiImages.length > 0 && <span className="text-xs text-muted-foreground">{aiImages.length} attached</span>}
                <button className={btnPrimary} disabled={aiBusy || (!aiNotes.trim() && aiImages.length === 0)} onClick={generateDraft}>
                  {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Fill the fields
                </button>
              </div>
              {aiError && <div className="mt-2 text-xs text-destructive">{aiError}</div>}
            </div>
          )}
        </div>
}

        <div className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          <Field label="Name *"><input className={inputCls} value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Short name (used in lineups)"><input className={inputCls} placeholder={autoShortName(form.name) || "e.g. A. Aziz"} value={form.short_name ?? ""} onChange={(e) => setForm({ ...form, short_name: e.target.value || null })} /></Field>
          <Field label="Arabic name"><input dir="rtl" className={inputCls} placeholder="الاسم بالعربية" value={form.name_ar ?? ""} onChange={(e) => setForm({ ...form, name_ar: e.target.value || null })} /></Field>
          <Field label="Arabic short name (lineups)"><input dir="rtl" className={inputCls} placeholder="ع. عزيز" value={form.short_name_ar ?? ""} onChange={(e) => setForm({ ...form, short_name_ar: e.target.value || null })} /></Field>

          <Field label="Position">
            <select className={inputCls} value={form.position ?? "Unknown"} onChange={(e) => setForm({ ...form, position: e.target.value })}>
              {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </Field>
          <Field label="Club">
            <TeamSelect teams={teams.data ?? []} value={form.team_id} onChange={(id) => setForm({ ...form, team_id: id })} />
          </Field>
          <Field label="Shirt #"><input type="number" className={inputCls} value={form.shirt_number ?? ""} onChange={(e) => setForm({ ...form, shirt_number: e.target.value ? Number(e.target.value) : null })} /></Field>
          <Field label="Height (cm)"><input type="number" className={inputCls} value={form.height_cm ?? ""} onChange={(e) => setForm({ ...form, height_cm: e.target.value ? Number(e.target.value) : null })} /></Field>
          <Field label="Market value (€)"><input className={inputCls} placeholder="€12m" value={form.market_value ?? ""} onChange={(e) => setForm({ ...form, market_value: e.target.value })} /></Field>
          <Field label="Date of birth"><DateWheel value={form.dob} onChange={(v) => setForm({ ...form, dob: v })} /></Field>
          <Field label="Nationality">
            <CountrySelect value={form.nationality} onChange={(name, c) => setForm({ ...form, nationality: name, nationality_code: c?.code ?? null })} />
          </Field>
          <div className="sm:col-span-2 lg:col-span-3"><Field label="Photo">
            <ImageInput value={form.photo_url ?? null} onChange={(v) => setForm((cur) => ({ ...cur, photo_url: v }))} onFile={async (f) => { setPhotoUploading(true); try { const url = await uploadMedia("player-photos", f); if (url) setForm((cur) => ({ ...cur, photo_url: url })); } finally { setPhotoUploading(false); } }} />
          </Field></div>
          <div className="sm:col-span-2 lg:col-span-3"><Field label="Media gallery">
            <MediaUrls urls={form.media_urls ?? []} onChange={(v) => setForm({ ...form, media_urls: v })} bucket="player-photos" />
          </Field></div>
          <div className="sm:col-span-2 lg:col-span-3"><Field label="Social media">
            <SocialLinksField value={form.social_links} onChange={(v) => setForm({ ...form, social_links: v })} />
          </Field></div>
        </div>

        {form.id ? (
          <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start [&>*]:min-w-0">
            <div className="rounded-2xl border border-border bg-card p-4">
              <TransfersEditor personType="player" personId={form.id} personName={form.name ?? ""} />
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="mb-2 text-sm font-bold">Squad moves</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0 [&>button]:justify-center">
                <TeamSelect teams={(teams.data ?? []).filter((t) => t.id !== form.team_id)} value={moveTo} onChange={(id) => setMoveTo(id ?? "")} placeholder="Transfer to another club…" allowFreeAgent={false} />
                <button className={btnPrimary} disabled={!moveTo} onClick={async () => {
                  const target = (teams.data ?? []).find((t) => t.id === moveTo);
                  if (!target) return;
                  await transferPlayerToClub({ id: form.id! }, clubName, target.id, target.name);
                  setForm({ ...form, team_id: target.id }); setMoveTo(""); invalidate();
                }}><Plus className="h-3.5 w-3.5" /> Complete transfer</button>
                {form.team_id && <button className={btnGhost} onClick={async () => {
                  await releasePlayerToFreeAgent({ id: form.id! }, clubName);
                  setForm({ ...form, team_id: null }); invalidate();
                }}><UserMinus className="h-3.5 w-3.5" /> Release to free agents</button>}
                <button className={btnDanger} onClick={() => setConfirmDelete(true)}><Trash2 className="h-3.5 w-3.5" /> Delete from database</button>
                <ConfirmDelete
                  open={confirmDelete}
                  title={`Delete ${form.name || "this player"}`}
                  description="This permanently removes the player from the database, including squad entries and history. This cannot be undone."
                  confirmWord="DELETE"
                  actionLabel="Delete player"
                  onCancel={() => setConfirmDelete(false)}
                  onConfirm={async () => { await deletePlayerForever(form.id!); setConfirmDelete(false); invalidate(); onClose(); }}
                />
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Create the player to add transfer history and squad moves.</p>
        )}
        {saved && <div className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-primary">Saved.</div>}
        {saveError && <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">Could not save: {saveError}</div>}
        {sentForReview && <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-700 dark:text-amber-300">Sent to the site owner. This player appears once he approves it.</div>}
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <button className={btnPrimary} disabled={busy || photoUploading || !form.name?.trim()} onClick={save}>
            {busy || photoUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {photoUploading ? "Uploading photo…" : form.id ? "Save" : needsApproval ? "Send for review" : "Create"}
          </button>
          <button className={btnGhost} onClick={onClose}><ArrowLeft className="h-3.5 w-3.5" /> Back</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
