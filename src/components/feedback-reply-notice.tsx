import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MessageCircleReply } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { isUnseenReply } from "@/lib/feedback-reply";

const seenKey = (userId: string) => `mas-feedback-reply-seen:${userId}`;

/** Pops up once when the owner has answered this person's feedback. */
export function FeedbackReplyNotice() {
  const { user } = useAuth();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const [open, setOpen] = useState(false);
  const latest = useQuery({
    enabled: !!user,
    queryKey: ["feedback-latest-reply", user?.id],
    refetchInterval: 120_000,
    queryFn: async () => {
      const { data } = await supabase.from("app_feedback").select("id,message,admin_reply,replied_at")
        .eq("user_id", user!.id).not("message", "like", "APPEAL:%").not("replied_at", "is", null)
        .order("replied_at", { ascending: false }).limit(1).maybeSingle();
      return data ?? null;
    },
  });
  const reply = latest.data;
  useEffect(() => {
    if (!user || !reply) return;
    if (isUnseenReply(reply.replied_at, window.localStorage.getItem(seenKey(user.id)))) setOpen(true);
  }, [user, reply]);
  if (!open || !user || !reply || typeof document === "undefined") return null;
  const close = () => { window.localStorage.setItem(seenKey(user.id), reply.replied_at ?? new Date().toISOString()); setOpen(false); };
  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-foreground/50 p-5 backdrop-blur-sm animate-in fade-in duration-200" onClick={close}>
      <div role="dialog" aria-modal="true" aria-label={label("Reply to your feedback", "رد على ملاحظتك")} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-border bg-card p-5 shadow-2xl animate-in zoom-in-95 slide-in-from-bottom-3 duration-200">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary"><MessageCircleReply className="h-6 w-6" /></div>
        <h2 className="mt-3 text-center text-base font-bold">{label("MaScores replied to you", "رد ماسكورز عليك")}</h2>
        <p className="mt-3 line-clamp-2 rounded-2xl bg-muted/60 p-3 text-xs text-muted-foreground">{reply.message}</p>
        <p className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-primary/10 p-3 text-sm">{reply.admin_reply}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={close} className="h-11 rounded-2xl border border-border text-sm font-semibold">{label("OK", "تم")}</button>
          <Link to="/feedback/$id" params={{ id: reply.id }} onClick={close} className="grid h-11 place-items-center rounded-2xl bg-primary text-sm font-bold text-primary-foreground">{label("Open request", "فتح الطلب")}</Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}
