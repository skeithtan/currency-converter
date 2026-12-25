import { useSyncExternalStore } from "react";

const DARK = "(prefers-color-scheme: dark)";

/**
 * Tells iOS what color to fill the status bar of the installed app with: that
 * of the header under it. Without this it blurs the header instead (see
 * .status-bar-ground in base.css).
 *
 * iOS only reads the color when a fixed element comes or goes, and only where
 * it finds one at the very top at that moment. So a new color is a new element,
 * and there is one for the whole app, outside anything that moves or grows.
 */
export function StatusBarGround({ isUnderSheet }: { isUnderSheet: boolean }) {
  const isDark = useSyncExternalStore(subscribe, getIsDark);
  return (
    <div
      key={`${isUnderSheet} ${isDark}`}
      className="status-bar-ground"
      data-sheet={isUnderSheet || undefined}
      aria-hidden="true"
    />
  );
}

function subscribe(onChange: () => void): () => void {
  const query = globalThis.matchMedia?.(DARK);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

function getIsDark(): boolean {
  return globalThis.matchMedia?.(DARK).matches ?? false;
}
