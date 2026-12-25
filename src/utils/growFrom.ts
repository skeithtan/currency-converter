import {
  DUR_BASE_MS,
  EASE_STANDARD,
  prefersReducedMotion,
  REDUCED_FADE_MS,
} from "./motion.ts";

const GROW_MS = 360;
// Gentler than EASE_OUT, which covers most of a whole screen in two frames.
// Played backwards, that would hide the surface returning to its button.
const EASE_GROW = "cubic-bezier(0.3, 0.7, 0.2, 1)";
// The empty surface is most of the way there before its contents appear, so
// no word is ever cut off by the moving edge.
const CONTENT_DELAY_MS = 120;
const SURFACE_FADE_MS = 90;
/** Folding is quicker: whoever closes it is already on to the next thing. */
const FOLD_SPEED = 1.4;

type Box = Pick<DOMRect, "top" | "right" | "bottom" | "left">;

/** What shows of a surface at `surface` when it is only as large as `origin`. */
export function clipTo(origin: Box, surface: Box): string {
  const inset = [
    origin.top - surface.top,
    surface.right - origin.right,
    surface.bottom - origin.bottom,
    origin.left - surface.left,
  ].map((edge) => `${Math.max(0, edge)}px`);
  const radius = (origin.bottom - origin.top) / 2;
  return `inset(${inset.join(" ")} round ${radius}px)`;
}

/**
 * Grows `surface` out of the button that opened it, and folds it back in. It
 * is laid out once, where it will rest, and only clipped and faded, so a field
 * in it can take focus at once without iOS scrolling the page towards it.
 * `onGrown` is called once it is there, unless it was folded before that.
 */
export function growFrom(
  origin: Element,
  surface: HTMLElement,
  contents: readonly HTMLElement[],
  onGrown?: () => void,
): { fold(): Promise<void> } {
  let isFolding = false;
  let animations = start();
  Promise.all(animations.map(({ finished }) => finished)).then(
    () => {
      if (!isFolding) onGrown?.();
    },
    () => {},
  );

  function start(): Animation[] {
    if (!surface.animate) return [];
    if (prefersReducedMotion()) {
      return [
        surface.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: REDUCED_FADE_MS,
          fill: "backwards",
        }),
      ];
    }
    // All end together, as playing backwards starts each from its own end: the
    // surface would fade before it had shrunk.
    return [
      surface.animate(
        [
          {
            clipPath: clipTo(
              origin.getBoundingClientRect(),
              surface.getBoundingClientRect(),
            ),
          },
          { clipPath: "inset(0px 0px 0px 0px round 0px)" },
        ],
        { duration: GROW_MS, easing: EASE_GROW, fill: "backwards" },
      ),
      // The surface appears over the button, rather than in its place.
      surface.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: SURFACE_FADE_MS,
        endDelay: GROW_MS - SURFACE_FADE_MS,
        fill: "backwards",
      }),
      ...contents.map((content) =>
        content.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: DUR_BASE_MS,
          delay: CONTENT_DELAY_MS,
          endDelay: GROW_MS - CONTENT_DELAY_MS - DUR_BASE_MS,
          easing: EASE_STANDARD,
          fill: "backwards",
        }),
      ),
    ];
  }

  return {
    /** Plays the same motion backwards, from wherever it is. */
    async fold() {
      isFolding = true;
      if (animations.every(({ playState }) => playState === "finished")) {
        // The button may have moved since, if the screen was turned.
        for (const animation of animations) animation.cancel();
        animations = start();
        for (const animation of animations) animation.finish();
      }
      const now = Math.max(
        0,
        ...animations.map(({ currentTime }) => Number(currentTime ?? 0)),
      );
      for (const animation of animations) {
        animation.playbackRate = -FOLD_SPEED;
        // Together, so that each part is undone when it was done.
        animation.currentTime = now;
        animation.play();
      }
      await Promise.all(animations.map(({ finished }) => finished)).catch(
        () => {},
      );
    },
  };
}
