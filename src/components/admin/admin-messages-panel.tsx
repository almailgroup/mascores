import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCheck, Inbox, Loader2, NotebookPen, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { PrivatePhotos } from "@/components/private-photos";
import { Empty, Face, PanelHead, Pill, Segmented, Spinner, actionBtn, actionDanger, actionPrimary, card } from "./kit";

export function AdminMessagesPanel() {
  const { user } = useAuth();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => lang === "ar" ? ar : en;
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const qc = useQueryClient();
  const messages = useInfiniteQuery({
    queryKey: ["admin-messages", user?.id, filter],
    enabled: !!user,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      if (!user) throw new Error("Sign in again");
      let query = supabase.from("admin_messages").select("*").eq("recipient_id", user.id).order("created_at", { ascending: false }).order("id", { ascending: false }).range(pageParam, pageParam + 29);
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
  const rows = messages.data?.pages.flat() ?? [];
  return <div className="mx-auto max-w-2xl">
    <PanelHead icon={Inbox} title={label("Admin messages", "رسائل الإدارة")} subtitle={label("Notes sent to you by your admins. Private to the main admin — separate from Voice.", "ملاحظات أرسلها إليك المشرفون. خاصة بالمشرف الرئيسي ومنفصلة عن فويس.")} action={<button type="button" className={actionBtn} disabled={messages.isFetching} onClick={() => void messages.refetch()}><RefreshCw className={`h-4 w-4 ${messages.isFetching ? "animate-spin" : ""}`} />{label("Refresh", "تحديث")}</button>} />
    <Segmented value={filter} onChange={setFilter} options={[{ key: "all", label: label("All messages", "كل الرسائل") }, { key: "unread", label: label("Unread", "غير مقروءة") }]} />
    {messages.isLoading && <Spinner />}
    {messages.isError && <Empty icon={Inbox} title={label("Could not load messages", "تعذر تحميل الرسائل")} hint={label("Tap Refresh to try again.", "اضغط تحديث للمحاولة مجدداً.")} />}
    <div className="space-y-3">{rows.map((message) => <article key={message.id} className={`${card} ${!message.read_at ? "border-primary/35" : ""}`}>
      <header className="flex items-center gap-3">
        <Face src={message.sender_avatar} name={message.sender_name} />
        <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-bold">{message.sender_name}</h3>{message.sender_username && <p className="truncate text-xs text-muted-foreground" dir="ltr">@{message.sender_username}</p>}</div>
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
          <button type="button" className={`${actionPrimary} min-w-0 ${message.response === "completed" ? "opacity-60" : ""}`} disabled={answer.isPending || message.response === "completed"} onClick={() => answer.mutate({ id: message.id, response: "completed" })}>
            {answer.isPending && answer.variables?.id === message.id && answer.variables.response === "completed" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Check className="h-4 w-4 shrink-0" />}<span className="truncate">{label("Request complete", "تم تنفيذ الطلب")}</span>
          </button>
          <button type="button" className={`${actionDanger} min-w-0 ${message.response === "declined" ? "opacity-60" : ""}`} disabled={answer.isPending || message.response === "declined"} onClick={() => answer.mutate({ id: message.id, response: "declined" })}>
            {answer.isPending && answer.variables?.id === message.id && answer.variables.response === "declined" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <X className="h-4 w-4 shrink-0" />}<span className="truncate">{label("Declined", "مرفوض")}</span>
          </button>
        </div>
      </div>
      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <time dateTime={message.created_at} className="text-xs text-muted-foreground">{new Date(message.created_at).toLocaleString(lang === "ar" ? "ar" : "en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</time>
        {message.read_at ? <span className="flex items-center gap-1 text-xs text-muted-foreground"><CheckCheck className="h-4 w-4" />{label("Read", "مقروءة")}</span> : <button type="button" className={actionBtn} disabled={read.isPending} onClick={() => read.mutate(message.id)}>{read.isPending && read.variables === message.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}{label("Mark as read", "تحديد كمقروءة")}</button>}
      </footer>
    </article>)}</div>
    {!messages.isLoading && !messages.isError && rows.length === 0 && <Empty icon={Inbox} title={label(filter === "unread" ? "No unread messages" : "No admin messages yet", filter === "unread" ? "لا توجد رسائل غير مقروءة" : "لا توجد رسائل إدارة بعد")} hint={label("Forwarded notes will appear here with their photos.", "ستظهر الملاحظات المرسلة هنا مع صورها.")} />}
    {messages.hasNextPage && <button type="button" className={`${actionBtn} mt-4 w-full`} disabled={messages.isFetchingNextPage} onClick={() => void messages.fetchNextPage()}>{label("Load more", "عرض المزيد")}</button>}
  </div>;
}