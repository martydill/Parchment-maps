import assert from "node:assert/strict";
import test from "node:test";

import {
  advanceClock,
  dayCount,
  clockFromTimeOfDay,
  clockTimeOfDay,
  DAY_START_TIME,
  estimateVoyageDays,
  estimateVoyageWatches,
  normalizeClock,
  WATCH_SECONDS,
  WATCHES_PER_DAY,
  watchesToDays,
  SAILING_SECONDS_PER_DAY,
  frameSubsteps,
  MAX_FRAME_SECONDS,
  MAX_SIMULATION_STEP,
} from "../src/core/voyage-time.js";

test("a day is two twelve-second watches", () => {
  assert.equal(WATCH_SECONDS, 12);
  assert.equal(WATCHES_PER_DAY, 2);
  assert.equal(SAILING_SECONDS_PER_DAY, 24);
});

test("voyage watch estimates keep the original tuning scale", () => {
  assert.equal(estimateVoyageWatches(0), 1);
  assert.equal(estimateVoyageWatches(621), 1);
  assert.equal(estimateVoyageWatches(2500), 3);
});

test("calendar estimates count whole days of two watches", () => {
  assert.equal(estimateVoyageDays(0), 1);
  assert.equal(estimateVoyageDays(2100), 1);
  assert.equal(estimateVoyageDays(2500), 2);
  assert.equal(estimateVoyageDays(4300), 3);
  assert.equal(watchesToDays(0), 1);
  assert.equal(watchesToDays(3), 2);
  assert.equal(watchesToDays(4), 2);
  assert.equal(watchesToDays("x"), 1);
});

test("voyage watch estimates account for ship speed and route plan effects", () => {
  const balanced = estimateVoyageWatches(2500, {
    maxSpeed: 175,
    daysMultiplier: 1,
    speedMultiplier: 1,
  });
  const fast = estimateVoyageWatches(2500, {
    maxSpeed: 175,
    daysMultiplier: 0.78,
    speedMultiplier: 1.08,
  });
  const cautious = estimateVoyageWatches(2500, {
    maxSpeed: 175,
    daysMultiplier: 1.28,
    speedMultiplier: 0.92,
  });

  assert.equal(balanced, 3);
  assert.ok(fast < balanced);
  assert.ok(cautious > balanced);
  assert.equal(estimateVoyageWatches(2500, { maxSpeed: 350 }), 2);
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
  const malformed = {
    maxSpeed: -25,
    daysMultiplier: -4,
    speedMultiplier: -2,
    cruiseSpeedFactor: -1,
  };
  assert.equal(estimateVoyageWatches(2500, malformed), 2084);
  assert.equal(estimateVoyageDays(2500, malformed), 1042);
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

test("the sun follows the calendar clock", () => {
  assert.equal(DAY_START_TIME, 0.25);
  assert.equal(clockTimeOfDay(0, 0), 0.25);
  assert.equal(clockTimeOfDay(0, 0.5), 0.5);
  assert.equal(clockTimeOfDay(1, 0), 0.75);
  assert.equal(clockTimeOfDay(1, 0.5), 0);
  assert.equal(clockTimeOfDay(1, 1), 0.25);
  assert.equal(clockTimeOfDay(), 0.25);
  assert.equal(clockTimeOfDay(-3, -1), 0.25);
});

test("advancing the clock reports dusk and dawn in order", () => {
  const day = advanceClock({ watch: 0, progress: 0.5 }, WATCH_SECONDS);
  assert.deepEqual(day, { watch: 1, progress: 0.5, boundaries: ["dusk"] });
  const twoDays = advanceClock({ watch: 1, progress: 0.25 }, 60);
  assert.deepEqual(twoDays.boundaries, [
    "dawn",
    "dusk",
    "dawn",
    "dusk",
    "dawn",
  ]);
  assert.equal(twoDays.watch, 0);
  assert.ok(Math.abs(twoDays.progress - 0.25) < 1e-9);
  assert.deepEqual(advanceClock({ watch: 0, progress: 0 }, -5), {
    watch: 0,
    progress: 0,
    boundaries: [],
  });
});

test("older saves place their time of day on the clock", () => {
  assert.deepEqual(clockFromTimeOfDay(0.5), { watch: 0, progress: 0.5 });
  assert.deepEqual(clockFromTimeOfDay(0), { watch: 1, progress: 0.5 });
  assert.deepEqual(clockFromTimeOfDay(0.25), { watch: 0, progress: 0 });
  assert.deepEqual(clockFromTimeOfDay(undefined), { watch: 0, progress: 0.5 });
  assert.deepEqual(normalizeClock({ watch: 1, progress: 0.2 }), {
    watch: 1,
    progress: 0.2,
  });
  for (const bad of [
    { watch: 2, progress: 0 },
    { watch: -1, progress: 0 },
    { watch: 0, progress: 1 },
    { watch: 0, progress: -0.1 },
    { watch: "x", progress: 0 },
    { watch: 0, progress: Number.NaN },
  ])
    assert.deepEqual(normalizeClock({ ...bad, timeOfDay: 0.75 }), {
      watch: 1,
      progress: 0,
    });
  assert.deepEqual(normalizeClock(null), { watch: 0, progress: 0.5 });
});

test("day counts use the singular only for exactly one day", () => {
  assert.equal(dayCount(1), "1 day");
  assert.equal(dayCount(0), "0 days");
  assert.equal(dayCount(3), "3 days");
});
