import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase, slugify } from "@/lib/db";
import { Modal, inputCls, btnPrimary, btnGhost, btnDanger } from "./ui";
import { Check, X, FileText, ExternalLink, KeyRound, Trash2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { deleteReporter } from "@/lib/reporter-admin.functions";
import { setUserSuspension } from "@/lib/moderation.functions";
import { Ban } from "lucide-react";
import { BanHistory } from './ban-history';
import { viewReporterIdentity } from '@/lib/reporter.functions';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { isOwnerEmail } from '@/lib/owner.functions';
import { sendPush, newsPush } from '@/lib/push-send';
import { toast } from 'sonner';
import { Empty, Face, Pill, Segmented, Spinner, actionBtn, actionDanger, actionPrimary, card, useConfirm, when } from './kit';

type Submission = {
  id: string;
  title: string;
  excerpt: string | null;
  body_markdown: string;
  cover_url: string | null;
  proof_note: string | null;
  proof_url: string | null;
  status: string;
  review_note: string | null;
  created_at: string;
  author_id: string;
  team_id: string | null;
  competition_id: string | null;
  player_id: string | null;
};

/** Main-admin review queue for articles submitted by subscribed reporters. */
export function NewsSubmissionsPanel({ view }: { view: "articles" | "reporters" }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState<Submission | null>(null);
  const [note, setNote] = useState("");
  const [reporterError, setReporterError] = useState<string | null>(null);
  const removeReporter = useServerFn(deleteReporter);
  const suspend = useServerFn(setUserSuspension);
  const viewIdentity = useServerFn(viewReporterIdentity);
  const [identityUrl, setIdentityUrl] = useState<string | null>(null);
  const [banTarget, setBanTarget] = useState<{ userId: string; permanent: boolean } | null>(null);
  const [banReason, setBanReason] = useState('');
  const [banning, setBanning] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const [articleView, setArticleView] = useState<"pending" | "done">("pending");
  const banReporter = async (userId: string, permanent: boolean) => {
    const reason = banReason.trim();
    if (!reason) return;
    if (!(await ask(permanent ? { title: 'Ban this account for good?', body: 'This restriction does not expire.', action: 'Ban', danger: true } : { title: 'Give the next ban strike?', body: 'Repeated strikes can end in a permanent ban.', action: 'Ban', danger: true }))) return;
    setBanning(true);
    setReporterError(null);
    try { const result = await suspend({ data: { userId, banned: permanent, days: 1, reason } }); setReporterError(result.banned ? "Permanently banned." : `Banned until ${new Date(result.suspendedUntil!).toLocaleString()}.`); qc.invalidateQueries({ queryKey: ['ban-history', userId] }); qc.invalidateQueries({ queryKey: ['admin-users'] }); setBanTarget(null); }
    catch (e) { setReporterError(e instanceof Error ? e.message : "Could not ban."); }
    finally { setBanning(false); }
  };

  const q = useQuery({
    queryKey: ["admin", "news-submissions"],
    queryFn: async () => {
      const { data } = await supabase.from("news_submissions").select("*").order("created_at", { ascending: false });
      return (data ?? []) as Submission[];
    },
  });

  const reporters = useQuery({
    queryKey: ["admin", "news-reporters"],
    queryFn: async () => {
      const { data } = await supabase.from("news_reporters").select("*").order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const { user } = useAuth();
  const isOwner = isOwnerEmail(user?.email);
  const [notify, setNotify] = useState(false);
  const [notifyClub, setNotifyClub] = useState(false);

  const approve = async (s: Submission) => {
    if (!(await ask({ title: `Publish “${s.title}”?`, body: notify ? 'It goes live now and its notification is sent.' : 'It goes live now.', action: 'Approve & publish' }))) return;
    const author = (reporters.data ?? []).find((r) => r.user_id === s.author_id);
    const slug = slugify(s.title);
    const { error: insertError } = await supabase.from("news_posts").insert({
      author_display: author?.handle ? `@${author.handle}` : null,
      title: s.title,
      slug,
      body_markdown: s.body_markdown,
      excerpt: s.excerpt,
      cover_url: s.cover_url,
      team_id: s.team_id,
      competition_id: s.competition_id,
      player_id: s.player_id,
      published_at: new Date().toISOString(),
    } as never);
    if (!insertError && isOwner && notify) {
      try { await sendPush(newsPush({ title: s.title, excerpt: s.excerpt, slug, team_id: s.team_id }, notifyClub)); toast.success("Notification sent"); }
      catch (e) { toast.error(e instanceof Error ? e.message : "Could not send the notification"); }
    }
    setNotify(false); setNotifyClub(false);
    await supabase.from("news_submissions").update({ status: "approved", review_note: note || null }).eq("id", s.id);
    setOpen(null); setNote("");
    qc.invalidateQueries({ queryKey: ["admin", "news-submissions"] });
    qc.invalidateQueries({ queryKey: ["admin", "news"] });
  };

  const reject = async (s: Submission) => {
    if (!(await ask({ title: `Reject “${s.title}”?`, body: 'The reporter sees your note.', action: 'Reject', danger: true }))) return;
    await supabase.from("news_submissions").update({ status: "rejected", review_note: note || null }).eq("id", s.id);
    setOpen(null); setNote("");
    qc.invalidateQueries({ queryKey: ["admin", "news-submissions"] });
  };

  const setReporter = async (id: string, status: string) => {
    if (!(await ask({ title: 'Accept this reporter?', body: 'They can start sending you news articles.', action: 'Accept' }))) return;
    await supabase.from("news_reporters").update({ status }).eq("id", id);
    toast.success("Reporter accepted");
    qc.invalidateQueries({ queryKey: ["admin", "news-reporters"] });
    qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] });
  };

  /** Turning a reporter down removes the account entirely. */
  const rejectReporter = async (id: string) => {
    if (!(await ask({ title: 'Reject and delete this application?', body: 'Their reporter access is removed.', action: 'Reject & delete', danger: true }))) return;
    setReporterError(null);
    try {
      await removeReporter({ data: { id } });
      qc.invalidateQueries({ queryKey: ["admin", "news-reporters"] });
      qc.invalidateQueries({ queryKey: ["admin", "news-submissions"] });
    } catch (e) {
      setReporterError(e instanceof Error ? e.message : "Could not remove that reporter.");
    }
  };

  /** Generate an access code to send the reporter manually — they redeem it themselves. */
  const generateCode = async (id: string) => {
    if (!(await ask({ title: 'Make a new access code?', body: 'It replaces the current code.', action: 'New code' }))) return;
    const code = `MAS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    await supabase.from("news_reporters").update({ access_code: code }).eq("id", id);
    qc.invalidateQueries({ queryKey: ["admin", "news-reporters"] });
  };

  const pendingArticles = (q.data ?? []).filter((s) => s.status === "pending");
  const articles = articleView === "pending" ? pendingArticles : (q.data ?? []).filter((s) => s.status !== "pending");
  const reporterOf = (userId: string) => (reporters.data ?? []).find((r) => r.user_id === userId);
  const openIdentity = async (id: string, kind?: "selfie") => {
    setReporterError(null);
    try { const result = await viewIdentity({ data: kind ? { id, kind } : { id } }); setIdentityUrl(result.url); }
    catch (error) { setReporterError(error instanceof Error ? error.message : "Could not open photo."); }
  };

  return (
    <div className="mx-auto max-w-2xl">
      {view === "articles" && (
        <div>
          <p className="mb-3 text-xs text-muted-foreground">Articles your reporters wrote. Open one to read it, then approve and publish or reject it.</p>
          <Segmented value={articleView} onChange={setArticleView} options={[{ key: "pending", label: "Waiting for you", count: pendingArticles.length }, { key: "done", label: "Already decided" }]} />
          {q.isLoading && <Spinner />}
          <div className="space-y-2.5">
            {articles.map((s) => {
              const author = reporterOf(s.author_id);
              return (
                <button key={s.id} onClick={() => { setOpen(s); setNote(s.review_note ?? ""); }} className={`${card} flex w-full items-center gap-3 text-start transition hover:border-primary/50`}>
                  {s.cover_url ? <img src={s.cover_url} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-xl object-cover" /> : <span className="grid h-14 w-20 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground"><FileText className="h-5 w-5" /></span>}
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 text-sm font-bold">{s.title}</div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">{author ? `By ${author.full_name ?? `@${author.handle}`} · ` : ""}{when(s.created_at)}</div>
                  </div>
                  <Pill tone={s.status === "approved" ? "success" : s.status === "rejected" ? "danger" : "warning"}>{s.status === "pending" ? "Review" : s.status}</Pill>
                </button>
              );
            })}
          </div>
          {!q.isLoading && articles.length === 0 && <Empty icon={FileText} title={articleView === "pending" ? "No articles waiting" : "Nothing decided yet"} />}
        </div>
      )}

      {view === "reporters" && (
        <div>
          <p className="mb-3 text-xs text-muted-foreground">People who applied to write news. Check their ID, then accept or reject.</p>
          {reporterError && <p className="mb-2 rounded-xl bg-muted p-3 text-xs font-semibold">{reporterError}</p>}
          {reporters.isLoading && <Spinner />}
          <div className="space-y-3">
            {(reporters.data ?? []).map((r) => {
              const x = r as typeof r & { national_id?: string | null; entity_type?: string | null; company_name?: string | null; social_links?: Record<string, string> | null };
              const socials = Object.entries(x.social_links ?? {}).map(([k, v]) => `${k}: @${v}`);
              const active = r.status === "active";
              return (
                <div key={r.id} className={card}>
                  <div className="flex items-center gap-3">
                    <Face name={r.full_name} className="h-11 w-11" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold">{r.full_name || `@${r.handle}`}</div>
                      <div className="truncate text-xs text-muted-foreground">@{r.handle} · {r.platform} · applied {when(r.created_at)}</div>
                    </div>
                    <Pill tone={active ? "success" : "warning"}>{active ? "Accepted" : "Waiting"}</Pill>
                  </div>
                  <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-xl bg-muted/50 p-3 text-xs">
                    <dt className="text-muted-foreground">Type</dt><dd className="font-semibold">{x.entity_type === "company" ? `Company${x.company_name ? ` · ${x.company_name}` : ""}` : "Individual"}</dd>
                    <dt className="text-muted-foreground">Contact</dt><dd className="break-words font-semibold">{[r.phone, r.email].filter(Boolean).join(" · ") || "None given"}</dd>
                    {x.national_id && <><dt className="text-muted-foreground">Civil ID</dt><dd className="font-semibold">{x.national_id}</dd></>}
                    {socials.length > 0 && <><dt className="text-muted-foreground">Social</dt><dd className="break-words font-semibold">{socials.join(" · ")}</dd></>}
                    <dt className="text-muted-foreground">Access code</dt><dd className="font-mono font-semibold">{r.access_code ?? "—"}{r.code_redeemed_at ? " · used" : ""}</dd>
                  </dl>
                  <BanHistory userId={r.user_id} />
                  {(r.civil_id_photo_path || r.selfie_photo_path) && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {r.civil_id_photo_path ? <button className={actionBtn} onClick={() => void openIdentity(r.id)}>View civil ID</button> : <span />}
                      {r.selfie_photo_path ? <button className={actionBtn} onClick={() => void openIdentity(r.id, "selfie")}>View selfie</button> : <span />}
                    </div>
                  )}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {!active && <button className={actionPrimary} onClick={() => void setReporter(r.id, "active")}><Check className="h-4 w-4" /> Accept</button>}
                    <button className={`${actionDanger} ${active ? "col-span-2" : ""}`} onClick={() => void rejectReporter(r.id)}><Trash2 className="h-4 w-4" /> {active ? "Remove reporter" : "Reject & delete"}</button>
                  </div>
                  <details className="mt-2">
                    <summary className="cursor-pointer px-1 py-1.5 text-xs font-bold text-muted-foreground">More actions</summary>
                    <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <button className={actionBtn} onClick={() => void generateCode(r.id)}><KeyRound className="h-4 w-4" /> New access code</button>
                      <button className={actionDanger} onClick={() => { setBanReason(""); setBanTarget({ userId: r.user_id, permanent: false }); }}><Ban className="h-4 w-4" /> Ban · next strike</button>
                      <button className={actionDanger} onClick={() => { setBanReason(""); setBanTarget({ userId: r.user_id, permanent: true }); }}><Ban className="h-4 w-4" /> Ban forever</button>
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
          {reporters.data && reporters.data.length === 0 && <Empty icon={FileText} title="No reporter applications" hint="When someone applies to write news, they appear here." />}
        </div>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)} title="Review submission" wide>
        {open && (
          <div className="grid gap-3">
            {open.cover_url && <img src={open.cover_url} alt="" className="max-h-72 w-full rounded-2xl bg-muted/60 object-contain" />}
            <div className="text-lg font-bold">{open.title}</div>
            {open.excerpt && <div className="text-sm text-muted-foreground">{open.excerpt}</div>}
            <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-border bg-background p-3 text-sm">{open.body_markdown}</div>
            <div className="rounded-2xl border border-dashed border-border p-3 text-sm">
              <div className="font-semibold">Proof supplied</div>
              <div className="mt-1 text-muted-foreground">{open.proof_note || "No note"}</div>
              {open.proof_url && <a href={open.proof_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-primary">Open attachment <ExternalLink className="h-3 w-3" /></a>}
            </div>
            <textarea className={inputCls} rows={2} placeholder="Note back to the reporter (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            {isOwner && (
              <div className="grid gap-2 rounded-xl border border-border bg-background p-3 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Also send as a phone notification</label>
                {notify && open.team_id && <label className="flex items-center gap-2 pl-6 text-muted-foreground"><input type="checkbox" checked={notifyClub} onChange={(e) => setNotifyClub(e.target.checked)} /> Only to followers of the linked club</label>}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button className={btnDanger} onClick={() => reject(open)}><X className="h-3.5 w-3.5" /> Reject</button>
              <button className={btnPrimary} onClick={() => approve(open)}><Check className="h-3.5 w-3.5" /> Approve & publish</button>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={!!identityUrl} onClose={() => setIdentityUrl(null)} title="Identity photo">
        {identityUrl && <img src={identityUrl} alt="Applicant civil ID" className="max-h-[65vh] w-full object-contain" />}
      </Modal>
      <Modal open={!!banTarget} onClose={() => { if (!banning) setBanTarget(null); }} title={banTarget?.permanent ? 'Permanent ban' : 'Ban / next strike'}>
        {banTarget && <div className="space-y-3">
          <BanHistory userId={banTarget.userId} />
          <p className="text-xs text-muted-foreground">First strike: 1 day. Second strike: 1 week. Third strike: permanent. Ban history remains after restrictions expire or are lifted.</p>
          <textarea aria-label="Ban reason" className={inputCls} placeholder="Reason shown to this user" value={banReason} onChange={(event) => setBanReason(event.target.value)} />
          <Button variant="destructive" disabled={banning || !banReason.trim()} onClick={() => banReporter(banTarget.userId, banTarget.permanent)}>{banning ? 'Saving…' : 'Confirm ban'}</Button>
        </div>}
      </Modal>
      {confirmDialog}
    </div>
  );
}
