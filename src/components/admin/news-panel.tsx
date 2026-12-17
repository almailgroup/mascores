import { useState } from "react";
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
import { Plus, Pencil, Trash2, Sparkles, ImagePlus, Loader2, Newspaper, FileCheck, UserCheck } from "lucide-react";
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
    if (!form.title) return;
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
    if (form.id) await supabase.from("news_posts").update(payload).eq("id", form.id);
    else await supabase.from("news_posts").insert(payload as never);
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

      <Modal open={open} onClose={() => setOpen(false)} title={form.id ? "Edit post" : "New post"} wide>
        <div className="grid gap-3">
          <Field label="Title"><input className={inputCls} value={form.title ?? ""} onChange={(e) => setForm({ ...form, title: e.target.value, slug: form.slug || slugify(e.target.value) })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Slug"><input className={inputCls} value={form.slug ?? ""} onChange={(e) => setForm({ ...form, slug: e.target.value })} /></Field>
            <Field label="Author"><input className={inputCls} value={form.author_display ?? ""} onChange={(e) => setForm({ ...form, author_display: e.target.value })} /></Field>
          </div>
          <Field label="Cover">
            <ImageInput value={form.cover_url ?? null} onChange={(v) => { setForm({ ...form, cover_url: v, cover_focus: null } as typeof form); if (v) void focusCover(v); }} onFile={async (f) => { const url = await uploadMedia("news-covers", f); if (url) { setForm({ ...form, cover_url: url, cover_focus: null } as typeof form); void focusCover(url); } }} />
            {form.cover_url && <img src={form.cover_url} alt="" className="mt-2 h-32 w-full rounded object-cover" style={{ objectPosition: (form as { cover_focus?: string | null }).cover_focus ?? "50% 25%" }} />}
          </Field>
          <NewsLinkPicker
            teamId={form.team_id ?? null}
            competitionId={form.competition_id ?? null}
            playerId={form.player_id ?? null}
            onChange={(links: NewsLinks) => setForm({ ...form, ...links })}
          />
          <Field label="Excerpt"><textarea rows={2} className={inputCls} value={form.excerpt ?? ""} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} /></Field>
          <Field label="Body (Markdown)"><textarea rows={8} className={inputCls} value={form.body_markdown ?? ""} onChange={(e) => setForm({ ...form, body_markdown: e.target.value })} /></Field>
           <div className="border-t border-border pt-3 text-sm font-bold">Arabic edition</div>
           <Field label="Arabic title"><input dir="rtl" className={inputCls} value={form.title_ar ?? ""} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} /></Field>
           <Field label="Arabic excerpt"><textarea dir="rtl" rows={2} className={inputCls} value={form.excerpt_ar ?? ""} onChange={(e) => setForm({ ...form, excerpt_ar: e.target.value })} /></Field>
           <Field label="Arabic body (Markdown)"><textarea dir="rtl" rows={8} className={inputCls} value={form.body_markdown_ar ?? ""} onChange={(e) => setForm({ ...form, body_markdown_ar: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.published_at} onChange={(e) => setForm({ ...form, published_at: e.target.checked ? new Date().toISOString() : null })} /> Publish now</label>
          {isOwner && !!form.published_at && (
            <div className="grid gap-2 rounded-xl border border-border bg-background p-3 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Also send as a phone notification</label>
              {notify && form.team_id && <label className="flex items-center gap-2 pl-6 text-muted-foreground"><input type="checkbox" checked={notifyClub} onChange={(e) => setNotifyClub(e.target.checked)} /> Only to followers of the linked club</label>}
            </div>
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button className={btnGhost} onClick={() => setOpen(false)}>Cancel</button>
          <button className={btnPrimary} onClick={save}>Save</button>
        </div>
      </Modal>

      {confirmDialog}
    </div>
  );
}