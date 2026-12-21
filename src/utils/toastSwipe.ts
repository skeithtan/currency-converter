/** Let go this far from where it started, the toast is dismissed. */
const DISMISS_DISTANCE_PX = 48;
/** Flicked away at least this fast, it is dismissed from a shorter distance. */
const DISMISS_SPEED_PX_PER_MS = 0.4;
/** Any shorter is a tap that slipped, perhaps on Undo, and not a flick. */
const MIN_FLICK_DISTANCE_PX = 16;
/** How far back the pointer's speed is measured when it lets go. */
const VELOCITY_WINDOW_MS = 100;
/** The toast fades as it is dragged, down to this opacity at most. */
const MIN_DRAG_OPACITY = 0.4;
const FADE_DISTANCE_PX = 200;

export interface Point {
  x: number;
  y: number;
}

export interface PointerSample extends Point {
  /** When the pointer was here, in milliseconds. */
  t: number;
}

/**
 * Whether letting go of a toast dragged by (dx, dy) dismisses it: dragged far
 * enough in any direction, or flicked away from where it started. A flick back
 * towards its place keeps it.
 */
export function shouldDismissToast(
  dx: number,
  dy: number,
  velocity: Point,
): boolean {
  const distance = Math.hypot(dx, dy);
  if (distance >= DISMISS_DISTANCE_PX) return true;
  if (distance < MIN_FLICK_DISTANCE_PX) return false;
  // Speed away from the toast's place, along the line it was dragged.
  const outwardSpeed = (velocity.x * dx + velocity.y * dy) / distance;
  return outwardSpeed >= DISMISS_SPEED_PX_PER_MS;
}

/** The pointer's velocity as it lets go, in pixels per millisecond. */
export function releaseVelocity(samples: PointerSample[], now: number): Point {
  const recent = samples.filter(({ t }) => now - t <= VELOCITY_WINDOW_MS);
  const first = recent[0];
  const last = recent[recent.length - 1];
  if (!first || !last || last.t <= first.t) return { x: 0, y: 0 };
  const elapsed = last.t - first.t;
  return { x: (last.x - first.x) / elapsed, y: (last.y - first.y) / elapsed };
}

/** Where a dismissed toast flies to: further along the way it was dragged. */
export function flingOffset(dx: number, dy: number, extra: number): Point {
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { x: 0, y: extra };
  const reach = distance + extra;
  return { x: (dx * reach) / distance, y: (dy * reach) / distance };
}

export function dragOpacity(dx: number, dy: number): number {
  return Math.max(MIN_DRAG_OPACITY, 1 - Math.hypot(dx, dy) / FADE_DISTANCE_PX);
}
