import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, LogIn } from "lucide-react";
import { AppShell, BackButton, LoadingSkeleton } from "@/components/app-shell";
import { BrandLogo } from "@/components/brand-logo";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { PrivatePhotos } from "@/components/private-photos";

export const Route = createFileRoute("/feedback/$id")({
  head: () => ({
    meta: [
      { title: "Your request — MaScores" },
      { name: "description", content: "Your message to MaScores and the reply." },
      { property: "og:title", content: "Your request — MaScores" },
      { property: "og:description", content: "Your message to MaScores and the reply." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FeedbackRequest,
});

function FeedbackRequest() {
  const { id } = Route.useParams();
  const { user, loading } = useAuth();
  const { lang } = useI18n();
  const say = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const request = useQuery({
    enabled: !!user,
    queryKey: ["my-feedback", user?.id, id],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_feedback").select("id,message,admin_reply,created_at,replied_at,photo_paths")
        .eq("id", id).eq("user_id", user?.id ?? "").maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const stamp = (iso: string) => new Date(iso).toLocaleString(lang === "ar" ? "ar" : "en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const row = request.data;

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl">
        <div className="mb-3"><BackButton /></div>
        {loading || (user && request.isLoading) ? <LoadingSkeleton count={2} className="h-28" /> : !user ? (
          <div className="rounded-3xl border border-border bg-card p-6 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary"><LogIn className="h-5 w-5" /></span>
            <p className="mt-3 text-sm text-muted-foreground">{say("Sign in to read this request.", "سجّل الدخول لقراءة هذا الطلب.")}</p>
            <Link to="/auth" search={{ redirect: "/feedback" }} className="mt-3 inline-grid h-11 place-items-center rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground">{say("Sign in", "تسجيل الدخول")}</Link>
          </div>
        ) : !row ? (
          <div className="rounded-3xl border border-border bg-card p-6 text-center">
            <p className="text-sm text-muted-foreground">{say("This request could not be found.", "تعذر العثور على هذا الطلب.")}</p>
            <Link to="/feedback" className="mt-3 inline-grid h-11 place-items-center rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground">{say("My requests", "طلباتي")}</Link>
          </div>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-border bg-card">
            <div className="flex items-center justify-between gap-3 border-b border-border bg-primary/5 px-5 py-4">
              <h1 className="text-lg font-black tracking-tight">{say("Your request", "طلبك")}</h1>
              <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${row.admin_reply ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>
                {row.admin_reply ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />} {row.admin_reply ? say("Answered", "تم الرد") : say("Waiting for a reply", "بانتظار الرد")}
              </span>
            </div>
            <div className="space-y-5 p-5">
              <div className="ms-auto max-w-[88%]">
                <div className="mb-1 text-end text-[0.68rem] font-semibold text-muted-foreground">{say("You", "أنت")} · {stamp(row.created_at)}</div>
                <p className="whitespace-pre-wrap break-words rounded-3xl rounded-ee-md bg-primary p-4 text-sm text-primary-foreground">{row.message}</p>
                <PrivatePhotos bucket="feedback-photos" paths={row.photo_paths ?? []} className="mt-2" />
              </div>
              {row.admin_reply ? (
                <div className="max-w-[88%]">
                  <div className="mb-1 flex items-center gap-1.5 text-[0.68rem] font-semibold text-muted-foreground">
                    <BrandLogo showWordmark={false} className="h-5 w-5 object-contain" /> MaScores{row.replied_at ? ` · ${stamp(row.replied_at)}` : ""}
                  </div>
                  <p className="whitespace-pre-wrap break-words rounded-3xl rounded-ss-md bg-muted p-4 text-sm">{row.admin_reply}</p>
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">{say("We have your message. The reply will appear here and as a pop-up.", "وصلتنا رسالتك. سيظهر الرد هنا وكنافذة منبثقة.")}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
