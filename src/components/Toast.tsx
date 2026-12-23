import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLingering } from "../hooks/useLingering.ts";
import {
  EASE_LEAVE,
  EASE_OUT,
  prefersReducedMotion,
  REDUCED_FADE_MS,
  SPRING,
} from "../utils/motion.ts";
import {
  dragOpacity,
  flingOffset,
  type Point,
  type PointerSample,
  releaseVelocity,
  shouldDismissToast,
} from "../utils/toastSwipe.ts";
import { AlertIcon, TrashIcon, UndoIcon } from "./icons.tsx";
import notice from "./notice.module.css";
import styles from "./Toast.module.css";

const VISIBLE_MS = 4000;
// Long enough to reach for an Undo button.
const VISIBLE_WITH_ACTION_MS = 6000;
// Movement within this is still a tap, on the toast or its button.
const TAP_SLOP_PX = 6;
// How much further a dismissed toast travels as it fades out.
const FLING_EXTRA_PX = 160;
const FLING_MS = 200;
const SETTLE_MS = 260;
// It slides in from beyond the edge of the screen and back out past it.
const SLIDE_PX = 150;
const SLIDE_IN_MS = 560;
const SLIDE_OUT_MS = 250;
const MAX_SAMPLES = 8;
// A click that ends a swipe must not also press the button.
const SUPPRESS_CLICK_MS = 250;

export interface ToastData {
  kind: "removed" | "error";
  message: string;
  onUndo?(): void;
}

/**
 * A brief message at the bottom of the screen that clears itself, or can be
 * swiped away in any direction.
 */
export function Toast({ toast, onDismiss }: ToastProps) {
  const entries = useLingering(toast, SLIDE_OUT_MS);
  return (
    <div className={styles.region} role="status" aria-live="polite">
      {entries.map(({ item, leaving }) => (
        // Each toast starts afresh, even when it replaces another.
        <ToastCard
          key={keyOf(item)}
          toast={item}
          leaving={leaving}
          onDismiss={onDismiss}
        />
      ))}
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

function ToastCard({
  toast,
  leaving,
  onDismiss,
}: ToastProps & { toast: ToastData; leaving: boolean }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const settlingRef = useRef<Animation | null>(null);
  const suppressClicksUntilRef = useRef(0);
  const mountedRef = useRef(true);
  // The toast stays while a finger is on it, and once it is flying away the
  // animation decides when it goes.
  const [isHeld, setIsHeld] = useState(false);
  const [isFlying, setIsFlying] = useState(false);
  const isLeaving = isFlying || leaving;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      gestureRef.current?.listeners.abort();
    };
  }, []);

  // Like the system's own glances: in from the edge, solid, settling with a
  // slight overshoot. A finger may catch it on the way.
  useLayoutEffect(() => {
    settlingRef.current =
      cardRef.current?.animate?.(
        prefersReducedMotion()
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [{ translate: `0 ${SLIDE_PX}px` }, { translate: "0 0" }],
        prefersReducedMotion()
          ? { duration: REDUCED_FADE_MS }
          : { duration: SLIDE_IN_MS, easing: SPRING },
      ) ?? null;
  }, []);

  // Out the same way, unless it was flicked off and is already gone.
  useLayoutEffect(() => {
    if (!leaving || isFlying) return;
    cardRef.current?.animate?.(
      prefersReducedMotion()
        ? [{ opacity: 0 }]
        : [{ translate: `0 ${SLIDE_PX}px` }],
      {
        duration: prefersReducedMotion() ? REDUCED_FADE_MS : SLIDE_OUT_MS,
        easing: EASE_LEAVE,
        fill: "forwards",
      },
    );
  }, [leaving, isFlying]);

  useEffect(() => {
    if (isHeld || isLeaving) return;
    const timer = setTimeout(
      onDismiss,
      toast.onUndo ? VISIBLE_WITH_ACTION_MS : VISIBLE_MS,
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
    setIsFlying(true);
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
      { duration: SETTLE_MS, easing: EASE_OUT },
    );
  }

  return (
    <div
      ref={cardRef}
      className={`glass ${notice.capsule} ${styles.toast}`}
      data-tone={toast.kind === "error" ? "error" : undefined}
      data-leaving={leaving || undefined}
      onPointerDown={handlePointerDown}
      onClickCapture={(event) => {
        if (event.timeStamp >= suppressClicksUntilRef.current) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <span className={notice.chip}>
        {toast.kind === "error" ? (
          <AlertIcon size={20} />
        ) : (
          <TrashIcon size={18} />
        )}
      </span>
      <p className={notice.text}>{toast.message}</p>
      {toast.onUndo && (
        <button
          type="button"
          className={`${notice.button} ${notice.solid}`}
          aria-label="Undo"
          disabled={isLeaving}
          onClick={toast.onUndo}
        >
          <UndoIcon size={20} />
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
