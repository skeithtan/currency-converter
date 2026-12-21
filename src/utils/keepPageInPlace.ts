/**
 * The page itself never scrolls, only the lists inside it. iOS scrolls it
 * anyway to reveal a field above the on-screen keyboard, and can leave it
 * there once the keyboard has closed. This puts it back.
 */
export function keepPageInPlace(): void {
  const viewport = globalThis.visualViewport;

  function restore() {
    const isTyping = document.activeElement instanceof HTMLInputElement;
    const isZoomed = (viewport?.scale ?? 1) > 1;
    if (isTyping || isZoomed) return;
    if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
  }

  // A frame later, so that focus moving on to another field is not mistaken
  // for the keyboard closing.
  document.addEventListener("focusout", () => requestAnimationFrame(restore));
  viewport?.addEventListener("resize", restore);
}
