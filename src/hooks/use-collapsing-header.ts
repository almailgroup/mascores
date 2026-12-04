import { useEffect, useRef } from "react";

const HEADER_SELECTOR = "[data-refresh-header], .match-hero, .club-profile-header, .collapsing-comp-header";

/** Pure step rule for delta-based header collapsing: locked while preserved, responsive to user scroll deltas otherwise. */
export function nextHeaderCollapse({
  collapse,
  deltaY,
  scrollY,
  distance,
  preserved,
}: {
  collapse: number;
  deltaY: number;
  scrollY: number;
  distance: number;
  preserved: boolean;
}): number {
  if (preserved) return collapse;
  if (scrollY <= 1) return 0;
  if (distance <= 0 || Math.abs(deltaY) < 0.5) return collapse;
  return Math.min(1, Math.max(0, collapse + deltaY / distance));
}

/** Scrolls the window programmatically without resizing the sticky header until the user scrolls vertically. */
export function scrollPreservingHeader(top: number) {
  const header = document.querySelector<HTMLElement>(HEADER_SELECTOR);
  const current = header?.style.getPropertyValue("--collapse") || "0";
  if (header) header.setAttribute("data-preserve-collapse", "true");
  window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
  if (header) {
    header.style.setProperty("--collapse", current);
    header.dispatchEvent(new CustomEvent("mas:header-anchor"));
  }
}

/** Keeps the sticky collapsing header completely still across a tab switch. */
export function preserveHeaderOnTabSwitch() {
  const shellHeader = document.querySelector<HTMLElement>("[data-shell-header]");
  const shellH = shellHeader && getComputedStyle(shellHeader).display !== "none" ? Math.round(shellHeader.getBoundingClientRect().height) : 0;
  scrollPreservingHeader(window.scrollY > shellH ? shellH : window.scrollY);
}

/** One scroll signal for the identity header and its persistent navigation. */
export function useCollapsingHeader(key: string, distance = 160) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const header = ref.current;
    if (!header) return;
    let frame = 0;
    const readScrollBounds = () => {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const clamped = Math.min(maxScroll, Math.max(0, window.scrollY));
      return { clamped, maxScroll };
    };
    let { clamped: lastScrollY, maxScroll: lastMaxScroll } = readScrollBounds();
    let collapse = Math.min(1, Math.max(0, lastScrollY / distance));
    let touchStart: { x: number; y: number } | null = null;
    const apply = (value: number) => {
      collapse = Math.min(1, Math.max(0, value));
      header.style.setProperty("--collapse", String(collapse));
    };
    const update = () => {
      frame = 0;
      const { clamped, maxScroll } = readScrollBounds();
      const preserved = header.getAttribute("data-preserve-collapse") === "true";
      if (preserved) {
        lastScrollY = clamped;
        lastMaxScroll = maxScroll;
        return;
      }
      let deltaY = clamped - lastScrollY;
      // Ignore artificial scrollY drops caused by the sticky header itself shrinking at the bottom of the page.
      if (maxScroll < lastMaxScroll && lastScrollY >= lastMaxScroll - 2 && clamped >= maxScroll - 2) {
        deltaY = 0;
      }
      lastScrollY = clamped;
      lastMaxScroll = maxScroll;
      if (maxScroll <= 4 && clamped <= 1) {
        apply(0);
        return;
      }
      apply(nextHeaderCollapse({ collapse, deltaY, scrollY: clamped, distance, preserved: false }));
    };
    const scroll = () => {
      if (header.getAttribute("data-preserve-collapse") === "true") {
        const { clamped, maxScroll } = readScrollBounds();
        lastScrollY = clamped;
        lastMaxScroll = maxScroll;
        return;
      }
      if (!frame) frame = requestAnimationFrame(update);
    };
    const releaseAndSync = (expandAtTop = false) => {
      if (header.getAttribute("data-preserve-collapse") !== "true") return;
      header.removeAttribute("data-preserve-collapse");
      const { clamped, maxScroll } = readScrollBounds();
      lastScrollY = clamped;
      lastMaxScroll = maxScroll;
      if (expandAtTop && clamped <= 1) apply(0);
    };
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 1) return;
      releaseAndSync(event.deltaY < 0);
    };
    const onTouchStart = (event: TouchEvent) => {
      const t = event.touches[0];
      touchStart = t ? { x: t.clientX, y: t.clientY } : null;
    };
    const onTouchMove = (event: TouchEvent) => {
      const t = event.touches[0];
      if (!touchStart || !t) return;
      const dx = t.clientX - touchStart.x;
      const dy = t.clientY - touchStart.y;
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
        releaseAndSync(dy > 0);
      }
    };
    const onTouchEnd = () => { touchStart = null; };
    const onKeyDown = (event: KeyboardEvent) => {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) {
        releaseAndSync(event.key === "ArrowUp" || event.key === "PageUp" || event.key === "Home");
      }
    };
    const onAnchor = () => {
      const raw = Number(header.style.getPropertyValue("--collapse"));
      if (Number.isFinite(raw)) collapse = raw;
      const { clamped, maxScroll } = readScrollBounds();
      lastScrollY = clamped;
      lastMaxScroll = maxScroll;
    };
    apply(lastScrollY / distance);
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("keydown", onKeyDown, { passive: true });
    header.addEventListener("mas:header-anchor", onAnchor);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("keydown", onKeyDown);
      header.removeEventListener("mas:header-anchor", onAnchor);
    };
  }, [key, distance]);
  return ref;
}