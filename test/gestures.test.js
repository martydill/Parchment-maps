import assert from "node:assert/strict";
import test from "node:test";
import {
  CHART_DRAG_SLOP,
  JOYSTICK_RADIUS,
  TAP_SLOP,
  chartPanStep,
  isTap,
  joystickVector,
  keyBelongsToFocus,
  steppedZoom,
  tabKeyIndex,
  tapReach,
  zoomKeyDirection,
} from "../src/core/gestures.js";

test("a press is a tap until it moves beyond the slop", () => {
  const start = { x: 100, y: 100 };
  assert.equal(isTap(start, start), true);
  assert.equal(isTap(start, { x: 100 + TAP_SLOP, y: 100 }), true);
  assert.equal(isTap(start, { x: 109, y: 109 }), false, "diagonal distance");
  assert.equal(isTap(start, { x: 104, y: 100 }, 3), false);
  assert.ok(CHART_DRAG_SLOP < TAP_SLOP);
});

test("the joystick steers by how far the knob is pushed", () => {
  assert.deepEqual(joystickVector(0, 0), {
    knobX: 0,
    knobY: 0,
    x: 0,
    y: 0,
    power: 0,
  });
  const half = joystickVector(21, 0);
  assert.equal(half.x, 0.5);
  assert.equal(half.power, 0.5);
  const far = joystickVector(0, -200);
  assert.equal(far.knobY, -JOYSTICK_RADIUS, "the knob stays in its ring");
  assert.equal(far.y, -1);
  assert.equal(far.power, 1);
  const diagonal = joystickVector(60, 80, 50);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-9);
  assert.equal(diagonal.x, 0.6);
});

test("zoom steps stay within the chart's limits", () => {
  const limits = { min: 0.7, max: 2, step: 1.25 };
  assert.equal(steppedZoom(1, 1, limits), 1.25);
  assert.equal(steppedZoom(1, -1, limits), 0.8);
  assert.equal(steppedZoom(1.9, 1, limits), 2);
  assert.equal(steppedZoom(0.75, -1, limits), 0.7);
});

test("plus and minus keys zoom, on the main keys and the keypad", () => {
  for (const key of ["+", "="])
    assert.equal(zoomKeyDirection({ key, code: "" }), 1);
  for (const key of ["-", "_"])
    assert.equal(zoomKeyDirection({ key, code: "" }), -1);
  assert.equal(zoomKeyDirection({ key: "Unidentified", code: "NumpadAdd" }), 1);
  assert.equal(
    zoomKeyDirection({ key: "Unidentified", code: "NumpadSubtract" }),
    -1,
  );
  assert.equal(zoomKeyDirection({ key: "w", code: "KeyW" }), 0);
});

test("arrow keys pan the chart a quarter of its width, at least 40px", () => {
  assert.equal(chartPanStep({ key: "ArrowRight" }, 800), 200);
  assert.equal(chartPanStep({ key: "ArrowLeft" }, 800), -200);
  assert.equal(chartPanStep({ key: "ArrowLeft" }, 100), -40);
  assert.equal(chartPanStep({ key: "ArrowUp" }, 800), 0);
  for (const modifier of ["altKey", "ctrlKey", "metaKey"])
    assert.equal(chartPanStep({ key: "ArrowRight", [modifier]: true }, 800), 0);
});

test("text fields keep keys; buttons yield the helm keys outside dialogs", () => {
  const press = {
    inTextField: false,
    onControl: false,
    helmKey: true,
    inFocusTrap: false,
  };
  assert.equal(keyBelongsToFocus(press), false, "the chart itself");
  assert.equal(keyBelongsToFocus({ ...press, inTextField: true }), true);
  assert.equal(keyBelongsToFocus({ ...press, onControl: true }), false);
  assert.equal(
    keyBelongsToFocus({ ...press, onControl: true, inFocusTrap: true }),
    true,
  );
  assert.equal(
    keyBelongsToFocus({ ...press, onControl: true, helmKey: false }),
    true,
  );
});

test("taps reach further across the sea when zoomed out", () => {
  assert.deepEqual(tapReach(1), { ship: 34, discovery: 30, port: 45 });
  assert.deepEqual(tapReach(0.5), { ship: 52, discovery: 36, port: 68 });
  assert.deepEqual(tapReach(3), { ship: 34, discovery: 30, port: 45 });
});

test("arrow, Home and End keys move along a tab list, wrapping", () => {
  assert.equal(tabKeyIndex("ArrowRight", 0, 3), 1);
  assert.equal(tabKeyIndex("ArrowRight", 2, 3), 0);
  assert.equal(tabKeyIndex("ArrowLeft", 0, 3), 2);
  assert.equal(tabKeyIndex("Home", 2, 3), 0);
  assert.equal(tabKeyIndex("End", 0, 3), 2);
  assert.equal(tabKeyIndex("ArrowDown", 1, 3), -1);
  assert.equal(tabKeyIndex("ArrowRight", -1, 3), -1, "no tab focused");
  assert.equal(tabKeyIndex("Home", 0, 0), -1);
});
