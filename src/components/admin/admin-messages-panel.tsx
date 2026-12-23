import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, CheckCheck, ChevronLeft, Inbox, Loader2, NotebookPen, Send, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { listChatAdmins } from "@/lib/owner.functions";
import { PrivatePhotos } from "@/components/private-photos";
import { Empty, Face, PanelHead, Pill, Segmented, Spinner, actionBtn, actionDanger, actionPrimary, card } from "./kit";

type Peer = { id: string; name: string; avatar: string | null };

/**
 * One private conversation per admin, laid out like a chat app. Forwarded notes sit in the same
 * thread with a "Notes" label; the main admin picks a conversation, a helper only has the one
 * with the main admin.
 */
export function AdminMessagesPanel({ isOwner = true }: { isOwner?: boolean }) {
  const { lang } = useI18n();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const [peer, setPeer] = useState<Peer | null>(null);
  const [filter, setFilter] = useState<"all" | "unread" | "chat">(isOwner ? "all" : "chat");
  // A helper only has the one chat with the main admin; the main admin also keeps the notes inbox.
  if (!isOwner) return <Thread peer={{ id: "", name: label("Main admin", "المشرف الرئيسي"), avatar: null }} isOwner={false} />;
  return <div className="mx-auto max-w-2xl">
    <PanelHead icon={Inbox} title={label("Admin messages", "رسائل الإدارة")} subtitle={label("Notes from admins and your private chats with them.", "ملاحظات المشرفين ومحادثاتك الخاصة معهم.")} />
    <Segmented value={filter} onChange={setFilter} options={[{ key: "all", label: label("From notes", "من الملاحظات") }, { key: "unread", label: label("Unread", "غير مقروءة") }, { key: "chat", label: label("Messages", "الرسائل") }]} />
    {filter !== "chat" ? <NoteInbox unreadOnly={filter === "unread"} /> : peer ? <Thread peer={peer} isOwner onBack={() => setPeer(null)} /> : <Conversations onOpen={setPeer} />}
  </div>;
}

/** Forwarded notes as cards. A written reply leaves here and lands in that admin's Messages chat. */
function NoteInbox({ unreadOnly }: { unreadOnly: boolean }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const notes = useInfiniteQuery({
    queryKey: ["admin-messages", user?.id, "notes", unreadOnly],
    enabled: !!user,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      let query = supabase.from("admin_messages").select("*").eq("message_kind", "note").eq("recipient_id", user!.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(pageParam, pageParam + 29);
      if (unreadOnly) query = query.is("read_at", null);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (last, pages) => last.length === 30 ? pages.reduce((total, page) => total + page.length, 0) : undefined,
  });
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["admin-messages"] }), qc.invalidateQueries({ queryKey: ["admin", "notes"] }), qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] })]);
  const read = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("admin_messages").update({ read_at: new Date().toISOString() }).eq("id", id).eq("recipient_id", user!.id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: () => toast.error(label("Could not mark the message read", "تعذر تحديد الرسالة كمقروءة")),
  });
  // The answer goes back to the admin who sent the note: he sees it on his note and gets a phone alert.
  const answer = useMutation({
    mutationFn: async (input: { id: string; response: "completed" | "declined" }) => {
      const { error } = await supabase.rpc("respond_admin_message", { _message: input.id, _response: input.response });
      if (error) throw error;
      return input.response;
    },
    onSuccess: async (response) => { toast.success(response === "completed" ? label("Sent back: request complete", "تم الإرسال: تم تنفيذ الطلب") : label("Sent back: request declined", "تم الإرسال: تم رفض الطلب")); await refresh(); },
    onError: () => toast.error(label("Could not send the answer", "تعذر إرسال الرد")),
  });
  const reply = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("reply_admin_note", { _message: id, _body: (drafts[id] ?? "").trim() });
      if (error) throw error;
      return id;
    },
    onSuccess: async (id) => { setDrafts((all) => ({ ...all, [id]: "" })); toast.success(label("Reply sent — it is in Messages", "تم إرسال الرد — تجده في الرسائل")); await refresh(); },
    onError: () => toast.error(label("Could not send the reply", "تعذر إرسال الرد")),
  });
  const rows = notes.data?.pages.flat() ?? [];
  return <>
    {notes.isLoading && <Spinner />}
    {notes.isError && <Empty icon={Inbox} title={label("Could not load messages", "تعذر تحميل الرسائل")} />}
    {!notes.isLoading && !notes.isError && rows.length === 0 && <Empty icon={Inbox} title={unreadOnly ? label("No unread messages", "لا توجد رسائل غير مقروءة") : label("No admin messages yet", "لا توجد رسائل إدارة بعد")} hint={label("Forwarded notes will appear here with their photos.", "ستظهر الملاحظات المرسلة هنا مع صورها.")} />}
    <div className="space-y-3">{rows.map((message) => <article key={message.id} className={`${card} ${!message.read_at ? "border-primary/35" : ""}`}>
      <header className="flex items-center gap-3">
        <Face src={message.sender_avatar} name={message.sender_name} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-bold">{message.sender_name}</h3>
          {message.sender_username && <p className="truncate text-xs text-muted-foreground" dir="ltr">@{message.sender_username}</p>}
        </div>
        {!message.read_at && <Pill tone="primary">{label("New", "جديدة")}</Pill>}
      </header>
      <div className="mt-3 rounded-2xl border border-primary/15 border-s-4 border-s-primary bg-primary/5 p-3">
        <div className="mb-2 flex items-center gap-2 text-xs font-bold text-primary"><NotebookPen className="h-4 w-4" />{label("From notes", "من الملاحظات")}</div>
        {message.body && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.body}</p>}
        <PrivatePhotos bucket="admin-notes" paths={message.photo_paths} className="mt-3" />
      </div>
      <div className="mt-3 rounded-2xl bg-muted/50 p-2.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
          <span className="text-xs font-bold">{label("Send back an answer", "أرسل رداً")}</span>
          {message.response === "completed" && <Pill tone="success"><Check className="h-3 w-3" />{label("Request complete", "تم تنفيذ الطلب")}</Pill>}
          {message.response === "declined" && <Pill tone="danger"><X className="h-3 w-3" />{label("Declined", "مرفوض")}</Pill>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={`${actionPrimary} min-w-0 ${message.response === "completed" ? "opacity-60" : ""}`} disabled={answer.isPending || message.response === "completed"} onClick={() => answer.mutate({ id: message.id, response: "completed" })}><Check className="h-4 w-4 shrink-0" /><span className="truncate">{label("Request complete", "تم تنفيذ الطلب")}</span></button>
          <button type="button" className={`${actionDanger} min-w-0 ${message.response === "declined" ? "opacity-60" : ""}`} disabled={answer.isPending || message.response === "declined"} onClick={() => answer.mutate({ id: message.id, response: "declined" })}><X className="h-4 w-4 shrink-0" /><span className="truncate">{label("Declined", "مرفوض")}</span></button>
        </div>
        <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); if ((drafts[message.id] ?? "").trim() && !reply.isPending) reply.mutate(message.id); }}>
          <textarea aria-label={label("Reply to note", "الرد على الملاحظة")} placeholder={label("Write a reply — it goes to their Messages…", "اكتب رداً — يصله في الرسائل…")} className="min-h-20 w-full rounded-xl border border-border bg-background p-3 text-base" maxLength={10000} value={drafts[message.id] ?? ""} onChange={(event) => setDrafts((all) => ({ ...all, [message.id]: event.target.value }))} disabled={reply.isPending} />
          <button type="submit" className={actionPrimary} disabled={!(drafts[message.id] ?? "").trim() || reply.isPending}>{reply.isPending && reply.variables === message.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{label("Send reply to Messages", "إرسال الرد إلى الرسائل")}</button>
        </form>
      </div>
      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <time dateTime={message.created_at} className="text-xs text-muted-foreground">{new Date(message.created_at).toLocaleString(lang === "ar" ? "ar" : "en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
        {message.read_at ? <span className="flex items-center gap-1 text-xs text-muted-foreground"><CheckCheck className="h-4 w-4" />{label("Read", "مقروءة")}</span> : <button type="button" className={actionBtn} disabled={read.isPending} onClick={() => read.mutate(message.id)}><CheckCheck className="h-4 w-4" />{label("Mark as read", "تحديد كمقروءة")}</button>}
      </footer>
    </article>)}</div>
    {notes.hasNextPage && <button type="button" className={`${actionBtn} mt-4 w-full`} disabled={notes.isFetchingNextPage} onClick={() => void notes.fetchNextPage()}>{label("Load more", "عرض المزيد")}</button>}
  </>;
}

function shortTime(value: string, lang: string) {
  const date = new Date(value);
  const sameDay = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(lang === "ar" ? "ar" : "en-GB", sameDay ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function Conversations({ onOpen }: { onOpen: (peer: Peer) => void }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const fetchChatAdmins = useServerFn(listChatAdmins);
  const admins = useQuery({ queryKey: ["admin", "chat-admins"], queryFn: () => fetchChatAdmins() });
  const recent = useQuery({
    queryKey: ["admin-messages", user?.id, "recent"],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("admin_messages").select("id,sender_id,recipient_id,sender_name,sender_avatar,body,message_kind,created_at,read_at")
        .or(`recipient_id.eq.${user!.id},sender_id.eq.${user!.id}`).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(300);
      if (error) throw error;
      return data ?? [];
    },
  });
  const list = useMemo(() => {
    const byPeer = new Map<string, { peer: Peer; last: NonNullable<typeof recent.data>[number] | null; unread: number }>();
    for (const admin of admins.data ?? []) byPeer.set(admin.id, { peer: { id: admin.id, name: admin.name, avatar: null }, last: null, unread: 0 });
    for (const row of recent.data ?? []) {
      const mine = row.sender_id === user?.id;
      const id = mine ? row.recipient_id : row.sender_id;
      const entry = byPeer.get(id) ?? { peer: { id, name: label("Admin", "مشرف"), avatar: null }, last: null, unread: 0 };
      if (!mine) { entry.peer = { ...entry.peer, name: byPeer.has(id) ? entry.peer.name : row.sender_name, avatar: entry.peer.avatar ?? row.sender_avatar }; if (!row.read_at && row.message_kind === "chat") entry.unread += 1; }
      entry.last ??= row;
      byPeer.set(id, entry);
    }
    return [...byPeer.values()].sort((a, b) => (b.last?.created_at ?? "").localeCompare(a.last?.created_at ?? "") || a.peer.name.localeCompare(b.peer.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admins.data, recent.data, user?.id, lang]);
  return <div>
    {(admins.isLoading || recent.isLoading) && <Spinner />}
    {recent.isError && <Empty icon={Inbox} title={label("Could not load messages", "تعذر تحميل الرسائل")} />}
    {!admins.isLoading && !recent.isLoading && list.length === 0 && <Empty icon={Inbox} title={label("No admins to message yet", "لا يوجد مشرفون للمراسلة بعد")} />}
    <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
      {list.map(({ peer, last, unread }) => <button key={peer.id} type="button" onClick={() => onOpen(peer)} className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 text-start hover:bg-muted/50">
        <Face src={peer.avatar} name={peer.name} className="h-11 w-11" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold">{peer.name}</span>
          <span className={`flex items-center gap-1 truncate text-xs ${unread ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
            {last ? <>
              {last.message_kind === "note" && <NotebookPen className="h-3 w-3 shrink-0 text-primary" />}
              <span className="truncate">{last.sender_id === user?.id ? `${label("You", "أنت")}: ` : ""}{last.body.trim() || label("Photo", "صورة")}</span>
            </> : label("Tap to start a chat", "اضغط لبدء محادثة")}
          </span>
        </span>
        <span className="flex flex-col items-end gap-1">
          {last && <span className="text-[0.65rem] text-muted-foreground">{shortTime(last.created_at, lang)}</span>}
          {unread > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[0.65rem] font-bold text-primary-foreground">{unread}</span>}
        </span>
      </button>)}
    </div>
  </div>;
}

function Thread({ peer, isOwner, onBack }: { peer: Peer; isOwner: boolean; onBack?: () => void }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const messages = useInfiniteQuery({
    queryKey: ["admin-messages", user?.id, "thread", peer.id],
    enabled: !!user,
    initialPageParam: 0,
    refetchInterval: 20_000,
    queryFn: async ({ pageParam }) => {
      const me = user!.id;
      // A helper's only conversation is with the main admin; the main admin opens one admin at a time.
      const scope = peer.id ? `and(sender_id.eq.${peer.id},recipient_id.eq.${me}),and(sender_id.eq.${me},recipient_id.eq.${peer.id})` : `recipient_id.eq.${me},sender_id.eq.${me}`;
      const { data, error } = await supabase.from("admin_messages").select("*").or(scope).order("created_at", { ascending: false }).order("id", { ascending: false }).range(pageParam, pageParam + 29);
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (last, pages) => last.length === 30 ? pages.reduce((total, page) => total + page.length, 0) : undefined,
  });
  const rows = useMemo(() => (messages.data?.pages.flat() ?? []).slice().reverse(), [messages.data]);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["admin-messages"] }), qc.invalidateQueries({ queryKey: ["admin", "notes"] }), qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] })]);

  // Opening the chat reads it, like any chat app.
  const unreadIds = rows.filter((row) => row.recipient_id === user?.id && !row.read_at && (row.message_kind === "chat" || !isOwner)).map((row) => row.id).join(",");
  useEffect(() => {
    if (!unreadIds || !user) return;
    void supabase.from("admin_messages").update({ read_at: new Date().toISOString() }).in("id", unreadIds.split(",")).eq("recipient_id", user.id)
      .then(({ error }) => { if (!error) void refresh(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unreadIds, user?.id]);
  const newest = rows[rows.length - 1]?.id;
  useEffect(() => { if (stick.current) endRef.current?.scrollIntoView({ block: "nearest" }); }, [newest]);

  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("send_admin_chat", { _body: text.trim(), ...(peer.id ? { _recipient: peer.id } : {}) });
      if (error) throw error;
    },
    onSuccess: async () => { setText(""); stick.current = true; await refresh(); },
    onError: () => toast.error(label("Could not send the message", "تعذر إرسال الرسالة")),
  });
  // The answer goes back to the admin who sent the note: he sees it on his note and gets a phone alert.
  const answer = useMutation({
    mutationFn: async (input: { id: string; response: "completed" | "declined" }) => {
      const { error } = await supabase.rpc("respond_admin_message", { _message: input.id, _response: input.response });
      if (error) throw error;
      return input.response;
    },
    onSuccess: async (response) => {
      toast.success(response === "completed" ? label("Sent back: request complete", "تم الإرسال: تم تنفيذ الطلب") : label("Sent back: request declined", "تم الإرسال: تم رفض الطلب"));
      await refresh();
    },
    onError: () => toast.error(label("Could not send the answer", "تعذر إرسال الرد")),
  });

  return <div className="mx-auto flex max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card">
    <header className="flex items-center gap-2 border-b border-border px-2 py-2">
      {onBack && <button type="button" aria-label={label("Back to chats", "العودة للمحادثات")} onClick={onBack} className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-muted"><ChevronLeft className="h-5 w-5 rtl:rotate-180" /></button>}
      <Face src={peer.avatar} name={peer.name} className="h-9 w-9" />
      <h2 className="min-w-0 flex-1 truncate text-sm font-bold">{peer.name}</h2>
    </header>
    <div className="h-[58dvh] space-y-2 overflow-y-auto overscroll-contain bg-muted/30 px-3 py-3" onScroll={(event) => { const el = event.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
      {messages.hasNextPage && <button type="button" className={`${actionBtn} mx-auto`} disabled={messages.isFetchingNextPage} onClick={() => { stick.current = false; void messages.fetchNextPage(); }}>{label("Earlier messages", "رسائل أقدم")}</button>}
      {messages.isLoading && <Spinner />}
      {messages.isError && <p className="py-6 text-center text-sm text-muted-foreground">{label("Could not load messages", "تعذر تحميل الرسائل")}</p>}
      {!messages.isLoading && !messages.isError && rows.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">{label("No messages yet — say hello.", "لا توجد رسائل بعد — ابدأ المحادثة.")}</p>}
      {rows.map((message) => {
        const mine = message.sender_id === user?.id;
        const note = message.message_kind === "note";
        return <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
          <div className={`max-w-[85%] rounded-2xl px-3 py-2 shadow-xs ${mine ? "rounded-ee-md bg-primary text-primary-foreground" : "rounded-es-md bg-background"}`}>
            {note && <div className={`mb-1 flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-wide ${mine ? "text-primary-foreground/80" : "text-primary"}`}><NotebookPen className="h-3 w-3" />{label("Notes", "ملاحظات")}</div>}
            {message.body && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.body}</p>}
            <PrivatePhotos bucket="admin-notes" paths={message.photo_paths} className="mt-2" />
            {note && (message.response || (isOwner && !mine)) && <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {message.response === "completed" && <Pill tone="success"><Check className="h-3 w-3" />{label("Request complete", "تم تنفيذ الطلب")}</Pill>}
              {message.response === "declined" && <Pill tone="danger"><X className="h-3 w-3" />{label("Declined", "مرفوض")}</Pill>}
              {isOwner && !mine && message.response !== "completed" && <button type="button" className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground disabled:opacity-50" disabled={answer.isPending} onClick={() => answer.mutate({ id: message.id, response: "completed" })}><Check className="h-3 w-3" />{label("Request complete", "تم تنفيذ الطلب")}</button>}
              {isOwner && !mine && message.response !== "declined" && <button type="button" className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-bold text-destructive disabled:opacity-50" disabled={answer.isPending} onClick={() => answer.mutate({ id: message.id, response: "declined" })}><X className="h-3 w-3" />{label("Declined", "مرفوض")}</button>}
            </div>}
            <div className={`mt-1 flex items-center justify-end gap-1 text-[0.65rem] ${mine ? "text-primary-foreground/75" : "text-muted-foreground"}`}>
              <time dateTime={message.created_at}>{shortTime(message.created_at, lang)}</time>
              {mine && (message.read_at ? <CheckCheck className="h-3.5 w-3.5" aria-label={label("Read", "مقروءة")} /> : <Check className="h-3.5 w-3.5" aria-label={label("Sent", "تم الإرسال")} />)}
            </div>
          </div>
        </div>;
      })}
      <div ref={endRef} />
    </div>
    <form className="flex items-end gap-2 border-t border-border p-2" onSubmit={(event) => { event.preventDefault(); if (text.trim() && !send.isPending) send.mutate(); }}>
      <textarea aria-label={label("Message text", "نص الرسالة")} placeholder={label("Message", "رسالة")} rows={1} maxLength={10000} value={text} onChange={(event) => setText(event.target.value)} disabled={send.isPending} className="max-h-32 min-h-11 flex-1 resize-none rounded-3xl border border-border bg-background px-4 py-2.5 text-base [field-sizing:content]" />
      <button type="submit" aria-label={label("Send message", "إرسال الرسالة")} disabled={!text.trim() || send.isPending} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-50">{send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />}</button>
    </form>
  </div>;
}
