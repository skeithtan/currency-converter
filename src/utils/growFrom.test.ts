import assert from "node:assert/strict";
import { test } from "node:test";
import { clipTo, growFrom } from "./growFrom.ts";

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

/** A surface whose animations end when told to. */
function fakeSurface() {
  const ends: (() => void)[] = [];
  const element = {
    getBoundingClientRect: () => box(0, 0, 393, 852),
    animate: () => ({
      playState: "running",
      currentTime: 100,
      finished: new Promise<void>((resolve) => ends.push(resolve)),
      play() {},
    }),
  };
  return {
    element: element as unknown as HTMLElement,
    finish() {
      for (const end of ends) end();
    },
  };
}

const settled = () => new Promise((resolve) => setTimeout(resolve));

test("says when a surface has grown", async () => {
  const { element, finish } = fakeSurface();
  let grown = 0;
  growFrom(element, element, [], () => grown++);
  await settled();
  assert.equal(grown, 0);
  finish();
  await settled();
  assert.equal(grown, 1);
});

test("does not say so of one folded while it was growing", async () => {
  const { element, finish } = fakeSurface();
  let grown = 0;
  const growth = growFrom(element, element, [], () => grown++);
  const folded = growth.fold();
  finish();
  await folded;
  await settled();
  assert.equal(grown, 0);
});
