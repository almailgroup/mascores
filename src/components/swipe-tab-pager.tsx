import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { preserveHeaderOnTabSwitch, scrollPreservingHeader } from "@/hooks/use-collapsing-header";

const COLLAPSING_HEADER_SELECTOR = "[data-refresh-header], .match-hero, .club-profile-header, .collapsing-comp-header";
import {
  clamp,
  continuousDragPos,
  decideContinuousTarget,
  easeOutCubic,
  interpolateIndicator,
  visiblePanelRange,
  type TabIndicatorRect,
} from "@/lib/tab-pager";

type PanelMotionFrame =
  | {
      mode: "drag";
      pos: number;
      width: number;
      anchorIndex: number;
      incomingTop: number;
    }
  | {
      mode: "tap";
      fromIndex: number;
      toIndex: number;
      t: number;
      width: number;
      fromScrollY: number;
    };

type ProgressListener = (pos: number) => void;
type PanelListener = (frame: PanelMotionFrame | null) => void;

type PagerState = {
  tabs: readonly string[];
  value: string;
  activeIndex: number;
  rtl: boolean;
  onChange: (next: string) => void;
};

type PagerController = {
  getState: () => PagerState;
  getPosition: () => number;
  setIndicatorPosition: (pos: number) => void;
  setPanelFrame: (frame: PanelMotionFrame | null) => void;
  registerPanelWidth: (getter: () => number) => () => void;
  subscribeIndicator: (fn: ProgressListener) => () => void;
  subscribePanel: (fn: PanelListener) => () => void;
  skipNextTapAnim: (targetTab: string) => void;
  cancelActiveAnim: () => void;
  registerCancel: (cancel: () => void) => void;
  isMotionActive: () => boolean;
  setMotionActive: (active: boolean) => void;
  notifySettle: (index: number) => void;
  subscribeSettle: (fn: (index: number) => void) => () => void;
};

const TabPagerControllerContext = createContext<PagerController | null>(null);
const TabPagerStateContext = createContext<PagerState | null>(null);

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function measureIncomingTop(el: HTMLElement): number {
  const headers = document.querySelectorAll<HTMLElement>(
    "[data-refresh-header], .match-hero, .club-profile-header, .collapsing-comp-header, [data-shell-header]",
  );
  let stickyBottom = 0;
  headers.forEach((h) => {
    const cs = getComputedStyle(h);
    if (cs.display === "none" || cs.visibility === "hidden") return;
    if (cs.position !== "sticky" && cs.position !== "fixed") return;
    const r = h.getBoundingClientRect();
    if (r.height > 0 && r.bottom > stickyBottom && r.top <= 4) {
      stickyBottom = r.bottom;
    }
  });
  return Math.max(0, Math.round(stickyBottom - el.getBoundingClientRect().top));
}

function shellHeaderHeight(): number {
  const shellHeader = document.querySelector<HTMLElement>("[data-shell-header]");
  return shellHeader && getComputedStyle(shellHeader).display !== "none" ? Math.round(shellHeader.getBoundingClientRect().height) : 0;
}

/**
 * How far the page moves back up when a tab switch settles, which is also where an
 * incoming panel must sit while it is dragged in so it lands exactly where it was shown.
 */
function measureSettleOffset(el: HTMLElement): number {
  const scrollY = window.scrollY;
  if (document.querySelector(COLLAPSING_HEADER_SELECTOR)) return Math.max(0, Math.round(scrollY - Math.min(scrollY, shellHeaderHeight())));
  return Math.min(Math.round(scrollY), measureIncomingTop(el));
}

/**
 * How far the page must scroll, once a panel has taken over, for its focus card
 * (current round, next fixture) to rest under the sticky header. Measured once per
 * switch, before anything moves, and capped by how far the page will be able to scroll,
 * so the glide and the final scroll always agree and nothing moves afterwards.
 */
function measurePanelFocus(container: HTMLElement, slot: HTMLElement, incomingTop: number): number {
  const target = slot.querySelector<HTMLElement>("[data-tab-focus]");
  if (!target) return 0;
  const offset = target.getBoundingClientRect().top - slot.getBoundingClientRect().top - 12;
  if (offset <= 0) return 0;
  const scrollY = window.scrollY;
  const collapsing = Boolean(document.querySelector(COLLAPSING_HEADER_SELECTOR));
  const settledScrollY = collapsing ? Math.min(scrollY, shellHeaderHeight()) : Math.max(0, scrollY - incomingTop);
  const containerDocTop = container.getBoundingClientRect().top + scrollY;
  const below = Math.max(0, document.documentElement.scrollHeight - (containerDocTop + container.offsetHeight));
  const room = containerDocTop + slot.scrollHeight + below - window.innerHeight - settledScrollY;
  return Math.max(0, Math.round(Math.min(offset, room)));
}

export function SwipeTabGroup<T extends string>({
  tabs,
  value,
  onChange,
  children,
}: {
  tabs: readonly T[];
  value: T;
  onChange: (tab: T) => void;
  children: ReactNode;
}) {
  const { lang } = useI18n();
  const rtl = lang === "ar";
  const activeIndex = Math.max(0, tabs.indexOf(value));

  const stateRef = useRef<PagerState>({
    tabs,
    value,
    activeIndex,
    rtl,
    onChange: (next) => onChange(next as T),
  });
  stateRef.current = {
    tabs,
    value,
    activeIndex,
    rtl,
    onChange: (next) => onChange(next as T),
  };

  const posRef = useRef(activeIndex);
  const motionActiveRef = useRef(false);
  const prevRef = useRef<{ tab: T; index: number }>({ tab: value, index: activeIndex });
  const skipTapTabRef = useRef<string | null>(null);
  const cancelAnimRef = useRef<(() => void) | null>(null);
  const panelWidthGetterRef = useRef<(() => number) | null>(null);
  const indicatorListeners = useRef(new Set<ProgressListener>());
  const panelListeners = useRef(new Set<PanelListener>());
  const settleListeners = useRef(new Set<(index: number) => void>());

  const emitIndicator = useCallback((pos: number) => {
    posRef.current = pos;
    indicatorListeners.current.forEach((fn) => fn(pos));
  }, []);

  const emitPanel = useCallback((frame: PanelMotionFrame | null) => {
    panelListeners.current.forEach((fn) => fn(frame));
  }, []);

  const cancelActiveAnim = useCallback(() => {
    cancelAnimRef.current?.();
    cancelAnimRef.current = null;
  }, []);

  const registerCancel = useCallback((cancel: () => void) => {
    cancelAnimRef.current?.();
    cancelAnimRef.current = cancel;
  }, []);

  const notifySettle = useCallback((index: number) => {
    settleListeners.current.forEach((fn) => fn(index));
  }, []);

  const registerPanelWidth = useCallback((getter: () => number) => {
    panelWidthGetterRef.current = getter;
    return () => {
      if (panelWidthGetterRef.current === getter) panelWidthGetterRef.current = null;
    };
  }, []);

  // Stable controller reference so touch listeners and subscriptions never tear down mid-swipe.
  const controller = useMemo<PagerController>(
    () => ({
      getState: () => stateRef.current,
      getPosition: () => posRef.current,
      setIndicatorPosition: emitIndicator,
      setPanelFrame: emitPanel,
      registerPanelWidth,
      subscribeIndicator: (fn) => {
        indicatorListeners.current.add(fn);
        return () => indicatorListeners.current.delete(fn);
      },
      subscribePanel: (fn) => {
        panelListeners.current.add(fn);
        return () => panelListeners.current.delete(fn);
      },
      skipNextTapAnim: (targetTab) => {
        skipTapTabRef.current = targetTab;
      },
      cancelActiveAnim,
      registerCancel,
      isMotionActive: () => motionActiveRef.current,
      setMotionActive: (active) => {
        motionActiveRef.current = active;
      },
      notifySettle,
      subscribeSettle: (fn) => {
        settleListeners.current.add(fn);
        return () => settleListeners.current.delete(fn);
      },
    }),
    [emitIndicator, emitPanel, registerPanelWidth, cancelActiveAnim, registerCancel, notifySettle],
  );

  // Smoothly glide both indicator and panels when tab changes via tap or programmatically.
  useLayoutEffect(() => {
    const prev = prevRef.current;
    if (prev.tab === value && prev.index === activeIndex) return;
    prevRef.current = { tab: value, index: activeIndex };

    if (skipTapTabRef.current === value) {
      skipTapTabRef.current = null;
      motionActiveRef.current = false;
      emitIndicator(activeIndex);
      emitPanel(null);
      notifySettle(activeIndex);
      return;
    }

    cancelActiveAnim();
    const startPos = posRef.current;
    const targetPos = activeIndex;
    const fromIndex = tabs.indexOf(prev.tab);

    if (prefersReducedMotion() || prev.tab === value || fromIndex < 0 || fromIndex === targetPos) {
      motionActiveRef.current = false;
      emitIndicator(targetPos);
      if (fromIndex >= 0 && fromIndex !== targetPos) {
        emitPanel({ mode: "tap", fromIndex, toIndex: targetPos, t: 1, width: 1, fromScrollY: window.scrollY });
      }
      emitPanel(null);
      notifySettle(targetPos);
      return;
    }

    notifySettle(targetPos);
    motionActiveRef.current = true;

    const width = Math.max(1, panelWidthGetterRef.current?.() ?? window.innerWidth);
    const fromScrollY = window.scrollY;
    const startTime = performance.now();
    const duration = 240;
    let raf = 0;
    let stopped = false;

    // Start visually on the previous panel so frame 0 never jumps.
    emitPanel({ mode: "tap", fromIndex, toIndex: targetPos, t: 0, width, fromScrollY });
    emitIndicator(startPos);

    const step = (now: number) => {
      if (stopped) return;
      const rawT = (now - startTime) / duration;
      const e = easeOutCubic(rawT);
      const curPos = startPos + (targetPos - startPos) * e;
      emitIndicator(curPos);
      emitPanel({ mode: "tap", fromIndex, toIndex: targetPos, t: e, width, fromScrollY });
      if (rawT < 1) {
        raf = requestAnimationFrame(step);
      } else {
        cancelAnimRef.current = null;
        motionActiveRef.current = false;
        emitIndicator(targetPos);
        emitPanel(null);
      }
    };

    raf = requestAnimationFrame(step);
    cancelAnimRef.current = () => {
      stopped = true;
      cancelAnimationFrame(raf);
      motionActiveRef.current = false;
    };
  }, [value, activeIndex, tabs, cancelActiveAnim, emitIndicator, emitPanel, notifySettle]);

  useEffect(() => () => cancelActiveAnim(), [cancelActiveAnim]);

  const pagerState = useMemo<PagerState>(
    () => ({ tabs, value, activeIndex, rtl, onChange: (next) => onChange(next as T) }),
    [tabs, value, activeIndex, rtl, onChange],
  );

  return (
    <TabPagerControllerContext.Provider value={controller}>
      <TabPagerStateContext.Provider value={pagerState}>{children}</TabPagerStateContext.Provider>
    </TabPagerControllerContext.Provider>
  );
}

export function SwipeTabs<T extends string>({
  children,
  className = "",
  tabs,
  value,
  layout = "scroll",
  indicatorClassName = "bg-current",
  indicatorInset = 8,
  "aria-label": ariaLabel,
}: {
  children: ReactNode;
  className?: string;
  tabs?: readonly T[];
  value?: T;
  onChange?: (tab: T) => void;
  layout?: "scroll" | "grid";
  indicatorClassName?: string;
  indicatorInset?: number;
  "aria-label"?: string;
}) {
  const { lang } = useI18n();
  const controller = useContext(TabPagerControllerContext);
  const pagerState = useContext(TabPagerStateContext);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<TabIndicatorRect[]>([]);
  const [edge, setEdge] = useState({ start: false, end: false });
  const [moved, setMoved] = useState(false);

  const activeIndex = pagerState ? pagerState.activeIndex : tabs && value ? Math.max(0, tabs.indexOf(value)) : 0;
  const tabCount = pagerState ? pagerState.tabs.length : tabs?.length ?? 0;

  const applyIndicator = useCallback(
    (pos: number) => {
      const bar = indicatorRef.current;
      if (!bar) return;
      const rect = interpolateIndicator(rectsRef.current, pos, indicatorInset);
      if (!rect) {
        bar.style.opacity = "0";
        return;
      }
      bar.style.opacity = "1";
      bar.style.transform = `translate3d(${rect.left}px, 0, 0)`;
      bar.style.width = `${rect.width}px`;
    },
    [indicatorInset],
  );

  const measure = useCallback(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const innerRect = inner.getBoundingClientRect();
    const items = Array.from(inner.children).filter(
      (node): node is HTMLElement => node instanceof HTMLElement && node !== indicatorRef.current,
    );
    rectsRef.current = items.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left - innerRect.left, width: r.width };
    });
    const pos = controller ? (controller.isMotionActive() ? controller.getPosition() : activeIndex) : activeIndex;
    applyIndicator(pos);
  }, [activeIndex, applyIndicator, controller]);

  const centerTab = useCallback((index: number, smooth: boolean) => {
    if (layout !== "scroll") return;
    const scroller = scrollRef.current;
    const inner = innerRef.current;
    if (!scroller || !inner) return;
    const items = Array.from(inner.children).filter(
      (node): node is HTMLElement => node instanceof HTMLElement && node !== indicatorRef.current,
    );
    const target = items[index];
    if (!target) return;
    const sRect = scroller.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    const delta = tRect.left + tRect.width / 2 - (sRect.left + sRect.width / 2);
    if (Math.abs(delta) > 4) {
      scroller.scrollBy({ left: delta, behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto" });
    }
  }, [layout]);

  useLayoutEffect(() => {
    measure();
    const inner = innerRef.current;
    if (!inner || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(inner);
    Array.from(inner.children).forEach((el) => {
      if (el instanceof HTMLElement && el !== indicatorRef.current) ro.observe(el);
    });
    return () => ro.disconnect();
  }, [measure, tabCount, lang]);

  useEffect(() => {
    if (!controller) {
      applyIndicator(activeIndex);
      return;
    }
    const unsubPos = controller.subscribeIndicator(applyIndicator);
    const unsubSettle = controller.subscribeSettle((idx) => centerTab(idx, true));
    return () => {
      unsubPos();
      unsubSettle();
    };
  }, [controller, activeIndex, applyIndicator, centerTab]);

  // Re-measure once web fonts finish loading so the underline width never drifts.
  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) measure();
    });
    return () => {
      alive = false;
    };
  }, [measure]);

  useEffect(() => {
    if (layout !== "scroll") return;
    const node = scrollRef.current;
    if (!node) return;
    const update = () => {
      const max = node.scrollWidth - node.clientWidth;
      const pos = Math.abs(node.scrollLeft);
      setEdge({ start: max > 8 && pos > 8, end: max > 8 && pos < max - 8 });
    };
    const onScroll = () => {
      update();
      setMoved(true);
    };
    update();
    const timer = window.setTimeout(update, 400);
    node.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.clearTimeout(timer);
      node.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", update);
    };
  }, [children, layout]);

  const nudge = (dir: 1 | -1) => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollBy({
      left: dir * Math.max(160, node.clientWidth * 0.8) * (lang === "ar" ? -1 : 1),
      behavior: "smooth",
    });
  };

  const indicator = (
    <span
      ref={indicatorRef}
      aria-hidden="true"
      data-tab-indicator
      className={`pointer-events-none absolute bottom-0 left-0 h-[3px] rounded-t-full will-change-transform ${indicatorClassName}`}
      style={{ opacity: 0, width: 0 }}
    />
  );

  if (layout === "grid") {
    return (
      <div
        ref={innerRef}
        role="tablist"
        aria-label={ariaLabel}
        data-no-gesture
        data-swipe-tabs
        className={`relative grid ${className}`}
      >
        {children}
        {indicator}
      </div>
    );
  }

  const hint = edge.end && !moved;
  const arrowCls =
    "absolute top-1/2 z-10 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-current/10 text-current transition-opacity duration-300";

  return (
    <div className="relative" data-no-gesture data-swipe-tabs>
      <div
        ref={scrollRef}
        className="max-w-full overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div ref={innerRef} role="tablist" aria-label={ariaLabel} className={`relative flex min-w-full ${tabCount > 0 && tabCount <= 4 ? "w-full [&>[role=tab]]:min-w-0 [&>[role=tab]]:flex-1 [&>[role=tab]]:px-1 [&>[role=tab]]:text-center" : "w-max"} ${className}`}>
          {children}
          {indicator}
        </div>
      </div>
      <button
        type="button"
        aria-label="More tabs"
        tabIndex={hint ? 0 : -1}
        onClick={() => nudge(1)}
        className={`${arrowCls} end-0 ${hint ? "opacity-70" : "pointer-events-none opacity-0"}`}
      >
        <ChevronRight className="h-4 w-4 rtl:rotate-180" />
      </button>
    </div>
  );
}

export function SwipeTabPanels<T extends string>({
  renderPanel,
  className = "",
  refreshBody = false,
  swipeScope,
  ...rest
}: {
  renderPanel: (tab: T, isActive: boolean) => ReactNode;
  className?: string;
  refreshBody?: boolean;
  /** Selector of an ancestor whose whole area starts a tab swipe (e.g. the sticky header above the panels). */
  swipeScope?: string;
} & Omit<HTMLAttributes<HTMLDivElement>, "children">) {
  const controller = useContext(TabPagerControllerContext);
  const pagerState = useContext(TabPagerStateContext);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<Array<HTMLDivElement | null>>([]);
  // Mount the initial active tab on frame 0 for instant paint, then pre-mount every
  // remaining tab in the background on the next animation frame so swipes never load or lag.
  const [backgroundReady, setBackgroundReady] = useState(false);
  const backgroundReadyRef = useRef(false);
  const pendingCommitRef = useRef<{ incomingTop: number; scrollY: number; focus: number; fallbackTimer: number | null } | null>(null);

  const ensureBackgroundMounted = useCallback(() => {
    if (backgroundReadyRef.current) return;
    backgroundReadyRef.current = true;
    setBackgroundReady(true);
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(ensureBackgroundMounted);
    return () => cancelAnimationFrame(raf);
  }, [ensureBackgroundMounted]);

  // A panel taken out of the flow must keep the exact box it has in the flow (inside the
  // container's side padding); otherwise it is drawn wider while moving and snaps smaller on arrival.
  const slotBox = useCallback(() => {
    const container = containerRef.current;
    if (!container) return { left: "0px", width: "100%" };
    const cs = getComputedStyle(container);
    const padLeft = parseFloat(cs.paddingLeft) || 0;
    const padRight = parseFloat(cs.paddingRight) || 0;
    return { left: `${padLeft}px`, width: `${Math.max(0, container.clientWidth - padLeft - padRight)}px` };
  }, []);

  const applyIdleStyles = useCallback((activeIdx: number) => {
    const container = containerRef.current;
    if (container) container.style.overflowX = "";
    const box = slotBox();
    slotRefs.current.forEach((node, idx) => {
      if (!node) return;
      const isActive = idx === activeIdx;
      node.style.position = isActive ? "relative" : "absolute";
      node.style.top = isActive ? "" : "0px";
      node.style.left = isActive ? "" : box.left;
      node.style.width = isActive ? "100%" : box.width;
      node.style.height = isActive ? "" : "0px";
      node.style.overflow = isActive ? "" : "hidden";
      node.style.visibility = isActive ? "visible" : "hidden";
      node.style.pointerEvents = isActive ? "" : "none";
      node.style.transform = "";
      node.style.willChange = "";
      node.style.clipPath = "";
      (node as HTMLElement & { inert: boolean }).inert = !isActive;
    });
  }, [slotBox]);

  const focusOffsetsRef = useRef<number[]>([]);
  const tapFocusRef = useRef(0);
  const tapKeyRef = useRef("");

  const applyMotionFrame = useCallback(
    (frame: PanelMotionFrame | null) => {
      const state = controller?.getState();
      if (!state) return;
      if (!frame) {
        focusOffsetsRef.current = [];
        applyIdleStyles(state.activeIndex);
        const settleFocus = tapFocusRef.current;
        tapFocusRef.current = 0;
        tapKeyRef.current = "";
        // Same frame as the handover, so the focus card stays exactly where the glide left it.
        if (settleFocus > 0) scrollPreservingHeader(window.scrollY + settleFocus);
        return;
      }
      const container = containerRef.current;
      if (container) container.style.overflowX = "clip";
      const dirSign = state.rtl ? -1 : 1;
      const box = slotBox();

      if (frame.mode === "drag") {
        const [lo, hi] = visiblePanelRange(frame.pos, state.tabs.length);
        slotRefs.current.forEach((node, idx) => {
          if (!node) return;
          const isAnchor = idx === frame.anchorIndex;
          const isVisible = idx === lo || idx === hi;
          node.style.position = isAnchor ? "relative" : "absolute";
          node.style.left = isAnchor ? "" : box.left;
          node.style.width = isAnchor ? "100%" : box.width;
          if (isVisible) {
            const offsetPx = (idx - frame.pos) * dirSign * frame.width;
            const focusOffset = isAnchor ? 0 : (focusOffsetsRef.current[idx] ?? 0);
            node.style.top = isAnchor ? "" : `${frame.incomingTop - focusOffset}px`;
            node.style.height = "";
            node.style.overflow = "";
            node.style.visibility = "visible";
            node.style.pointerEvents = "none";
            node.style.transform = `translate3d(${offsetPx}px, 0, 0)`;
            node.style.willChange = "transform";
            node.style.clipPath = focusOffset > 0 ? `inset(${focusOffset}px 0px 0px 0px)` : "";
          } else {
            node.style.top = isAnchor ? "" : "0px";
            node.style.height = isAnchor ? "" : "0px";
            node.style.overflow = isAnchor ? "" : "hidden";
            node.style.visibility = "hidden";
            node.style.pointerEvents = "none";
            node.style.transform = "";
            node.style.willChange = "";
            node.style.clipPath = "";
          }
          (node as HTMLElement & { inert: boolean }).inert = true;
        });
        return;
      }

      // Direct tap glide: animate only the leaving tab and destination tab (never intermediate tabs).
      const sign = frame.toIndex >= frame.fromIndex ? 1 : -1;
      const tapKey = `${frame.fromIndex}>${frame.toIndex}@${frame.fromScrollY}`;
      if (tapKeyRef.current !== tapKey) {
        // Once per switch, before anything moves: where the destination will rest, then
        // put the page back under its sticky header so nothing moves after the glide.
        tapKeyRef.current = tapKey;
        const toSlot = slotRefs.current[frame.toIndex];
        tapFocusRef.current = toSlot && container ? measurePanelFocus(container, toSlot, measureIncomingTop(container)) : 0;
        if (document.querySelector(COLLAPSING_HEADER_SELECTOR)) preserveHeaderOnTabSwitch();
      }
      const tapFocus = tapFocusRef.current;
      const outgoingTop = Math.round(window.scrollY - frame.fromScrollY);
      slotRefs.current.forEach((node, idx) => {
        if (!node) return;
        const isTo = idx === frame.toIndex;
        const isFrom = idx === frame.fromIndex;
        node.style.position = isTo ? "relative" : "absolute";
        node.style.left = isTo ? "" : box.left;
        node.style.width = isTo ? "100%" : box.width;
        if (isTo || isFrom) {
          const offsetPx = isTo
            ? sign * dirSign * frame.width * (1 - frame.t)
            : -sign * dirSign * frame.width * frame.t;
          node.style.top = isTo ? "" : `${outgoingTop}px`;
          node.style.height = "";
          node.style.overflow = "";
          node.style.visibility = "visible";
          node.style.pointerEvents = "none";
          node.style.transform = `translate3d(${offsetPx}px, ${isTo ? -tapFocus : 0}px, 0)`;
          node.style.willChange = "transform";
          node.style.clipPath = isFrom && outgoingTop < 0 ? `inset(${-outgoingTop}px 0px 0px 0px)` : isTo && tapFocus > 0 ? `inset(${tapFocus}px 0px 0px 0px)` : "";
        } else {
          node.style.top = "0px";
          node.style.height = "0px";
          node.style.overflow = "hidden";
          node.style.visibility = "hidden";
          node.style.pointerEvents = "none";
          node.style.transform = "";
          node.style.willChange = "";
          node.style.clipPath = "";
        }
        (node as HTMLElement & { inert: boolean }).inert = true;
      });
    },
    [applyIdleStyles, controller, slotBox],
  );

  useEffect(() => {
    if (!controller) return;
    return controller.registerPanelWidth(() => containerRef.current?.getBoundingClientRect().width || window.innerWidth);
  }, [controller]);

  // Subscribe once to imperative motion frames (0 React re-renders per frame).
  useEffect(() => {
    if (!controller) return;
    return controller.subscribePanel(applyMotionFrame);
  }, [controller, applyMotionFrame]);

  // Synchronously hand over from imperative drag frame to settled active panel before paint (0 flash).
  const activeIdx = pagerState?.activeIndex ?? 0;
  const tabCount = pagerState?.tabs.length ?? 0;
  useLayoutEffect(() => {
    const pending = pendingCommitRef.current;
    if (pending) {
      if (pending.fallbackTimer != null) window.clearTimeout(pending.fallbackTimer);
      pendingCommitRef.current = null;
      applyIdleStyles(activeIdx);
      if (pending.incomingTop > 0) {
        const hasCollapsingHeader = Boolean(document.querySelector(COLLAPSING_HEADER_SELECTOR));
        if (hasCollapsingHeader) preserveHeaderOnTabSwitch();
        else window.scrollTo({ top: Math.max(0, pending.scrollY - pending.incomingTop), behavior: "instant" });
      }
      // Same frame as the handover: the panel was dragged in resting on its focus card.
      if (pending.focus > 0) scrollPreservingHeader(window.scrollY + pending.focus);
      return;
    }
    if (!controller?.isMotionActive()) {
      applyIdleStyles(activeIdx);
    }
  }, [activeIdx, tabCount, backgroundReady, applyIdleStyles, controller]);

  useEffect(() => {
    if (!controller) return;
    const el = containerRef.current;
    if (!el) return;
    // Touches may start anywhere in the scope (e.g. on the header above); the panels still do the moving.
    const scope = (swipeScope ? el.closest<HTMLElement>(swipeScope) : null) ?? el;

    let start: {
      x: number;
      y: number;
      width: number;
      startPos: number;
      anchorIndex: number;
      incomingTop: number;
      lastX: number;
      lastTime: number;
      velocity: number;
    } | null = null;
    let horizontal = false;
    let currentPos = 0;
    let lastRevealed = -1;

    const hasHorizontalScroller = (target: Element | null) => {
      for (let node = target; node && node !== scope && node !== document.body; node = node.parentElement) {
        if (node.scrollWidth > node.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(node).overflowX)) {
          return true;
        }
      }
      return false;
    };

    const onStart = (event: TouchEvent) => {
      start = null;
      horizontal = false;
      const state = controller.getState();
      if (state.tabs.length <= 1) return;
      const touch = event.touches[0];
      const target = event.target instanceof Element ? event.target : null;
      if (
        !touch ||
        event.touches.length !== 1 ||
        touch.clientX <= 28 ||
        touch.clientX >= window.innerWidth - 28 ||
        target?.closest('input,textarea,select,[role="dialog"],[data-no-gesture],[data-refresh-header],[data-shell-header],nav') ||
        hasHorizontalScroller(target)
      ) {
        return;
      }
      const width = Math.max(1, el.getBoundingClientRect().width || window.innerWidth);
      const now = performance.now();
      start = {
        x: touch.clientX,
        y: touch.clientY,
        width,
        startPos: controller.isMotionActive() ? controller.getPosition() : state.activeIndex,
        anchorIndex: state.activeIndex,
        incomingTop: measureSettleOffset(el),
        lastX: touch.clientX,
        lastTime: now,
        velocity: 0,
      };
      currentPos = start.startPos;
      lastRevealed = Math.round(currentPos);
    };

    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!start || !touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (!horizontal) {
        if (Math.abs(dy) >= 10 && Math.abs(dy) >= Math.abs(dx)) {
          start = null;
          return;
        }
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
        horizontal = true;
        ensureBackgroundMounted();
        // Catch any running settle animation smoothly at its exact current position.
        const state = controller.getState();
        const livePos = controller.isMotionActive() ? controller.getPosition() : state.activeIndex;
        controller.cancelActiveAnim();
        controller.setMotionActive(true);
        start.startPos = livePos;
        start.anchorIndex = state.activeIndex;
        start.incomingTop = measureSettleOffset(el);
        const incomingTop = start.incomingTop;
        focusOffsetsRef.current = slotRefs.current.map((slot, idx) =>
          slot && idx !== state.activeIndex ? measurePanelFocus(el, slot, incomingTop) : 0,
        );
      }
      if (event.cancelable) event.preventDefault();
      const state = controller.getState();
      const now = performance.now();
      const dt = Math.max(1, now - start.lastTime);
      const instantV = (touch.clientX - start.lastX) / dt;
      start.velocity = start.velocity * 0.4 + instantV * 0.6;
      start.lastX = touch.clientX;
      start.lastTime = now;

      currentPos = continuousDragPos(start.startPos, dx, start.width, state.tabs.length, state.rtl);
      controller.setPanelFrame({
        mode: "drag",
        pos: currentPos,
        width: start.width,
        anchorIndex: start.anchorIndex,
        incomingTop: start.incomingTop,
      });
      controller.setIndicatorPosition(currentPos);
      const nearest = clamp(Math.round(currentPos), 0, state.tabs.length - 1);
      if (nearest !== lastRevealed) {
        lastRevealed = nearest;
        controller.notifySettle(nearest);
      }
    };

    const finish = (cancelled = false) => {
      if (!start) return;
      const activeStart = start;
      start = null;
      if (!horizontal) return;
      horizontal = false;

      const state = controller.getState();
      const targetIndex = cancelled
        ? clamp(Math.round(activeStart.startPos), 0, state.tabs.length - 1)
        : decideContinuousTarget(currentPos, activeStart.startPos, activeStart.velocity, state.tabs.length, state.rtl);
      const targetTab = state.tabs[targetIndex];
      const fromPos = currentPos;
      const toPos = targetIndex;

      const commitTarget = () => {
        controller.setMotionActive(false);
        controller.setIndicatorPosition(targetIndex);
        const latest = controller.getState();
        if (targetTab && targetTab !== latest.value) {
          // Keep destination visually locked at translate3d(0,0,0) until useLayoutEffect hands over.
          const fallbackTimer = window.setTimeout(() => {
            if (pendingCommitRef.current) {
              pendingCommitRef.current = null;
              controller.setPanelFrame(null);
            }
          }, 120);
          pendingCommitRef.current = {
            incomingTop: activeStart.incomingTop,
            scrollY: window.scrollY,
            focus: focusOffsetsRef.current[targetIndex] ?? 0,
            fallbackTimer,
          };
          controller.skipNextTapAnim(targetTab);
          latest.onChange(targetTab);
        } else {
          controller.setPanelFrame(null);
        }
      };

      if (prefersReducedMotion()) {
        commitTarget();
        return;
      }

      const distance = Math.min(1, Math.abs(toPos - fromPos));
      const duration = Math.round(140 + distance * 120);
      const startTime = performance.now();
      let raf = 0;
      let stopped = false;

      controller.notifySettle(targetIndex);

      const animate = (now: number) => {
        if (stopped) return;
        const rawT = (now - startTime) / duration;
        const e = easeOutCubic(rawT);
        const cur = fromPos + (toPos - fromPos) * e;
        controller.setPanelFrame({
          mode: "drag",
          pos: cur,
          width: activeStart.width,
          anchorIndex: activeStart.anchorIndex,
          incomingTop: activeStart.incomingTop,
        });
        controller.setIndicatorPosition(cur);
        if (rawT < 1) {
          raf = requestAnimationFrame(animate);
        } else {
          commitTarget();
        }
      };

      raf = requestAnimationFrame(animate);
      controller.registerCancel(() => {
        stopped = true;
        cancelAnimationFrame(raf);
      });
    };

    const onEnd = () => finish(false);
    const onCancel = () => finish(true);
    scope.addEventListener("touchstart", onStart, { passive: true });
    scope.addEventListener("touchmove", onMove, { passive: false });
    scope.addEventListener("touchend", onEnd);
    scope.addEventListener("touchcancel", onCancel);
    return () => {
      scope.removeEventListener("touchstart", onStart);
      scope.removeEventListener("touchmove", onMove);
      scope.removeEventListener("touchend", onEnd);
      scope.removeEventListener("touchcancel", onCancel);
    };
  }, [controller, ensureBackgroundMounted, swipeScope]);

  if (!pagerState) return null;

  slotRefs.current.length = pagerState.tabs.length;

  return (
    <div
      ref={containerRef}
      data-tab-panels
      data-refresh-body={refreshBody ? "" : undefined}
      className={`relative ${className}`}
      {...rest}
    >
      {pagerState.tabs.map((rawTab, index) => {
        const tab = rawTab as T;
        const isActive = index === pagerState.activeIndex;
        const shouldMount = isActive || backgroundReady;
        return (
          <div
            key={tab}
            ref={(node) => {
              slotRefs.current[index] = node;
            }}
            data-tab-panel={tab}
            aria-hidden={!isActive || undefined}
            className="w-full"
          >
            {shouldMount ? renderPanel(tab, isActive) : null}
          </div>
        );
      })}
    </div>
  );
}