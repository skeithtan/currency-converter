import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dragOpacity,
  flingOffset,
  releaseVelocity,
  shouldDismissToast,
} from "./toastSwipe.ts";

const still = { x: 0, y: 0 };

test("a toast dragged far enough in any direction is dismissed", () => {
  assert.equal(shouldDismissToast(48, 0, still), true);
  assert.equal(shouldDismissToast(-48, 0, still), true);
  assert.equal(shouldDismissToast(0, 48, still), true);
  assert.equal(shouldDismissToast(0, -48, still), true);
  assert.equal(shouldDismissToast(-34, -34, still), true);
});

test("a short, slow drag puts the toast back", () => {
  assert.equal(shouldDismissToast(30, 0, still), false);
  assert.equal(shouldDismissToast(-20, 25, { x: -0.1, y: 0.1 }), false);
  assert.equal(shouldDismissToast(0, 0, still), false);
});

test("a quick flick away dismisses it from a short distance", () => {
  assert.equal(shouldDismissToast(20, 0, { x: 0.6, y: 0 }), true);
  assert.equal(shouldDismissToast(0, -16, { x: 0, y: -0.5 }), true);
});

test("a tap that slips a little never dismisses the toast", () => {
  assert.equal(shouldDismissToast(7, 0, { x: 3, y: 0 }), false);
  assert.equal(shouldDismissToast(10, 11, { x: 1, y: 1 }), false);
});

test("a flick back towards its place keeps the toast", () => {
  assert.equal(shouldDismissToast(40, 0, { x: -1, y: 0 }), false);
  // Fast, but across the drag rather than away.
  assert.equal(shouldDismissToast(30, 0, { x: 0, y: 1 }), false);
});

test("the release velocity comes from the last 100ms of movement", () => {
  const samples = [
    { x: 0, y: 0, t: 0 },
    { x: 10, y: 0, t: 150 },
    { x: 40, y: -20, t: 200 },
    { x: 70, y: -40, t: 250 },
  ];
  assert.deepEqual(releaseVelocity(samples, 250), { x: 0.6, y: -0.4 });
});

test("a pointer held still before letting go has no velocity", () => {
  const samples = [
    { x: 0, y: 0, t: 0 },
    { x: 40, y: 0, t: 50 },
  ];
  assert.deepEqual(releaseVelocity(samples, 400), { x: 0, y: 0 });
  assert.deepEqual(releaseVelocity([], 0), { x: 0, y: 0 });
});

test("a dismissed toast flies on the way it was dragged", () => {
  assert.deepEqual(flingOffset(30, 40, 50), { x: 60, y: 80 });
  assert.deepEqual(flingOffset(-60, 0, 100), { x: -160, y: 0 });
  assert.deepEqual(flingOffset(0, 0, 100), { x: 0, y: 100 });
});

test("the toast fades as it is dragged, but stays visible", () => {
  assert.equal(dragOpacity(0, 0), 1);
  assert.equal(dragOpacity(100, 0), 0.5);
  assert.equal(dragOpacity(0, -500), 0.4);
});
