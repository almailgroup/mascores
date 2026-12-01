import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Ban, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useBlockedUsers } from "@/lib/blocks";
import { useI18n } from "@/lib/i18n";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

/** Settings list of blocked accounts with an Unblock button for each. */
export function BlockedAccounts() {
  const { list, isLoading, unblock } = useBlockedUsers();
  const { lang } = useI18n();
  const label = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const [busy, setBusy] = useState<string | null>(null);
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);

  const confirmUnblock = async () => {
    if (!target) return;
    setBusy(target.id);
    try {
      await unblock(target.id);
      toast.success(label("Account unblocked", "تم إلغاء الحظر"));
      setTarget(null);
    } catch {
      toast.error(label("Could not unblock. Please try again.", "تعذر إلغاء الحظر."));
    }
    setBusy(null);
  };

  return (
    <div className="rounded-2xl border border-border/80 bg-muted/25 p-4">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
          <Ban className="h-4 w-4" />
        </span>
        <div>
          <h3 className="text-sm font-semibold">{label("Blocked accounts", "الحسابات المحظورة")}</h3>
          {!isLoading && list.length > 0 && (
            <p className="text-xs text-muted-foreground tabular-nums">{list.length} {label(list.length === 1 ? "account" : "accounts", "حساب")}</p>
          )}
        </div>
      </div>
      {isLoading ? null : list.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">{label("You haven't blocked anyone.", "لم تحظر أي حساب.")}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border/70">
          {list.map((p) => {
            const display = p.display_name ?? p.username ?? label("Account", "حساب");
            return (
              <li key={p.id} className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-0">
                <Link to="/u/$username" params={{ username: p.username ?? p.id }} className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-card">
                    {p.avatar_url ? <img src={p.avatar_url} alt="" className="h-full w-full object-cover" /> : <UserRound className="h-4 w-4 text-muted-foreground" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{display}</span>
                    {p.username && <span className="block truncate text-xs text-muted-foreground">@{p.username}</span>}
                  </span>
                </Link>
                <Button size="sm" variant="outline" className="rounded-xl font-semibold" disabled={busy === p.id} onClick={() => setTarget({ id: p.id, name: display })}>
                  {label("Unblock", "إلغاء الحظر")}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={!!target} onOpenChange={(open) => { if (!open && !busy) setTarget(null); }}>
        <DialogContent
          overlayClassName="z-[149] bg-foreground/55 backdrop-blur-sm"
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="z-[150] w-[calc(100%-2rem)] max-w-sm rounded-3xl border-border/80 bg-card p-6 text-center shadow-2xl"
        >
          <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <DialogTitle className="text-lg font-bold">{label(`Unblock ${target?.name ?? ""}?`, `إلغاء حظر ${target?.name ?? ""}؟`)}</DialogTitle>
          <DialogDescription className="text-sm">
            {label("They will be able to follow you and comment on your recordings again.", "سيتمكن من متابعتك والتعليق على تسجيلاتك مجددًا.")}
          </DialogDescription>
          <div className="mt-2 grid grid-cols-2 gap-3 pt-2">
            <Button variant="secondary" className="h-11 rounded-xl font-semibold" disabled={!!busy} onClick={() => setTarget(null)}>
              {label("Cancel", "إلغاء")}
            </Button>
            <Button className="h-11 rounded-xl font-semibold" disabled={!!busy} onClick={() => void confirmUnblock()}>
              {label("Unblock", "إلغاء الحظر")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
