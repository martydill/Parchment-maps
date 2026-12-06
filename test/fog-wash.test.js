import assert from "node:assert/strict";
import test from "node:test";
import { fogWashColor, fogWashStops } from "../src/core/fog-wash.js";

test("fog wash reproduces the original night and noon haze colours", () => {
  assert.deepEqual(fogWashStops(0, {}).map(fogWashColor), [
    "rgba(104,111,99,0.86)",
    "rgba(118,119,99,0.85)",
    "rgba(95,103,88,0.86)",
  ]);
  const noon = fogWashStops(1, { autumn: 0, snow: 0 });
  assert.deepEqual(
    noon.map(({ offset }) => offset),
    [0, 0.55, 1],
  );
  assert.deepEqual([noon[0].r, noon[0].g, noon[0].b], [203, 198, 160]);
  assert.ok(Math.abs(noon[0].a - 0.79) < 1e-9);
});

test("fog wash warms in autumn and cools under snow", () => {
  const [plain] = fogWashStops(0.5, {});
  const [autumn] = fogWashStops(0.5, { autumn: 1 });
  const [snow] = fogWashStops(0.5, { snow: 1 });
  assert.equal(autumn.r - plain.r, 8);
  assert.equal(autumn.b - plain.b, -12);
  assert.equal(snow.r - plain.r, -8);
  assert.equal(snow.g - plain.g, 9);
  assert.equal(snow.b - plain.b, 43);
});

test("fog wash treats missing or invalid inputs as night without seasons", () => {
  assert.deepEqual(fogWashStops(undefined), fogWashStops(0, {}));
  assert.deepEqual(fogWashStops(Number.NaN), fogWashStops(0));
});
