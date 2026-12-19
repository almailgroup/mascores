import { useLastActiveHeartbeat } from "@/lib/last-active";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { connectionTimezone } from "@/lib/connection-timezone.functions";
import { setMatchTimezone } from "@/lib/match-timezone";
import { initTimeFormat } from "@/lib/time-format";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { ThemeProvider } from "../components/theme-provider";
import { onNativeNotificationTap } from "../lib/native-notify";
import { initNativePush, syncPushToken } from "../lib/native-push";
import { syncBellsWithPermission } from "../lib/notification-permission";
import { supabase } from "../integrations/supabase/client";
import { I18nProvider, useI18n } from "../lib/i18n";
import { CurrencyProvider } from "../lib/currency";
import { HeightUnitProvider } from "../lib/units";
import { AutoTranslateProvider, useTranslationReady } from "../lib/auto-translate";
import { BrandLoading } from "../components/brand-loading";
import { FirstRunSetup } from "../components/first-run-setup";
import { UsernameGate } from "../components/username-gate";
import { TeamSignInReminder } from "../components/team-sign-in-reminder";
import { Toaster } from "../components/ui/sonner";
import { isChunkLoadError, reloadForFreshFiles } from "../lib/chunk-recovery";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { shouldMinimizeForAndroidBack } from "../lib/android-back";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const staleFiles = isChunkLoadError(error);
  useEffect(() => {
    // Old page files after an update: reload to get the new ones instead of a blank page.
    if (staleFiles && reloadForFreshFiles()) return;
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error, staleFiles]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              if (staleFiles) { window.location.reload(); return; }
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "MAS" },
      { name: "mobile-web-app-capable", content: "yes" },
      { title: "MaScores — Free Live Football Scores App" },
      {
        name: "description",
        content:
          "Free live football scores, lineups, ratings and standings for Kuwaiti football. Free on the App Store and Google Play.",
      },
      { name: "author", content: "MaScores" },
      { name: "theme-color", content: "#0a1628" },
      { property: "og:title", content: "MaScores — Free Live Football Scores App" },
      {
        property: "og:description",
        content:
          "Free live football scores, lineups, ratings and standings for Kuwaiti football. Free on the App Store and Google Play.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "MaScores — Free Live Football Scores App" },
      { name: "twitter:description", content: "Free live football scores, lineups, ratings and standings for Kuwaiti football. Free on the App Store and Google Play." },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },

    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var R=/Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Unable to preload CSS/i,K="mas-chunk-reload";function go(m){if(!R.test(String(m||"")))return;try{var l=+sessionStorage.getItem(K)||0;if(Date.now()-l<10000)return;sessionStorage.setItem(K,String(Date.now()))}catch(e){}location.reload()}addEventListener("error",function(e){var t=e&&e.target;if(t&&(t.tagName==="SCRIPT"||(t.tagName==="LINK"&&t.rel==="modulepreload"))){go("Importing a module script failed");return}go(e&&(e.message||(e.error&&e.error.message)))},true);addEventListener("unhandledrejection",function(e){go(e&&e.reason&&(e.reason.message||e.reason))});addEventListener("vite:preloadError",function(e){e.preventDefault&&e.preventDefault();go("Unable to preload CSS")})})();`,
          }}
        />
        {/* iPhone Google/Apple sign-in sheet handoff. Runs before the site
            loads: /auth/native?start=<provider> marks this sheet tab and goes
            to the sign-in service; when it comes back (to any page) with the
            sign-in result, pass it straight to the app and never sign in here. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var l=location,s=sessionStorage,K="mas-native-oauth",p=new URLSearchParams(l.search);if(l.pathname==="/auth/native"&&p.get("start")){var v=p.get("start");s.setItem(K,"1");var q=new URLSearchParams({provider:v,redirect_uri:l.origin+"/auth/native",state:p.get("state")||(Math.random().toString(36).slice(2)+Date.now().toString(36))});if(v==="google")q.set("prompt","select_account");l.replace("/~oauth/initiate?"+q.toString());return}var has=/[#&](access_token|error|error_description)=/.test("&"+l.hash.slice(1))||p.has("code")||p.has("error");if(has&&(l.pathname==="/auth/native"||s.getItem(K))){s.removeItem(K);window.__masNativeHandoff=1;l.replace("com.almailgroup.mascores://auth/callback"+l.search+l.hash)}}catch(e){}})();`,
          }}
        />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  useLastActiveHeartbeat();
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const detectTimezone = useServerFn(connectionTimezone);
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    let handle: PluginListenerHandle | undefined;
    void App.addListener("backButton", () => {
      if (shouldMinimizeForAndroidBack(window.location.pathname, router.history.canGoBack())) void App.minimizeApp();
      else router.history.back();
    }).then((listener) => { handle = listener; });
    return () => { void handle?.remove(); };
  }, [router]);
  // Installed apps have no browser zoom controls, so a double-tap zoom leaves the
  // screen stuck enlarged: lock the scale there. The website keeps pinch zoom.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const lock = () => {
      const meta = document.querySelector('meta[name="viewport"]');
      const content = "width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";
      if (meta && meta.getAttribute("content") !== content) meta.setAttribute("content", content);
    };
    lock();
    return router.subscribe("onResolved", lock);
  }, [router]);
  useEffect(() => {
    initTimeFormat();
    let request = 0;
    const detect = () => { const current = ++request; void detectTimezone().then(zone => { if(current === request)setMatchTimezone(zone); }).catch(() => { if(current === request)setMatchTimezone(null); }); };
    const visible = () => { if(document.visibilityState === "visible")detect(); };
    detect();
    window.addEventListener("focus", detect);
    window.addEventListener("online", detect);
    document.addEventListener("visibilitychange", visible);
    return () => { request++; window.removeEventListener("focus", detect); window.removeEventListener("online", detect); document.removeEventListener("visibilitychange", visible); };
  }, [detectTimezone]);

  useEffect(() => {
    // No-op on the web; inside the iOS shell this asks for notification
    // permission and registers the device for match alerts. A tapped alert
    // carries the path to open, so a full navigation is the simplest handoff.
    const retryPush = () => { void initNativePush((path) => window.location.assign(path)).then(() => syncPushToken()).catch(() => { /* retry on foreground/reconnect */ }); };
    retryPush();
    void onNativeNotificationTap((path) => window.location.assign(path));
    // Notifications switched off in iPhone Settings turn every bell off on return.
    void syncBellsWithPermission();
    const onVisible = () => { if (document.visibilityState === "visible") { retryPush(); void syncBellsWithPermission(); } };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", retryPush);

    // The phone may register with Apple before the user signs in, so link the
    // device token to the account on sign-in and detach it on sign-out.
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      // Defer calls out of the auth callback so getUser never waits on its own auth lock.
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION") setTimeout(() => { retryPush(); void syncBellsWithPermission(); }, 0);
    });

    // After Google/Apple or an email link returns, the sign-in codes sit in the
    // address bar. Once the session is stored, remove them so they can't be
    // copied or shared along with the page link.
    if (/[#&](access_token|refresh_token|error_description)=/.test(window.location.hash)) {
      void supabase.auth.getSession().finally(() => {
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      });
    }
    return () => { sub.subscription.unsubscribe(); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("online", retryPush); };
  }, []);

  useEffect(() => {
    // After an update, an open tab may request page files that no longer
    // exist ("Importing a module script failed"). Reload once to fetch fresh ones.
    const recover = () => { reloadForFreshFiles(); };
    const onPreload = (e: Event) => {
      e.preventDefault();
      recover();
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      if (isChunkLoadError(e.reason)) recover();
    };
    window.addEventListener("vite:preloadError", onPreload);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("vite:preloadError", onPreload);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <I18nProvider>
          <CurrencyProvider>
            <HeightUnitProvider>
              <AutoTranslateProvider>
                <LanguageReadyGate><FirstRunSetup><UsernameGate><Outlet /><TeamSignInReminder /></UsernameGate></FirstRunSetup></LanguageReadyGate>
                <Toaster />
              </AutoTranslateProvider>
            </HeightUnitProvider>
          </CurrencyProvider>
        </I18nProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function LanguageReadyGate({ children }: { children: ReactNode }) {
  const ready = useTranslationReady();
  const { switching } = useI18n();
  const loading = !ready || switching;
  return (
    <>
      <div inert={loading} className={loading ? "pointer-events-none select-none opacity-0" : "contents"}>{children}</div>
      {loading && <BrandLoading />}
    </>
  );
}
