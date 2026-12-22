import test from "node:test";
import assert from "node:assert/strict";
import { planShoreline, shorelineOutline } from "../src/core/shoreline.js";
import {
  paperTooth,
  placeSheet,
  planPencilCoast,
  soakStep,
  undrawnColors,
} from "../src/core/undrawn-chart.js";

const island = [
  [0, 0],
  [220, 0],
  [220, 160],
  [0, 160],
];

function distanceToOutline([x, y], outline) {
  return Math.min(...outline.map(([ox, oy]) => Math.hypot(ox - x, oy - y)));
}

test("paint soaks at the same rate at any frame rate", () => {
  let slow = 0,
    fast = 0;
  for (let i = 0; i < 4; i++) slow += (1 - slow) * soakStep(100);
  for (let i = 0; i < 40; i++) fast += (1 - fast) * soakStep(10);
  assert.ok(Math.abs(slow - fast) < 1e-9);
  assert.ok(slow > 0.3 && slow < 0.5);
});

test("a stopped, reversed, or unknown clock soaks nothing", () => {
  for (const elapsed of [0, -50, NaN, undefined])
    assert.equal(soakStep(elapsed), 0);
  assert.ok(soakStep(60000) <= 1);
});

test("the bare sheet darkens at night and keeps its pencil readable", () => {
  const day = undrawnColors(1),
    night = undrawnColors(0);
  assert.deepEqual(undrawnColors(), day);
  assert.deepEqual(undrawnColors(3), day);
  assert.deepEqual(undrawnColors(-1), night);
  day.paper.forEach((value, i) => assert.ok(value > night.paper[i]));
  for (const { paper, pencil } of [day, night, undrawnColors(0.5)])
    paper.forEach((value, i) => assert.ok(value - pencil[i] > 50));
});

test("penciled coasts follow the painted shore all the way round", () => {
  const segments = planShoreline(island, 811);
  const outline = shorelineOutline(segments);
  const plan = planPencilCoast(segments, 5);
  const drawn = plan.outline.flat();
  for (const point of drawn) assert.ok(distanceToOutline(point, outline) < 9);
  // No stretch of coast is left without a line.
  for (const point of outline) assert.ok(distanceToOutline(point, drawn) < 9);
});

test("pencil plans repeat for a seed and vary between coasts", () => {
  const segments = planShoreline(island, 811);
  assert.deepEqual(planPencilCoast(segments, 5), planPencilCoast(segments, 5));
  assert.notDeepEqual(
    planPencilCoast(segments, 5),
    planPencilCoast(segments, 6),
  );
  assert.deepEqual(planPencilCoast(segments), planPencilCoast(segments, 1));
});

test("shading falls only on the side away from the light", () => {
  const { shade } = planPencilCoast(planShoreline(island, 811), 5);
  assert.ok(shade.length > 10);
  for (const [[x, y]] of shade) assert.ok(y > 100 || x > 180);
});

test("an empty coast plans no strokes", () => {
  assert.deepEqual(planPencilCoast([]), { outline: [], echo: [], shade: [] });
});

test("paper tooth tiles without a seam and uses its whole range", () => {
  const size = 64;
  const tooth = paperTooth(size, 3);
  assert.equal(tooth.length, size * size);
  assert.deepEqual(tooth, paperTooth(size, 3));
  assert.notDeepEqual(tooth, paperTooth(size));
  let seam = 0,
    inside = 0;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    seam += Math.abs(tooth[row] - tooth[row + size - 1]);
    inside += Math.abs(tooth[row + 32] - tooth[row + 31]);
  }
  assert.ok(seam < inside * 2.5 + 1);
  assert.ok(Math.min(...tooth) >= 0 && Math.min(...tooth) < 0.15);
  assert.ok(Math.max(...tooth) <= 1 && Math.max(...tooth) > 0.85);
});

test("a sheet follows the camera until the screen would run past it", () => {
  const frame = { width: 1000, height: 600, padding: 50, tilt: 0.8 };
  const from = { x: 500, y: 400, zoom: 2 };
  assert.deepEqual(placeSheet(from, from, frame), {
    x: -50,
    y: -50,
    width: 1100,
    height: 700,
    covers: true,
  });
  const moved = (dx, dy) =>
    placeSheet(from, { x: 500 + dx, y: 400 + dy, zoom: 2 }, frame);
  assert.equal(moved(25, 0).x, -100);
  assert.ok(Math.abs(moved(0, 10).y + 66) < 1e-9);
  assert.equal(moved(25, 0).covers, true);
  for (const [dx, dy] of [
    [26, 0],
    [-26, 0],
    [0, 32],
    [0, -32],
  ])
    assert.equal(moved(dx, dy).covers, false);
});

test("a sheet stretches with the zoom about the screen's center", () => {
  const frame = { width: 1000, height: 600, padding: 50 };
  const from = { x: 500, y: 400, zoom: 2 };
  const closer = placeSheet(from, { ...from, zoom: 2.2 }, frame);
  assert.ok(Math.abs(closer.width - 1210) < 1e-9);
  assert.ok(Math.abs(closer.x + closer.width / 2 - 500) < 1e-9);
  assert.ok(Math.abs(closer.y + closer.height / 2 - 300) < 1e-9);
  assert.equal(closer.covers, true);
  assert.equal(placeSheet(from, { ...from, zoom: 1.7 }, frame).covers, false);
});
