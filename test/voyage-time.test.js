import assert from "node:assert/strict";
import test from "node:test";

import {
  estimateVoyageDays,
  SAILING_SECONDS_PER_DAY,
  frameSubsteps,
  MAX_FRAME_SECONDS,
  MAX_SIMULATION_STEP,
} from "../src/core/voyage-time.js";

test("voyage day estimates use the active sailing clock", () => {
  assert.equal(SAILING_SECONDS_PER_DAY, 12);
  assert.equal(estimateVoyageDays(0), 1);
  assert.equal(estimateVoyageDays(621), 1);
  assert.equal(estimateVoyageDays(2500), 3);
});

test("voyage day estimates account for ship speed and route plan effects", () => {
  const balanced = estimateVoyageDays(2500, {
    maxSpeed: 175,
    daysMultiplier: 1,
    speedMultiplier: 1,
  });
  const fast = estimateVoyageDays(2500, {
    maxSpeed: 175,
    daysMultiplier: 0.78,
    speedMultiplier: 1.08,
  });
  const cautious = estimateVoyageDays(2500, {
    maxSpeed: 175,
    daysMultiplier: 1.28,
    speedMultiplier: 0.92,
  });

  assert.equal(balanced, 3);
  assert.ok(fast < balanced);
  assert.ok(cautious > balanced);
  assert.equal(estimateVoyageDays(2500, { maxSpeed: 350 }), 2);
});

test("voyage day estimates normalize malformed tuning values", () => {
  assert.equal(
    estimateVoyageDays(-100, {
      maxSpeed: 0,
      daysMultiplier: 0,
      speedMultiplier: 0,
      cruiseSpeedFactor: 0,
    }),
    1,
  );
  assert.equal(
    estimateVoyageDays("bad-distance", {
      maxSpeed: Number.NaN,
      daysMultiplier: Number.NaN,
      speedMultiplier: Number.NaN,
      cruiseSpeedFactor: Number.NaN,
    }),
    1,
  );
  assert.equal(
    estimateVoyageDays(2500, {
      maxSpeed: -25,
      daysMultiplier: -4,
      speedMultiplier: -2,
      cruiseSpeedFactor: -1,
    }),
    2084,
  );
});

test("slow frames are split into stable steps instead of slowing the game", () => {
  assert.deepEqual(frameSubsteps(0.016), [0.016]);
  // An 8 FPS frame keeps its full real time across three equal steps.
  const steps = frameSubsteps(0.125);
  assert.equal(steps.length, 3);
  assert.ok(Math.abs(steps.reduce((a, b) => a + b, 0) - 0.125) < 1e-12);
  for (const step of steps) assert.ok(step <= MAX_SIMULATION_STEP);
  assert.deepEqual(frameSubsteps(MAX_SIMULATION_STEP), [MAX_SIMULATION_STEP]);
});

test("frame substeps cap long pauses and ignore invalid time", () => {
  const capped = frameSubsteps(30);
  assert.ok(
    Math.abs(capped.reduce((a, b) => a + b, 0) - MAX_FRAME_SECONDS) < 1e-12,
  );
  assert.deepEqual(frameSubsteps(0), [0]);
  assert.deepEqual(frameSubsteps(-1), [0]);
  assert.deepEqual(frameSubsteps(Number.NaN), [0]);
  assert.deepEqual(frameSubsteps(0.3, 0.1, 1), [0.3 / 3, 0.3 / 3, 0.3 / 3]);
});
