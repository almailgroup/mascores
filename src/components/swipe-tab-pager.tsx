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
import {
  decideSwipeStep,
  dragToProgress,
  easeOutCubic,
  interpolateIndicator,
  panelSlotOffsetPercent,
  trackTranslatePx,
  type TabIndicatorRect,
} from "@/lib/tab-pager";

type ProgressListener = (pos: number) => void;
type PanelListener = (translatePx: number | null) => void;

type PagerController = {
  tabs: readonly string[];
  value: string;
  activeIndex: number;
  rtl: boolean;
  onChange: (next: string) => void;
  getPosition: () => number;
  setIndicatorPosition: (pos: number) => void;
  setPanelTranslate: (px: number | null) => void;
  registerPanelWidth: (getter: () => number) => () => void;
  subscribeIndicator: (fn: ProgressListener) => () => void;
  subscribePanel: (fn: PanelListener) => () => void;
  skipNextTapAnim: (targetTab: string) => void;
  cancelActiveAnim: () => void;
  registerCancel: (cancel: () => void) => void;
  notifySettle: (index: number) => void;
  subscribeSettle: (fn: (index: number) => void) => () => void;
  leaving: { tab: string; sign: 1 | -1 } | null;
};

const TabPagerContext = createContext<PagerController | null>(null);

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

  const posRef = useRef(activeIndex);
  const prevRef = useRef<{ tab: T; index: number }>({ tab: value, index: activeIndex });
  const skipTapTabRef = useRef<string | null>(null);
  const cancelAnimRef = useRef<(() => void) | null>(null);
  const panelWidthGetterRef = useRef<(() => number) | null>(null);
  const indicatorListeners = useRef(new Set<ProgressListener>());
  const panelListeners = useRef(new Set<PanelListener>());
  const settleListeners = useRef(new Set<(index: number) => void>());
  const [leaving, setLeaving] = useState<{ tab: string; sign: 1 | -1 } | null>(null);

  const emitIndicator = useCallback((pos: number) => {
    posRef.current = pos;
    indicatorListeners.current.forEach((fn) => fn(pos));
  }, []);

  const emitPanel = useCallback((px: number | null) => {
    panelListeners.current.forEach((fn) => fn(px));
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

  // Smoothly glide both indicator and panels when tab changes via tap or programmatically.
  useLayoutEffect(() => {
    const prev = prevRef.current;
    if (prev.tab === value && prev.index === activeIndex) return;
    prevRef.current = { tab: value, index: activeIndex };

    if (skipTapTabRef.current === value) {
      skipTapTabRef.current = null;
      emitIndicator(activeIndex);
      emitPanel(null);
      notifySettle(activeIndex);
      return;
    }

    cancelActiveAnim();
    const startPos = posRef.current;
    const targetPos = activeIndex;

    if (prefersReducedMotion() || prev.tab === value || !tabs.includes(prev.tab)) {
      setLeaving(null);
      emitIndicator(targetPos);
      emitPanel(null);
      notifySettle(targetPos);
      return;
    }

    const sign: 1 | -1 = targetPos >= startPos ? 1 : -1;
    const dirSign = rtl ? -1 : 1;
    setLeaving({ tab: prev.tab, sign });
    notifySettle(targetPos);

    const width = Math.max(1, panelWidthGetterRef.current?.() ?? window.innerWidth);
    const startTime = performance.now();
    const duration = 260;
    let raf = 0;
    let stopped = false;

    // Start visually on the previous panel so frame 0 never jumps.
    emitPanel(sign * dirSign * width);
    emitIndicator(startPos);

    const step = (now: number) => {
      if (stopped) return;
      const rawT = (now - startTime) / duration;
      const e = easeOutCubic(rawT);
      const curPos = startPos + (targetPos - startPos) * e;
      emitIndicator(curPos);
      emitPanel(sign * dirSign * width * (1 - e));
      if (rawT < 1) {
        raf = requestAnimationFrame(step);
      } else {
        cancelAnimRef.current = null;
        emitIndicator(targetPos);
        emitPanel(null);
        setLeaving(null);
      }
    };

    raf = requestAnimationFrame(step);
    cancelAnimRef.current = () => {
      stopped = true;
      cancelAnimationFrame(raf);
      setLeaving(null);
    };
  }, [value, activeIndex, rtl, tabs, cancelActiveAnim, emitIndicator, emitPanel, notifySettle]);

  useEffect(() => () => cancelActiveAnim(), [cancelActiveAnim]);

  const controller = useMemo<PagerController>(
    () => ({
      tabs,
      value,
      activeIndex,
      rtl,
      onChange: (next) => onChange(next as T),
      getPosition: () => posRef.current,
      setIndicatorPosition: emitIndicator,
      setPanelTranslate: emitPanel,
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
      notifySettle,
      subscribeSettle: (fn) => {
        settleListeners.current.add(fn);
        return () => settleListeners.current.delete(fn);
      },
      leaving,
    }),
    [tabs, value, activeIndex, rtl, onChange, emitIndicator, emitPanel, registerPanelWidth, cancelActiveAnim, registerCancel, notifySettle, leaving],
  );

  return <TabPagerContext.Provider value={controller}>{children}</TabPagerContext.Provider>;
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
  const ctx = useContext(TabPagerContext);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<TabIndicatorRect[]>([]);
  const [edge, setEdge] = useState({ start: false, end: false });
  const [moved, setMoved] = useState(false);

  const activeIndex = ctx ? ctx.activeIndex : tabs && value ? Math.max(0, tabs.indexOf(value)) : 0;
  const tabCount = ctx ? ctx.tabs.length : tabs?.length ?? 0;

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
    applyIndicator(ctx ? ctx.getPosition() : activeIndex);
  }, [activeIndex, applyIndicator, ctx]);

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
  }, [measure, tabCount, lang, children]);

  useEffect(() => {
    if (!ctx) {
      applyIndicator(activeIndex);
      return;
    }
    const unsubPos = ctx.subscribeIndicator(applyIndicator);
    const unsubSettle = ctx.subscribeSettle((idx) => centerTab(idx, true));
    return () => {
      unsubPos();
      unsubSettle();
    };
  }, [ctx, activeIndex, applyIndicator, centerTab]);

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
        <div ref={innerRef} role="tablist" aria-label={ariaLabel} className={`relative flex w-max min-w-full ${className}`}>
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
  ...rest
}: {
  renderPanel: (tab: T, isActive: boolean) => ReactNode;
  className?: string;
  refreshBody?: boolean;
} & Omit<HTMLAttributes<HTMLDivElement>, "children">) {
  const ctx = useContext(TabPagerContext);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!ctx) return;
    return ctx.registerPanelWidth(() => containerRef.current?.getBoundingClientRect().width || window.innerWidth);
  }, [ctx]);

  // Subscribe to imperative track transforms from tap or swipe animations (0 React rerenders/frame).
  useEffect(() => {
    if (!ctx) return;
    return ctx.subscribePanel((px) => {
      const track = trackRef.current;
      if (!track) return;
      track.style.transform = px == null ? "" : `translate3d(${px}px, 0, 0)`;
    });
  }, [ctx]);

  useEffect(() => {
    if (!ctx) return;
    const el = containerRef.current;
    if (!el || ctx.tabs.length <= 1) return;

    let start: { x: number; y: number; width: number; lastX: number; lastTime: number; velocity: number } | null = null;
    let horizontal = false;
    let progress = 0;
    let revealedDir: -1 | 0 | 1 = 0;

    const hasHorizontalScroller = (target: Element | null) => {
      for (let node = target; node && node !== el && node !== document.body; node = node.parentElement) {
        if (node.scrollWidth > node.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(node).overflowX)) {
          return true;
        }
      }
      return false;
    };

    const onStart = (event: TouchEvent) => {
      start = null;
      horizontal = false;
      progress = 0;
      revealedDir = 0;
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
      start = { x: touch.clientX, y: touch.clientY, width, lastX: touch.clientX, lastTime: now, velocity: 0 };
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
        ctx.cancelActiveAnim();
        draggingRef.current = true;
        setDragging(true);
      }
      if (event.cancelable) event.preventDefault();
      const now = performance.now();
      const dt = Math.max(1, now - start.lastTime);
      const instantV = (touch.clientX - start.lastX) / dt;
      start.velocity = start.velocity * 0.4 + instantV * 0.6;
      start.lastX = touch.clientX;
      start.lastTime = now;

      progress = dragToProgress(dx, start.width, ctx.activeIndex, ctx.tabs.length, ctx.rtl);
      ctx.setPanelTranslate(trackTranslatePx(progress, start.width, ctx.rtl));
      ctx.setIndicatorPosition(ctx.activeIndex + progress);
      const dir: -1 | 0 | 1 = progress > 0.2 ? 1 : progress < -0.2 ? -1 : 0;
      if (dir !== 0 && dir !== revealedDir) {
        const peek = ctx.activeIndex + dir;
        if (peek >= 0 && peek < ctx.tabs.length) {
          revealedDir = dir;
          ctx.notifySettle(peek);
        }
      }
    };

    const finish = (cancelled = false) => {
      if (!start) return;
      const activeStart = start;
      start = null;
      if (!horizontal) return;
      horizontal = false;

      const step = cancelled
        ? 0
        : decideSwipeStep(progress, activeStart.velocity, ctx.activeIndex, ctx.tabs.length, ctx.rtl);
      const targetTab = step !== 0 ? ctx.tabs[ctx.activeIndex + step] : undefined;
      const fromProgress = progress;
      const toProgress = targetTab ? step : 0;

      if (prefersReducedMotion()) {
        draggingRef.current = false;
        setDragging(false);
        ctx.setPanelTranslate(null);
        if (targetTab) {
          ctx.skipNextTapAnim(targetTab);
          ctx.setIndicatorPosition(ctx.activeIndex + step);
          ctx.onChange(targetTab);
        } else {
          ctx.setIndicatorPosition(ctx.activeIndex);
        }
        return;
      }

      const distance = Math.abs(toProgress - fromProgress);
      const duration = Math.round(160 + distance * 130);
      const startTime = performance.now();
      let raf = 0;
      let stopped = false;

      if (targetTab) ctx.notifySettle(ctx.activeIndex + step);

      const animate = (now: number) => {
        if (stopped) return;
        const rawT = (now - startTime) / duration;
        const e = easeOutCubic(rawT);
        const cur = fromProgress + (toProgress - fromProgress) * e;
        ctx.setPanelTranslate(trackTranslatePx(cur, activeStart.width, ctx.rtl));
        ctx.setIndicatorPosition(ctx.activeIndex + cur);
        if (rawT < 1) {
          raf = requestAnimationFrame(animate);
        } else {
          draggingRef.current = false;
          ctx.setPanelTranslate(null);
          setDragging(false);
          if (targetTab) {
            ctx.skipNextTapAnim(targetTab);
            ctx.setIndicatorPosition(ctx.activeIndex + step);
            ctx.onChange(targetTab);
          } else {
            ctx.setIndicatorPosition(ctx.activeIndex);
          }
        }
      };

      raf = requestAnimationFrame(animate);
      ctx.registerCancel(() => {
        stopped = true;
        cancelAnimationFrame(raf);
        draggingRef.current = false;
        ctx.setPanelTranslate(null);
        setDragging(false);
      });
    };

    const onEnd = () => finish(false);
    const onCancel = () => finish(true);
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onCancel);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
    };
  }, [ctx]);

  if (!ctx) return null;

  const activeTab = ctx.value as T;
  const prevTab = ctx.activeIndex > 0 ? (ctx.tabs[ctx.activeIndex - 1] as T) : null;
  const nextTab = ctx.activeIndex + 1 < ctx.tabs.length ? (ctx.tabs[ctx.activeIndex + 1] as T) : null;
  const leaving = ctx.leaving;
  const inMotion = dragging || leaving !== null;

  // Stable list keyed by tab id so committing a swipe never unmounts/remounts the arriving panel.
  const slots: Array<{ tab: T; step: -1 | 0 | 1 }> = [];
  if (dragging) {
    if (prevTab) slots.push({ tab: prevTab, step: -1 });
    slots.push({ tab: activeTab, step: 0 });
    if (nextTab) slots.push({ tab: nextTab, step: 1 });
  } else if (leaving && leaving.tab !== activeTab) {
    const leavingStep: -1 | 1 = leaving.sign === 1 ? -1 : 1;
    if (leavingStep === -1) {
      slots.push({ tab: leaving.tab as T, step: -1 });
      slots.push({ tab: activeTab, step: 0 });
    } else {
      slots.push({ tab: activeTab, step: 0 });
      slots.push({ tab: leaving.tab as T, step: 1 });
    }
  } else {
    slots.push({ tab: activeTab, step: 0 });
  }

  return (
    <div
      ref={containerRef}
      data-tab-panels
      data-refresh-body={refreshBody ? "" : undefined}
      className={`${inMotion ? "overflow-x-clip" : ""} ${className}`}
      {...rest}
    >
      <div ref={trackRef} className={inMotion ? "relative will-change-transform" : undefined}>
        {slots.map(({ tab, step }) => {
          const isActive = step === 0;
          const isSettledActive = isActive && !inMotion;
          return (
            <div
              key={tab}
              aria-hidden={!isActive || undefined}
              className={isActive ? "w-full" : "pointer-events-none absolute inset-x-0 top-0 w-full"}
              style={
                isActive
                  ? undefined
                  : { transform: `translate3d(${panelSlotOffsetPercent(step, ctx.rtl)}%, 0, 0)` }
              }
            >
              {renderPanel(tab, isSettledActive)}
            </div>
          );
        })}
      </div>
    </div>
  );
}