import assert from "node:assert/strict";
import test from "node:test";
import {
  alignToDevicePixel,
  MAP_TILT_COS,
  MAP_TILT_TAN,
  pixelAlignedMapOrigin,
  unprojectMapPoint,
  visibleWorldCopies,
} from "../src/core/projection.js";

test("the tilted chart maps its screen center to the camera", () => {
  assert.deepEqual(unprojectMapPoint(400, 300, 1200, 700, 1.5, 800, 600), {
    x: 1200,
    y: 700,
  });
});

test("screen picking reverses the shallow chart projection at its edges", () => {
  const zoom = 1.4;
  const worldX = 1275;
  const worldY = 845;
  const screenX = 500 + (worldX - 1200) * zoom;
  const screenY = 350 + (worldY - 700) * zoom * MAP_TILT_COS;
  const point = unprojectMapPoint(screenX, screenY, 1200, 700, zoom, 1000, 700);
  assert.ok(Math.abs(point.x - worldX) < 1e-10);
  assert.ok(Math.abs(point.y - worldY) < 1e-10);
  assert.ok(MAP_TILT_TAN > 0);
});

test("visibleWorldCopies returns only copies that intersect the viewport", () => {
  // Centered in a 4800-wide world with 1200px viewport at zoom 1 (visible: [1800, 3000])
  assert.deepEqual(visibleWorldCopies(2400, 1200, 1, 4800), [0]);

  // Near the left edge crossing the seam (visible: [-300, 900])
  assert.deepEqual(visibleWorldCopies(300, 1200, 1, 4800), [-4800, 0]);

  // Near the right edge crossing the seam (visible: [3900, 5100])
  assert.deepEqual(visibleWorldCopies(4500, 1200, 1, 4800), [0, 4800]);

  // Zoomed out far enough to view more than one full world width
  assert.deepEqual(visibleWorldCopies(2400, 14400, 1, 4800), [-4800, 0, 4800]);

  // Safe fallback on degenerate or missing zoom / width
  assert.deepEqual(visibleWorldCopies(2400, 1200, 0, 4800), [0]);
  assert.deepEqual(visibleWorldCopies(2400, 1200, -1, 4800), [0]);
  assert.deepEqual(visibleWorldCopies(2400, 1200, 1, 0), [0]);
  assert.deepEqual(visibleWorldCopies(2400, 1200, 1, -4800), [0]);
  assert.deepEqual(visibleWorldCopies(2400, -100, 1, 4800), [0]);
});

test("screen coordinates snap to whole device pixels", () => {
  assert.equal(alignToDevicePixel(10.2, 1), 10);
  assert.equal(alignToDevicePixel(10.3, 2), 10.5);
  assert.equal(alignToDevicePixel(-3.74, 2), -3.5);
  assert.equal(alignToDevicePixel(7.6, 1.5), 22 / 1.5 / 2);
  // Without a usable pixel ratio the value passes through unchanged.
  assert.equal(alignToDevicePixel(10.2, 0), 10.2);
  assert.equal(alignToDevicePixel(10.2, Number.NaN), 10.2);
  assert.equal(alignToDevicePixel(Number.POSITIVE_INFINITY, 2), Infinity);
});

test("the map origin moves in whole device pixels as the camera drifts", () => {
  const ratio = 2;
  const origins = [];
  for (let step = 0; step < 40; step++) {
    const origin = pixelAlignedMapOrigin(
      1200 + step * 0.013,
      700 - step * 0.017,
      1.37,
      800,
      600,
      ratio,
    );
    for (const value of [origin.x, origin.y])
      assert.equal(Number.isInteger(value * ratio), true);
    // Never further than half a device pixel from the exact projection.
    assert.ok(
      Math.abs(origin.x - (400 - (1200 + step * 0.013) * 1.37)) <= 0.25,
    );
    assert.ok(
      Math.abs(origin.y - (300 - (700 - step * 0.017) * 1.37 * MAP_TILT_COS)) <=
        0.25,
    );
    origins.push(origin);
  }
  // A slow drift leaves the origin still for several frames at a time.
  const moves = origins.filter(
    (origin, index) =>
      index > 0 &&
      (origin.x !== origins[index - 1].x || origin.y !== origins[index - 1].y),
  );
  assert.ok(moves.length < origins.length / 2);
});

test("a screen offset such as a shake shifts the map origin", () => {
  const still = pixelAlignedMapOrigin(100, 50, 1, 800, 600, 1);
  const shaken = pixelAlignedMapOrigin(100, 50, 1, 800, 600, 1, 3, -2);
  assert.deepEqual(shaken, { x: still.x + 3, y: still.y - 2 });
});
