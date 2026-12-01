import { useEffect, useState } from "react";

export type GraphicPhase = "entering" | "visible" | "exiting";

/**
 * Keeps an on-air broadcast graphic mounted long enough for its outro animation
 * to finish after being hidden or cleared.
 */
export function useGraphicPresence<T>(
  active: boolean,
  value: T | null,
  exitMs = 420,
): { mounted: boolean; phase: GraphicPhase; current: T | null } {
  const isShown = active && value !== null;
  const [mounted, setMounted] = useState(isShown);
  const [phase, setPhase] = useState<GraphicPhase>(isShown ? "entering" : "exiting");
  const [retained, setRetained] = useState<T | null>(value);

  useEffect(() => {
    if (isShown && value !== null) {
      setRetained(value);
      setMounted(true);
      setPhase("entering");
      const t = window.setTimeout(() => setPhase("visible"), 460);
      return () => window.clearTimeout(t);
    }
    if (mounted) {
      setPhase("exiting");
      const t = window.setTimeout(() => {
        setMounted(false);
        setRetained(null);
      }, exitMs);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [isShown, value, mounted, exitMs]);

  return { mounted, phase, current: isShown ? value : retained };
}