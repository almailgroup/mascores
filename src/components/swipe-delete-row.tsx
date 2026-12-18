import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { triggerSelectionHaptic } from "@/lib/haptics";

const REVEAL = 108;
const OPEN_AT = 0.42;
const AXIS_LOCK = 8;
const EASE = "cubic-bezier(.22,.9,.3,1)";

type SwipeDeleteRowProps = {
  /** Background of the sliding row; match the surface the list sits on. */
  surfaceClassName?: string;
  /** Arabic layouts mirror the gesture: swipe right reveals the action on the left. */
  rtl?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDelete: () => void;
  deleteLabel: string;
  children: ReactNode;
};

/**
 * Row that deletes itself through a horizontal swipe.
 * Releasing past the threshold asks the caller for the confirmation straight away;
 * a shorter swipe just snaps back. Plain taps always reach the row content.
 */
export function SwipeDeleteRow({ rtl = false, open, onOpenChange, onDelete, deleteLabel, children, surfaceClassName = "bg-card" }: SwipeDeleteRowProps) {
  const [dragged, setDragged] = useState(0);
  const [dragging, setDragging] = useState(false);
  const actionRef = useRef<HTMLButtonElement>(null);
  const suppress = useRef(false);
  const active = useRef(false);
  const captured = useRef(false);
  const gesture = useRef({ x: 0, y: 0, base: 0, reveal: 0, axis: "" as "" | "x" | "y", moved: false });
  const sign = rtl ? -1 : 1;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const base = open ? REVEAL : 0;
    gesture.current = { x: event.clientX, y: event.clientY, base, reveal: base, axis: "", moved: false };
    active.current = true;
    captured.current = false;
    setDragged(base);
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!active.current) return;
    const state = gesture.current;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (!state.axis) {
      if (Math.abs(dx) < AXIS_LOCK && Math.abs(dy) < AXIS_LOCK) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        state.axis = "y";
        active.current = false;
        setDragging(false);
        setDragged(0);
        return;
      }
      state.axis = "x";
      // Only a real horizontal drag takes the pointer; taps stay untouched.
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
        captured.current = true;
      } catch {
        // Pointer capture is an optimisation; the gesture still works without it.
      }
    }
    if (state.axis !== "x") return;
    state.moved = true;
    const next = Math.min(REVEAL, Math.max(0, state.base - dx * sign));
    const crossed = state.reveal <= REVEAL * OPEN_AT && next > REVEAL * OPEN_AT;
    state.reveal = next;
    setDragged(next);
    if (crossed) void triggerSelectionHaptic();
  };

  const finish = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = gesture.current;
    const shouldOpen = state.reveal > REVEAL * OPEN_AT;
    if (state.axis === "x" && state.moved) {
      suppress.current = true;
      window.setTimeout(() => {
        suppress.current = false;
      }, 150);
      if (shouldOpen) {
        onOpenChange(false);
        onDelete();
      } else {
        onOpenChange(false);
      }
    }
    state.base = 0;
    state.reveal = 0;
    state.axis = "";
    state.moved = false;
    active.current = false;
    setDragging(false);
    setDragged(0);
    if (captured.current) {
      captured.current = false;
      try {
        event.currentTarget.releasePointerCapture(event.pointerId);
      } catch {
        // Already released by the browser.
      }
    }
  };

  const onClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (suppress.current) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const rect = actionRef.current?.getBoundingClientRect();
    const onAction =
      dragging &&
      !!rect &&
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (onAction) {
      event.preventDefault();
      event.stopPropagation();
      onDelete();
      return;
    }
    if (open) {
      event.preventDefault();
      event.stopPropagation();
      onOpenChange(false);
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      onDelete();
    }
  };

  const shift = dragging ? dragged : open ? REVEAL : 0;
  const progress = Math.min(1, shift / REVEAL);

  return (
    <div
      className="relative isolate overflow-hidden"
      style={{ touchAction: "pan-y", userSelect: dragging ? "none" : "auto" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onClickCapture={onClickCapture}
      onKeyDown={onKeyDown}
    >
      <button
        ref={actionRef}
        type="button"
        tabIndex={-1}
        onClick={() => onDelete()}
        aria-label={deleteLabel}
        className="absolute inset-y-0 grid place-items-center bg-destructive px-4 text-[11px] font-black uppercase tracking-wider text-destructive-foreground"
        style={{
          insetInlineEnd: 0,
          width: REVEAL,
          opacity: 0.25 + progress * 0.75,
          transform: `translate3d(${(1 - progress) * 12 * sign}px,0,0)`,
          transition: dragging ? "none" : `opacity 240ms ease, transform 300ms ${EASE}`,
        }}
      >
        {deleteLabel}
      </button>
      <div
        className={`relative ${surfaceClassName}`}
        style={{
          transform: `translate3d(${-shift * sign}px,0,0)`,
          transition: dragging ? "none" : `transform 320ms ${EASE}`,
          willChange: dragging ? "transform" : "auto",
        }}
      >
        {children}
      </div>
    </div>
  );
}
