import assert from "node:assert/strict";
import test from "node:test";
import { sceneLighting } from "../src/core/lighting.js";
import {
  compositorGrade,
  NEUTRAL_GRADE,
  vignetteShape,
} from "../src/core/post-grade.js";

const NOON = sceneLighting(0.5);
const SUNSET = sceneLighting(0.72);
const MIDNIGHT = sceneLighting(0);

test("missing lighting falls back to a neutral pass-through grade", () => {
  for (const value of [undefined, null, 0, "noon"])
    assert.equal(compositorGrade(value), NEUTRAL_GRADE);
  assert.deepEqual(NEUTRAL_GRADE.gain, [1, 1, 1]);
  assert.equal(NEUTRAL_GRADE.bloomStrength, 0);
  assert.ok(Object.isFrozen(NEUTRAL_GRADE));
});

test("clear noon leaves the parchment colour untouched and unbloomed", () => {
  const grade = compositorGrade(NOON);
  assert.deepEqual(grade.gain, [1, 1, 1]);
  assert.deepEqual(grade.lift, [0, 0, 0]);
  assert.equal(grade.saturation, 1);
  assert.equal(grade.contrast, 1);
  assert.ok(grade.bloomThreshold >= 0.94);
  assert.ok(grade.bloomStrength < 0.2);
  assert.ok(grade.grain > 0 && grade.grain < 0.06);
  assert.ok(grade.shimmer > 1);
});

test("golden hour warms and night cools the grade", () => {
  const sunset = compositorGrade(SUNSET);
  assert.ok(sunset.gain[0] > 1 && sunset.gain[2] < 1);
  assert.ok(sunset.lift[0] > 0 && sunset.lift[2] < 0);
  assert.ok(sunset.saturation > 1);
  const night = compositorGrade(MIDNIGHT);
  assert.ok(night.gain[2] > 1 && night.gain[0] < 1);
  assert.ok(night.lift[2] > 0 && night.lift[0] < 0);
  assert.ok(night.saturation < 1);
  // Every channel stays within a gentle range of the Canvas 2D colour.
  for (const grade of [sunset, night])
    for (const channel of grade.gain) assert.ok(Math.abs(channel - 1) <= 0.1);
});

test("lanterns bloom at night while bright parchment does not by day", () => {
  const day = compositorGrade(NOON);
  const night = compositorGrade(MIDNIGHT);
  assert.ok(night.bloomThreshold < day.bloomThreshold - 0.3);
  assert.ok(night.bloomStrength > day.bloomStrength * 4);
  assert.ok(night.grain > day.grain);
});

test("lightning flashes lower the threshold, brighten bloom, and clamp", () => {
  const calm = compositorGrade(NOON);
  const strike = compositorGrade(NOON, { flash: 1 });
  assert.ok(strike.bloomThreshold < calm.bloomThreshold);
  assert.ok(strike.bloomStrength > calm.bloomStrength + 0.2);
  // Pale daytime parchment stays below the bloom, so a strike lights its bolt
  // without whiting out the chart.
  assert.ok(strike.bloomThreshold > 0.9);
  assert.ok(strike.gain.every((channel) => channel <= 1.05));
  assert.ok(strike.gain[2] > 1);
  assert.deepEqual(compositorGrade(NOON, { flash: 7 }), strike);
  assert.deepEqual(compositorGrade(NOON, { flash: -3 }), calm);
  assert.deepEqual(compositorGrade(NOON, { flash: Number.NaN }), calm);
  const nightStrike = compositorGrade(MIDNIGHT, { flash: 1 });
  assert.ok(nightStrike.bloomStrength <= 1.6);
});

test("storms drain colour and still the shimmer; reduced motion stops it", () => {
  const storm = compositorGrade(sceneLighting(0.5, 1));
  const clear = compositorGrade(NOON);
  assert.ok(storm.saturation < clear.saturation);
  assert.ok(storm.contrast > clear.contrast);
  assert.ok(storm.shimmer < clear.shimmer * 0.5);
  assert.equal(compositorGrade(NOON, { reducedMotion: true }).shimmer, 0);
});

test("malformed lighting fields are treated as zero", () => {
  const grade = compositorGrade({ night: "dark", dusk: Infinity, storm: -1 });
  assert.deepEqual(grade.gain, [1, 1, 1]);
  assert.ok(Number.isFinite(grade.bloomThreshold));
  assert.ok(Number.isFinite(grade.shimmer));
});

test("the vignette clears a quarter of the short side and reaches its tint past the long side", () => {
  assert.deepEqual(vignetteShape(1280, 800), {
    x: 640,
    y: 400,
    inner: 200,
    outer: 1280 * 0.72,
    color: [32, 20, 10],
    alpha: 0.32,
  });
  const portrait = vignetteShape(390, 844);
  assert.equal(portrait.inner, 97.5);
  assert.equal(portrait.outer, 844 * 0.72);
  for (const [width, height] of [
    [0, 0],
    [-5, 10],
    [NaN, undefined],
  ]) {
    const shape = vignetteShape(width, height);
    assert.ok(
      [shape.x, shape.y, shape.inner, shape.outer].every(
        (value) => Number.isFinite(value) && value >= 0,
      ),
    );
  }
});
