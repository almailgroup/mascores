import { PrivatePhotos } from "@/components/private-photos";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Inbox, LifeBuoy, Loader2, Mail, Send, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { listModeratedUsers, clearUserSuspension } from "@/lib/moderation.functions";
import { inputCls } from "./ui";
import { isRestricted, restrictionLabel } from "./users-panel";
import { Empty, Face, PanelHead, Pill, SearchField, Segmented, Spinner, actionBtn, actionDanger, actionPrimary, card, useConfirm, when } from "./kit";

type Feedback = { id: string; user_id: string | null; email: string | null; message: string; created_at: string; admin_reply: string | null; replied_at: string | null; photo_paths?: string[] | null };

const FEEDBACK_COLUMNS = "id,user_id,email,message,created_at,admin_reply,replied_at,photo_paths";
const loadFeedback = async () =>
  ((await supabase.from("app_feedback").select(FEEDBACK_COLUMNS).order("created_at", { ascending: false }).limit(300)).data ?? []) as Feedback[];

/** Saves the owner's answer on the request itself; the person sees it as a pop-up and under their requests in Settings. */
async function saveReply(id: string, text: string) {
  const { error } = await supabase.from("app_feedback").update({ admin_reply: text, replied_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
}

function ReplyBox({ item, placeholder, onSaved }: { item: Feedback; placeholder: string; onSaved: () => void }) {
  const [reply, setReply] = useState("");
  const [saving, setSaving] = useState(false);
  const send = async () => {
    const text = reply.trim();
    if (!text || saving) return;
    setSaving(true);
    try { await saveReply(item.id, text); toast.success("Reply sent"); setReply(""); onSaved(); }
    catch { toast.error("Could not send the reply"); }
    finally { setSaving(false); }
  };
  return (
    <div className="mt-3 flex items-end gap-2">
      <textarea className={`${inputCls} min-h-11 flex-1 resize-none rounded-2xl`} rows={reply.includes("\n") || reply.length > 60 ? 3 : 1} value={reply} placeholder={placeholder} onChange={(event) => setReply(event.target.value)} />
      <button aria-label="Send reply" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm transition active:scale-95 disabled:opacity-40" disabled={saving || !reply.trim()} onClick={() => void send()}>
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
      </button>
    </div>
  );
}

const YourReply = ({ item }: { item: Feedback }) => item.admin_reply ? (
  <div className="mt-3 rounded-2xl rounded-ee-md bg-primary/10 p-3">
    <div className="flex items-center justify-between gap-2 text-[0.6rem] font-black uppercase tracking-widest text-primary"><span>Your reply</span><span className="font-semibold normal-case tracking-normal">{when(item.replied_at)}</span></div>
    <p className="mt-1 whitespace-pre-wrap text-sm">{item.admin_reply}</p>
  </div>
) : null;

/** Ordinary feedback from Settings. Replies show up for the person as a pop-up and in their requests list. */
export function FeedbackPanel() {
  const qc = useQueryClient();
  const [view, setView] = useState<"waiting" | "answered">("waiting");
  const feedback = useQuery({ queryKey: ["admin-feedback"], refetchInterval: 60000, queryFn: loadFeedback });
  const items = (feedback.data ?? []).filter((f) => !f.message.startsWith("APPEAL:"));
  const waiting = items.filter((f) => !f.replied_at);
  const rows = view === "waiting" ? waiting : items.filter((f) => f.replied_at);
  const refresh = () => { void feedback.refetch(); void qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] }); };
  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={Inbox} title="Feedback" subtitle="Messages people send from Settings. When you reply, they get a pop-up in the app and see your answer under their requests." />
      <Segmented value={view} onChange={setView} options={[{ key: "waiting", label: "Waiting for you", count: waiting.length }, { key: "answered", label: "Answered" }]} />
      {feedback.isLoading && <Spinner />}
      <div className="space-y-3">
        {rows.map((f) => (
          <div key={f.id} className={card}>
            <div className="flex items-center gap-2.5">
              <Face name={f.email} className="h-9 w-9" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold">{f.email ?? "Signed-out visitor"}</div>
                <div className="text-[0.68rem] text-muted-foreground">{when(f.created_at)}</div>
              </div>
              {f.replied_at ? <Pill tone="success"><Check className="h-3 w-3" /> Answered</Pill> : <Pill tone="warning">New</Pill>}
            </div>
            <p className="mt-3 whitespace-pre-wrap rounded-2xl rounded-ss-md bg-muted/60 p-3 text-sm">{f.message}</p>
            <PrivatePhotos bucket="feedback-photos" paths={f.photo_paths} className="mt-2" />
            <YourReply item={f} />
            {f.user_id
              ? <ReplyBox item={f} placeholder={f.admin_reply ? "Send another reply (replaces the last one)…" : "Write your reply…"} onSaved={refresh} />
              : <a href={`mailto:${f.email ?? ""}`} className={`${actionBtn} mt-3`}><Mail className="h-4 w-4" /> Sent while signed out — reply by email</a>}
          </div>
        ))}
      </div>
      {!feedback.isLoading && rows.length === 0 && <Empty icon={Inbox} title={view === "waiting" ? "All caught up" : "No answered feedback yet"} hint={view === "waiting" ? "Nothing is waiting for a reply." : undefined} />}
    </div>
  );
}

/** What banned or suspended people wrote back, with one-tap answers, plus everyone currently restricted. */
export function AppealsPanel() {
  const qc = useQueryClient();
  const [view, setView] = useState<"appeals" | "restricted">("appeals");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, confirmDialog] = useConfirm();
  const load = useServerFn(listModeratedUsers);
  const clear = useServerFn(clearUserSuspension);

  const feedback = useQuery({ queryKey: ["admin-appeals"], refetchInterval: 60000, queryFn: loadFeedback });
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => load({ data: {} }) });

  const byId = new Map((users.data ?? []).map((u) => [u.id, u]));
  const appeals = (feedback.data ?? []).filter((f) => f.message.startsWith("APPEAL:"));
  const waiting = appeals.filter((a) => !a.replied_at);
  const term = search.trim().toLowerCase();
  const restricted = (users.data ?? []).filter(isRestricted)
    .filter((u) => !term || (u.email ?? "").toLowerCase().includes(term) || (u.displayName ?? "").toLowerCase().includes(term));
  const refresh = () => { void feedback.refetch(); void qc.invalidateQueries({ queryKey: ["admin-users"] }); void qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] }); };

  const decide = async (appeal: Feedback, accept: boolean) => {
    const who = byId.get(appeal.user_id ?? "")?.displayName ?? appeal.email ?? "this account";
    const ok = await ask(accept
      ? { title: `Accept the appeal from ${who}?`, body: "The restriction is lifted now and they are told the appeal was accepted. Earlier strikes stay in the history.", action: "Accept appeal" }
      : { title: `Deny the appeal from ${who}?`, body: "The restriction stays and they are told the appeal was denied.", action: "Deny appeal", danger: true });
    if (!ok) return;
    setBusy(appeal.id);
    try {
      if (accept && appeal.user_id) await clear({ data: { userId: appeal.user_id } });
      await saveReply(appeal.id, accept ? "Appeal accepted. Your account is active again." : "Appeal denied. The restriction stays in place.");
      toast.success(accept ? "Appeal accepted" : "Appeal denied");
      refresh();
    } catch { toast.error("Could not save that. Try again."); }
    finally { setBusy(null); }
  };
  const lift = async (id: string, name: string) => {
    if (!(await ask({ title: `Lift the restriction on ${name}?`, body: "Earlier strikes stay in the history.", action: "Lift" }))) return;
    await clear({ data: { userId: id } });
    toast.success("Restriction lifted");
    refresh();
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PanelHead icon={LifeBuoy} title="Appeals" subtitle="People who were banned or suspended and wrote to you. Accept, deny, or send your own message." />
      <Segmented value={view} onChange={setView} options={[{ key: "appeals", label: "Appeals", count: waiting.length }, { key: "restricted", label: `Restricted · ${restricted.length}` }]} />

      {view === "appeals" && (
        <div>
          {feedback.isLoading && <Spinner />}
          <div className="space-y-3">
            {appeals.map((a) => {
              const u = a.user_id ? byId.get(a.user_id) : undefined;
              const still = !!u && isRestricted(u);
              return (
                <div key={a.id} className={card}>
                  <div className="flex items-center gap-2.5">
                    <Face src={u?.avatarUrl} name={u?.displayName} className="h-10 w-10" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold">{u?.displayName ?? u?.email ?? a.email ?? "Account"}</div>
                      <div className="truncate text-xs text-muted-foreground">{u?.email ?? a.email} · {when(a.created_at)}</div>
                    </div>
                    <Pill tone={still ? "danger" : "success"}>{u ? restrictionLabel(u) : "Account gone"}</Pill>
                  </div>
                  {u?.reason && <p className="mt-2 text-xs text-muted-foreground">Restricted for: <b className="text-foreground">{u.reason}</b></p>}
                  <p className="mt-3 whitespace-pre-wrap rounded-2xl rounded-ss-md bg-muted/60 p-3 text-sm">{a.message.replace(/^APPEAL:\s*/, "")}</p>
                  <YourReply item={a} />
                  {!a.replied_at && (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button className={actionPrimary} disabled={busy === a.id} onClick={() => void decide(a, true)}><Check className="h-4 w-4" /> Accept appeal</button>
                      <button className={actionDanger} disabled={busy === a.id} onClick={() => void decide(a, false)}><X className="h-4 w-4" /> Deny appeal</button>
                    </div>
                  )}
                  <ReplyBox item={a} placeholder="Or write your own message to them…" onSaved={refresh} />
                  {a.replied_at && still && u && <button className={`${actionBtn} mt-2`} onClick={() => void lift(u.id, u.displayName ?? u.email ?? "this account")}><ShieldCheck className="h-4 w-4" /> Lift restriction</button>}
                </div>
              );
            })}
          </div>
          {!feedback.isLoading && appeals.length === 0 && <Empty icon={LifeBuoy} title="No appeals" hint="When a restricted person writes to you, it appears here." />}
        </div>
      )}

      {view === "restricted" && (
        <div>
          <SearchField value={search} onChange={setSearch} placeholder="Search a name or email" />
          {users.isLoading && <Spinner />}
          <div className="space-y-2">
            {restricted.map((u) => (
              <div key={u.id} className={`${card} flex items-center gap-3`}>
                <Face src={u.avatarUrl} name={u.displayName} className="h-10 w-10" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{u.displayName ?? u.email ?? "Account"}</div>
                  <div className="truncate text-xs text-destructive">{restrictionLabel(u)}{u.reason ? ` · ${u.reason}` : ""}</div>
                </div>
                <button className={actionBtn} onClick={() => void lift(u.id, u.displayName ?? u.email ?? "this account")}><ShieldCheck className="h-4 w-4" /> Lift</button>
              </div>
            ))}
          </div>
          {!users.isLoading && restricted.length === 0 && <Empty icon={ShieldCheck} title="Nobody is restricted" />}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
