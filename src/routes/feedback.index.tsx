import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, ImagePlus, MessageSquareText, PenLine } from "lucide-react";
import { AppShell, BackButton, LoadingSkeleton } from "@/components/app-shell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/feedback/")({
  head: () => ({
    meta: [
      { title: "Feedback and requests — MaScores" },
      { name: "description", content: "Your MaScores requests and the replies to them." },
      { property: "og:title", content: "Feedback and requests — MaScores" },
      { property: "og:description", content: "Your MaScores requests and the replies to them." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FeedbackPage,
});

type Row = { id: string; message: string; admin_reply: string | null; created_at: string; replied_at: string | null; photo_paths: string[] | null };

function FeedbackPage() {
  const { user } = useAuth();
  const { lang } = useI18n();
  const say = (en: string, ar: string) => (lang === "ar" ? ar : en);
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
            <p className="mt-1 text-sm text-muted-foreground">{say("Your requests and our replies. Tap one to open it.", "طلباتك وردودنا. اضغط على أي طلب لفتحه.")}</p>
            {user && list.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {([[list.length, say("Sent", "مرسلة")], [answered, say("Answered", "تم الرد")], [list.length - answered, say("Waiting", "بانتظار الرد")]] as const).map(([value, text]) => (
                  <div key={text} className="rounded-2xl bg-background/70 p-2.5"><div className="text-lg font-black tabular-nums">{value}</div><div className="text-[0.68rem] font-semibold text-muted-foreground">{text}</div></div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mb-2 mt-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-1">
          <h2 className="text-sm font-bold">{say("My requests", "طلباتي")}</h2>
          <Link to="/settings" hash="feedback" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-bold text-primary"><PenLine className="h-3.5 w-3.5" /> {say("Write a message", "اكتب رسالة")}</Link>
        </div>
        {!user ? (
          <div className="rounded-3xl border border-dashed border-border p-6 text-center">
            <p className="text-sm text-muted-foreground">{say("Sign in to keep your requests and read the replies.", "سجّل الدخول لحفظ طلباتك وقراءة الردود.")}</p>
            <Link to="/auth" search={{ redirect: "/feedback" }} className="mt-3 inline-grid h-11 place-items-center rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground">{say("Sign in", "تسجيل الدخول")}</Link>
          </div>
        ) : requests.isLoading ? <LoadingSkeleton count={3} className="h-20" /> : requests.isError ? (
          <p className="rounded-3xl border border-border p-5 text-center text-sm text-destructive">{say("Your requests could not be loaded.", "تعذر تحميل طلباتك.")}</p>
        ) : list.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{say("Nothing sent yet. Write your message from Settings.", "لم ترسل شيئاً بعد. اكتب رسالتك من الإعدادات.")}</p>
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
