import { useState } from "react";
import { Ban, EyeOff, MessageSquareOff, ShieldCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { useSignInAction } from "@/lib/sign-in-action";
import { useI18n } from "@/lib/i18n";
import { useBlockedUsers } from "@/lib/blocks";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./ui/dialog";

export function BlockUserButton({ targetUserId, name, className = "" }: { targetUserId: string; name: string; className?: string }) {
  const { user } = useAuth();
  const signIn = useSignInAction();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const { isBlocked, block, unblock } = useBlockedUsers();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const blocked = isBlocked(targetUserId);

  const run = async () => {
    setBusy(true);
    try {
      if (blocked) {
        await unblock(targetUserId);
        toast.success(label("Account unblocked", "تم إلغاء الحظر"));
      } else {
        await block(targetUserId);
        toast.success(label("Account blocked", "تم حظر الحساب"));
      }
      setOpen(false);
    } catch {
      toast.error(label("Something went wrong. Please try again.", "حدث خطأ. حاول مرة أخرى."));
    }
    setBusy(false);
  };

  const consequences = [
    { icon: UserX, text: label("They can't follow you or view your recordings.", "لن يتمكن من متابعتك أو رؤية تسجيلاتك.") },
    { icon: MessageSquareOff, text: label("Their comments and interactions stay hidden from you.", "ستختفي تعليقاته وتفاعلاته عنك.") },
    { icon: EyeOff, text: label("They won't be notified, and you can unblock anytime in Settings.", "لن يتم إشعاره، ويمكنك إلغاء الحظر من الإعدادات في أي وقت.") },
  ];

  return (
    <>
      <Button
        variant="outline"
        size="icon"
        aria-label={blocked ? label("Unblock", "إلغاء الحظر") : label("Block", "حظر")}
        title={blocked ? label("Unblock", "إلغاء الحظر") : label("Block", "حظر")}
        onClick={() => { if (!user) { signIn(); return; } setOpen(true); }}
        className={`rounded-xl border-border/80 bg-card/80 transition hover:border-destructive/40 hover:bg-destructive/5 ${blocked ? "border-destructive/40 bg-destructive/10 text-destructive" : "text-muted-foreground hover:text-destructive"} ${className}`}
      >
        <Ban className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          overlayClassName="z-[149] bg-foreground/55 backdrop-blur-sm"
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="z-[150] max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border-border/80 bg-card p-6 shadow-2xl sm:p-7"
          aria-describedby="block-description"
        >
          <div className="flex flex-col items-center text-center">
            <span className={`mb-3 flex h-14 w-14 items-center justify-center rounded-2xl ${blocked ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>
              {blocked ? <ShieldCheck className="h-7 w-7" /> : <Ban className="h-7 w-7" />}
            </span>
            <DialogTitle className="text-xl font-bold tracking-tight">
              {blocked ? label(`Unblock ${name}?`, `إلغاء حظر ${name}؟`) : label(`Block ${name}?`, `حظر ${name}؟`)}
            </DialogTitle>
            <DialogDescription id="block-description" className="mt-1.5 text-sm leading-relaxed">
              {blocked
                ? label("They will be able to find your profile, follow you, and comment on your recordings again.", "سيتمكن من العثور على ملفك الشخصي ومتابعتك والتعليق على تسجيلاتك مجددًا.")
                : label("Blocking keeps your profile and recordings private from this account.", "يحمي الحظر ملفك الشخصي وتسجيلاتك من هذا الحساب.")}
            </DialogDescription>
          </div>
          {!blocked && (
            <ul className="mt-1 space-y-2.5 rounded-2xl border border-border/70 bg-muted/40 p-4 text-start text-xs text-muted-foreground">
              {consequences.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-card text-foreground shadow-xs">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="leading-relaxed">{text}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 grid grid-cols-2 gap-3 pt-2">
            <Button variant="secondary" className="h-11 rounded-xl font-semibold" onClick={() => setOpen(false)}>
              {label("Cancel", "إلغاء")}
            </Button>
            <Button variant={blocked ? "default" : "destructive"} className="h-11 rounded-xl font-semibold" disabled={busy} onClick={() => void run()}>
              {blocked ? label("Unblock", "إلغاء الحظر") : label("Block", "حظر")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
