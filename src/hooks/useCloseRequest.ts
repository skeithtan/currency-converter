import { useEffect, useRef } from "react";

/** Not in TypeScript's DOM library, nor in every browser. */
interface CloseWatcher extends EventTarget {
  destroy(): void;
}

/**
 * Calls `onClose` when the system asks to close what is open: Android's Back
 * button or gesture, which would otherwise leave the installed app. Each
 * request is only sent to what opened last. Where there is no CloseWatcher
 * (iOS, which has no Back either) this does nothing.
 *
 * Escape is a request too, unless its keydown was handled, as it is here by
 * the views themselves.
 */
export function useCloseRequest(isOpen: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const { CloseWatcher } = globalThis as {
      CloseWatcher?: new () => CloseWatcher;
    };
    if (!isOpen || !CloseWatcher) return;
    const watcher = new CloseWatcher();
    watcher.addEventListener("close", () => onCloseRef.current());
    return () => watcher.destroy();
  }, [isOpen]);
}
