import assert from "node:assert/strict";
import test from "node:test";
import { gaussianTaps } from "../src/core/blur-kernel.js";

const mirroredSum = ({ weights }) =>
  weights.reduce((sum, w, i) => sum + (i === 0 ? w : 2 * w), 0);

test("gaussian taps are normalized, symmetric about the centre, and decreasing", () => {
  const taps = gaussianTaps(4);
  assert.ok(Math.abs(mirroredSum(taps) - 1) < 1e-12);
  assert.equal(taps.offsets[0], 0);
  assert.equal(taps.offsets.length, taps.weights.length);
  // Radius 12 → centre plus six merged pairs.
  assert.equal(taps.offsets.length, 7);
  for (let i = 1; i < taps.offsets.length; i++) {
    assert.ok(taps.offsets[i] > taps.offsets[i - 1]);
    assert.ok(taps.offsets[i] > 2 * i - 1 && taps.offsets[i] < 2 * i);
  }
  for (let i = 2; i < taps.weights.length; i++)
    assert.ok(taps.weights[i] < taps.weights[i - 1]);
});

test("merged taps reproduce the discrete kernel's variance", () => {
  const sigma = 3;
  const { offsets, weights } = gaussianTaps(sigma);
  const variance = offsets.reduce(
    (sum, x, i) => sum + 2 * weights[i] * x * x,
    0,
  );
  // Merging adjacent texels slightly changes the second moment; it stays close.
  assert.ok(Math.abs(variance - sigma * sigma) < 0.5);
});

test("an odd radius keeps a final unpaired tap", () => {
  // σ = 1 → radius 3: centre, the (1,2) pair, and texel 3 on its own.
  const { offsets } = gaussianTaps(1);
  assert.equal(offsets.length, 3);
  assert.equal(offsets[2], 3);
});

test("tap count is capped and the shortened kernel is still normalized", () => {
  const taps = gaussianTaps(40, 8);
  assert.equal(taps.offsets.length, 8);
  assert.ok(Math.abs(mirroredSum(taps) - 1) < 1e-12);
  assert.equal(gaussianTaps(40, 0).offsets.length, 1);
});

test("a zero or invalid sigma is a pass-through", () => {
  for (const sigma of [0, -2, Number.NaN, Infinity, undefined])
    assert.deepEqual(gaussianTaps(sigma), { offsets: [0], weights: [1] });
});
