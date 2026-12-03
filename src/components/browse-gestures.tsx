import { useEffect, useRef, useState } from "react";
import { useLocation, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { pullRefreshSettings } from "@/lib/pull-refresh";
import { Capacitor } from "@capacitor/core";


// Module-level so snapshots survive this component remounting on navigation.
const SNAPS = { current: new Map<number, { node: HTMLElement; scroll: number }>() };

/** Interactive gestures: navigation happens only after a completed drag is released. */
export function BrowseGestures() {
  const router = useRouter();
  const location = useLocation();
  const qc = useQueryClient();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [indicatorTop, setIndicatorTop] = useState(0);
  const [overHeader, setOverHeader] = useState(false);
  const busy = useRef(false);
  // Static snapshots of recently visited pages, keyed by history index, shown under the back swipe.
  const snaps = SNAPS;
  const idx = () => Number((router.history.location.state as unknown as Record<string, unknown>)?.__TSR_index ?? 0);
  useEffect(() => {
    const index = idx();
    const take = () => {
      const page = document.querySelector<HTMLElement>("[data-browse-page]");
      if (!page) return;
      const node = page.cloneNode(true) as HTMLElement;
      node.querySelectorAll("video,iframe,audio").forEach((n) => n.remove());
      node.removeAttribute("data-browse-page");
      snaps.current.set(index, { node, scroll: window.scrollY });
      for (const k of snaps.current.keys()) if (k > index || k < index - 8) snaps.current.delete(k);
    };
    const t = setTimeout(take, 150);
    const t2 = setTimeout(take, 1200);
    // Refresh right before any tap/click that may leave this page, so the snapshot is never stale or missing.
    const onTap = (e: Event) => { if (!(e.target instanceof Element) || !e.target.closest("[data-browse-page]")) return; if (e.type === "touchstart" && ((e as TouchEvent).touches[0]?.clientX ?? 99) <= 28) return; take(); };
    document.addEventListener("touchstart", onTap, { capture: true, passive: true });
    document.addEventListener("mousedown", onTap, true);
    let st: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => { if (st) clearTimeout(st); st = setTimeout(take, 400); };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { clearTimeout(t); clearTimeout(t2); document.removeEventListener("touchstart", onTap, true); document.removeEventListener("mousedown", onTap, true); if (st) clearTimeout(st); window.removeEventListener("scroll", onScroll); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.href]);
  useEffect(() => {
    const surface = document.querySelector<HTMLElement>("[data-browse-surface]");
    // Move the entire browsing page, including its header, but not the fixed tab bar.
    const content = document.querySelector<HTMLElement>("[data-browse-page]");
    if (!surface || !content) return;
    const refreshSettings = pullRefreshSettings(location.pathname);
    // Nothing OS and other Android launchers own the screen-edge back gesture.
    // Reserving it here prevents the WebView from consuming the system gesture.
    const androidNative = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
    // Identity headers remain stationary on these pages; only their body opens below.
    let refreshContent = content.querySelector<HTMLElement>("[data-refresh-body]") ?? content;
    let refreshHeader = content.querySelector<HTMLElement>("[data-refresh-header]");
    let start: { x: number; y: number; edge: boolean; top: boolean; allowRefresh: boolean } | null = null;
    let distance = 0;
    let axis: "back" | "refresh" | null = null;
    let underlay: HTMLDivElement | null = null;
    let pullBackdrop: HTMLDivElement | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pullOn = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reset = () => {
      timer = null;
      surface.style.transform = "";
      surface.style.transition = "";
      content.style.transform = "";
      content.style.transition = "";
      refreshContent.style.transform = "";
      refreshContent.style.transition = "";
      document.documentElement.style.overscrollBehaviorY = "";
      surface.style.background = "";
      surface.removeAttribute("data-pulling-refresh");
      const glowOff = surface.querySelector<HTMLElement>("[data-browse-glow]"); if (glowOff) glowOff.style.opacity = "";
      underlay?.remove(); underlay = null;
      pullBackdrop?.remove(); pullBackdrop = null;
      setPull(0); setOverHeader(false); pullOn = false;
    };
    const settle = () => {
      // A transform on the shell makes fixed navigation relative to the page.
      // Only animate elements that actually moved, never ordinary scrolls/taps.
      if (surface.style.transform) {
        surface.style.transition = reduced ? "none" : "transform 240ms cubic-bezier(.2,.8,.2,1)";
        surface.style.transform = "";
      }
      if (refreshContent.style.transform) {
        refreshContent.style.transition = reduced ? "none" : "transform 280ms cubic-bezier(.2,.8,.2,1)";
        refreshContent.style.transform = "";
      }
      setPull(0); pullOn = false;
      timer = setTimeout(reset, reduced ? 0 : 280);
    };
    const onStart = (event: TouchEvent) => {
      start = null; axis = null; distance = 0;
      if (busy.current || timer) return;
      const target = event.target instanceof Element ? event.target : null;
      if (event.touches.length !== 1 || target?.closest('input,textarea,select,[role="dialog"],nav')) return;
      let scrolledInnerY = false;
      let scrollableInnerX = false;
      for (let node = target; node && node !== document.body; node = node.parentElement) {
        const css = getComputedStyle(node);
        if (/auto|scroll/.test(css.overflowY) && node.scrollHeight > node.clientHeight + 2 && node.scrollTop > 2) scrolledInnerY = true;
        if (/auto|scroll/.test(css.overflowX) && node.scrollWidth > node.clientWidth + 2) scrollableInnerX = true;
      }
      const touch = event.touches[0];
      if (!touch) return;
      refreshContent = content.querySelector<HTMLElement>("[data-refresh-body]") ?? content;
      refreshHeader = content.querySelector<HTMLElement>("[data-refresh-header]");
      const blocksBack = Boolean(scrollableInnerX || target?.closest('button,[role="button"],[data-no-gesture]'));
      const allowRefresh = !scrolledInnerY && !target?.closest("[data-no-pull-refresh]");
      const scrollTop = Math.max(window.scrollY, document.documentElement.scrollTop, document.body.scrollTop);
      const edge = !blocksBack && !androidNative && touch.clientX <= 28 && router.history.canGoBack() && !["/","/favorites","/news","/transfers","/tickets"].includes(window.location.pathname.replace(/(.)\/$/, "$1"));
      const top = scrollTop <= refreshSettings.topTolerance;
      if (!edge && !(allowRefresh && top)) return;
      start = { x: touch.clientX, y: touch.clientY, edge, top, allowRefresh };
      setIndicatorTop(refreshHeader?.getBoundingClientRect().bottom ?? 0);
      const wholePageSportsHeader = refreshContent === content && Boolean(content.querySelector(".sports-header"));
      setOverHeader(wholePageSportsHeader);
      distance = 0; axis = null;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!start || !touch || busy.current) return;
      const dx = touch.clientX - start.x; const dy = touch.clientY - start.y;
      if (!axis) {
        if (start.edge && dx > 8 && dx > Math.abs(dy) * 1.5) axis = "back";
        else if (start.allowRefresh && start.top && dy > 10 && dy > Math.abs(dx) * 1.35) axis = "refresh";
        else if (dy < -10 || Math.abs(dx) > 16) { start = null; return; }
      }
      if (!axis) return;
      if (event.cancelable) event.preventDefault();
      document.documentElement.style.overscrollBehaviorY = "none";
      if (axis === "back") {
        distance = Math.max(0, Math.min(window.innerWidth, dx));
        if (!underlay) {
          underlay = document.createElement("div");
          underlay.className = "browse-back-underlay";
          underlay.setAttribute("aria-hidden", "true");
          const snap = snaps.current.get(idx() - 1);
          if (snap) {
            const inner = snap.node.cloneNode(true) as HTMLElement;
            inner.style.transform = `translateY(${-snap.scroll}px)`;
            underlay.append(inner);
          }
          document.body.append(underlay);
        }
        surface.style.transition = "none";
        surface.style.transform = `translateX(${distance}px)`;
        underlay.style.transform = `translateX(${-Math.max(0, window.innerWidth - distance) * 0.22}px)`;
      } else {
        distance = Math.max(0, dy);
        const offset = 110 * (1 - Math.exp(-distance / refreshSettings.resistance));
        refreshContent.style.transition = "none";
        refreshContent.style.transform = `translateY(${offset}px)`;
        surface.style.background = "var(--background)";
        const sportsBg = refreshContent === content ? content.querySelector<HTMLElement>(".sports-header .sports-header-background") : null;
        if (sportsBg) {
          surface.setAttribute("data-pulling-refresh", "1");
          if (!pullBackdrop) {
            pullBackdrop = document.createElement("div");
            pullBackdrop.setAttribute("aria-hidden", "true");
            pullBackdrop.setAttribute("data-pull-backdrop", "1");
            pullBackdrop.style.cssText = "position:fixed;top:0;left:0;right:0;height:240px;z-index:1;pointer-events:none;overflow:hidden;background:var(--sports-header-surface);";
            const clone = sportsBg.cloneNode(true) as HTMLElement;
            clone.style.top = "0px";
            clone.style.zIndex = "0";
            pullBackdrop.append(clone);
            surface.insertBefore(pullBackdrop, content);
          }
        }
        const glow = surface.querySelector<HTMLElement>("[data-browse-glow]"); if (glow) glow.style.opacity = "0";
        if (!pullOn) { pullOn = true; setPull(1); }
        const ind = document.querySelector<HTMLElement>("[data-pull-indicator]");
        if (ind) {
          const progress = Math.min(1, distance / refreshSettings.threshold);
          ind.style.opacity = String(progress);
          ind.style.setProperty("--spokes", String(Math.min(8, Math.ceil(progress * 8))));
        }
      }
    };
    const onEnd = () => {
      if (!start) return;
      start = null;
      if (!axis) return;
      if (axis === "back" && distance >= window.innerWidth * 0.34) {
        busy.current = true;
        surface.style.transition = reduced ? "none" : "transform 200ms ease-out";
        surface.style.transform = `translateX(${window.innerWidth}px)`;
        if (underlay) { underlay.style.transition = "transform 200ms ease-out"; underlay.style.transform = "translateX(0px)"; }
        timer = setTimeout(() => { reset(); timer = null; busy.current = false; router.history.back(); }, reduced ? 0 : 200);
      } else if (axis === "refresh" && distance >= refreshSettings.threshold) {
        busy.current = true; setRefreshing(true);
        // One light buzz the moment the refresh actually triggers, like iOS.
        void (async () => {
          try {
            const { Capacitor } = await import("@capacitor/core");
            if (Capacitor.isNativePlatform()) {
              const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
              await Haptics.impact({ style: ImpactStyle.Light });
              return;
            }
          } catch { /* fall through */ }
          try { navigator.vibrate?.(10); } catch { /* unsupported */ }
        })();
        refreshContent.style.transition = "transform 180ms ease-out";
        refreshContent.style.transform = "translateY(64px)";
        void Promise.all([qc.invalidateQueries(), router.invalidate(), new Promise((resolve) => setTimeout(resolve, 500))]).catch(() => {}).finally(() => {
          busy.current = false; setRefreshing(false); settle();
        });
      } else settle();
      axis = null; distance = 0;
    };
    const cancel = () => { const moved = axis !== null; start = null; axis = null; distance = 0; if (moved) settle(); };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", cancel);
    // Clear transition locks once the spring completes.
    const transitionEnd = () => { if (!busy.current && timer) { clearTimeout(timer); timer = null; reset(); } };
    surface.addEventListener("transitionend", transitionEnd); content.addEventListener("transitionend", transitionEnd);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("touchstart", onStart); document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd); document.removeEventListener("touchcancel", cancel);
      surface.removeEventListener("transitionend", transitionEnd); content.removeEventListener("transitionend", transitionEnd);
      reset(); busy.current = false;
    };
  }, [router, qc, location.pathname]);
  if (!pull && !refreshing) return null;
  return (
    <div data-gesture-ui data-over-header={overHeader ? "1" : undefined} role="status" aria-label={refreshing ? "Refreshing" : "Pull to refresh"} className={`pointer-events-none fixed inset-x-0 flex h-12 items-center justify-center ${overHeader ? "z-40" : "z-20"}`} style={{ top: indicatorTop || "var(--sa-top)" }}>
      <div data-pull-indicator className={`ios-spinner ${refreshing ? "is-spinning" : ""}`} style={refreshing ? { opacity: 1 } : undefined}>
        {Array.from({ length: 8 }, (_, i) => <span key={i} style={{ transform: `rotate(${i * 45}deg) translateY(-7px)`, ["--i" as string]: i }} />)}
      </div>
    </div>
  );
}
