import { type RefObject, useLayoutEffect, useState } from "react";

/** How wide the inside of an element is, kept up to date. */
export function useContentWidth(
  ref: RefObject<HTMLElement | null>,
  /** Used until it is measured, so close guesses save a visible correction. */
  initial: () => number,
): number {
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(element);
      setWidth(
        element.clientWidth -
          Number.parseFloat(paddingLeft) -
          Number.parseFloat(paddingRight),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
