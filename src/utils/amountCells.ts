export interface AmountCell {
  /**
   * The cell's place counted from the right, where amounts line up: the units
   * digit keeps its key as the amount grows to the left.
   */
  key: number;
  char: string;
  isDigit: boolean;
}

export interface AmountCells {
  /** What comes before the first digit: usually the currency's sign. */
  lead: string;
  cells: AmountCell[];
  /** What comes after the last digit: the sign, in many languages. */
  tail: string;
}

const RIGHT_TO_LEFT = /[\u0590-\u08ff\u200f\ufb1d-\ufdff\ufe70-\ufefc]/;

/**
 * Splits a formatted amount so that each digit can move on its own. Undefined
 * when it has to stay in one piece: without Latin digits there is nothing to
 * roll, and splitting right-to-left text would put it in the wrong order.
 */
export function splitAmount(text: string): AmountCells | undefined {
  if (RIGHT_TO_LEFT.test(text)) return undefined;
  const match = /^(\D*)(\d(?:.*\d)?)(\D*)$/s.exec(text);
  if (!match) return undefined;
  const [, lead, digits, tail] = match;
  const chars = [...digits];
  return {
    lead,
    cells: chars.map((char, index) => ({
      key: chars.length - 1 - index,
      char,
      isDigit: char >= "0" && char <= "9",
    })),
    tail,
  };
}

/**
 * About how wide an amount is, in ems of the type it is set in, so that it can
 * be made small enough to fit. Rather too wide than too narrow: an amount that
 * is cut off reads as another amount.
 */
export function widthInEms(text: string): number {
  let ems = 0;
  for (const char of text) {
    if (/[\s.,'’٫٬]/.test(char)) ems += 0.32;
    else if (/\d/.test(char)) ems += 0.65;
    else ems += 0.75;
  }
  return Math.max(1, Number(ems.toFixed(2)));
}

// The smallest an amount is set to stay beside its currency's name. Any longer
// and it would also cut the rate under the name short.
const SMALLEST_BESIDE_PX = 20;
const SYMBOL_PX = 18;

/**
 * Whether an amount is too long for the line its currency's name is on, and
 * gets a line of its own. It has to fit both as it is shown and as it is
 * edited, so that it stays where it is when the tile is tapped. The room in
 * each case is what CurrencyRow.module.css leaves for it.
 */
export function needsOwnLine(
  { shown, edited, symbol }: { shown: string; edited: string; symbol: string },
  tileWidth: number,
): boolean {
  const besideName = tileWidth * 0.67 - 94;
  const inField = tileWidth / 2 - 40 - widthInEms(symbol) * SYMBOL_PX;
  return (
    widthInEms(shown) * SMALLEST_BESIDE_PX > besideName ||
    widthInEms(edited) * SMALLEST_BESIDE_PX > inField
  );
}
