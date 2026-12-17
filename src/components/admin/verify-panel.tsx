import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, Check, ChevronDown, Loader2, Send, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { assignableVerificationBadge, canReplyToVerification } from "@/lib/verification";
import { inputCls } from "./ui";
import { Empty, Face, Pill, Spinner, actionBtn, actionDanger, actionPrimary, card, useConfirm, when } from "./kit";

type Request = {
  id: string; user_id: string; proof: string; links: string | null; status: string; created_at: string;
  profiles: { username: string | null; display_name: string | null; avatar_url: string | null } | null;
};

/** Owner reads why each person asked to be verified and picks the badge to give. */
export function VerifyPanel() {
  const qc = useQueryClient();
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [showDecided, setShowDecided] = useState(false);
  const [ask, confirmDialog] = useConfirm();

  const requests = useQuery({
    queryKey: ["admin", "verification-requests"],
    queryFn: async () => {
      const { data, error } = await supabase.from("verification_requests")
        .select("id,user_id,proof,links,status,created_at,profiles(username,display_name,avatar_url)")
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as unknown as Request[];
    },
  });

  const decide = async (req: Request, badge: string | null) => {
    if (busy || !assignableVerificationBadge(badge)) return;
    const who = req.profiles?.display_name ?? req.profiles?.username ?? "this account";
    const ok = await ask(badge
      ? { title: `Give ${who} the ${badge === "golden" ? "golden" : "blue"} badge?`, body: "The badge shows next to their name everywhere.", action: "Approve" }
      : { title: `Decline ${who}'s request?`, body: "They keep their account without a badge.", action: "Decline", danger: true });
    if (!ok) return;
    setBusy(req.id);
    const { error } = await supabase.rpc("review_verification", { _request: req.id, _badge: badge as string });
    setBusy(null);
    if (error) { toast.error("Could not review the request"); return; }
    toast.success(badge ? "Verification approved" : "Request declined");
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["admin", "verification-requests"] }),
      qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] }),
      qc.invalidateQueries({ queryKey: ["voice-people"] }),
      qc.invalidateQueries({ queryKey: ["profile"] }),
    ]);
  };
  const sendReply = async (req: Request) => {
    const message = replies[req.id]?.trim();
    if (!message || busy) return;
    setBusy(req.id);
    const { error } = await supabase.rpc("reply_verification", { _request: req.id, _message: message });
    setBusy(null);
    if (error) { toast.error("Could not send reply"); return; }
    setReplies((old) => ({ ...old, [req.id]: "" }));
    toast.success("Reply sent to their notifications");
    await qc.invalidateQueries({ queryKey: ["social-activity"] });
  };

  const pending = (requests.data ?? []).filter((r) => r.status === "pending");
  const decided = (requests.data ?? []).filter((r) => r.status !== "pending");
  const row = (req: Request) => (
    <div key={req.id} className={card}>
      <div className="flex items-center gap-3">
        <Face src={req.profiles?.avatar_url} name={req.profiles?.display_name} className="h-11 w-11" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">{req.profiles?.display_name ?? "Unknown user"}</div>
          {req.profiles?.username && <Link to="/u/$username" params={{ username: req.profiles.username }} className="block truncate text-xs font-semibold text-primary">@{req.profiles.username} · open profile</Link>}
        </div>
        <div className="text-end">
          <Pill tone={req.status === "pending" ? "warning" : req.status === "approved" ? "success" : "danger"}>{req.status === "pending" ? "Waiting" : req.status}</Pill>
          <div className="mt-1 text-[0.65rem] text-muted-foreground">{when(req.created_at)}</div>
        </div>
      </div>
      <div className="mt-3 rounded-xl bg-muted/50 p-3">
        <div className="text-[0.6rem] font-black uppercase tracking-widest text-muted-foreground">Why they want to be verified</div>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">{req.proof}</p>
        {req.links && <p className="mt-2 whitespace-pre-wrap break-words text-xs text-primary">{req.links}</p>}
      </div>
      {req.status === "pending" && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button disabled={busy !== null} className={actionPrimary} onClick={() => void decide(req, "verified")}><Check className="h-4 w-4" /> Blue</button>
          <button disabled={busy !== null} className={`${actionBtn} border-warning/40 text-warning`} onClick={() => void decide(req, "golden")}><BadgeCheck className="h-4 w-4" /> Golden</button>
          <button disabled={busy !== null} className={actionDanger} onClick={() => void decide(req, null)}><X className="h-4 w-4" /> Decline</button>
        </div>
      )}
      {canReplyToVerification(req.status) && (
        <form className="mt-3 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void sendReply(req); }}>
          <textarea aria-label={`Reply to ${req.profiles?.username ?? req.id}`} rows={1} maxLength={2000} placeholder="Ask for more proof or send a message…" value={replies[req.id] ?? ""} onChange={(e) => setReplies((old) => ({ ...old, [req.id]: e.target.value }))} className={`${inputCls} min-h-11 flex-1 resize-none rounded-2xl`} />
          <button type="submit" aria-label="Send reply" disabled={busy !== null || !replies[req.id]?.trim()} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-40">{busy === req.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}</button>
        </form>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      {requests.isLoading && <Spinner />}
      {requests.isError && <button className={actionBtn} onClick={() => void requests.refetch()}>Could not load — try again</button>}
      {pending.map(row)}
      {!requests.isLoading && pending.length === 0 && <Empty icon={BadgeCheck} title="No requests waiting" hint="When someone asks to be verified, their reason appears here." />}
      {decided.length > 0 && (
        <div>
          <button type="button" aria-expanded={showDecided} onClick={() => setShowDecided((v) => !v)} className="flex h-10 w-full items-center justify-between rounded-xl px-1 text-xs font-bold text-muted-foreground">
            Earlier decisions · {decided.length} <ChevronDown className={`h-4 w-4 transition ${showDecided ? "rotate-180" : ""}`} />
          </button>
          {showDecided && <div className="mt-2 space-y-3">{decided.map(row)}</div>}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
