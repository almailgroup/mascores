import { useState } from "react";
import { AlertTriangle, Check, Flag, Lock, MessageSquareWarning, ShieldAlert, UserRoundX } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useSignInAction } from "@/lib/sign-in-action";
import { useI18n } from "@/lib/i18n";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";

const REASONS = [
  { value: "spam", icon: MessageSquareWarning, en: "Spam", ar: "رسائل مزعجة", hintEn: "Repetitive links or unwanted promotion", hintAr: "روابط متكررة أو ترويج غير مرغوب" },
  { value: "harassment", icon: ShieldAlert, en: "Bullying or harassment", ar: "تنمر أو مضايقة", hintEn: "Abuse, threats, or targeted hostility", hintAr: "إساءة أو تهديد أو مضايقة" },
  { value: "inappropriate", icon: AlertTriangle, en: "Inappropriate content", ar: "محتوى غير لائق", hintEn: "Offensive language or unsafe material", hintAr: "ألفاظ مسيئة أو محتوى غير مناسب" },
  { value: "impersonation", icon: UserRoundX, en: "Impersonation", ar: "انتحال شخصية", hintEn: "Pretending to be another person or club", hintAr: "انتحال هوية شخص أو نادٍ آخر" },
  { value: "other", icon: Flag, en: "Something else", ar: "سبب آخر", hintEn: "Another issue our team should review", hintAr: "مشكلة أخرى تستدعي المراجعة" },
] as const;

export function SocialReport({ targetUserId, recordingId, commentId, compact = false }: { targetUserId: string; recordingId?: string; commentId?: string; compact?: boolean }) {
  const { user } = useAuth();
  const signIn = useSignInAction();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  const title = commentId
    ? label("Report comment", "الإبلاغ عن التعليق")
    : recordingId
      ? label("Report recording", "الإبلاغ عن التسجيل")
      : label("Report profile", "الإبلاغ عن الحساب");

  return (
    <>
      <Button
        variant={compact ? "ghost" : "outline"}
        size="icon"
        aria-label={label("Report", "إبلاغ")}
        title={label("Report", "إبلاغ")}
        onClick={() => { if (!user) { signIn(); return; } setOpen(true); }}
        className={compact ? "h-8 w-8 rounded-full text-muted-foreground hover:text-destructive" : "h-10 w-10 rounded-xl border-border/80 bg-card/80 text-muted-foreground transition hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"}
      >
        <Flag className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          overlayClassName="z-[149] bg-foreground/55 backdrop-blur-sm"
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="z-[150] max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border-border/80 bg-card p-6 shadow-2xl sm:p-7"
          aria-describedby="report-description"
        >
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
              <Flag className="h-5 w-5" />
            </span>
            <div className="min-w-0 text-start">
              <DialogTitle className="text-lg font-bold tracking-tight">{title}</DialogTitle>
              <DialogDescription id="report-description" className="mt-1 text-xs leading-relaxed">
                {label("Your report is confidential and reviewed by our moderation team.", "بلاغك سري ويتم مراجعته من فريق الإشراف.")}
              </DialogDescription>
            </div>
          </div>
          <form
            className="mt-2 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!user || busy) return;
              setBusy(true);
              const { error } = await supabase.from("social_reports").insert({
                reporter_id: user.id,
                target_user_id: targetUserId,
                recording_id: recordingId ?? null,
                comment_id: commentId ?? null,
                reason,
                details: details.trim() || null,
              });
              setBusy(false);
              if (error) {
                toast.error(label("Could not send report. Please try again.", "تعذر إرسال البلاغ. حاول مرة أخرى."));
                return;
              }
              setOpen(false);
              setDetails("");
              toast.success(label("Report submitted", "تم إرسال البلاغ"));
            }}
          >
            <fieldset className="space-y-2">
              <legend className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">{label("Select a reason", "اختر السبب")}</legend>
              {REASONS.map(({ value, icon: Icon, en, ar, hintEn, hintAr }) => {
                const selected = reason === value;
                return (
                  <label
                    key={value}
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-3 text-start transition ${selected ? "border-primary bg-primary/8 shadow-xs" : "border-border/80 bg-muted/30 hover:bg-muted/60"}`}
                  >
                    <input type="radio" name="reason" value={value} checked={selected} onChange={() => setReason(value)} className="sr-only" />
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${selected ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground"}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-tight">{label(en, ar)}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{label(hintEn, hintAr)}</span>
                    </span>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${selected ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
                      {selected && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <span className="flex items-center justify-between">
                <span>{label("Additional details (optional)", "تفاصيل إضافية (اختياري)")}</span>
                <span className="font-normal tabular-nums">{details.length}/1000</span>
              </span>
              <textarea
                aria-label={label("Report details", "تفاصيل البلاغ")}
                rows={3}
                maxLength={1000}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder={label("Share context that helps our team review…", "أضف أي تفاصيل تساعد الفريق في المراجعة…")}
                className="mt-2 w-full rounded-2xl border border-border bg-background p-3.5 text-base font-normal text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </label>
            <div className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>{label("The reported account will not see who sent this report.", "لن يعرف الحساب المُبلَّغ عنه من أرسل البلاغ.")}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <Button type="button" variant="secondary" className="h-11 rounded-xl font-semibold" onClick={() => setOpen(false)}>
                {label("Cancel", "إلغاء")}
              </Button>
              <Button type="submit" variant="destructive" disabled={busy} className="h-11 rounded-xl font-semibold">
                {label("Submit report", "إرسال البلاغ")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}