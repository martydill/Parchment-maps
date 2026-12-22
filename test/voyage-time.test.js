import assert from "node:assert/strict";
import test from "node:test";

import {
  advanceClock,
  arrivalDayAfter,
  dayCount,
  passageLength,
  clockFromTimeOfDay,
  clockTimeOfDay,
  dailyAmount,
  DAY_SCALE,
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
  tunedDays,
} from "../src/core/voyage-time.js";

test("a day is six twelve-second watches", () => {
  assert.equal(WATCH_SECONDS, 12);
  assert.equal(WATCHES_PER_DAY, 6);
  assert.equal(SAILING_SECONDS_PER_DAY, 72);
  assert.equal(DAY_SCALE, 3);
});

test("spans and amounts tuned for two-watch days keep their play-time pace", () => {
  assert.equal(tunedDays(12), 4);
  assert.equal(tunedDays(10), 3);
  assert.equal(tunedDays(2), 1);
  // Never shorter than one whole day.
  assert.equal(tunedDays(1), 1);
  assert.equal(tunedDays(0), 1);
  assert.equal(tunedDays("x"), 1);
  assert.equal(dailyAmount(4), 12);
  assert.equal(dailyAmount(2.5), 8);
  assert.equal(dailyAmount("x"), 0);
});

test("voyage watch estimates keep the original tuning scale", () => {
  assert.equal(estimateVoyageWatches(0), 1);
  assert.equal(estimateVoyageWatches(621), 1);
  assert.equal(estimateVoyageWatches(2500), 3);
});

test("calendar estimates count whole days of six watches", () => {
  assert.equal(estimateVoyageDays(0), 1);
  assert.equal(estimateVoyageDays(2500), 1);
  assert.equal(estimateVoyageDays(6300), 1);
  assert.equal(estimateVoyageDays(6400), 2);
  assert.equal(watchesToDays(0), 1);
  assert.equal(watchesToDays(6), 1);
  assert.equal(watchesToDays(7), 2);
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
  assert.equal(estimateVoyageDays(2500, malformed), 348);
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
  const near = (actual, expected) =>
    assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} ≈ ${expected}`);
  assert.equal(clockTimeOfDay(0, 0), 0.25);
  // Three watches of daylight: noon falls halfway through the second.
  near(clockTimeOfDay(1, 0.5), 0.5);
  near(clockTimeOfDay(3, 0), 0.75);
  near(clockTimeOfDay(4, 0.5), 0);
  near(clockTimeOfDay(5, 1), 0.25);
  assert.equal(clockTimeOfDay(), 0.25);
  assert.equal(clockTimeOfDay(-3, -1), 0.25);
});

test("advancing the clock reports each watch and dawn in order", () => {
  const clock = (watch, progress) => ({ watch, progress, watches: 6 });
  const day = advanceClock(clock(0, 0.5), WATCH_SECONDS);
  assert.deepEqual(day, {
    watch: 1,
    progress: 0.5,
    watches: 6,
    boundaries: ["watch"],
  });
  const twoDays = advanceClock(clock(5, 0.25), WATCH_SECONDS * 7);
  assert.deepEqual(twoDays.boundaries, [
    "dawn",
    "watch",
    "watch",
    "watch",
    "watch",
    "watch",
    "dawn",
  ]);
  assert.equal(twoDays.watch, 0);
  assert.ok(Math.abs(twoDays.progress - 0.25) < 1e-9);
  assert.deepEqual(advanceClock(clock(0, 0), -5), {
    watch: 0,
    progress: 0,
    watches: 6,
    boundaries: [],
  });
});

test("older saves place their time of day on the clock", () => {
  const near = (clock, watch, progress) => {
    assert.equal(clock.watch, watch);
    assert.ok(Math.abs(clock.progress - progress) < 1e-9, `${clock.progress}`);
    assert.equal(clock.watches, 6);
  };
  near(clockFromTimeOfDay(0.5), 1, 0.5);
  near(clockFromTimeOfDay(0), 4, 0.5);
  near(clockFromTimeOfDay(0.25), 0, 0);
  near(clockFromTimeOfDay(undefined), 1, 0.5);
  assert.deepEqual(normalizeClock({ watch: 4, progress: 0.2, watches: 6 }), {
    watch: 4,
    progress: 0.2,
    watches: 6,
  });
  // A two-watch clock saved before the longer day is placed by its time of
  // day: watch 1 of the old day was the night, not mid-morning.
  near(normalizeClock({ watch: 1, progress: 0.5, timeOfDay: 0 }), 4, 0.5);
  near(normalizeClock({ watch: 0, progress: 0.5, timeOfDay: 0.5 }), 1, 0.5);
  for (const bad of [
    { watch: 6, progress: 0 },
    { watch: -1, progress: 0 },
    { watch: 0, progress: 1 },
    { watch: 0, progress: -0.1 },
    { watch: "x", progress: 0 },
    { watch: 0, progress: Number.NaN },
  ])
    near(normalizeClock({ ...bad, watches: 6, timeOfDay: 0.75 }), 3, 0);
  near(normalizeClock(null), 1, 0.5);
});

test("day counts use the singular only for exactly one day", () => {
  assert.equal(dayCount(1), "1 day");
  assert.equal(dayCount(0), "0 days");
  assert.equal(dayCount(3), "3 days");
});

test("passages shorter than a day are told in watches, longer ones in days", () => {
  assert.equal(passageLength(1), "1 watch");
  assert.equal(passageLength(2.2), "3 watches");
  assert.equal(passageLength(5), "5 watches");
  assert.equal(passageLength(6), "1 day");
  assert.equal(passageLength(8), "1 day");
  assert.equal(passageLength(9), "2 days");
  assert.equal(passageLength("x"), "1 watch");
});

test("arrival is reckoned from the hour she sails", () => {
  const morning = { watch: 0, progress: 0 };
  const evening = { watch: 4, progress: 0.5 };
  assert.equal(arrivalDayAfter(1, morning, 2), 1, "a morning hop lands today");
  assert.equal(
    arrivalDayAfter(1, evening, 2),
    2,
    "an evening hop sails past dawn",
  );
  assert.equal(arrivalDayAfter(3, morning, WATCHES_PER_DAY), 4);
  assert.equal(arrivalDayAfter(3, morning, 13), 5);
  // A missing or broken clock counts from dawn; a bad day from Day 1.
  assert.equal(arrivalDayAfter(2, null, 1), 2);
  assert.equal(arrivalDayAfter(undefined, { watch: 99, progress: 9 }, 0), 2);
});
