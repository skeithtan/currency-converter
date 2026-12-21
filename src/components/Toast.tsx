import { type PointerEvent, useEffect, useRef, useState } from "react";
import {
  dragOpacity,
  flingOffset,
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
  dx: number;
  dy: number;
  dragging: boolean;
  samples: PointerSample[];
}

function ToastCard({ toast, onDismiss }: ToastProps & { toast: ToastData }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const suppressClickRef = useRef(false);
  const mountedRef = useRef(true);
  // The toast stays while a finger is on it, and once it is flying away the
  // animation decides when it goes.
  const [isHeld, setIsHeld] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (isLeaving || gestureRef.current || !event.isPrimary) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    suppressClickRef.current = false;
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      dx: 0,
      dy: 0,
      dragging: false,
      samples: [{ x: event.clientX, y: event.clientY, t: event.timeStamp }],
    };
    setIsHeld(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    const card = cardRef.current;
    if (!gesture || !card || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.dragging) {
      if (Math.hypot(dx, dy) <= TAP_SLOP_PX) return;
      gesture.dragging = true;
      // A drag that starts on the button must not also press it.
      suppressClickRef.current = true;
      card.setPointerCapture(event.pointerId);
      for (const animation of card.getAnimations?.() ?? []) {
        if (!(animation instanceof CSSAnimation)) animation.cancel();
      }
    }
    gesture.dx = dx;
    gesture.dy = dy;
    gesture.samples.push({
      x: event.clientX,
      y: event.clientY,
      t: event.timeStamp,
    });
    if (gesture.samples.length > MAX_SAMPLES) gesture.samples.shift();
    card.style.translate = `${dx}px ${dy}px`;
    card.style.opacity = String(dragOpacity(dx, dy));
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const gesture = endGesture(event);
    if (!gesture?.dragging) return;
    const velocity = releaseVelocity(gesture.samples, event.timeStamp);
    if (shouldDismissToast(gesture.dx, gesture.dy, velocity)) {
      flyAway(gesture.dx, gesture.dy);
    } else {
      settle(gesture.dx, gesture.dy);
    }
  }

  function handlePointerCancel(event: PointerEvent<HTMLDivElement>) {
    const gesture = endGesture(event);
    if (gesture?.dragging) settle(gesture.dx, gesture.dy);
  }

  // A mouse that leaves before dragging never sends its pointerup here.
  function handlePointerLeave(event: PointerEvent<HTMLDivElement>) {
    if (!gestureRef.current?.dragging) endGesture(event);
  }

  function endGesture(event: PointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return undefined;
    gestureRef.current = null;
    setIsHeld(false);
    return gesture;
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
    if (!card.animate || prefersReducedMotion()) return;
    card.animate(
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
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
      onClickCapture={(event) => {
        if (!suppressClickRef.current) return;
        suppressClickRef.current = false;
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

function prefersReducedMotion(): boolean {
  return (
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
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
