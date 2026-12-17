import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, ImagePlus, Loader2, MessageSquareText, Plus, Send, X } from "lucide-react";
import { AppShell, BackButton, LoadingSkeleton } from "@/components/app-shell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { uploadPrivatePhotos } from "@/components/private-photos";

export const Route = createFileRoute("/feedback/")({
  head: () => ({
    meta: [
      { title: "Feedback and requests — MaScores" },
      { name: "description", content: "Send MaScores your feedback and follow the replies to your requests." },
      { property: "og:title", content: "Feedback and requests — MaScores" },
      { property: "og:description", content: "Send MaScores your feedback and follow the replies to your requests." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FeedbackPage,
});

type Row = { id: string; message: string; admin_reply: string | null; created_at: string; replied_at: string | null; photo_paths: string[] | null };
const OWNER_EMAIL = "info@mascores.live";

function FeedbackPage() {
  const { user } = useAuth();
  const { lang } = useI18n();
  const say = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const qc = useQueryClient();
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);

  const requests = useQuery({
    enabled: !!user,
    queryKey: ["my-feedback", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_feedback").select("id,message,admin_reply,created_at,replied_at,photo_paths")
        .eq("user_id", user?.id ?? "").not("message", "like", "APPEAL:%").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const send = async () => {
    if (!message.trim() || sending) return;
    setSending(true); setProblem("");
    try {
      let paths: string[] = [];
      if (user && photos.length > 0) {
        try { paths = await uploadPrivatePhotos("feedback-photos", user.id, photos); }
        catch { setProblem(say("The photos could not be uploaded. Try again or send without them.", "تعذر رفع الصور. حاول مرة أخرى أو أرسل بدونها.")); return; }
      }
      const { error } = await supabase.from("app_feedback").insert({ message: message.trim(), user_id: user?.id ?? null, email: user?.email ?? null, photo_paths: paths } as never);
      if (error) { setProblem(say("Your message could not be sent. Try again.", "تعذر إرسال رسالتك. حاول مرة أخرى.")); return; }
      setMessage(""); setPhotos([]); setWriting(false); setSent(true);
      await qc.invalidateQueries({ queryKey: ["my-feedback"] });
    } finally { setSending(false); }
  };

  const list = requests.data ?? [];
  const answered = list.filter((row) => row.admin_reply).length;
  const day = (iso: string) => new Date(iso).toLocaleDateString(lang === "ar" ? "ar" : "en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl">
        <div className="mb-3"><BackButton /></div>
        <div className="overflow-hidden rounded-3xl border border-border bg-card">
          <div className="admin-hero p-5">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><MessageSquareText className="h-6 w-6" /></span>
            <h1 className="mt-3 text-2xl font-black tracking-tight">{say("Feedback and requests", "الملاحظات والطلبات")}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{say("Tell us what you like, what is missing or what went wrong. Replies appear here.", "أخبرنا بما يعجبك أو ما ينقص أو ما لم يعمل. الردود تظهر هنا.")}</p>
            {user && list.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {([[list.length, say("Sent", "مرسلة")], [answered, say("Answered", "تم الرد")], [list.length - answered, say("Waiting", "بانتظار الرد")]] as const).map(([value, text]) => (
                  <div key={text} className="rounded-2xl bg-background/70 p-2.5"><div className="text-lg font-black tabular-nums">{value}</div><div className="text-[0.68rem] font-semibold text-muted-foreground">{text}</div></div>
                ))}
              </div>
            )}
          </div>
          <div className="border-t border-border p-4">
            {!writing ? (
              <button type="button" onClick={() => { setWriting(true); setSent(false); }} className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-sm transition active:scale-[0.98]">
                <Plus className="h-4 w-4" /> {say("New message", "رسالة جديدة")}
              </button>
            ) : (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-sm font-bold">{say("New message", "رسالة جديدة")}</h2>
                  <button type="button" aria-label={say("Close", "إغلاق")} onClick={() => setWriting(false)} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>
                </div>
                <textarea autoFocus value={message} onChange={(e) => setMessage(e.target.value)} rows={5} maxLength={4000} placeholder={say("Write your message…", "اكتب رسالتك…")}
                  className="w-full rounded-2xl border border-border bg-muted/40 p-3.5 text-base outline-hidden transition focus:border-primary focus:bg-background" />
                <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  {user ? (
                    <div className="flex min-w-0 items-center gap-2">
                      <label className="inline-flex h-11 min-w-0 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-xs font-semibold">
                        <ImagePlus className="h-4 w-4 shrink-0 text-primary" /> <span className="truncate">{photos.length > 0 ? `${photos.length} ${say(photos.length === 1 ? "photo" : "photos", "صور")}` : say("Add photos", "أضف صوراً")}</span>
                        <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { setPhotos(Array.from(e.target.files ?? []).slice(0, 4)); setProblem(""); e.currentTarget.value = ""; }} />
                      </label>
                      {photos.length > 0 && <button type="button" onClick={() => setPhotos([])} className="shrink-0 text-xs font-semibold text-muted-foreground">{say("Remove", "إزالة")}</button>}
                    </div>
                  ) : <p className="text-[0.7rem] text-muted-foreground">{say("Sign in to attach photos and see replies.", "سجّل الدخول لإرفاق الصور ورؤية الردود.")}</p>}
                  <button type="button" disabled={!message.trim() || sending} onClick={() => void send()} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition active:scale-[0.97] disabled:opacity-50">
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />} {say("Send", "إرسال")}
                  </button>
                </div>
                {problem && <p className="mt-2 text-xs font-semibold text-destructive">{problem}</p>}
              </div>
            )}
            {sent && <p className="mt-3 rounded-2xl bg-success/15 p-3 text-xs font-semibold text-success">{say("Thank you — your message was sent.", "شكراً — تم إرسال رسالتك.")}</p>}
            <p className="mt-3 text-center text-[0.7rem] text-muted-foreground">{say("Or email", "أو راسلنا على")} <a href={`mailto:${OWNER_EMAIL}`} className="font-bold text-primary">{OWNER_EMAIL}</a></p>
          </div>
        </div>

        <h2 className="mb-2 mt-6 px-1 text-sm font-bold">{say("My requests", "طلباتي")}</h2>
        {!user ? (
          <div className="rounded-3xl border border-dashed border-border p-6 text-center">
            <p className="text-sm text-muted-foreground">{say("Sign in to keep your requests and read the replies.", "سجّل الدخول لحفظ طلباتك وقراءة الردود.")}</p>
            <Link to="/auth" search={{ redirect: "/feedback" }} className="mt-3 inline-grid h-11 place-items-center rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground">{say("Sign in", "تسجيل الدخول")}</Link>
          </div>
        ) : requests.isLoading ? <LoadingSkeleton count={3} className="h-20" /> : requests.isError ? (
          <p className="rounded-3xl border border-border p-5 text-center text-sm text-destructive">{say("Your requests could not be loaded.", "تعذر تحميل طلباتك.")}</p>
        ) : list.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{say("Messages you send appear here with the reply.", "الرسائل التي ترسلها تظهر هنا مع الرد.")}</p>
        ) : (
          <div className="space-y-2">
            {list.map((row) => (
              <Link key={row.id} to="/feedback/$id" params={{ id: row.id }} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-border bg-card p-4 transition active:scale-[0.99] hover:border-primary/40">
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-[0.68rem] text-muted-foreground">
                    <span className={`rounded-full px-2 py-0.5 font-bold ${row.admin_reply ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>{row.admin_reply ? say("Answered", "تم الرد") : say("Waiting", "بانتظار الرد")}</span>
                    <span>{day(row.created_at)}</span>
                    {(row.photo_paths?.length ?? 0) > 0 && <span className="inline-flex items-center gap-0.5"><ImagePlus className="h-3 w-3" />{row.photo_paths?.length}</span>}
                  </span>
                  <span className="mt-1.5 line-clamp-2 text-sm font-semibold">{row.message}</span>
                  {row.admin_reply && <span className="mt-1 line-clamp-1 text-xs text-primary">{say("MaScores:", "MaScores:")} {row.admin_reply}</span>}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
