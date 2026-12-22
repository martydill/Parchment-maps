import assert from "node:assert/strict";
import test from "node:test";
import { MAP_TILT_COS } from "../src/core/projection.js";
import {
  chartView,
  sheetRects,
  touchesRects,
} from "../src/core/sheet-window.js";

const world = { w: 1000, h: 600 };
const pixels = { width: 1000, height: 600 };
const view = (x, y, halfWidth, halfHeight = halfWidth) => ({
  x,
  y,
  halfWidth,
  halfHeight,
});
const rect = (left, right, top, bottom) => ({ left, right, top, bottom });
const area = (rects) =>
  rects.reduce((sum, r) => sum + (r.right - r.left) * (r.bottom - r.top), 0);

test("a view inside the sheet is one rectangle, cut off at the poles", () => {
  assert.deepEqual(sheetRects(view(500, 300, 100, 50), world, pixels), [
    rect(400, 600, 250, 350),
  ]);
  assert.deepEqual(sheetRects(view(500, 20, 100, 50), world, pixels), [
    rect(400, 600, 0, 70),
  ]);
  assert.deepEqual(sheetRects(view(500, 590, 100, 50), world, pixels), [
    rect(400, 600, 540, 600),
  ]);
  assert.deepEqual(sheetRects(view(500, 900, 100, 50), world, pixels), []);
});

test("a view across the seam wraps, from whichever copy of the world it is on", () => {
  const expected = [rect(950, 1000, 200, 400), rect(0, 150, 200, 400)];
  const sorted = (rects) => rects.toSorted((a, b) => b.left - a.left);
  for (const x of [50, 1050, -950])
    assert.deepEqual(
      sorted(sheetRects(view(x, 300, 100), world, pixels)),
      expected,
    );
  assert.deepEqual(sheetRects(view(10, 300, 900), world, pixels), [
    rect(0, 1000, 0, 600),
  ]);
});

test("edges sit on whole pixels of a smaller sheet, outside the view", () => {
  const small = { width: 600, height: 360 };
  const [r] = sheetRects(view(500.3, 300.7, 101, 53), world, small);
  for (const edge of [r.left, r.right, r.top, r.bottom])
    assert.ok(Math.abs(edge * 0.6 - Math.round(edge * 0.6)) < 1e-9);
  assert.ok(r.left <= 399.3 && r.right >= 601.3);
  assert.ok(r.top <= 247.7 && r.bottom >= 353.7);
});

test("painted parts are left out, without overlap or gaps", () => {
  const painted = [rect(400, 600, 200, 400)];
  assert.deepEqual(
    sheetRects(view(500, 300, 50), world, pixels, painted),
    [],
    "wholly painted",
  );
  assert.deepEqual(sheetRects(view(550, 300, 100), world, pixels, painted), [
    rect(600, 650, 200, 400),
  ]);
  const around = sheetRects(view(500, 300, 150), world, pixels, painted);
  assert.equal(around.length, 4);
  assert.equal(area(around), 300 * 300 - 200 * 200);
  const apart = sheetRects(view(100, 300, 50), world, pixels, painted);
  assert.equal(area(apart), 100 * 100);
  assert.deepEqual(
    sheetRects(view(500, 300, 150), world, pixels, [...painted, ...around]),
    [],
  );
});

test("drawings are kept when any copy of them reaches a rectangle", () => {
  const rects = [rect(0, 100, 100, 200)];
  const touches = (...bounds) => touchesRects(rects, world, ...bounds);
  assert.ok(touches(50, 150, 60, 160));
  assert.ok(touches(990, 150, 1020, 160), "past the seam");
  assert.ok(touches(-950, 150, -920, 160));
  assert.ok(!touches(150, 150, 200, 160));
  assert.ok(!touches(50, 210, 60, 220));
  assert.ok(!touches(50, 10, 60, 90));
});

test("a camera's view covers the tilted screen plus its margin", () => {
  const camera = { x: 10, y: 20 };
  const plain = chartView({ camera, vw: 400, vh: 800, zoom: 2 });
  assert.deepEqual([plain.x, plain.y, plain.halfWidth], [10, 20, 100]);
  assert.ok(Math.abs(plain.halfHeight - 200 / MAP_TILT_COS) < 1e-9);
  const wide = chartView({ camera, vw: 400, vh: 800, zoom: 2, margin: 30 });
  assert.equal(wide.halfWidth, 130);
  assert.equal(wide.halfHeight, plain.halfHeight + 30);
});
