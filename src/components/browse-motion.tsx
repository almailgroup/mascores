import { useEffect, useRef, type RefObject } from "react";

const ease = "cubic-bezier(.22,1,.36,1)";
let lastPageIndex: number | null = null;
let lastPagePath: string | null = null;

/** Animate content only: the fixed navigation and gesture surface stay still. */
export function usePageMotion(index: number, path: string, disabled: boolean) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (disabled) return;
    const previous = lastPageIndex;
    const previousPath = lastPagePath;
    lastPageIndex = index;
    lastPagePath = path;
    const competition = path.startsWith("/competitions/");
    if ((previous === index && previousPath === path) || (!competition && previous === null) || path === "/search" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const back = previous !== null && index < previous;
    const rtl = document.documentElement.dir === "rtl";
    const direction = (back ? -1 : 1) * (rtl ? -1 : 1);
    const animation = ref.current?.animate(
      competition
        ? [{ opacity: 1, transform: `translateX(${direction * 100}%)` }, { opacity: 1, transform: "translateX(0)" }]
        : [{ opacity: 0.6, transform: `translateY(${back ? -6 : 10}px)` }, { opacity: 1, transform: "none" }],
      { duration: competition ? 320 : 200, easing: ease },
    );
    return () => animation?.cancel();
  }, [index, path, disabled]);
  return ref;
}

/** No animation on initial data or localization changes; only a changed score. */
export function AnimatedScore({ value, text }: { value: number; text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);
  useEffect(() => {
    const changed = previous.current !== value;
    previous.current = value;
    if (!changed || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = ref.current?.animate(
      [{ opacity: 0.45, transform: "translateY(-3px) scale(1.12)" }, { opacity: 1, transform: "none" }],
      { duration: 320, easing: ease },
    );
    return () => animation?.cancel();
  }, [value]);
  return <span ref={ref} className="inline-block" data-score-value={value}>{text}</span>;
}

/** FLIP existing rows and reveal new events without replaying the whole list. */
export function useListMotion<T extends HTMLElement>(ref: RefObject<T | null>, selector: string, version: string, revealNew = false) {
  const previous = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    const nodes = ref.current?.querySelectorAll<HTMLElement>(selector);
    if (!nodes) return;
    const positions = new Map<string, number>();
    const animations: Animation[] = [];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const node of nodes) {
      const id = node.dataset["motionId"];
      if (!id) continue;
      const top = node.getBoundingClientRect().top + window.scrollY;
      positions.set(id, top);
      if (reduced || !previous.current) continue;
      const oldTop = previous.current.get(id);
      if (oldTop === undefined && revealNew) {
        animations.push(node.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: ease }));
      } else if (oldTop !== undefined && Math.abs(oldTop - top) > 1 && Math.abs(oldTop - top) < 400) {
        animations.push(node.animate([{ transform: `translateY(${oldTop - top}px)` }, { transform: "none" }], { duration: 240, easing: ease }));
      }
    }
    // An empty loading state is not an initial list: don't animate history on arrival.
    if (positions.size) previous.current = positions;
    return () => { for (const animation of animations) animation.cancel(); };
  }, [ref, selector, version, revealNew]);
}