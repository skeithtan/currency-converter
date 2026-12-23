import { useEffect, useState } from "react";
import { fadeDuration } from "../utils/motion.ts";

export interface LingeringEntry<T> {
  item: T;
  /** No longer current, and on its way out. */
  leaving: boolean;
}

/**
 * The current item, along with any it has replaced in the last `ms`, so each
 * can play its exit. They are flagged in the very render that replaces them: a
 * frame without them would unmount them.
 */
export function useLingering<T extends object>(
  current: T | null,
  ms: number,
): LingeringEntry<T>[] {
  const [entries, setEntries] = useState<LingeringEntry<T>[]>([]);
  const shown = entries.find(({ leaving }) => !leaving)?.item ?? null;
  if (shown !== current) {
    setEntries([
      ...entries.map(({ item }) => ({ item, leaving: true })),
      ...(current ? [{ item: current, leaving: false }] : []),
    ]);
  }

  const anyLeaving = entries.some(({ leaving }) => leaving);
  useEffect(() => {
    if (!anyLeaving) return;
    const timer = setTimeout(
      () => setEntries((all) => all.filter(({ leaving }) => !leaving)),
      fadeDuration(ms),
    );
    return () => clearTimeout(timer);
  }, [anyLeaving, ms]);

  return entries;
}
