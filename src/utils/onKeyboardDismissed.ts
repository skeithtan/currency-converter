// The visual viewport also shrinks slightly for browser chrome; only a
// substantial reduction means the keyboard is open.
const KEYBOARD_OPEN_FRACTION = 0.85;
// The keyboard may close for a moment as it changes, or the screen turns.
const SETTLE_MS = 120;

export function isKeyboardOpen(): boolean {
  const viewport = globalThis.visualViewport;
  if (!viewport) return false;
  // Pinch zoom makes the viewport smaller too, but does not cover anything.
  const height = viewport.height * viewport.scale;
  return height < globalThis.innerHeight * KEYBOARD_OPEN_FRACTION;
}

/**
 * Calls back when the on-screen keyboard has been open and is put away. On
 * Android, Back does that without taking focus from the field, so there is no
 * blur to tell that typing is over. Returns a function that stops watching.
 */
export function onKeyboardDismissed(callback: () => void): () => void {
  const viewport = globalThis.visualViewport;
  let wasOpen = isKeyboardOpen();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function handleResize() {
    clearTimeout(timer);
    if (isKeyboardOpen()) wasOpen = true;
    else if (wasOpen) timer = setTimeout(callback, SETTLE_MS);
  }

  viewport?.addEventListener("resize", handleResize);
  return () => {
    clearTimeout(timer);
    viewport?.removeEventListener("resize", handleResize);
  };
}
