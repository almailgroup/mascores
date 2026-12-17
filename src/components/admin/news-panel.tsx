import { useState } from "react";
import { createPortal } from "react-dom";
import { SearchBar, filterByText } from "./content-panels";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase, slugify, type NewsPost } from "@/lib/db";
import { Field, Modal, ImageInput, inputCls, btnPrimary, btnGhost, btnDanger } from "./ui";
import { uploadMedia } from "./upload";
import { createArticleDraftWithAlmail } from "@/lib/almail-ai.functions";
import { readAiImages, type AiImageInput } from "@/lib/image-files";
import { NewsLinkPicker, type NewsLinks } from "./news-link-picker";
import { NewsSubmissionsPanel } from "./news-submissions-panel";
import { detectCoverFocus } from "@/lib/cover-focus.functions";
import { useAuth } from "@/hooks/use-auth";
import { isOwnerEmail } from "@/lib/owner.functions";
import { sendPush, newsPush } from "@/lib/push-send";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Sparkles, ImagePlus, Loader2, Newspaper, FileCheck, UserCheck, ChevronDown } from "lucide-react";
import { PanelHead, Pill, Segmented, actionBtn, actionPrimary, card, useConfirm } from "./kit";

type Form = Partial<NewsPost>;

export function NewsPanel() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<Form>({});
  const { user } = useAuth();
  const isOwner = isOwnerEmail(user?.email);
  const [notify, setNotify] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const [notifyClub, setNotifyClub] = useState(false);
  const [saving, setSaving] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [edition, setEdition] = useState<"en" | "ar">("en");
  const bigInput = "w-full rounded-2xl border border-border bg-background px-4 py-3.5 text-base outline-none transition focus:border-primary";
  const toggleRow = (on: boolean, onChange: (on: boolean) => void, label: string, hint: string) => (
    <button key={label} type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-3 px-4 py-3.5 text-start">
      <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-primary" : "bg-muted-foreground/30"}`}><span className={`absolute top-0.5 h-6 w-6 rounded-full bg-background shadow transition-all ${on ? "start-[1.375rem]" : "start-0.5"}`} /></span>
    </button>
  );
  const pushNews = async (post: Parameters<typeof newsPush>[0], clubOnly: boolean) => {
    try { await sendPush(newsPush(post, clubOnly)); toast.success("Notification sent"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not send the notification"); }
  };
  const detectFocus = useServerFn(detectCoverFocus);
  // AI finds the players' faces so the cropped thumbnail keeps them in view.
  const focusCover = async (url: string) => {
    try {
      const { focus } = await detectFocus({ data: { url } });
      if (focus) setForm((f) => (f.cover_url === url ? ({ ...f, cover_focus: focus } as typeof f) : f));
    } catch { /* keep default crop */ }
  };
  const [aiOpen, setAiOpen] = useState(false);
  const [aiNotes, setAiNotes] = useState("");
  const [aiImages, setAiImages] = useState<AiImageInput[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const createAiDraft = useServerFn(createArticleDraftWithAlmail);

  const [section, setSection] = useState<"posts" | "articles" | "reporters">("posts");
  const waiting = useQuery({
    enabled: isOwner,
    queryKey: ["admin", "news-waiting"],
    queryFn: async () => {
      const head = { count: "exact" as const, head: true };
      const [articles, applicants] = await Promise.all([
        supabase.from("news_submissions").select("id", head).eq("status", "pending"),
        supabase.from("news_reporters").select("id", head).eq("status", "pending"),
      ]);
      return { articles: articles.count ?? 0, reporters: applicants.count ?? 0 };
    },
  });
  const sectionTabs = (
    <div className="mx-auto max-w-3xl">
      <Segmented value={section} onChange={setSection} options={[
        { key: "posts", label: "Posts", icon: Newspaper },
        { key: "articles", label: "Articles", icon: FileCheck, count: waiting.data?.articles },
        { key: "reporters", label: "Reporters", icon: UserCheck, count: waiting.data?.reporters },
      ]} />
    </div>
  );

  const q = useQuery({
    queryKey: ["admin", "news"],
    queryFn: async () => {
      const { data } = await supabase.from("news_posts").select("*").order("created_at", { ascending: false });
      return (data ?? []) as NewsPost[];
    },
  });

  const save = async () => {
    if (!form.title || saving) return;
    setSaving(true);
    const payload = {
      ...form,
      slug: form.slug || slugify(form.title),
      body_markdown: form.body_markdown ?? "",
      title_ar: form.title_ar ?? null,
      excerpt_ar: form.excerpt_ar ?? null,
      body_markdown_ar: form.body_markdown_ar ?? null,
      team_id: form.team_id ?? null,
      competition_id: form.competition_id ?? null,
      player_id: form.player_id ?? null,
    };
    const { error } = form.id ? await supabase.from("news_posts").update(payload).eq("id", form.id) : await supabase.from("news_posts").insert(payload as never);
    setSaving(false);
    if (error) { toast.error("Could not save the post. Try again."); return; }
    toast.success(payload.published_at ? "Post published" : "Draft saved");
    if (isOwner && notify && payload.published_at) void pushNews({ ...payload, title: payload.title! }, notifyClub);
    setOpen(false); setForm({}); setNotify(false); setNotifyClub(false);
    qc.invalidateQueries({ queryKey: ["admin", "news"] });
  };

  const remove = async (id: string) => {
    if (!(await ask({ title: "Delete this post?", body: "It moves to the Recycle bin.", action: "Delete", danger: true }))) return;
    await supabase.from("news_posts").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["admin", "news"] });
  };

  const togglePublish = async (p: NewsPost) => {
    const publishing = !p.published_at;
    await supabase.from("news_posts").update({ published_at: p.published_at ? null : new Date().toISOString() }).eq("id", p.id);
    if (publishing && isOwner && (await ask({ title: "Send a phone notification too?", body: "The post is published either way.", action: "Send" }))) {
      const clubOnly = !!p.team_id && (await ask({ title: "Only to the club's followers?", body: "Cancel sends it to everyone.", action: "Club only" }));
      void pushNews(p, clubOnly);
    }
    qc.invalidateQueries({ queryKey: ["admin", "news"] });
  };

  const generateArticle = async () => {
    if (!aiNotes.trim() && aiImages.length === 0) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const draft = await createAiDraft({ data: { notes: aiNotes, images: aiImages } });
      setForm({ ...draft, slug: slugify(draft.title) });
      setAiOpen(false);
      setOpen(true);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "Almail AI could not draft this article.");
    } finally {
      setAiBusy(false);
    }
  };

  if (isOwner && section !== "posts") {
    return (
      <div>
        {sectionTabs}
        <NewsSubmissionsPanel view={section} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      {isOwner && sectionTabs}
      <PanelHead icon={Newspaper} title="News posts" subtitle="Everything published in the app, and your drafts."
        action={<>
          <button className={actionPrimary} onClick={() => { setForm({}); setNotify(false); setNotifyClub(false); setOpen(true); }}><Plus className="h-4 w-4" /> New post</button>
          {isOwner && <button className={actionBtn} onClick={() => { setAiError(null); setAiOpen(true); }}><Sparkles className="h-4 w-4" /> Write with AI</button>}
        </>} />

      <Modal open={isOwner && aiOpen} onClose={() => setAiOpen(false)} title="Almail AI news writer" wide>
        <p className="mb-3 text-sm text-muted-foreground">Attach a photo, paste your reporting notes, or use both. The result opens as an editable draft and is never published automatically.</p>
        <textarea className={inputCls} rows={7} maxLength={10000} placeholder="Add the facts, score, names, quotes, or context Almail AI should use…" value={aiNotes} onChange={(event) => setAiNotes(event.target.value)} />
        <label className={`${btnGhost} mt-3 cursor-pointer`}>
          <ImagePlus className="h-3.5 w-3.5" /> Add images
          <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={async (event) => {
            if (event.target.files) setAiImages(await readAiImages(event.target.files));
          }} />
        </label>
        {aiImages.length > 0 && <div className="mt-2 text-xs text-muted-foreground">{aiImages.length} image{aiImages.length === 1 ? "" : "s"} attached</div>}
        {aiError && <div className="mt-2 text-sm text-destructive">{aiError}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <button className={btnGhost} onClick={() => setAiOpen(false)}>Cancel</button>
          <button className={btnPrimary} disabled={aiBusy || (!aiNotes.trim() && aiImages.length === 0)} onClick={generateArticle}>
            {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Generate editable draft
          </button>
        </div>
      </Modal>
      <div className="grid gap-2">
        <SearchBar value={search} onChange={setSearch} placeholder="Search posts" />
        {filterByText(q.data, search, (n) => [n.title, n.title_ar, n.author_display, n.slug]).map((n) => (
          <div key={n.id} className={`${card} !p-2.5`}>
            <button type="button" onClick={() => { setForm(n); setOpen(true); }} className="flex w-full min-w-0 items-center gap-3 text-start">
              {n.cover_url ? <img src={n.cover_url} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-xl object-cover" /> : <span className="grid h-14 w-20 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><Newspaper className="h-5 w-5" /></span>}
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-bold">{n.title}</span>
                <span className="mt-1 flex items-center gap-1.5 text-[0.68rem] text-muted-foreground">
                  <Pill tone={n.published_at ? "success" : "warning"}>{n.published_at ? "Published" : "Draft"}</Pill>
                  {n.published_at && <span className="truncate">{new Date(n.published_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>}
                </span>
              </span>
            </button>
            <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
              <button className={n.published_at ? actionBtn : actionPrimary} onClick={() => togglePublish(n)}>{n.published_at ? "Unpublish" : "Publish now"}</button>
              <button className={actionBtn} aria-label={`Edit ${n.title}`} onClick={() => { setForm(n); setOpen(true); }}><Pencil className="h-4 w-4" /></button>
              <button className="grid h-10 w-10 place-items-center rounded-xl text-destructive hover:bg-destructive/10" aria-label={`Delete ${n.title}`} onClick={() => remove(n.id)}><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
        {q.data && q.data.length === 0 && <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No posts yet.</div>}
      </div>

      <Modal open={open} fullPage onClose={() => setOpen(false)} title={form.id ? "Edit post" : "New post"}>
        <div className="mx-auto max-w-xl space-y-5 pb-28">
          <label className="relative block cursor-pointer overflow-hidden rounded-3xl border-2 border-dashed border-border bg-muted/40 transition active:scale-[0.99]">
            <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
              setCoverBusy(true);
              try { const url = await uploadMedia("news-covers", f); if (url) { setForm((cur) => ({ ...cur, cover_url: url, cover_focus: null } as typeof cur)); void focusCover(url); } }
              finally { setCoverBusy(false); }
            }} />
            {form.cover_url ? (
              <>
                <img src={form.cover_url} alt="" className="aspect-[16/9] w-full object-cover" style={{ objectPosition: (form as { cover_focus?: string | null }).cover_focus ?? "50% 25%" }} />
                <span className="absolute bottom-3 start-3 inline-flex items-center gap-1.5 rounded-full bg-background/90 px-3 py-1.5 text-xs font-bold shadow"><ImagePlus className="h-3.5 w-3.5" /> {coverBusy ? "Uploading…" : "Change photo"}</span>
              </>
            ) : (
              <span className="grid aspect-[16/9] place-items-center text-center">
                <span>
                  <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary">{coverBusy ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImagePlus className="h-6 w-6" />}</span>
                  <span className="mt-2 block text-sm font-bold">{coverBusy ? "Uploading…" : "Add a cover photo"}</span>
                </span>
              </span>
            )}
          </label>

          <Segmented className="!mb-0" value={edition} onChange={setEdition} options={[{ key: "en", label: `English${form.title ? " ✓" : ""}` }, { key: "ar", label: `العربية${form.title_ar ? " ✓" : ""}` }]} />
          {edition === "en" ? (
            <div className="space-y-3">
              <input aria-label="Title" className={`${bigInput} font-bold`} placeholder="Headline" value={form.title ?? ""} onChange={(e) => setForm({ ...form, title: e.target.value, slug: form.slug || slugify(e.target.value) })} />
              <textarea aria-label="Story" rows={10} className={bigInput} placeholder="Write the story…" value={form.body_markdown ?? ""} onChange={(e) => setForm({ ...form, body_markdown: e.target.value })} />
              <input aria-label="Short summary" className={bigInput} placeholder="One-line summary for the news card (optional)" value={form.excerpt ?? ""} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} />
            </div>
          ) : (
            <div className="space-y-3" dir="rtl">
              <input aria-label="Arabic title" className={`${bigInput} font-bold`} placeholder="العنوان" value={form.title_ar ?? ""} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} />
              <textarea aria-label="Arabic story" rows={10} className={bigInput} placeholder="اكتب الخبر…" value={form.body_markdown_ar ?? ""} onChange={(e) => setForm({ ...form, body_markdown_ar: e.target.value })} />
              <input aria-label="Arabic summary" className={bigInput} placeholder="ملخص قصير (اختياري)" value={form.excerpt_ar ?? ""} onChange={(e) => setForm({ ...form, excerpt_ar: e.target.value })} />
            </div>
          )}
          {edition === "ar" && !form.title && <p className="px-1 text-xs text-warning">Add the English headline too — it is needed to save the post.</p>}

          <details className="group rounded-2xl border border-border bg-background" open={!!(form.team_id || form.competition_id || form.player_id)}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3.5 text-sm font-bold [&::-webkit-details-marker]:hidden">
              <span>Tag a club, competition or player <span className="font-normal text-muted-foreground">· optional</span></span>
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition group-open:rotate-180" />
            </summary>
            <div className="border-t border-border p-4">
              <NewsLinkPicker teamId={form.team_id ?? null} competitionId={form.competition_id ?? null} playerId={form.player_id ?? null} onChange={(links: NewsLinks) => setForm({ ...form, ...links })} />
            </div>
          </details>
          <details className="group rounded-2xl border border-border bg-background">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3.5 text-sm font-bold [&::-webkit-details-marker]:hidden">
              <span>More options <span className="font-normal text-muted-foreground">· author, link, photo address</span></span>
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition group-open:rotate-180" />
            </summary>
            <div className="grid gap-3 border-t border-border p-4">
              <Field label="Author"><input className={inputCls} value={form.author_display ?? ""} onChange={(e) => setForm({ ...form, author_display: e.target.value })} /></Field>
              <Field label="Link name (made from the headline)"><input className={inputCls} value={form.slug ?? ""} onChange={(e) => setForm({ ...form, slug: e.target.value })} /></Field>
              <Field label="Cover photo address">
                <ImageInput value={form.cover_url ?? null} onChange={(v) => { setForm({ ...form, cover_url: v, cover_focus: null } as typeof form); if (v) void focusCover(v); }} onFile={async (f) => { const url = await uploadMedia("news-covers", f); if (url) { setForm({ ...form, cover_url: url, cover_focus: null } as typeof form); void focusCover(url); } }} />
              </Field>
            </div>
          </details>

          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-background">
            {toggleRow(!!form.published_at, (on) => setForm({ ...form, published_at: on ? new Date().toISOString() : null }), "Publish it", form.published_at ? "Everyone can read it once saved" : "Off — it stays a draft only you see")}
            {isOwner && !!form.published_at && toggleRow(notify, setNotify, "Send a phone notification", "Tells people about this post")}
            {isOwner && !!form.published_at && notify && !!form.team_id && toggleRow(notifyClub, setNotifyClub, "Only the club's followers", "Off sends it to everyone")}
          </div>
        </div>
        {createPortal(
          <div className="fixed inset-x-0 bottom-0 z-[72] border-t border-border bg-card/95 px-4 pt-3 backdrop-blur-md" style={{ paddingBottom: "calc(0.75rem + var(--sa-bottom))" }}>
            <button type="button" disabled={!form.title || saving || coverBusy} onClick={() => void save()}
              className="mx-auto flex h-13 w-full max-w-xl items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-lg transition active:scale-[0.98] disabled:opacity-50">
              {saving ? <><Loader2 className="h-5 w-5 animate-spin" /> Saving…</> : form.published_at ? "Save and publish" : "Save as draft"}
            </button>
          </div>, document.body)}
      </Modal>

      {confirmDialog}
    </div>
  );
}