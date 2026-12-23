import assert from "node:assert/strict";
import { test } from "node:test";
import { GROUNDS, type Ground, isGround, withGrounds } from "./grounds.ts";

const groundsOf = (rows: { ground?: Ground }[]) =>
  withGrounds(rows).map(({ ground }) => ground);

test("gives rows their grounds in turn", () => {
  assert.deepEqual(groundsOf([{}, {}, {}]), GROUNDS.slice(0, 3));
  assert.deepEqual(groundsOf(Array(6).fill({})), [...GROUNDS, "moss"]);
});

test("keeps the ground a row already has, wherever it is", () => {
  const rows = withGrounds<{ id: number; ground?: Ground }>([
    { id: 1 },
    { id: 2 },
    { id: 3 },
  ]);
  const moved = [rows[2], rows[0], rows[1]];
  assert.deepEqual(withGrounds(moved), moved);
});

test("gives a new row the ground used least", () => {
  assert.deepEqual(groundsOf([{ ground: "moss" }, { ground: "clay" }, {}]), [
    "moss",
    "clay",
    "sand",
  ]);
});

test("recognizes grounds read back from storage", () => {
  assert.equal(isGround("fern"), true);
  assert.equal(isGround("emerald"), false);
  assert.equal(isGround(undefined), false);
});
