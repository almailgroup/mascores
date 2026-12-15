import { useEffect, useSyncExternalStore } from "react";

/**
 * Counts full-screen overlays (edit profile, follow lists…) so the native iPhone
 * tab bar, which is drawn above the web page, can step aside while one is open.
 */
let open = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function useFullScreenOverlay(active: boolean) {
  useEffect(() => {
    if (!active) return;
    open += 1; emit();
    return () => { open = Math.max(0, open - 1); emit(); };
  }, [active]);
}

export function useOverlayOpen(): boolean {
  return useSyncExternalStore(subscribe, () => open > 0, () => false);
}
