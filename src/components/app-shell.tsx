import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { Home, Search, Star, Newspaper, ArrowLeftRight, Ticket, Settings, LogIn, ArrowLeft, Radio, User, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useI18n } from "@/lib/i18n";
import { initTimeFormat } from "@/lib/time-format";
import { BrandLogo } from "@/components/brand-logo";
import { LiveVoiceAlert } from "@/components/live-voice-alert";
import { PrivateCallAlerts } from "@/components/private-calls";
import { useReminderAlerts } from "@/components/match-reminders";
import { useAskForAlerts, useLiveEventAlerts } from "@/lib/live-alerts";
import { Button } from "@/components/ui/button";
import { BrowseGestures } from "@/components/browse-gestures";
import { suspensionMessage, useMySuspension } from "@/lib/suspension";
import { SocialActivityButton } from "@/components/social-activity";
import { isNativeApp, shouldUseIOSGlass } from "@/lib/native-notify";
import { GlassTabBar } from "@/components/glass-tab-bar";
import { useNativeTabBar } from "@/lib/native-tab-bar";
import { Capacitor } from "@capacitor/core";
import { useFirstRunActive } from "@/components/first-run-setup";
import { triggerBackHomeHaptic } from "@/lib/haptics";
import { useTranslationReady } from "@/lib/auto-translate";
import { shouldShowBottomNav, useLaunchSplashReady } from "@/lib/launch-splash";

/**
 * A restricted person cannot use the app at all: they only see why, and a box to
 * write to the owner asking for it to be lifted.
 */
function SuspendedScreen({ text }: { text: string }) {
  const { lang } = useI18n();
  const label = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!message.trim()) return;
    setBusy(true);
    const { data } = await supabase.auth.getUser();
    await supabase.from("app_feedback").insert({
      message: `APPEAL: ${message.trim()}`,
      user_id: data.user?.id ?? null,
      email: data.user?.email ?? null,
    } as never);
    setBusy(false);
    setSent(true);
    setMessage("");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6">
        <div className="text-lg font-black">{label("Your account is restricted", "حسابك مقيّد")}</div>
        <p className="mt-2 text-sm text-destructive">{text}</p>
        <p className="mt-3 text-sm text-muted-foreground">
          {label("You cannot use the app while this is in place. You can write to the owner below.", "لا يمكنك استخدام التطبيق أثناء ذلك. يمكنك مراسلة المالك أدناه.")}
        </p>
        {sent ? (
          <p className="mt-4 rounded-2xl bg-muted p-3 text-sm font-semibold">{label("Your appeal was sent.", "تم إرسال طلبك.")}</p>
        ) : (
          <>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              placeholder={label("Write your appeal…", "اكتب طلبك…")}
              className="mt-4 w-full rounded-2xl border border-border bg-background p-3 text-sm outline-none focus:border-primary"
            />
            <button
              type="button"
              disabled={busy || !message.trim()}
              onClick={send}
              className="mt-2 inline-flex h-10 w-full items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {label("Send appeal", "إرسال الطلب")}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={async () => { await supabase.auth.signOut(); window.location.href = "/"; }}
          className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-full border border-border text-sm font-semibold"
        >
          {label("Sign out", "تسجيل الخروج")}
        </button>
      </div>
    </div>
  );
}


type NavItem = { to: "/" | "/search" | "/competitions" | "/favorites" | "/news" | "/transfers" | "/tickets" | "/voice" | "/settings"; labelKey: string; icon: typeof Home; exact?: boolean };
/** Shown in the mobile tab bar and the desktop nav row. */
const PRIMARY_NAV: NavItem[] = [
  { to: "/", labelKey: "nav.home", icon: Home, exact: true },
  { to: "/favorites", labelKey: "nav.favorites", icon: Star },
  { to: "/news", labelKey: "nav.news", icon: Newspaper },
  { to: "/transfers", labelKey: "nav.transfers", icon: ArrowLeftRight },
  { to: "/tickets", labelKey: "nav.tickets", icon: Ticket },
];
const NAV: NavItem[] = [...PRIMARY_NAV];
const SF_ICONS: Record<string, string> = { "/": "house.fill", "/favorites": "star.fill", "/news": "newspaper.fill", "/transfers": "arrow.left.arrow.right", "/tickets": "ticket.fill" };

/** Tapping a nav tab goes back to the top: smooth when already on that page (navigation cancelled), instant when switching pages. */
function scrollToNavTop(item: NavItem, currentPath: string, event: { preventDefault: () => void }) {
  const active = item.exact ? currentPath === item.to : currentPath.startsWith(item.to);
  if (active) {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    window.scrollTo(0, 0);
  }
}

export function AppShell({ children, bare = false, fullScreen = false, suppressNativeTabBar = false }: { children: ReactNode; bare?: boolean; fullScreen?: boolean; suppressNativeTabBar?: boolean }) {
  const { user, loading } = useAuth();
  const { t, lang } = useI18n();
  const location = useLocation();
  const router = useRouter();
  const hideHeader = bare || location.pathname !== "/";
  useEffect(() => { void user; }, [user]);
  useEffect(() => { initTimeFormat(); }, []);
  const [nativeApp, setNativeApp] = useState(false);
  const [iosApp, setIosApp] = useState(false);
  useEffect(() => { setNativeApp(isNativeApp()); setIosApp(shouldUseIOSGlass(isNativeApp(), Capacitor.getPlatform(), navigator.userAgent)); }, []);
  const translationReady = useTranslationReady();
  const { hydrated: langHydrated, switching: languageSwitching } = useI18n();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const launchSplashReady = useLaunchSplashReady(mounted, nativeApp);
  const firstRunActive = useFirstRunActive();
  const suspension = useMySuspension(user?.id);
  const onPrimary = !bare && PRIMARY_NAV.some((item) => location.pathname === item.to || location.pathname === `${item.to}/`);
  const activeTab = PRIMARY_NAV.findIndex((item) => item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to));
  const showBottomBar = shouldShowBottomNav({
    mounted,
    langHydrated,
    translationReady,
    languageSwitching,
    launchSplashReady,
    onPrimary,
    firstRunActive,
    suspended: Boolean(suspension.data),
  });
  const systemBar = useNativeTabBar({
    enabled: nativeApp && !suppressNativeTabBar,
    visible: showBottomBar,
    items: PRIMARY_NAV.map((item) => ({ title: t(item.labelKey as never), icon: SF_ICONS[item.to] ?? "circle" })),
    selected: activeTab,
    rtl: lang === "ar",
    onSelect: (index, reselect) => {
      const item = PRIMARY_NAV[index];
      if (!item) return;
      if (reselect) window.scrollTo({ top: 0, behavior: "smooth" });
      else { window.scrollTo(0, 0); void router.navigate({ to: item.to }); }
    },
  });
  useReminderAlerts();
  useLiveEventAlerts();
  useAskForAlerts();

  // Short slide-fade when moving between the bottom tab pages (Home, News, …).
  const lastTabPath = useRef(location.pathname);
  useEffect(() => {
    const from = lastTabPath.current;
    lastTabPath.current = location.pathname;
    if (from === location.pathname) return;
    const tabIndex = (path: string) => PRIMARY_NAV.findIndex((item) => item.exact ? path === item.to : path.startsWith(item.to));
    const fromIndex = tabIndex(from);
    const toIndex = tabIndex(location.pathname);
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const node = document.querySelector<HTMLElement>("[data-browse-page]");
    if (!node) return;
    const dir = (toIndex > fromIndex ? 1 : -1) * (lang === "ar" ? -1 : 1);
    node.animate(
      [{ transform: `translateX(${dir * 18}px)`, opacity: 0.4 }, { transform: "translateX(0)", opacity: 1 }],
      { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
  }, [location.pathname, lang]);

  const profile = useQuery({
    enabled: !!user,
    queryKey: ["shell-profile", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase.from("profiles").select("display_name, avatar_url").eq("id", user.id).maybeSingle();
      return data;
    },
  });
  const initials = (profile.data?.display_name ?? user?.email ?? "?").trim().slice(0, 1).toUpperCase();

  // A banned or suspended person gets nothing but the reason and an appeal box.
  if (suspension.data) return <SuspendedScreen text={suspensionMessage(suspension.data)} />;

  return (
    <div data-browse-surface className="relative min-h-screen bg-background text-foreground">
      <div data-browse-glow className="pointer-events-none fixed inset-0 opacity-40 transition-opacity [background:radial-gradient(circle_at_10%_-10%,color-mix(in_oklab,var(--primary)_25%,transparent),transparent_55%),radial-gradient(circle_at_100%_100%,color-mix(in_oklab,var(--primary)_15%,transparent),transparent_60%)]" />

      <div data-browse-page className="relative z-10">
      {!bare && <header data-shell-header className={`${hideHeader ? "relative hidden md:block" : "sticky top-0"} z-40 border-b border-border/60 bg-background/90 pt-[var(--sa-top)] backdrop-blur-md`}>
        <div dir="ltr" className="mx-auto grid min-h-16 max-w-7xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2 sm:px-6">
          <div className="col-start-3 row-start-1 flex items-center gap-1"><Link to="/voice" aria-label={t("nav.voice")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card text-primary"><Radio className="h-5 w-5" /></Link>{user && <SocialActivityButton />}<Link to="/settings" aria-label={t("nav.settings")} className="col-start-3 row-start-1 grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-card text-sm font-bold text-primary">
            {user && profile.data?.avatar_url ? <img src={profile.data.avatar_url} alt="" className="h-full w-full object-cover" /> : user ? <span>{initials}</span> : <User className="h-6 w-6" />}
          </Link></div>
          <Link to="/" aria-label="MaScores" className="col-start-1 row-start-1 shrink-0"><BrandLogo showWordmark={false} className="h-10 w-10 object-contain" /></Link>
          <Link to="/search" onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; if (document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) { event.preventDefault(); document.startViewTransition(() => router.navigate({ to: "/search" })); } }} className="mas-search-field flex h-11 min-w-0 items-center gap-2 rounded-full border border-border bg-card px-4 text-muted-foreground" aria-label="Search MaScores"><Search className="h-5 w-5 shrink-0" /><span className="truncate text-sm">Search MaScores</span></Link>
        </div>
        <nav className="mx-auto hidden max-w-7xl items-center gap-1 px-6 pb-2 md:flex">
          {NAV.map((item) => <Link key={item.to} to={item.to} onClick={(event) => scrollToNavTop(item, location.pathname, event)} className={`inline-flex h-8 items-center gap-2 rounded-full px-3 text-xs font-medium ${location.pathname.startsWith(item.to) && (item.to !== "/" || location.pathname === "/") ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-accent"}`}><item.icon className="h-4 w-4" />{t(item.labelKey)}</Link>)}
        </nav>
      </header>}

      {!bare && <LiveVoiceAlert />}
      <PrivateCallAlerts />

      {/* Extra bottom room so the iPhone home bar never covers page actions. */}
      <main
        data-browse-content
        className={
          fullScreen
            ? "relative z-10 md:mx-auto md:max-w-3xl md:px-6 md:py-5"
            : `relative z-10 mx-auto max-w-7xl px-4 sm:px-6 ${hideHeader ? "shell-no-header pt-[calc(var(--sa-top)+2rem)] md:pt-6" : "pt-6"}`
        }
        style={
          fullScreen
            ? undefined
            : {
                paddingBottom: "calc(7rem + var(--sa-bottom))",
              }
        }
      >

        {children}
      </main>
      </div>

      <BrowseGestures />
      {showBottomBar && !systemBar && (iosApp ? (
        <nav data-no-gesture aria-label="Main navigation" className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 md:hidden" style={{ paddingBottom: "max(0.5rem, var(--sa-bottom))" }}>
          <GlassTabBar
            items={PRIMARY_NAV}
            activeIndex={PRIMARY_NAV.findIndex((item) => item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to))}
            label={(key) => t(key as never)}
            onReselect={(item) => scrollToNavTop(item as NavItem, location.pathname, { preventDefault() {} })}
          />
        </nav>
      ) : <nav data-no-gesture aria-label="Main navigation" className="fixed bottom-0 left-0 right-0 z-40 border-t border-border/60 bg-background/95 backdrop-blur-xl md:hidden" style={{ paddingBottom: "var(--sa-bottom)" }}>
        <div className="mx-auto flex max-w-7xl items-center justify-around px-2 py-2">
          {PRIMARY_NAV.map((item) => {
            const active = item.exact ? location.pathname === item.to : location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={(event) => scrollToNavTop(item, location.pathname, event)}
                className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-1 text-[0.6rem] font-medium ${
                  active ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <item.icon className="h-5 w-5" />
                {t(item.labelKey)}
              </Link>
            );
          })}
        </div>
      </nav>)}

    </div>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between">
      <h2 className="text-lg font-bold tracking-tight sm:text-xl">{title}</h2>
      {action}
    </div>
  );
}

/** Back control for detail pages — steps through history, falling back to the home page. */
export function BackButton({ className = "", iconOnly = false, fallbackTo = "/", to }: { className?: string; iconOnly?: boolean; fallbackTo?: string; to?: string }) {
  const router = useRouter();
  const { lang } = useI18n();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const lastTouchAt = useRef(0);
  const ignoreClickUntil = useRef(0);
  const startPoint = useRef<{ x: number; y: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [pressed, setPressed] = useState(false);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    startPoint.current = null;
    setPressed(false);
  };
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const back = (event: React.MouseEvent<HTMLButtonElement>) => {
    clear();
    if (held.current || Date.now() < ignoreClickUntil.current) {
      event.preventDefault();
      event.stopPropagation();
      held.current = false;
      return;
    }
    if (to) { void router.navigate({ to: to as never }); return; }
    if (router.history.canGoBack()) router.history.back();
    else void router.navigate({ to: fallbackTo as never });
  };
  const beginHold = (x: number, y: number) => {
    clear();
    held.current = false;
    startPoint.current = { x, y };
    setPressed(true);
    timer.current = setTimeout(() => {
      held.current = true;
      ignoreClickUntil.current = Date.now() + 1000;
      clear();
      btnRef.current?.blur();
      void triggerBackHomeHaptic();
      void router.navigate({ to: "/" });
    }, 500);
  };
  const checkMove = (x: number, y: number) => {
    const origin = startPoint.current;
    if (!origin) return;
    if (Math.hypot(x - origin.x, y - origin.y) > 36) clear();
  };
  return <button ref={btnRef} type="button" data-no-gesture
    aria-label={lang === "ar" ? "رجوع — اضغط مطولاً للعودة للرئيسية" : "Back — hold to go home"}
    title={lang === "ar" ? "رجوع — اضغط مطولاً للعودة للرئيسية" : "Back — hold to go home"}
    onClick={back}
    onContextMenu={(event) => event.preventDefault()}
    onTouchStart={(e) => {
      const touch = e.touches[0];
      if (!touch) return;
      lastTouchAt.current = Date.now();
      beginHold(touch.clientX, touch.clientY);
    }}
    onTouchMove={(e) => {
      const touch = e.touches[0];
      if (touch) checkMove(touch.clientX, touch.clientY);
    }}
    onTouchEnd={clear}
    onTouchCancel={clear}
    onMouseDown={(e) => {
      if (Date.now() - lastTouchAt.current < 700 || e.button !== 0) return;
      beginHold(e.clientX, e.clientY);
    }}
    onMouseMove={(e) => {
      if (Date.now() - lastTouchAt.current < 700) return;
      checkMove(e.clientX, e.clientY);
    }}
    onMouseUp={clear}
    onMouseLeave={clear}
    style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none", touchAction: "none" }}
    className={`group relative inline-flex cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap bg-transparent text-sm font-medium outline-none hover:!bg-transparent active:!bg-transparent focus:outline-none focus:ring-0 focus-visible:ring-0 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 ${iconOnly ? "h-9 w-9" : "mb-4 h-9 px-2"} ${className}`}>
    <ArrowLeft className={`transition-[transform,filter,opacity] duration-150 group-active:scale-90 group-active:brightness-50 group-active:opacity-55 ${pressed ? "scale-90 brightness-50 opacity-55" : ""}`} />{!iconOnly && <span className={`transition-[filter,opacity] duration-150 group-active:brightness-50 group-active:opacity-55 ${pressed ? "brightness-50 opacity-55" : ""}`}>{lang === "ar" ? "رجوع" : "Back"}</span>}
  </button>;
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-8 text-center">
      <div className="text-sm font-medium">{title}</div>
      {description && <div className="mt-1 text-xs text-muted-foreground">{description}</div>}
    </div>
  );
}

export function LoadingSkeleton({ count = 4, className = "h-24" }: { count?: number; className?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`${className} animate-pulse rounded-2xl border border-border bg-card/50`} />
      ))}
    </div>
  );
}

/**
 * Wraps a horizontally scrollable tab row with a quiet hint that there is more
 * to the side: soft edge fades and a small arrow, no animation or nagging pill.
 */
export function SwipeTabs<T extends string>({ children, className = "", tabs, value, onChange }: { children: ReactNode; className?: string; tabs?: readonly T[]; value?: T; onChange?: (tab: T) => void }) {
  const { lang } = useI18n();
  const ref = useRef<HTMLDivElement | null>(null);
  const [edge, setEdge] = useState({ start: false, end: false });
  const [moved, setMoved] = useState(false);

  useEffect(() => {
    if (!tabs || !value || !onChange) return;
    let start: { x: number; y: number; time: number; node: HTMLElement } | null = null;
    let dx = 0;
    let horizontal = false;
    const begin = (event: TouchEvent) => {
      start = null; dx = 0; horizontal = false;
      const target = event.target instanceof Element ? event.target : null;
      const touch = event.touches[0];
      if (!touch || event.touches.length !== 1 || touch.clientX <= 28 || touch.clientX >= window.innerWidth - 28 || target?.closest('input,textarea,select,button,[role="dialog"],[data-no-gesture],[data-refresh-header],[data-shell-header],nav')) return;
      const tabBottom = ref.current?.getBoundingClientRect().bottom ?? 0;
      const direct = target?.closest<HTMLElement>("[data-tab-panels]");
      const node = direct ?? (touch.clientY >= tabBottom ? document.querySelector<HTMLElement>("[data-tab-panels]") : null);
      if (!node) return;
      for (let el = target; el && el !== node && el !== document.body; el = el.parentElement) {
        if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
      }
      start = { x: touch.clientX, y: touch.clientY, time: performance.now(), node };
    };
    const move = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!start || !touch) return;
      dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (!horizontal) {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { start = null; return; }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        horizontal = true;
      }
      if (event.cancelable) event.preventDefault();
      start.node.style.transform = `translateX(${dx * 0.2}px)`;
    };
    const end = (cancelled = false) => {
      if (!start) return;
      const { node, time } = start;
      const step = (dx < 0 ? 1 : -1) * (lang === "ar" ? -1 : 1);
      const next = tabs[tabs.indexOf(value) + step];
      const commit = !cancelled && horizontal && next && (Math.abs(dx) > 65 || (Math.abs(dx) > 30 && performance.now() - time < 250));
      node.style.transform = "";
      if (commit) onChange(next);
      if (horizontal && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) node.animate([{ transform: `translateX(${commit ? step * (lang === "ar" ? -1 : 1) * 24 : dx * .2}px)`, opacity: commit ? .75 : 1 }, { transform: "translateX(0)", opacity: 1 }], { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" });
      start = null;
    };
    const finish = () => end();
    const cancel = () => end(true);
    document.addEventListener("touchstart", begin, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", finish);
    document.addEventListener("touchcancel", cancel);
    return () => { if (start) start.node.style.transform = ""; document.removeEventListener("touchstart", begin); document.removeEventListener("touchmove", move); document.removeEventListener("touchend", finish); document.removeEventListener("touchcancel", cancel); };
  }, [tabs, value, onChange, lang]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let idle = 0;
    const update = () => {
      const max = node.scrollWidth - node.clientWidth;
      const pos = Math.abs(node.scrollLeft);
      setEdge({ start: max > 8 && pos > 8, end: max > 8 && pos < max - 8 });
    };
    // Once the user swipes at all, the hint is done for good.
    const onScroll = () => {
      update();
      setMoved(true);
    };
    update();
    const timer = window.setTimeout(update, 400);
    node.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", update);
    return () => { window.clearTimeout(timer); window.clearTimeout(idle); node.removeEventListener("scroll", onScroll); window.removeEventListener("resize", update); };
  }, [children]);

  // Tapping an arrow slides most of a screenful, so one tap reveals the rest.
  const nudge = (dir: 1 | -1) => {
    const node = ref.current;
    if (!node) return;
    node.scrollBy({ left: dir * Math.max(160, node.clientWidth * 0.8) * (lang === "ar" ? -1 : 1), behavior: "smooth" });
  };
  const arrowCls = "absolute top-1/2 z-10 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-current/10 text-current transition-opacity duration-300";
  // The arrow is only a first-time hint: once the row has been moved at all it stays away.
  const hint = edge.end && !moved;

  return (
    <div className="relative">
      <div ref={ref} className={`flex max-w-full snap-x scroll-px-4 overflow-x-auto scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}>
        {children}
      </div>
      {/* Only a forward hint: it exists to say "there are more tabs", never to go back. */}
      <button
        type="button" aria-label="More tabs" tabIndex={hint ? 0 : -1} onClick={() => nudge(1)}
        className={`${arrowCls} end-0 ${hint ? "opacity-70" : "pointer-events-none opacity-0"}`}
      >
        <ChevronRight className="h-4 w-4 rtl:rotate-180" />
      </button>
    </div>
  );
}


