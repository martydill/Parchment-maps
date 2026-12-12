import test from "node:test";
import assert from "node:assert/strict";
import {
  SPEED_ZOOM_EASE,
  SPEED_ZOOM_FULL,
  SPEED_ZOOM_REST,
  SPEED_ZOOM_STEP,
  shipDropShadow,
  shipHalo,
  speedZoomTarget,
  updateSpeedZoom,
} from "../src/core/ship-presence.js";
import { sceneLighting } from "../src/core/lighting.js";

const close = (actual, expected, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} ≈ ${expected}`);

test("speed framing leans in at rest and draws back at full way", () => {
  assert.equal(speedZoomTarget(0, 175), SPEED_ZOOM_REST);
  assert.equal(speedZoomTarget(175, 175), SPEED_ZOOM_FULL);
  assert.equal(speedZoomTarget(900, 175), SPEED_ZOOM_FULL);
  assert.equal(speedZoomTarget(-20, 175), SPEED_ZOOM_REST);
  const half = speedZoomTarget(175 * 0.375, 175);
  assert.ok(half < SPEED_ZOOM_REST && half > SPEED_ZOOM_FULL);
  close(half, (SPEED_ZOOM_REST + SPEED_ZOOM_FULL) / 2);
  // Ordinary cruising, well short of the hull's best, already draws back.
  assert.equal(speedZoomTarget(175 * 0.7, 175), SPEED_ZOOM_FULL);
  let previous = Infinity;
  for (let speed = 0; speed <= 175; speed += 5) {
    const value = speedZoomTarget(speed, 175);
    assert.ok(value <= previous);
    previous = value;
  }
  // Invalid inputs fall back to a safe ratio rather than NaN.
  assert.equal(speedZoomTarget(Number.NaN, 175), SPEED_ZOOM_REST);
  assert.equal(speedZoomTarget(5, 0), SPEED_ZOOM_FULL);
  assert.equal(speedZoomTarget(0, Number.NaN), SPEED_ZOOM_REST);
});

test("speed framing starts at its target, then eases and steps", () => {
  const first = updateSpeedZoom(null, { speed: 0, maxSpeed: 175 });
  assert.equal(first.factor, SPEED_ZOOM_REST);
  close(first.shown, SPEED_ZOOM_REST);
  assert.deepEqual(updateSpeedZoom({}, { speed: 0, maxSpeed: 175 }), first);

  let state = first;
  const shown = new Set();
  for (let frame = 0; frame < 600; frame++) {
    const next = updateSpeedZoom(state, {
      speed: 175,
      maxSpeed: 175,
      dt: 1 / 60,
    });
    assert.ok(next.factor <= state.factor);
    shown.add(next.shown);
    state = next;
  }
  close(state.factor, SPEED_ZOOM_FULL, 0.002);
  close(state.shown, SPEED_ZOOM_FULL, SPEED_ZOOM_STEP * 1.01);
  // Many frames, few distinct framings: cached layers repaint rarely.
  assert.ok(shown.size <= 32, `${shown.size} framings`);
  for (const value of shown)
    close(value / SPEED_ZOOM_STEP, Math.round(value / SPEED_ZOOM_STEP), 1e-6);
});

test("speed framing holds a step against small swings and long frames", () => {
  const held = { factor: 1, shown: 1 };
  const nudged = updateSpeedZoom(held, {
    speed: 140,
    maxSpeed: 175,
    dt: 0.001,
  });
  assert.equal(nudged.shown, 1);
  assert.ok(nudged.factor !== 1);
  // A stalled tab cannot jump the camera: one frame covers at most 0.25 s.
  const stalled = updateSpeedZoom(
    { factor: SPEED_ZOOM_REST, shown: SPEED_ZOOM_REST },
    { speed: 175, maxSpeed: 175, dt: 30 },
  );
  close(
    stalled.factor,
    SPEED_ZOOM_FULL +
      (SPEED_ZOOM_REST - SPEED_ZOOM_FULL) * Math.exp(-0.25 / SPEED_ZOOM_EASE),
  );
  // Negative or missing time leaves the factor where it was.
  const still = updateSpeedZoom(
    { factor: 1.02 },
    { speed: 175, maxSpeed: 175, dt: -1 },
  );
  assert.equal(still.factor, 1.02);
  assert.equal(still.shown, 1.02);
  assert.equal(updateSpeedZoom({ factor: 1.02, shown: 1.02 }).factor, 1.02);
});

test("a berthed ship holds its framing until it sails again", () => {
  const sailing = { factor: 0.95, shown: 0.95 };
  const berthed = updateSpeedZoom(sailing, {
    speed: 0,
    maxSpeed: 175,
    dt: 1,
    hold: true,
  });
  assert.equal(berthed, sailing);
  // With nothing to hold yet, the framing starts from its target.
  assert.deepEqual(
    updateSpeedZoom(null, { speed: 0, maxSpeed: 175, hold: true }).factor,
    SPEED_ZOOM_REST,
  );
  assert.equal(
    updateSpeedZoom({ factor: 1 }, { speed: 0, maxSpeed: 175, hold: true })
      .shown,
    1,
  );
  const leaving = updateSpeedZoom(berthed, {
    speed: 0,
    maxSpeed: 175,
    dt: 1,
  });
  assert.ok(leaving.factor > sailing.factor);
});

test("reduced motion keeps the camera framing still", () => {
  assert.deepEqual(
    updateSpeedZoom(
      { factor: 0.95, shown: 0.952 },
      { speed: 0, maxSpeed: 175, dt: 1, reducedMotion: true },
    ),
    { factor: 1, shown: 1 },
  );
});

test("the drop shadow never vanishes and leans away from the sun", () => {
  const noon = shipDropShadow(sceneLighting(0.5));
  const night = shipDropShadow(sceneLighting(0.02));
  const storm = shipDropShadow(sceneLighting(0.5, 1));
  const evening = shipDropShadow(sceneLighting(0.66));
  for (const shadow of [noon, night, storm, evening]) {
    assert.ok(shadow.alpha > 0.2 && shadow.alpha < 0.45);
    assert.ok(shadow.stretch >= 1 && shadow.stretch <= 1.35);
  }
  assert.ok(noon.alpha > storm.alpha);
  assert.ok(storm.alpha > night.alpha);
  const lighting = sceneLighting(0.66);
  assert.ok(evening.x * lighting.shadow.x >= 0);
  assert.ok(evening.y * lighting.shadow.y >= 0);
  assert.ok(Math.hypot(evening.x, evening.y) > Math.hypot(storm.x, storm.y));
  assert.deepEqual(shipDropShadow(), {
    x: 0,
    y: 0,
    alpha: 0.3,
    stretch: 1,
  });
});

test("the candle halo is faint by day and warmer and stronger at night", () => {
  const noon = shipHalo(sceneLighting(0.5));
  const dusk = shipHalo(sceneLighting(0.72));
  const night = shipHalo(sceneLighting(0.02));
  const squall = shipHalo(sceneLighting(0.02, 1));
  assert.ok(noon.alpha > 0 && noon.alpha < 0.1);
  assert.ok(dusk.alpha > noon.alpha);
  assert.ok(night.alpha > dusk.alpha);
  assert.ok(squall.alpha < night.alpha);
  assert.ok(night.radius > noon.radius);
  assert.deepEqual(noon.color, [255, 218, 160]);
  assert.deepEqual(night.color, [255, 196, 120]);
  assert.deepEqual(shipHalo(), {
    alpha: 0.08,
    radius: 84,
    color: [255, 218, 160],
  });
});
