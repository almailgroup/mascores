import { useEffect, useRef } from "react";

/** Keeps the sticky collapsing header completely still across a tab switch. */
export function preserveHeaderOnTabSwitch() {
  const header = document.querySelector<HTMLElement>("[data-refresh-header], .match-hero, .club-profile-header, .collapsing-comp-header");
  if (!header) return;
  const current = header.style.getPropertyValue("--collapse") || "0";
  header.setAttribute("data-preserve-collapse", "true");
  const shellHeader = document.querySelector<HTMLElement>("[data-shell-header]");
  const shellH = shellHeader && getComputedStyle(shellHeader).display !== "none" ? Math.round(shellHeader.getBoundingClientRect().height) : 0;
  if (window.scrollY > shellH) {
    window.scrollTo({ top: shellH, behavior: "instant" });
  }
  header.style.setProperty("--collapse", current);
  header.dispatchEvent(new CustomEvent("mas:header-anchor"));
}

/** One scroll signal for the identity header and its persistent navigation. */
export function useCollapsingHeader(key: string, distance = 160) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const header = ref.current;
    if (!header) return;
    let frame = 0;
    let collapse = Math.min(1, Math.max(0, window.scrollY / distance));
    let touchStart: { x: number; y: number } | null = null;
    const apply = (value: number) => {
      collapse = Math.min(1, Math.max(0, value));
      header.style.setProperty("--collapse", String(collapse));
    };
    const update = () => {
      frame = 0;
      if (header.getAttribute("data-preserve-collapse") === "true") return;
      apply(window.scrollY / distance);
    };
    const scroll = () => {
      if (header.getAttribute("data-preserve-collapse") === "true") return;
      if (!frame) frame = requestAnimationFrame(update);
    };
    const releaseAndSync = (expandAtTop = false) => {
      if (header.getAttribute("data-preserve-collapse") !== "true") return;
      header.removeAttribute("data-preserve-collapse");
      if (expandAtTop && window.scrollY <= 1) apply(0);
      else if (!frame) frame = requestAnimationFrame(update);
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
    };
    apply(window.scrollY / distance);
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