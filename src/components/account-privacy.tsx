import { useState } from "react";
import { Globe, Lock, Users } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";

export function AccountPrivacy({ userId, isPublic, onChange }: { userId: string; isPublic: boolean; onChange?: (value: boolean) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => (lang === "ar" ? ar : en);

  return (
    <>
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-muted/30 p-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${isPublic ? "bg-primary/10 text-primary" : "bg-card text-foreground shadow-xs"}`}>
            {isPublic ? <Globe className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold">{isPublic ? label("Public account", "حساب عام") : label("Private account", "حساب خاص")}</div>
            <p className="text-xs text-muted-foreground">
              {isPublic ? label("Anyone can view your published recordings", "يمكن للجميع رؤية تسجيلاتك المنشورة") : label("Only approved followers can view recordings", "يمكن للمتابعين المقبولين فقط رؤية تسجيلاتك")}
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" className="shrink-0 rounded-xl font-semibold" onClick={() => setConfirming(true)}>
          {isPublic ? label("Make private", "جعله خاصًا") : label("Make public", "جعله عامًا")}
        </Button>
      </div>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent
          overlayClassName="z-[149] bg-foreground/55 backdrop-blur-sm"
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="z-[150] w-[calc(100%-2rem)] max-w-md rounded-3xl border-border/80 bg-card p-6 shadow-2xl sm:p-7"
        >
          <div className="flex flex-col items-center text-center">
            <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              {isPublic ? <Lock className="h-7 w-7" /> : <Globe className="h-7 w-7" />}
            </span>
            <DialogHeader className="items-center text-center sm:text-center">
              <DialogTitle className="text-xl font-bold tracking-tight">
                {isPublic ? label("Switch to a private account?", "تحويل الحساب إلى خاص؟") : label("Switch to a public account?", "تحويل الحساب إلى عام؟")}
              </DialogTitle>
              <DialogDescription className="mt-1.5 text-sm leading-relaxed">
                {isPublic
                  ? label("Only approved followers can see your published recordings. Existing followers stay.", "يمكن للمتابعين المقبولين فقط رؤية تسجيلاتك المنشورة. يبقى المتابعون الحاليون.")
                  : label("Anyone can see your published recordings. Pending follow requests will be accepted.", "يمكن للجميع رؤية تسجيلاتك المنشورة. سيتم قبول طلبات المتابعة المعلقة.")}
              </DialogDescription>
            </DialogHeader>
          </div>
          <div className="mt-1 flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/40 p-3.5 text-start text-xs text-muted-foreground">
            <Users className="h-4 w-4 shrink-0 text-primary" />
            <span>
              {isPublic
                ? label("New followers will need your approval in Notifications.", "سيحتاج المتابعون الجدد إلى موافقتك من الإشعارات.")
                : label("Your profile and public replays will be discoverable by everyone.", "سيكون ملفك وتسجيلاتك العامة متاحة للجميع.")}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-3 pt-1">
            <Button variant="secondary" className="h-11 rounded-xl font-semibold" disabled={busy} onClick={() => setConfirming(false)}>
              {label("Cancel", "إلغاء")}
            </Button>
            <Button
              className="h-11 rounded-xl font-semibold"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const { error } = await supabase.from("profiles").update({ is_public: !isPublic }).eq("id", userId);
                setBusy(false);
                if (error) {
                  toast.error(label("Could not change privacy", "تعذر تغيير الخصوصية"));
                  return;
                }
                onChange?.(!isPublic);
                setConfirming(false);
                await qc.invalidateQueries({ queryKey: ["profile"] });
                await qc.invalidateQueries({ queryKey: ["social-activity"] });
              }}
            >
              {label("Confirm", "تأكيد")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}