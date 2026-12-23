/**
 * Motion shared by every view. The durations and easings also exist as CSS
 * tokens (`--dur-*`, `--ease-*`); these mirror them for scripted animations.
 *
 * The rules they serve: what comes in goes out the same way, what makes room
 * glides instead of jumping, and nothing moves that did not change.
 */

export const DUR_BASE_MS = 200;
export const DUR_SLOW_MS = 300;
/** A tile finding its place. */
export const GLIDE_MS = 260;

export const EASE_STANDARD = "cubic-bezier(0.4, 0, 0.2, 1)";
/** Quick off the mark, soft at the end. */
export const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
/** For what leaves the screen: gathers speed as it goes. */
export const EASE_LEAVE = "cubic-bezier(0.5, 0, 0.75, 0)";
/** For what drops in from beyond an edge: settles with a slight overshoot. */
export const SPRING = "cubic-bezier(0.32, 1.45, 0.55, 1)";

/** With reduced motion, a fade this short stands in for any movement. */
export const REDUCED_FADE_MS = 90;

export function prefersReducedMotion(): boolean {
  return (
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

/** A duration shortened, never removed, under reduced motion. */
export function fadeDuration(ms: number): number {
  return prefersReducedMotion() ? Math.min(ms, REDUCED_FADE_MS) : ms;
}
