import assert from "node:assert/strict";
import { test } from "node:test";
import { needsOwnLine, splitAmount, widthInEms } from "./amountCells.ts";

const joined = (text: string) =>
  splitAmount(text)
    ?.cells.map(({ char }) => char)
    .join("");

test("splits the sign from the digits, on either side", () => {
  const before = splitAmount("$1,250.00");
  assert.equal(before?.lead, "$");
  assert.equal(joined("$1,250.00"), "1,250.00");
  assert.equal(before?.tail, "");

  const after = splitAmount("1.250,00 €");
  assert.equal(after?.lead, "");
  assert.equal(after?.tail, " €");
});

test("keeps each place's key as an amount grows to the left", () => {
  const keyOfUnits = (text: string) =>
    splitAmount(text)?.cells.findLast(({ isDigit }) => isDigit)?.key;
  assert.equal(keyOfUnits("₫950"), keyOfUnits("₫1,250,000"));

  const separators = splitAmount("1,250,000")?.cells.filter((c) => !c.isDigit);
  assert.deepEqual(
    separators?.map(({ key }) => key),
    [7, 3],
  );
});

test("handles a single digit", () => {
  assert.equal(joined("¥7"), "7");
});

test("leaves amounts it cannot split in one piece", () => {
  assert.equal(splitAmount(""), undefined);
  assert.equal(splitAmount("٢٥٠"), undefined);
  assert.equal(splitAmount("250 د.إ"), undefined);
});

test("measures an amount by what it is made of", () => {
  assert.ok(widthInEms("1,111") < widthInEms("11111"));
  assert.ok(widthInEms("$250.00") > widthInEms("250.00"));
  assert.ok(widthInEms("₫2,598,518,518,550") > 10);
  // Something to divide by, even before there is an amount.
  assert.equal(widthInEms(""), 1);
});

test("gives an amount its own line only once it is long for the tile", () => {
  const dong = (edited: string) => ({
    shown: `₫${edited}`,
    edited,
    symbol: "₫",
  });
  const phone = 361;
  assert.equal(needsOwnLine(dong("6,577,500"), phone), false);
  assert.equal(needsOwnLine(dong("31,572,000"), phone), false);
  assert.equal(needsOwnLine(dong("2,598,518,518,551"), phone), true);
  // What fits on one screen may not on a narrower one.
  assert.equal(needsOwnLine(dong("31,572,000"), 288), true);
  // An amount being typed counts too, however short the one it replaces.
  assert.equal(
    needsOwnLine(
      { shown: "₫500", edited: "500,000,000,000", symbol: "₫" },
      phone,
    ),
    true,
  );
});
