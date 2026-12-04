export type TabIndicatorRect = { left: number; width: number };

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Soft iOS-style resistance when dragging past the first or last tab. */
export function rubberBandProgress(raw: number, limit = 0.22): number {
  const mag = Math.abs(raw);
  if (mag === 0) return 0;
  const eased = (mag * limit) / (mag + 0.55);
  return Math.sign(raw) * Math.min(limit, eased);
}

/**
 * Converts horizontal finger delta (px) into fractional tab progress in [-1, 1]
 * (or rubber-banded past edges). Positive progress moves toward activeIndex + 1.
 */
export function dragToProgress(
  dx: number,
  width: number,
  activeIndex: number,
  count: number,
  rtl: boolean,
): number {
  if (count <= 1 || width <= 0) return 0;
  const dirSign = rtl ? -1 : 1;
  const raw = (-dx * dirSign) / width;
  if ((raw < 0 && activeIndex <= 0) || (raw > 0 && activeIndex >= count - 1)) {
    return rubberBandProgress(raw);
  }
  return clamp(raw, -1, 1);
}

/**
 * Decides whether a released drag should advance (+1), go back (-1), or snap back (0).
 * `velocityPxPerMs` is positive when the finger was moving physically right.
 */
export function decideSwipeStep(
  progress: number,
  velocityPxPerMs: number,
  activeIndex: number,
  count: number,
  rtl: boolean,
): -1 | 0 | 1 {
  const dirSign = rtl ? -1 : 1;
  const forwardVelocity = -velocityPxPerMs * dirSign;
  if (activeIndex + 1 < count && (progress >= 0.32 || (progress >= 0.06 && forwardVelocity >= 0.32))) {
    return 1;
  }
  if (activeIndex - 1 >= 0 && (progress <= -0.32 || (progress <= -0.06 && forwardVelocity <= -0.32))) {
    return -1;
  }
  return 0;
}

/** Visual X offset (px) for the sliding panel track at a given fractional progress. */
export function trackTranslatePx(progress: number, width: number, rtl: boolean): number {
  const dirSign = rtl ? -1 : 1;
  return -progress * dirSign * width;
}

/** Visual X offset (%) for an adjacent slot relative to the active panel. */
export function panelSlotOffsetPercent(step: -1 | 0 | 1, rtl: boolean): number {
  const dirSign = rtl ? -1 : 1;
  return step * dirSign * 100;
}

/**
 * Continuously interpolates underline indicator position & width for any floating-point
 * tab position (including rubber-band overshoot past the first or last tab).
 */
export function interpolateIndicator(
  rects: readonly TabIndicatorRect[],
  position: number,
  inset = 0,
): TabIndicatorRect | null {
  if (rects.length === 0) return null;
  const lastIdx = rects.length - 1;
  let left: number;
  let width: number;

  if (position <= 0) {
    const first = rects[0]!;
    const next = rects[1];
    const shiftDir = next ? Math.sign(next.left - first.left) || 1 : 1;
    left = first.left + position * first.width * 0.35 * shiftDir;
    width = first.width;
  } else if (position >= lastIdx) {
    const last = rects[lastIdx]!;
    const prev = rects[lastIdx - 1];
    const shiftDir = prev ? Math.sign(last.left - prev.left) || 1 : 1;
    left = last.left + (position - lastIdx) * last.width * 0.35 * shiftDir;
    width = last.width;
  } else {
    const lo = Math.floor(position);
    const hi = Math.min(lastIdx, lo + 1);
    const t = position - lo;
    const a = rects[lo]!;
    const b = rects[hi]!;
    left = a.left + (b.left - a.left) * t;
    width = a.width + (b.width - a.width) * t;
  }

  const pad = Math.min(Math.max(0, inset), Math.max(0, width / 4));
  return { left: left + pad, width: Math.max(8, width - pad * 2) };
}

/** Crisp iOS-style ease-out curve for release settle and tap transitions. */
export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

/**
 * Converts horizontal finger delta (px) from any floating-point `startPos`
 * (including mid-settle positions during fast consecutive swipes) into the
 * new continuous pager position, with soft edge rubber-banding.
 */
export function continuousDragPos(
  startPos: number,
  dx: number,
  width: number,
  count: number,
  rtl: boolean,
): number {
  if (count <= 1 || width <= 0) return 0;
  const dirSign = rtl ? -1 : 1;
  const maxIdx = count - 1;
  const raw = startPos + (-dx * dirSign) / width;
  if (raw < 0) return rubberBandProgress(raw);
  if (raw > maxIdx) return maxIdx + rubberBandProgress(raw - maxIdx);
  return raw;
}

/**
 * Chooses the destination tab index when a continuous drag is released.
 * Handles both single swipes and rapid consecutive swipes that catch a
 * previous settle animation mid-flight without snapping back.
 */
export function decideContinuousTarget(
  pos: number,
  startPos: number,
  velocityPxPerMs: number,
  count: number,
  rtl: boolean,
): number {
  if (count <= 1) return 0;
  const maxIdx = count - 1;
  const dirSign = rtl ? -1 : 1;
  const forwardVelocity = -velocityPxPerMs * dirSign;
  const clamped = clamp(pos, 0, maxIdx);
  const startPage = clamp(Math.round(startPos), 0, maxIdx);

  if (forwardVelocity >= 0.32 && pos > startPos + 0.04) {
    return clamp(Math.floor(clamped) + 1, 0, maxIdx);
  }
  if (forwardVelocity <= -0.32 && pos < startPos - 0.04) {
    return clamp(Math.ceil(clamped) - 1, 0, maxIdx);
  }
  if (Math.abs(clamped - startPage) < 1) {
    if (clamped >= startPage + 0.32) return clamp(startPage + 1, 0, maxIdx);
    if (clamped <= startPage - 0.32) return clamp(startPage - 1, 0, maxIdx);
    return startPage;
  }
  return clamp(Math.round(clamped), 0, maxIdx);
}

/** Returns the inclusive [lo, hi] panel indices that overlap the viewport at `pos` (at most 2 panels). */
export function visiblePanelRange(pos: number, count: number): [number, number] {
  if (count <= 1) return [0, 0];
  const maxIdx = count - 1;
  const clamped = clamp(pos, 0, maxIdx);
  return [clamp(Math.floor(clamped), 0, maxIdx), clamp(Math.ceil(clamped), 0, maxIdx)];
}