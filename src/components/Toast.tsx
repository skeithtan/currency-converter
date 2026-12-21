import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { prefersReducedMotion } from "../utils/reducedMotion.ts";
import {
  dragOpacity,
  flingOffset,
  type Point,
  type PointerSample,
  releaseVelocity,
  shouldDismissToast,
} from "../utils/toastSwipe.ts";
import styles from "./Toast.module.css";

const VISIBLE_MS = 4000;
// Long enough to reach for an Undo button.
const VISIBLE_WITH_ACTION_MS = 6000;
// Movement within this is still a tap, on the toast or its button.
const TAP_SLOP_PX = 6;
// How much further a dismissed toast travels as it fades out.
const FLING_EXTRA_PX = 160;
const FLING_MS = 200;
const SETTLE_MS = 240;
const MAX_SAMPLES = 8;
// A click that ends a swipe must not also press the button.
const SUPPRESS_CLICK_MS = 250;

export interface ToastData {
  message: string;
  action?: { label: string; onAction(): void };
}

/**
 * A brief message at the bottom of the screen that clears itself, or can be
 * swiped away in any direction.
 */
export function Toast({ toast, onDismiss }: ToastProps) {
  return (
    <div className={styles.region} role="status" aria-live="polite">
      {toast !== null && (
        // Each toast starts afresh, even when it replaces another.
        <ToastCard key={keyOf(toast)} toast={toast} onDismiss={onDismiss} />
      )}
    </div>
  );
}

interface Gesture {
  pointerId: number;
  startX: number;
  startY: number;
  /** Where the toast was when it was touched: still springing back, perhaps. */
  origin: Point;
  /** How far the toast is from its resting place. */
  dx: number;
  dy: number;
  dragging: boolean;
  samples: PointerSample[];
  /** Stops following the pointer. */
  listeners: AbortController;
}

function ToastCard({ toast, onDismiss }: ToastProps & { toast: ToastData }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const settlingRef = useRef<Animation | null>(null);
  const suppressClicksUntilRef = useRef(0);
  const mountedRef = useRef(true);
  // The toast stays while a finger is on it, and once it is flying away the
  // animation decides when it goes.
  const [isHeld, setIsHeld] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      gestureRef.current?.listeners.abort();
    };
  }, []);

  useEffect(() => {
    if (isHeld || isLeaving) return;
    const timer = setTimeout(
      onDismiss,
      toast.action ? VISIBLE_WITH_ACTION_MS : VISIBLE_MS,
    );
    return () => clearTimeout(timer);
  }, [toast, onDismiss, isHeld, isLeaving]);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (isLeaving || !event.isPrimary) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // Followed across the whole window, as a quick mouse flick is off the
    // toast before it has moved far enough to count as a swipe.
    gestureRef.current?.listeners.abort();
    const listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener("pointermove", handlePointerMove, { signal });
    window.addEventListener("pointerup", handlePointerUp, { signal });
    window.addEventListener("pointercancel", handlePointerCancel, { signal });
    const origin = catchCard();
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin,
      dx: origin.x,
      dy: origin.y,
      dragging: false,
      samples: [{ x: event.clientX, y: event.clientY, t: event.timeStamp }],
      listeners,
    };
    setIsHeld(true);
  }

  function handlePointerMove(event: PointerEvent) {
    const gesture = gestureRef.current;
    const card = cardRef.current;
    if (!gesture || !card || gesture.pointerId !== event.pointerId) return;
    const movedX = event.clientX - gesture.startX;
    const movedY = event.clientY - gesture.startY;
    if (!gesture.dragging) {
      if (Math.hypot(movedX, movedY) <= TAP_SLOP_PX) return;
      gesture.dragging = true;
      card.setPointerCapture(event.pointerId);
    }
    gesture.dx = gesture.origin.x + movedX;
    gesture.dy = gesture.origin.y + movedY;
    gesture.samples.push({
      x: event.clientX,
      y: event.clientY,
      t: event.timeStamp,
    });
    if (gesture.samples.length > MAX_SAMPLES) gesture.samples.shift();
    placeCard(gesture.dx, gesture.dy);
  }

  function handlePointerUp(event: PointerEvent) {
    const gesture = endGesture(event);
    if (!gesture) return;
    if (gesture.dragging) {
      suppressClicksUntilRef.current = event.timeStamp + SUPPRESS_CLICK_MS;
    }
    const velocity = releaseVelocity(gesture.samples, event.timeStamp);
    if (
      gesture.dragging &&
      shouldDismissToast(gesture.dx, gesture.dy, velocity)
    ) {
      flyAway(gesture.dx, gesture.dy);
    } else {
      settle(gesture.dx, gesture.dy);
    }
  }

  function handlePointerCancel(event: PointerEvent) {
    const gesture = endGesture(event);
    if (gesture) settle(gesture.dx, gesture.dy);
  }

  function endGesture(event: PointerEvent) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return undefined;
    gesture.listeners.abort();
    gestureRef.current = null;
    setIsHeld(false);
    return gesture;
  }

  function placeCard(dx: number, dy: number) {
    const card = cardRef.current;
    if (!card) return;
    card.style.translate = `${dx}px ${dy}px`;
    card.style.opacity = String(dragOpacity(dx, dy));
  }

  /** Stops the toast where it is, if it is still springing back. */
  function catchCard(): Point {
    const card = cardRef.current;
    if (!card || settlingRef.current?.playState !== "running") {
      return { x: 0, y: 0 };
    }
    // "none", "12px" or "12px 5px".
    const [x = 0, y = 0] = getComputedStyle(card)
      .translate.split(" ")
      .map((length) => Number.parseFloat(length) || 0);
    settlingRef.current.cancel();
    placeCard(x, y);
    return { x, y };
  }

  function flyAway(dx: number, dy: number) {
    const card = cardRef.current;
    setIsLeaving(true);
    if (!card?.animate || prefersReducedMotion()) {
      onDismiss();
      return;
    }
    const to = flingOffset(dx, dy, FLING_EXTRA_PX);
    card
      .animate(
        [
          { translate: `${dx}px ${dy}px`, opacity: card.style.opacity },
          { translate: `${to.x}px ${to.y}px`, opacity: 0 },
        ],
        { duration: FLING_MS, easing: "ease-out", fill: "forwards" },
      )
      .finished.then(() => {
        // A newer toast may have taken this one's place meanwhile.
        if (mountedRef.current) onDismiss();
      })
      .catch(() => {});
  }

  function settle(dx: number, dy: number) {
    const card = cardRef.current;
    if (!card) return;
    const opacity = card.style.opacity;
    card.style.translate = "";
    card.style.opacity = "";
    if (dx === 0 && dy === 0) return;
    if (!card.animate || prefersReducedMotion()) return;
    settlingRef.current = card.animate(
      [
        { translate: `${dx}px ${dy}px`, opacity },
        { translate: "0px 0px", opacity: 1 },
      ],
      { duration: SETTLE_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }

  return (
    <div
      ref={cardRef}
      className={styles.toast}
      onPointerDown={handlePointerDown}
      onClickCapture={(event) => {
        if (event.timeStamp >= suppressClicksUntilRef.current) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <p className={styles.message}>{toast.message}</p>
      {toast.action && (
        <button
          type="button"
          className={styles.action}
          disabled={isLeaving}
          onClick={toast.action.onAction}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}

const toastKeys = new WeakMap<ToastData, number>();
let nextToastKey = 0;

function keyOf(toast: ToastData): number {
  let key = toastKeys.get(toast);
  if (key === undefined) {
    key = nextToastKey++;
    toastKeys.set(toast, key);
  }
  return key;
}

interface ToastProps {
  toast: ToastData | null;
  onDismiss(): void;
}
