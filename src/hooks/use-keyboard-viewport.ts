import { useEffect, useState } from "react";

export type KeyboardViewport = { top: number; height: number; keyboardOpen: boolean };

/**
 * The part of the screen that stays visible above the on-screen keyboard.
 * A full-screen sheet sized to it keeps its header pinned and its composer
 * flush against the keyboard instead of being pushed off the top.
 */
export function useKeyboardViewport(active: boolean): KeyboardViewport | null {
  const [box, setBox] = useState<KeyboardViewport | null>(null);
  useEffect(() => {
    if (!active || typeof window === "undefined") { setBox(null); return; }
    const vv = window.visualViewport;
    if (!vv) return;
    const sync = () => {
      const height = Math.round(vv.height);
      const top = Math.max(0, Math.round(vv.offsetTop));
      const keyboardOpen = window.innerHeight - vv.height > 120;
      setBox((prev) => (prev && prev.height === height && prev.top === top && prev.keyboardOpen === keyboardOpen ? prev : { top, height, keyboardOpen }));
    };
    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [active]);
  return box;
}
