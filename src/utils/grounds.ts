/** The quiet grounds of the currency tiles (`--tile-*` in tokens.css). */
export const GROUNDS = ["moss", "sand", "clay", "fern", "wheat"] as const;
export type Ground = (typeof GROUNDS)[number];

export function isGround(value: unknown): value is Ground {
  return GROUNDS.includes(value as Ground);
}

/**
 * Gives every row without a ground the one used least so far, in turn. A row
 * keeps its ground from then on, so a tile is still itself after being moved.
 */
export function withGrounds<T extends { ground?: Ground }>(
  rows: readonly T[],
): (T & { ground: Ground })[] {
  const uses = new Map<Ground, number>(GROUNDS.map((ground) => [ground, 0]));
  const use = (ground: Ground) => uses.set(ground, (uses.get(ground) ?? 0) + 1);
  for (const { ground } of rows) if (ground) use(ground);

  return rows.map((row) => {
    if (row.ground) return { ...row, ground: row.ground };
    const ground = GROUNDS.reduce((least, candidate) =>
      (uses.get(candidate) ?? 0) < (uses.get(least) ?? 0) ? candidate : least,
    );
    use(ground);
    return { ...row, ground };
  });
}
