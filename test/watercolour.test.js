import test from "node:test";
import assert from "node:assert/strict";
import {
  WATERCOLOUR_PAPER,
  convexHull,
  deepenPigment,
  pigmentChannels,
  pigmentHex,
  pigmentStyle,
  shadeDirection,
  shadeGlazeAlpha,
  watercolourPigment,
} from "../src/core/watercolour.js";

test("thinned pigments mute the colour and let it down toward the paper", () => {
  const red = watercolourPigment("#c03020", 0);
  // A fifth of the saturation goes, but the hue survives.
  assert.ok(red[0] < 0xc0 && red[0] > red[1] && red[1] > red[2] - 10);
  assert.deepEqual(watercolourPigment("#c03020", 1), [...WATERCOLOUR_PAPER]);
  const half = watercolourPigment("#c03020", 0.5);
  for (let axis = 0; axis < 3; axis++)
    assert.ok(
      Math.abs(half[axis] - (red[axis] + WATERCOLOUR_PAPER[axis]) / 2) <= 1,
    );
  // Out-of-range and missing thinning clamp; rgb() strings and arrays read.
  assert.deepEqual(watercolourPigment("#c03020", -2), red);
  assert.deepEqual(watercolourPigment("#c03020", 9), [...WATERCOLOUR_PAPER]);
  assert.deepEqual(watercolourPigment("#c03020", "x"), red);
  assert.deepEqual(watercolourPigment("rgb(192, 48, 32)", 0), red);
  assert.deepEqual(watercolourPigment("rgba(192,48,32,0.5)", 0), red);
  assert.deepEqual(watercolourPigment([192, 48, 32], 0), red);
  assert.deepEqual(
    watercolourPigment("#c03020"),
    watercolourPigment("#c03020", 0.25),
  );
});

test("unreadable colours fall back to bare paper", () => {
  for (const color of ["gold", "#abc", null, undefined, 7, [1, 2]])
    assert.deepEqual(watercolourPigment(color, 0.2), [...WATERCOLOUR_PAPER]);
  assert.equal(pigmentChannels("nonsense"), null);
  assert.deepEqual(pigmentChannels("#0a0b0c"), [10, 11, 12]);
});

test("deepened pigment, styles, and hex stay in range", () => {
  assert.deepEqual(deepenPigment([100, 200, 50]), [72, 144, 36]);
  assert.deepEqual(deepenPigment([100, 200, 50], 2), [100, 200, 50]);
  assert.deepEqual(deepenPigment([100, 200, 50], -1), [0, 0, 0]);
  assert.equal(pigmentStyle([10.4, 20.6, 30], 0.12345), "rgba(10,21,30,0.123)");
  assert.equal(pigmentStyle([1, 2, 3]), "rgba(1,2,3,1)");
  assert.equal(pigmentStyle([1, 2, 3], 4), "rgba(1,2,3,1)");
  assert.equal(pigmentStyle([1, 2, 3], -1), "rgba(1,2,3,0)");
  assert.equal(pigmentHex([255.6, -3, 16]), "#ff0010");
  assert.equal(pigmentHex([1, 2, 3, 4]), "#010203");
});

test("the convex hull wraps every point and drops interior and invalid ones", () => {
  const hull = convexHull([
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
    [2, 1],
    [2, 0],
    [NaN, 5],
    [1, Infinity],
  ]);
  assert.deepEqual(hull, [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
  ]);
  // Counter-clockwise in a y-down canvas means positive signed area here.
  const area = hull.reduce((sum, [x, y], index) => {
    const [nx, ny] = hull[(index + 1) % hull.length];
    return sum + x * ny - nx * y;
  }, 0);
  assert.ok(area > 0);
  assert.deepEqual(
    convexHull([
      [1, 1],
      [0, 0],
    ]),
    [
      [0, 0],
      [1, 1],
    ],
  );
  assert.deepEqual(convexHull([]), []);
});

test("shade falls with the shadows, or lower right without a sun", () => {
  const [x, y] = shadeDirection({ shadow: { x: 3, y: 4 } });
  assert.ok(Math.abs(x - 0.6) < 1e-12 && Math.abs(y - 0.8) < 1e-12);
  assert.deepEqual(shadeDirection({ shadow: { x: 0, y: 0.01 } }), [0.6, 0.8]);
  assert.deepEqual(shadeDirection(null), [0.6, 0.8]);
  const [left] = shadeDirection({ shadow: { x: -2, y: 0 } });
  assert.equal(left, -1);
});

test("the shade glaze is strongest by clear day and soft at night and in storms", () => {
  const day = shadeGlazeAlpha({ daylight: 1, storm: 0 });
  const night = shadeGlazeAlpha({ daylight: 0, storm: 0 });
  const storm = shadeGlazeAlpha({ daylight: 1, storm: 1 });
  assert.ok(day > storm && storm > night);
  assert.equal(night, 0.1);
  assert.equal(shadeGlazeAlpha(), day);
  assert.equal(shadeGlazeAlpha({ daylight: 9, storm: -3 }), day);
});
