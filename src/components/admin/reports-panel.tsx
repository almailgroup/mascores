import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, ExternalLink, Flag, MessageSquare, MessagesSquare, ShieldOff, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { ChatManagerPanel } from "./chat-manager-panel";
import { RestrictModal } from "./users-panel";
import { Empty, Face, PanelHead, Pill, Segmented, Spinner, actionBtn, actionDanger, card, useConfirm, when } from "./kit";

type Identity = { id: string; username: string | null; display_name: string | null; avatar_url: string | null };
const nameOf = (person: Identity | undefined) => person?.display_name ?? person?.username ?? "Deleted account";

/** "Reporter → reported account", so it is obvious at a glance who complained about who. */
function WhoReportedWho({ reporter, target, targetLabel }: { reporter: Identity | undefined; target: Identity | undefined; targetLabel: string }) {
  const box = (label: string, person: Identity | undefined, accused: boolean) => (
    <div className={`min-w-0 rounded-xl border p-2.5 ${accused ? "border-destructive/30 bg-destructive/5" : "border-border bg-muted/40"}`}>
      <div className={`text-[0.6rem] font-black uppercase tracking-widest ${accused ? "text-destructive" : "text-muted-foreground"}`}>{label}</div>
      <div className="mt-1.5 flex min-w-0 items-center gap-2">
        <Face src={person?.avatar_url} name={nameOf(person)} className="h-8 w-8" />
        <div className="min-w-0">
          <div className="truncate text-xs font-bold">{nameOf(person)}</div>
          {person?.username && <div className="truncate text-[0.65rem] text-muted-foreground">@{person.username}</div>}
        </div>
      </div>
    </div>
  );
  return (
    <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
      {box("Reported by", reporter, false)}
      <ArrowRight className="h-4 w-4 text-muted-foreground rtl:rotate-180" />
      {box(targetLabel, target, true)}
    </div>
  );
}

const statusPill = (status: string) =>
  status === "open" ? <Pill tone="danger">Needs action</Pill> : status === "dismissed" ? <Pill>Dismissed</Pill> : status === "removed" ? <Pill tone="success">Message deleted</Pill> : <Pill tone="success">Handled</Pill>;

/** Everything people reported, in one place, with the actions next to each report. */
export function ReportsPanel({ isOwner }: { isOwner: boolean }) {
  const qc = useQueryClient();
  const [view, setView] = useState<"people" | "chat" | "tools">("people");
  const [showHandled, setShowHandled] = useState(false);
  const [restrict, setRestrict] = useState<{ id: string; name: string; reason: string } | null>(null);
  const [ask, confirmDialog] = useConfirm();

  const social = useQuery({
    queryKey: ["admin", "social-reports"],
    queryFn: async () => {
      const { data, error } = await supabase.from("social_reports").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      const rows = data ?? [];
      if (!rows.length) return [];
      const ids = [...new Set(rows.flatMap((r) => [r.reporter_id, r.target_user_id]))];
      const recordingIds = rows.flatMap((r) => (r.recording_id ? [r.recording_id] : []));
      const [identities, recordings] = await Promise.all([
        supabase.rpc("social_identity", { _ids: ids }),
        recordingIds.length ? supabase.from("voice_recordings").select("id,title").in("id", recordingIds) : Promise.resolve({ data: [], error: null }),
      ]);
      if (identities.error) throw identities.error;
      const people = new Map(((identities.data ?? []) as Identity[]).map((p) => [p.id, p]));
      return rows.map((r) => ({ ...r, reporter: people.get(r.reporter_id), target: people.get(r.target_user_id), recordingTitle: recordings.data?.find((v) => v.id === r.recording_id)?.title }));
    },
  });

  const chat = useQuery({
    queryKey: ["admin", "chat-reports"],
    queryFn: async () => {
      const { data, error } = await supabase.from("match_chat_reports").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      const rows = data ?? [];
      const ids = [...new Set(rows.flatMap((r) => [r.reporter_id, r.author_id]).filter((id): id is string => !!id))];
      const identities = ids.length ? await supabase.rpc("social_identity", { _ids: ids }) : { data: [] };
      const people = new Map(((identities.data ?? []) as Identity[]).map((p) => [p.id, p]));
      return rows.map((r) => ({ ...r, reporter: r.reporter_id ? people.get(r.reporter_id) : undefined, author: r.author_id ? people.get(r.author_id) : undefined }));
    },
  });

  const refresh = () => { void qc.invalidateQueries({ queryKey: ["admin", "social-reports"] }); void qc.invalidateQueries({ queryKey: ["admin", "chat-reports"] }); void qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] }); };
  const setSocial = async (id: string, status: "reviewed" | "dismissed") => {
    const { error } = await supabase.from("social_reports").update({ status }).eq("id", id);
    if (error) toast.error("Could not update the report"); else { toast.success(status === "reviewed" ? "Marked as handled" : "Report dismissed"); refresh(); }
  };
  const setChat = async (id: string, status: "reviewed" | "dismissed") => {
    const { error } = await supabase.from("match_chat_reports").update({ status }).eq("id", id);
    if (error) toast.error("Could not update the report"); else { toast.success(status === "reviewed" ? "Marked as handled" : "Report dismissed"); refresh(); }
  };
  const deleteMessage = async (report: { id: string; message_id: string | null }) => {
    if (!report.message_id) return;
    if (!(await ask({ title: "Delete this chat message?", body: "It disappears from the match chat for everyone.", action: "Delete message", danger: true }))) return;
    await supabase.from("match_chat_messages").delete().eq("id", report.message_id);
    await supabase.from("match_chat_reports").update({ status: "removed" }).eq("id", report.id);
    toast.success("Message deleted");
    refresh();
  };

  const socialOpen = (social.data ?? []).filter((r) => r.status === "open");
  const chatOpen = (chat.data ?? []).filter((r) => r.status === "open");
  const socialRows = showHandled ? social.data ?? [] : socialOpen;
  const chatRows = showHandled ? chat.data ?? [] : chatOpen;

  const handledToggle = (
    <button type="button" role="switch" aria-checked={showHandled} onClick={() => setShowHandled((v) => !v)} className="mb-3 inline-flex h-9 items-center gap-2 rounded-full border border-border px-3 text-xs font-semibold">
      <span className={`grid h-4 w-4 place-items-center rounded ${showHandled ? "bg-primary text-primary-foreground" : "border border-border"}`}>{showHandled && <Check className="h-3 w-3" />}</span>
      Also show reports already handled
    </button>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={Flag} title="Reports" subtitle="Each card shows who reported who, what for, and the actions you can take." />
      <Segmented value={view} onChange={setView} options={[
        { key: "people", label: "People & voice", icon: Users, count: socialOpen.length },
        { key: "chat", label: "Match chat", icon: MessageSquare, count: chatOpen.length },
        ...(isOwner ? [{ key: "tools" as const, label: "Chat tools", icon: MessagesSquare }] : []),
      ]} />

      {view === "people" && (
        <div>
          {handledToggle}
          {social.isLoading && <Spinner />}
          {social.isError && <button className={actionBtn} onClick={() => void social.refetch()}>Could not load — try again</button>}
          <div className="space-y-3">
            {socialRows.map((r) => {
              const kind = r.comment_id || r.comment_body ? "Comment" : r.recording_id ? "Recording" : "Profile";
              return (
                <div key={r.id} className={card}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Pill tone="primary">{kind}</Pill>
                    {statusPill(r.status)}
                    <span className="ms-auto text-[0.68rem] text-muted-foreground">{when(r.created_at)}</span>
                  </div>
                  <WhoReportedWho reporter={r.reporter} target={r.target} targetLabel="Reported account" />
                  <div className="mt-3 rounded-xl bg-muted/50 p-3">
                    <div className="text-[0.6rem] font-black uppercase tracking-widest text-muted-foreground">Why</div>
                    <p className="mt-0.5 text-sm font-semibold">{r.reason}</p>
                    {r.details && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">{r.details}</p>}
                    {r.recording_id && <p className="mt-2 text-xs"><span className="text-muted-foreground">Recording:</span> <b>{r.recordingTitle ?? "Deleted recording"}</b></p>}
                    {r.comment_body && <blockquote className="mt-2 whitespace-pre-wrap break-words border-s-2 border-destructive/40 ps-3 text-sm">“{r.comment_body}”</blockquote>}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {r.target?.username
                      ? <Link to="/u/$username" params={{ username: r.target.username }} search={{ recording: r.recording_id ?? undefined }} className={actionBtn}><ExternalLink className="h-4 w-4" /> {r.recording_id ? "Open recording" : "Open profile"}</Link>
                      : <span />}
                    {isOwner && <button className={actionDanger} onClick={() => setRestrict({ id: r.target_user_id, name: nameOf(r.target), reason: r.reason ?? "" })}><ShieldOff className="h-4 w-4" /> Restrict account</button>}
                    {r.status === "open" && <>
                      <button className={actionBtn} onClick={() => void setSocial(r.id, "reviewed")}><Check className="h-4 w-4" /> Mark handled</button>
                      <button className={actionBtn} onClick={() => void setSocial(r.id, "dismissed")}><X className="h-4 w-4" /> Dismiss</button>
                    </>}
                  </div>
                </div>
              );
            })}
          </div>
          {!social.isLoading && socialRows.length === 0 && <Empty icon={Flag} title="Nothing to review" hint="No profile, recording or comment reports are waiting." />}
        </div>
      )}

      {view === "chat" && (
        <div>
          {handledToggle}
          {chat.isLoading && <Spinner />}
          <div className="space-y-3">
            {chatRows.map((r) => (
              <div key={r.id} className={card}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Pill tone="primary">Chat message</Pill>
                  {statusPill(r.status)}
                  <span className="ms-auto text-[0.68rem] text-muted-foreground">{when(r.created_at)}</span>
                </div>
                <WhoReportedWho reporter={r.reporter} target={r.author} targetLabel="Wrote the message" />
                <div className="mt-3 rounded-xl bg-muted/50 p-3">
                  <div className="text-[0.6rem] font-black uppercase tracking-widest text-muted-foreground">The message</div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">“{r.message_body}”</p>
                  {r.reason && <p className="mt-2 text-xs text-muted-foreground">Reason given: <b className="text-foreground">{r.reason}</b></p>}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {r.message_id && r.status !== "removed" && <button className={actionDanger} onClick={() => void deleteMessage(r)}><Trash2 className="h-4 w-4" /> Delete message</button>}
                  {isOwner && r.author_id && <button className={actionDanger} onClick={() => setRestrict({ id: r.author_id as string, name: nameOf(r.author), reason: r.reason ?? "Abusive message in match chat" })}><ShieldOff className="h-4 w-4" /> Restrict writer</button>}
                  <Link to="/matches/$id" params={{ id: r.match_id }} className={actionBtn}><ExternalLink className="h-4 w-4" /> Open match</Link>
                  {r.status === "open" && <>
                    <button className={actionBtn} onClick={() => void setChat(r.id, "reviewed")}><Check className="h-4 w-4" /> Mark handled</button>
                    <button className={actionBtn} onClick={() => void setChat(r.id, "dismissed")}><X className="h-4 w-4" /> Dismiss</button>
                  </>}
                </div>
              </div>
            ))}
          </div>
          {!chat.isLoading && chatRows.length === 0 && <Empty icon={MessageSquare} title="Nothing to review" hint="No match chat messages are reported." />}
        </div>
      )}

      {view === "tools" && isOwner && <ChatManagerPanel />}

      {restrict && <RestrictModal user={{ id: restrict.id, name: restrict.name }} defaultReason={restrict.reason} onClose={() => setRestrict(null)} onDone={() => { setRestrict(null); toast.success("Done"); }} />}
      {confirmDialog}
    </div>
  );
}
