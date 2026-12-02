import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, Ban, Check, Copy, Flag, Loader2, MessageCircle, MoreHorizontal, Pencil, Send, ShieldAlert, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { useDates, useNum, useTx } from "@/lib/auto-translate";
import { VoiceUserBadge } from "@/components/voice-people";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getChatAuthorProfiles, postChatMessage, editChatMessage, reportChatMessage, amIAdmin, adminDeleteChatMessage, adminRestrictChatAuthor } from "@/lib/chat.functions";

type ChatMessage = { id: string; user_id: string; body: string; created_at: string; edited_at: string | null; pending?: boolean };

export function MatchChat({ matchId, fullHeight = false, onCountChange }: { matchId: string; fullHeight?: boolean; onCountChange?: (count: number) => void }) {
  const tx = useTx();
  const num = useNum();
  const dates = useDates();
  const { lang } = useI18n();
  const ar = lang === "ar";
  const { user } = useAuth();
  const qc = useQueryClient();
  const channelUid = useId().replace(/[^a-zA-Z0-9]/g, "");

  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [reportTarget, setReportTarget] = useState<ChatMessage | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [restrictTarget, setRestrictTarget] = useState<{ userId: string; name: string } | null>(null);
  const [restrictDays, setRestrictDays] = useState("7");
  const [atBottom, setAtBottom] = useState(true);
  const [unreadBelow, setUnreadBelow] = useState(0);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const prevLenRef = useRef(0);

  const send = useServerFn(postChatMessage);
  const edit = useServerFn(editChatMessage);
  const report = useServerFn(reportChatMessage);
  const getAuthors = useServerFn(getChatAuthorProfiles);
  const checkAdmin = useServerFn(amIAdmin);
  const adminDelete = useServerFn(adminDeleteChatMessage);
  const adminRestrict = useServerFn(adminRestrictChatAuthor);

  const admin = useQuery({ enabled: !!user, queryKey: ["am-i-admin", user?.id], queryFn: () => checkAdmin({}) });
  const isAdmin = admin.data?.admin === true;

  const queryKey = ["match-chat", matchId] as const;
  const chat = useQuery({
    queryKey,
    refetchInterval: 15_000,
    queryFn: async () => ((await supabase.from("match_chat_messages").select("id,user_id,body,created_at,edited_at").eq("match_id", matchId).order("created_at").limit(200)).data ?? []) as ChatMessage[],
  });

  // Live Supabase Realtime subscription so supporter messages stream in immediately
  useEffect(() => {
    const channel = supabase
      .channel(`match-chat-${matchId}-${channelUid}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "match_chat_messages", filter: `match_id=eq.${matchId}` },
        () => {
          void qc.invalidateQueries({ queryKey });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [matchId, channelUid, qc]);

  const messages = chat.data ?? [];
  useEffect(() => {
    onCountChange?.(messages.length);
  }, [messages.length, onCountChange]);

  const authorIdsKey = useMemo(() => [...new Set(messages.map((c) => c.user_id))].sort().join(","), [messages]);
  const authors = useQuery({
    enabled: authorIdsKey.length > 0,
    queryKey: ["match-chat-authors", matchId, authorIdsKey],
    staleTime: 60_000,
    queryFn: async () => {
      const ids = authorIdsKey.split(",").filter(Boolean);
      return await getAuthors({ data: { ids } });
    },
  });

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    setUnreadBelow(0);
    setAtBottom(true);
  };

  // Keep pinned to bottom on initial load or when user is already near bottom
  useEffect(() => {
    const len = messages.length;
    if (len === 0) { prevLenRef.current = 0; return; }
    if (prevLenRef.current === 0) {
      scrollToBottom("auto");
    } else if (len > prevLenRef.current) {
      const last = messages[len - 1];
      if (atBottom || last?.user_id === user?.id) scrollToBottom("smooth");
      else setUnreadBelow((n) => n + (len - prevLenRef.current));
    }
    prevLenRef.current = len;
  }, [messages, atBottom, user?.id]);

  // Dismiss action menu on outside tap
  useEffect(() => {
    if (!menuFor) return;
    const close = () => setMenuFor(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menuFor]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(t);
  }, [notice]);

  const run = async (task: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setError(null); setNotice(null);
    try {
      await task();
      if (ok) setNotice(ok);
      await chat.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally { setBusy(false); }
  };

  const submitMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || busy) return;
    const text = body.trim();
    if (!text) return;
    setError(null);
    setNotice(null);
    const tempId = `temp-${Date.now()}`;
    const optimistic: ChatMessage = {
      id: tempId,
      user_id: user.id,
      body: text,
      created_at: new Date().toISOString(),
      edited_at: null,
      pending: true,
    };
    setBody("");
    qc.setQueryData<ChatMessage[]>(queryKey, (cur) => [...(cur ?? []), optimistic]);
    setBusy(true);
    try {
      await send({ data: { matchId, body: text } });
      await chat.refetch();
    } catch (err) {
      qc.setQueryData<ChatMessage[]>(queryKey, (cur) => (cur ?? []).filter((m) => m.id !== tempId));
      setBody(text);
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const time = (message: ChatMessage) => num(dates.date(message.created_at, { hour: "2-digit", minute: "2-digit" }));

  return (
    <div className={fullHeight ? "flex min-h-0 flex-1 flex-col" : "flex flex-col"}>
      {!fullHeight && (
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-extrabold">
            <MessageCircle className="h-4 w-4 text-primary" /> {tx("Match chat")}
          </h3>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-[0.68rem] font-bold text-primary tabular-nums">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" /> {num(messages.length)}
          </span>
        </div>
      )}

      {/* Messages Stream */}
      <div className={`relative flex min-h-0 flex-1 flex-col overflow-hidden ${fullHeight ? "" : "rounded-2xl border border-border bg-card"}`}>
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
            setAtBottom(nearBottom);
            if (nearBottom) setUnreadBelow(0);
          }}
          className={`${fullHeight ? "min-h-0 flex-1 px-3.5 py-4 sm:px-5" : "max-h-96 p-3.5"} space-y-2.5 overflow-y-auto overscroll-contain`}
        >
          {chat.isLoading && (
            <div className="flex justify-center py-12">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
            </div>
          )}

          {!chat.isLoading && messages.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <MessageCircle className="h-6 w-6" />
              </span>
              <p className="text-sm font-bold text-foreground">{tx("No messages yet.")}</p>
              <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                {ar ? "ابدأ المحادثة وشارك توقعاتك وردود فعلك المباشرة مع الجماهير." : "Start the matchday conversation and react live with fellow supporters."}
              </p>
            </div>
          )}

          {messages.map((message, idx) => {
            const author = authors.data?.find((a) => a.id === message.user_id);
            const name = author?.display_name || tx("Supporter");
            const mine = user?.id === message.user_id;
            const prev = idx > 0 ? messages[idx - 1] : null;
            const grouped = !!prev && prev.user_id === message.user_id && (new Date(message.created_at).getTime() - new Date(prev.created_at).getTime()) < 180_000;

            return (
              <div
                key={message.id}
                className={`group flex items-end gap-2 ${mine ? "flex-row-reverse" : "flex-row"} ${grouped ? "!mt-1" : ""}`}
              >
                {!mine && (
                  <div className="w-8 shrink-0">
                    {!grouped && (
                      <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-border/80 bg-muted text-xs font-extrabold text-foreground shadow-2xs">
                        {author?.avatar_url ? <img src={author.avatar_url} alt="" className="h-full w-full object-cover" /> : name.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </div>
                )}

                <div className={`relative max-w-[82%] sm:max-w-[74%] ${message.pending ? "opacity-70" : ""}`}>
                  {!mine && !grouped && (
                    <div className="mb-1 flex items-center gap-1 ps-1">
                      <span className="truncate text-[0.7rem] font-bold text-muted-foreground">{name}</span>
                      <VoiceUserBadge userId={message.user_id} />
                    </div>
                  )}

                  <div
                    className={`relative rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-2xs ${
                      mine
                        ? "rounded-ee-sm bg-primary text-primary-foreground"
                        : "rounded-es-sm border border-border/70 bg-muted/65 text-foreground"
                    }`}
                  >
                    {editingId === message.id ? (
                      <form
                        className="flex flex-col gap-2"
                        onSubmit={async (event) => {
                          event.preventDefault();
                          const next = editBody.trim();
                          if (!next) return;
                          await run(() => edit({ data: { messageId: message.id, body: next } }));
                          setEditingId(null);
                        }}
                      >
                        <input
                          className="min-w-[12rem] rounded-xl border border-border bg-background px-3 py-1.5 text-base text-foreground outline-none focus:border-primary sm:text-sm"
                          value={editBody}
                          maxLength={500}
                          onChange={(e) => setEditBody(e.target.value)}
                        />
                        <div className="flex justify-end gap-1.5">
                          <button type="button" className="rounded-lg bg-background/20 px-2.5 py-1 text-xs font-semibold" onClick={() => setEditingId(null)}>{tx("Cancel")}</button>
                          <button disabled={busy} className="rounded-lg bg-background px-3 py-1 text-xs font-bold text-foreground">{tx("Save")}</button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-end gap-2">
                        <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">{message.body}</div>
                        <div className={`flex shrink-0 items-center gap-1 self-end text-[0.62rem] tabular-nums ${mine ? "text-primary-foreground/75" : "text-muted-foreground"}`}>
                          {message.edited_at && <span>({tx("edited")})</span>}
                          <span>{time(message)}</span>
                          {!message.pending && (
                            <button
                              type="button"
                              aria-label={tx("Message options")}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => { e.stopPropagation(); setMenuFor(menuFor === message.id ? null : message.id); }}
                              className={`ms-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full transition ${
                                mine ? "hover:bg-primary-foreground/15" : "hover:bg-background/80"
                              }`}
                            >
                              <MoreHorizontal className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {menuFor === message.id && (
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className={`absolute ${mine ? "end-0" : "start-0"} z-30 mt-1.5 w-44 overflow-hidden rounded-2xl border border-border bg-card p-1 text-xs text-foreground shadow-xl`}
                    >
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 font-semibold transition hover:bg-muted"
                        onClick={async () => { await navigator.clipboard?.writeText(message.body); setMenuFor(null); setNotice(tx("Message copied")); }}
                      >
                        <Copy className="h-3.5 w-3.5 text-muted-foreground" /> {tx("Copy")}
                      </button>
                      {mine ? (
                        <>
                          <button
                            type="button"
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 font-semibold transition hover:bg-muted"
                            onClick={() => { setEditingId(message.id); setEditBody(message.body); setMenuFor(null); }}
                          >
                            <Pencil className="h-3.5 w-3.5 text-muted-foreground" /> {tx("Edit")}
                          </button>
                          <button
                            type="button"
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 font-semibold text-destructive transition hover:bg-destructive/10"
                            onClick={async () => {
                              setMenuFor(null);
                              await run(async () => {
                                const { error: delError } = await supabase.from("match_chat_messages").delete().eq("id", message.id);
                                if (delError) throw new Error(delError.message);
                              });
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> {tx("Delete")}
                          </button>
                        </>
                      ) : user ? (
                        <>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 font-semibold text-destructive transition hover:bg-destructive/10"
                                onClick={async () => { setMenuFor(null); await run(() => adminDelete({ data: { messageId: message.id } }), tx("Message removed")); }}
                              >
                                <Trash2 className="h-3.5 w-3.5" /> {tx("Delete message")}
                              </button>
                              <button
                                type="button"
                                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 font-semibold transition hover:bg-muted"
                                onClick={() => { setMenuFor(null); setRestrictDays("7"); setRestrictTarget({ userId: message.user_id, name }); }}
                              >
                                <Ban className="h-3.5 w-3.5 text-destructive" /> {tx("Restrict supporter")}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 font-semibold transition hover:bg-muted"
                            onClick={() => { setMenuFor(null); setReportReason(""); setReportTarget(message); }}
                          >
                            <Flag className="h-3.5 w-3.5 text-muted-foreground" /> {tx("Report")}
                          </button>
                        </>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Floating Jump-to-Latest Button */}
        {!atBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom("smooth")}
            className="absolute bottom-3 end-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground shadow-lg transition hover:brightness-110"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            {unreadBelow > 0 ? `${num(unreadBelow)} ${ar ? "جديد" : "new"}` : (ar ? "الأحدث" : "Latest")}
          </button>
        )}
      </div>

      {/* Status Banners */}
      {error && (
        <div role="alert" className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label={tx("Close")}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {notice && (
        <div role="status" className="mx-3 mt-2 flex items-center gap-1.5 rounded-xl bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
          <Check className="h-3.5 w-3.5" /> {notice}
        </div>
      )}

      {/* Modern Pinned Composer */}
      <div
        className={fullHeight ? "shrink-0 border-t border-border/80 bg-card/95 px-3 pt-2.5 backdrop-blur-md sm:px-4" : "mt-2.5"}
        style={fullHeight ? { paddingBottom: "calc(0.75rem + var(--sa-bottom))" } : undefined}
      >
        {user ? (
          <form className="flex items-center gap-2" onSubmit={submitMessage}>
            <div className="relative min-w-0 flex-1">
              <input
                className="h-11 w-full rounded-full border border-border bg-background ps-4 pe-12 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={500}
                placeholder={tx("Write a message…")}
              />
              {body.length > 400 && (
                <span className="pointer-events-none absolute end-3.5 top-1/2 -translate-y-1/2 font-mono text-[0.65rem] text-muted-foreground tabular-nums">
                  {500 - body.length}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={busy || !body.trim()}
              aria-label={tx("Send")}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition hover:brightness-110 active:scale-95 disabled:opacity-45"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />}
            </button>
          </form>
        ) : (
          <Link
            to="/auth"
            className="flex h-11 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground shadow-sm transition hover:brightness-110"
          >
            <MessageCircle className="h-4 w-4" /> {tx("Sign in to join the chat")}
          </Link>
        )}
      </div>

      {/* In-App Report Dialog */}
      <Dialog open={!!reportTarget} onOpenChange={(open) => { if (!open) setReportTarget(null); }}>
        <DialogContent dir={ar ? "rtl" : "ltr"} className="z-[150] w-[calc(100%-2rem)] max-w-md rounded-3xl border-border/80 bg-card p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
              <Flag className="h-4 w-4 text-primary" /> {tx("Report")}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {ar ? "أخبر المشرفين سبب الإبلاغ عن هذه الرسالة (اختياري)." : "Tell the moderators what is wrong with this message (optional)."}
            </DialogDescription>
          </DialogHeader>
          {reportTarget && (
            <div className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground line-clamp-3">
              “{reportTarget.body}”
            </div>
          )}
          <textarea
            rows={3}
            maxLength={300}
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder={ar ? "السبب..." : "Reason (optional)…"}
            className="w-full resize-none rounded-2xl border border-border bg-background p-3 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReportTarget(null)} className="h-10 rounded-xl border border-border px-4 text-xs font-bold">{tx("Cancel")}</button>
            <button
              type="button"
              disabled={busy || !reportTarget}
              onClick={async () => {
                if (!reportTarget) return;
                const target = reportTarget;
                setReportTarget(null);
                await run(() => report({ data: { messageId: target.id, reason: reportReason.trim() } }), tx("Report sent to the admin"));
              }}
              className="h-10 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground disabled:opacity-50"
            >
              {tx("Report")}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* In-App Admin Restrict Dialog */}
      <Dialog open={!!restrictTarget} onOpenChange={(open) => { if (!open) setRestrictTarget(null); }}>
        <DialogContent dir={ar ? "rtl" : "ltr"} className="z-[150] w-[calc(100%-2rem)] max-w-md rounded-3xl border-border/80 bg-card p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-destructive">
              <ShieldAlert className="h-4 w-4" /> {tx("Restrict supporter")}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {restrictTarget ? `${restrictTarget.name} — ${ar ? "حدد عدد أيام التقييد." : "Choose how many days to restrict chatting."}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            {["1", "3", "7", "30"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setRestrictDays(d)}
                className={`flex-1 rounded-xl border py-2 text-xs font-bold ${restrictDays === d ? "border-primary bg-primary/10 text-primary" : "border-border bg-background"}`}
              >
                {d}d
              </button>
            ))}
          </div>
          <input
            type="number"
            min={1}
            max={3650}
            value={restrictDays}
            onChange={(e) => setRestrictDays(e.target.value)}
            className="h-11 w-full rounded-xl border border-border bg-background px-3 text-base outline-none focus:border-primary sm:text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRestrictTarget(null)} className="h-10 rounded-xl border border-border px-4 text-xs font-bold">{tx("Cancel")}</button>
            <button
              type="button"
              disabled={busy || !restrictTarget}
              onClick={async () => {
                if (!restrictTarget) return;
                const target = restrictTarget;
                setRestrictTarget(null);
                await run(() => adminRestrict({ data: { userId: target.userId, days: Number(restrictDays) || 7 } }), tx("Supporter restricted"));
              }}
              className="h-10 rounded-xl bg-destructive px-4 text-xs font-bold text-destructive-foreground disabled:opacity-50"
            >
              {tx("Restrict supporter")}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}