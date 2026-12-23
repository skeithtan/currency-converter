import assert from "node:assert/strict";
import { test } from "node:test";
import { clipTo } from "./growFrom.ts";

const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

test("clips a surface to a round button inside it", () => {
  assert.equal(
    clipTo(box(329, 12, 48, 48), box(0, 0, 393, 852)),
    "inset(12px 16px 792px 329px round 24px)",
  );
});

test("counts from the surface's own edges, and never reaches past them", () => {
  assert.equal(
    clipTo(box(90, 95, 48, 48), box(100, 100, 400, 700)),
    "inset(0px 362px 657px 0px round 24px)",
  );
});
