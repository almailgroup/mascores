import { useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, CheckCheck, Inbox, Loader2, NotebookPen, RefreshCw, Send, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { listChatAdmins } from "@/lib/owner.functions";
import { PrivatePhotos } from "@/components/private-photos";
import { Empty, Face, PanelHead, Pill, Segmented, Spinner, actionBtn, actionDanger, actionPrimary, card } from "./kit";
import { inputCls } from "./ui";

export function AdminMessagesPanel({ isOwner = true }: { isOwner?: boolean }) {
  const { user } = useAuth();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const [filter, setFilter] = useState<"all" | "unread" | "chat">(isOwner ? "all" : "chat");
  const qc = useQueryClient();
  const messages = useInfiniteQuery({
    queryKey: ["admin-messages", user?.id, filter],
    enabled: !!user,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      if (!user) throw new Error("Sign in again");
      let query = supabase.from("admin_messages").select("*").eq("message_kind", filter === "chat" ? "chat" : "note").order("created_at", { ascending: false }).order("id", { ascending: false }).range(pageParam, pageParam + 29);
      if (filter === "chat") query = query.or(`recipient_id.eq.${user.id},sender_id.eq.${user.id}`);
      else query = query.eq("recipient_id", user.id);
      if (filter === "unread") query = query.is("read_at", null);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
    getNextPageParam: (last, pages) => last.length ? pages.reduce((total, page) => total + page.length, 0) : undefined,
  });
  const read = useMutation({
    mutationFn: async (id: string) => {
      if (!user) throw new Error("Sign in again");
      const { error } = await supabase.from("admin_messages").update({ read_at: new Date().toISOString() }).eq("id", id).eq("recipient_id", user.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ["admin-messages"] }), qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] })]);
    },
    onError: () => toast.error(label("Could not mark the message read", "تعذر تحديد الرسالة كمقروءة")),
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
      await Promise.all([qc.invalidateQueries({ queryKey: ["admin-messages"] }), qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] })]);
    },
    onError: () => toast.error(label("Could not send the answer", "تعذر إرسال الرد")),
  });
  const [recipient, setRecipient] = useState<{ id: string; name: string } | null>(null);
  const fetchChatAdmins = useServerFn(listChatAdmins);
  const chatAdmins = useQuery({
    queryKey: ["admin", "chat-admins"],
    enabled: isOwner && filter === "chat",
    queryFn: () => fetchChatAdmins(),
  });
  const refresh = async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: ["admin-messages"] }), qc.invalidateQueries({ queryKey: ["admin", "notes"] }), qc.invalidateQueries({ queryKey: ["admin", "note-replies"] }), qc.invalidateQueries({ queryKey: ["admin", "pending-counts"] })]);
  };
  const rows = messages.data?.pages.flat() ?? [];
  const adminName = new Map((chatAdmins.data ?? []).map((a) => [a.id, a.name]));
  return <div className="mx-auto max-w-2xl">
    <PanelHead icon={Inbox} title={label("Admin messages", "رسائل الإدارة")} subtitle={label("Private notes and conversations with the main admin — separate from Voice.", "ملاحظات ومحادثات خاصة مع المشرف الرئيسي — منفصلة عن فويس.")} action={<button type="button" className={actionBtn} disabled={messages.isFetching} onClick={() => void messages.refetch()}><RefreshCw className={`h-4 w-4 ${messages.isFetching ? "animate-spin" : ""}`} />{label("Refresh", "تحديث")}</button>} />
    <Segmented value={filter} onChange={setFilter} options={isOwner ? [{ key: "all", label: label("From notes", "من الملاحظات") }, { key: "unread", label: label("Unread", "غير مقروءة") }, { key: "chat", label: label("Messages", "الرسائل") }] : [{ key: "chat", label: label("Messages", "الرسائل") }]} />
    {filter === "chat" && <div className={`${card} mb-3`}>
      <p className="mb-2 text-sm font-semibold">{isOwner ? (recipient ? `${label("Message", "مراسلة")} ${recipient.name}` : label("Message an admin", "راسل مشرفاً")) : label("Message the main admin", "راسل المشرف الرئيسي")}</p>
      {isOwner && (
        <select
          aria-label={label("Choose an admin", "اختر مشرفاً")}
          className={`${inputCls} mb-2 text-base`}
          value={recipient?.id ?? ""}
          onChange={(e) => {
            const id = e.target.value;
            if (!id) { setRecipient(null); return; }
            setRecipient({ id, name: adminName.get(id) ?? label("Admin", "مشرف") });
          }}
        >
          <option value="">{label("Choose an admin…", "اختر مشرفاً…")}</option>
          {(chatAdmins.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}{a.username ? ` (@${a.username})` : ""}</option>)}
          {recipient && !adminName.has(recipient.id) && <option value={recipient.id}>{recipient.name}</option>}
        </select>
      )}
      {(!isOwner || recipient) && <AdminMessageComposer mode="chat" recipientId={recipient?.id} onSent={refresh} />}
    </div>}
    {messages.isLoading && <Spinner />}
    {messages.isError && <Empty icon={Inbox} title={label("Could not load messages", "تعذر تحميل الرسائل")} hint={label("Tap Refresh to try again.", "اضغط تحديث للمحاولة مجدداً.")} />}
    <div className="space-y-3">{rows.map((message) => <article key={message.id} className={`${card} ${!message.read_at ? "border-primary/35" : ""}`}>
      <header className="flex items-center gap-3">
        <Face src={message.sender_avatar} name={message.sender_name} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-bold">
            {message.sender_id === user?.id
              ? (isOwner && message.message_kind === "chat"
                ? `${label("You", "أنت")} → ${adminName.get(message.recipient_id) ?? label("Admin", "مشرف")}`
                : label("You", "أنت"))
              : message.sender_name}
          </h3>
          {message.sender_username && message.sender_id !== user?.id && <p className="truncate text-xs text-muted-foreground" dir="ltr">@{message.sender_username}</p>}
        </div>
        {!message.read_at && <Pill tone="primary">{label("New", "جديدة")}</Pill>}
      </header>
      <div className="mt-3 rounded-2xl border border-primary/15 border-s-4 border-s-primary bg-primary/5 p-3">
        <div className="mb-2 flex items-center gap-2 text-xs font-bold text-primary"><NotebookPen className="h-4 w-4" />{label(message.message_kind === "chat" ? "Message" : "From notes", message.message_kind === "chat" ? "رسالة" : "من الملاحظات")}</div>
        {message.body && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.body}</p>}
        <PrivatePhotos bucket="admin-notes" paths={message.photo_paths} className="mt-3" />
      </div>
      {message.message_kind === "note" && isOwner && <div className="mt-3 rounded-2xl bg-muted/50 p-2.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
          <span className="text-xs font-bold">{label("Send back an answer", "أرسل رداً")}</span>
          {message.response === "completed" && <Pill tone="success"><Check className="h-3 w-3" />{label("Request complete", "تم تنفيذ الطلب")}</Pill>}
          {message.response === "declined" && <Pill tone="danger"><X className="h-3 w-3" />{label("Declined", "مرفوض")}</Pill>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={`${actionPrimary} min-w-0 ${message.response === "completed" ? "opacity-60" : ""}`} disabled={answer.isPending || message.response === "completed"} onClick={() => answer.mutate({ id: message.id, response: "completed" })}>
            {answer.isPending && answer.variables?.id === message.id && answer.variables.response === "completed" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Check className="h-4 w-4 shrink-0" />}<span className="truncate">{label("Request complete", "تم تنفيذ الطلب")}</span>
          </button>
          <button type="button" className={`${actionDanger} min-w-0 ${message.response === "declined" ? "opacity-60" : ""}`} disabled={answer.isPending || message.response === "declined"} onClick={() => answer.mutate({ id: message.id, response: "declined" })}>
            {answer.isPending && answer.variables?.id === message.id && answer.variables.response === "declined" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <X className="h-4 w-4 shrink-0" />}<span className="truncate">{label("Declined", "مرفوض")}</span>
          </button>
        </div>
      {message.reply_text && <p className="mt-3 whitespace-pre-wrap break-words text-sm">{message.reply_text}</p>}
        <AdminMessageComposer mode="note" messageId={message.id} onSent={refresh} />
      </div>}
      {message.message_kind === "chat" && isOwner && <button type="button" className={`${actionBtn} mt-3`} onClick={() => { const id = message.sender_id === user?.id ? message.recipient_id : message.sender_id; setRecipient({ id, name: message.sender_id === user?.id ? (adminName.get(id) ?? label("Admin", "مشرف")) : message.sender_name }); }}>{label("Reply", "رد")}</button>}
      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <time dateTime={message.created_at} className="text-xs text-muted-foreground">{new Date(message.created_at).toLocaleString(lang === "ar" ? "ar" : "en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
        {message.sender_id === user?.id ? <span className="text-xs text-muted-foreground">{label("Sent", "تم الإرسال")}</span> : message.read_at ? <span className="flex items-center gap-1 text-xs text-muted-foreground"><CheckCheck className="h-4 w-4" />{label("Read", "مقروءة")}</span> : <button type="button" className={actionBtn} disabled={read.isPending} onClick={() => read.mutate(message.id)}>{read.isPending && read.variables === message.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}{label("Mark as read", "تحديد كمقروءة")}</button>}
      </footer>
    </article>)}</div>
    {!messages.isLoading && !messages.isError && rows.length === 0 && <Empty icon={Inbox} title={label(filter === "unread" ? "No unread messages" : "No admin messages yet", filter === "unread" ? "لا توجد رسائل غير مقروءة" : "لا توجد رسائل إدارة بعد")} hint={label(filter === "chat" ? "Your private conversation appears here." : "Forwarded notes will appear here with their photos.", filter === "chat" ? "تظهر محادثتك الخاصة هنا." : "ستظهر الملاحظات المرسلة هنا مع صورها.")} />}
    {messages.hasNextPage && <button type="button" className={`${actionBtn} mt-4 w-full`} disabled={messages.isFetchingNextPage} onClick={() => void messages.fetchNextPage()}>{label("Load more", "عرض المزيد")}</button>}
  </div>;
}

function AdminMessageComposer({ mode, messageId, recipientId, onSent }: { mode: "note" | "chat"; messageId?: string; recipientId?: string; onSent: () => Promise<void> }) {
  const { lang } = useI18n();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: async () => {
      if (mode === "note") {
        if (!messageId) throw new Error("Choose a note");
        const { error } = await supabase.rpc("reply_admin_note", { _message: messageId, _body: text.trim() });
        if (error) throw error;
      } else {
        const { error } = await supabase.rpc("send_admin_chat", { _body: text.trim(), ...(recipientId ? { _recipient: recipientId } : {}) });
        if (error) throw error;
      }
    },
    onSuccess: async () => { setText(""); toast.success(mode === "chat" ? label("Message sent", "تم إرسال الرسالة") : label("Reply sent", "تم إرسال الرد")); await onSent(); },
    onError: () => toast.error(mode === "chat" ? label("Could not send the message", "تعذر إرسال الرسالة") : label("Could not send the reply", "تعذر إرسال الرد")),
  });
  return <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); if (text.trim() && !send.isPending) send.mutate(); }}>
    <textarea aria-label={label(mode === "note" ? "Reply to note" : "Message text", mode === "note" ? "الرد على الملاحظة" : "نص الرسالة")} placeholder={label(mode === "note" ? "Write a reply — it appears on their note…" : "Write a message…", mode === "note" ? "اكتب رداً — يظهر على ملاحظته…" : "اكتب رسالة…")} className="min-h-20 w-full rounded-xl border border-border bg-background p-3 text-base" maxLength={10000} value={text} onChange={(event) => setText(event.target.value)} disabled={send.isPending} />
    <button type="submit" className={actionPrimary} disabled={!text.trim() || send.isPending}>{send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{label(mode === "note" ? "Send reply to Notes" : "Send message", mode === "note" ? "إرسال الرد إلى الملاحظات" : "إرسال الرسالة")}</button>
  </form>;
}
