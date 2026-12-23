import type { Ground } from "../utils/grounds.ts";

export interface CurrencyRowData {
  code: string;
  emoji?: string;
  symbol?: string;
  value?: string;
  /** The color of its tile, given once and kept. */
  ground?: Ground;
}
