import { useEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { App } from "@capacitor/app";
import { BellRing } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useFavorites } from "@/hooks/use-favorites";
import { useI18n } from "@/lib/i18n";
import { useSignInAction } from "@/lib/sign-in-action";
import { isNativeApp } from "@/lib/native-notify";
import { shouldShowTeamSignInReminder } from "@/lib/team-sign-in-reminder";
import { useFirstRunActive } from "@/components/first-run-setup";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/** Mounted once above all pages: navigation is not a new app entry. */
export function TeamSignInReminder() {
  const { user, loading } = useAuth();
  const { favorites, ready } = useFavorites();
  const { lang, hydrated, switching } = useI18n();
  const setupActive = useFirstRunActive();
  const { pathname } = useLocation();
  const signIn = useSignInAction();
  const [pendingEntry, setPendingEntry] = useState(true);
  const [foreground, setForeground] = useState(true);
  const active = useRef(true);

  useEffect(() => {
    const update = (next: boolean) => {
      if (next === active.current) return;
      active.current = next;
      setForeground(next);
      if (next) setPendingEntry(true);
    };
    // Native lifecycle is authoritative on phones; visibility covers the website.
    if (isNativeApp()) {
      const handle = App.addListener("appStateChange", ({ isActive }) => update(isActive));
      return () => { void handle.then((listener) => listener.remove()); };
    }
    const onVisibility = () => update(document.visibilityState === "visible");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const open = foreground && shouldShowTeamSignInReminder({
    signedIn: !!user, authLoading: loading, favoritesReady: ready,
    teamCount: favorites.team.length, setupActive,
    languageReady: hydrated && !switching, pathname, pendingEntry,
  });
  const arabic = lang === "ar";

  return <Dialog open={open} onOpenChange={(next) => { if (!next) setPendingEntry(false); }}>
    <DialogContent data-no-gesture dir={arabic ? "rtl" : "ltr"} className="w-[calc(100%-2rem)] max-w-sm rounded-3xl border-border bg-card p-6 text-center" overlayClassName="bg-background/70 backdrop-blur-sm">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><BellRing className="h-7 w-7" /></div>
      <DialogTitle className="space-y-2 text-xl leading-snug">
        <span className="block" lang={arabic ? "ar" : "en"} dir={arabic ? "rtl" : "ltr"}>{arabic ? "سجّل دخولك لتصلك التنبيهات" : "Sign in to receive notifications"}</span>
        <span className="block text-base" lang={arabic ? "en" : "ar"} dir={arabic ? "ltr" : "rtl"}>{arabic ? "Sign in to receive notifications" : "سجّل دخولك لتصلك التنبيهات"}</span>
      </DialogTitle>
      <DialogDescription className="space-y-2 leading-relaxed">
        <span className="block" lang="en" dir="ltr">You’ve chosen your team. Sign in to receive its goals, kick-off and full-time alerts. Choosing a team alone does not enable notifications.</span>
        <span className="block" lang="ar" dir="rtl">اخترت فريقك المفضل. سجّل دخولك لتصلك تنبيهات أهدافه وبداية المباراة ونتيجتها النهائية. اختيار الفريق وحده لا يفعّل التنبيهات.</span>
      </DialogDescription>
      <Button className="h-auto min-h-12 whitespace-normal rounded-full" onClick={() => { setPendingEntry(false); signIn(); }}>Sign in / تسجيل الدخول</Button>
      <Button variant="ghost" className="h-auto min-h-11 whitespace-normal rounded-full" onClick={() => setPendingEntry(false)}>Not now / ليس الآن</Button>
    </DialogContent>
  </Dialog>;
}