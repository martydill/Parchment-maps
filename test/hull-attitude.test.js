import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SURGE_PITCH,
  MAX_TURN_HEEL,
  MAX_WIND_HEEL,
  applyHullAttitude,
  attitudeTargets,
  swellResponse,
  updateHullAttitude,
} from "../src/core/hull-attitude.js";

const close = (actual, expected, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} ≈ ${expected}`);

test("turns lean the hull into the turn, bounded at speed", () => {
  const starboard = attitudeTargets({ turnRate: 2, speed: 150 });
  const port = attitudeTargets({ turnRate: -2, speed: 150 });
  assert.ok(starboard.heel > 0, "starboard turn dips the starboard rail");
  close(port.heel, -starboard.heel);
  close(attitudeTargets({ turnRate: 99, speed: 999 }).heel, MAX_TURN_HEEL);
  assert.equal(attitudeTargets({ turnRate: 2, speed: 0 }).heel, 0);
  assert.equal(
    attitudeTargets({ turnRate: 2, speed: 150, anchored: true }).heel,
    0,
  );
  assert.deepEqual(attitudeTargets(), { heel: 0, pitch: -0 });
});

test("a beam wind lists the hull to leeward, even at anchor", () => {
  const leeward = attitudeTargets({
    windAngle: Math.PI / 2,
    windStrength: 0.22,
    speed: 150,
  });
  close(leeward.heel, MAX_WIND_HEEL);
  const anchored = attitudeTargets({
    windAngle: -Math.PI / 2,
    windStrength: 0.22,
    anchored: true,
  });
  assert.ok(anchored.heel < 0 && anchored.heel > -MAX_WIND_HEEL);
  close(attitudeTargets({ windStrength: 0.22, speed: 150 }).heel, 0);
});

test("gathering way lifts the bow and shedding it digs in", () => {
  close(attitudeTargets({ acceleration: 500 }).pitch, -MAX_SURGE_PITCH);
  close(attitudeTargets({ acceleration: -500 }).pitch, MAX_SURGE_PITCH);
  assert.equal(
    attitudeTargets({ acceleration: 500, anchored: true }).pitch,
    -0,
  );
});

test("the swell pitches a hull head-on and rolls it abeam", () => {
  const head = swellResponse(Math.PI, 0);
  const beam = swellResponse(0, Math.PI / 2);
  close(head.pitch, 1.4);
  close(head.roll, 0.6);
  close(beam.pitch, 0.6);
  close(beam.roll, 1.4);
  assert.deepEqual(swellResponse(), { pitch: 1.4, roll: 0.6 });
});

test("attitude starts at the steady pose and settles toward a held turn", () => {
  const options = { speed: 150, windStrength: 0, angle: 0 };
  const start = updateHullAttitude(null, options);
  assert.equal(start.heel, 0);
  assert.equal(start.heelVelocity, 0);
  let state = start;
  let maximum = 0;
  for (let frame = 1; frame <= 240; frame++) {
    state = updateHullAttitude(state, {
      ...options,
      time: frame / 60,
      angle: frame / 60,
    });
    assert.ok(state.heel >= 0);
    maximum = Math.max(maximum, state.heel);
  }
  const target = attitudeTargets({ turnRate: 1, speed: 150 }).heel;
  assert.ok(Math.abs(state.heel - target) < 1e-4);
  assert.ok(maximum <= target + 1e-9, "critically damped: no overshoot");
  // Straighten up and the heel releases.
  for (let frame = 241; frame <= 600; frame++)
    state = updateHullAttitude(state, {
      ...options,
      time: frame / 60,
      angle: 4,
    });
  assert.ok(Math.abs(state.heel) < 1e-4);
});

test("attitude ignores frame slicing and wrapped headings", () => {
  const run = (rate) => {
    let state = updateHullAttitude(null, { speed: 100 });
    for (let index = 1; index <= rate; index++)
      state = updateHullAttitude(state, {
        speed: 100 + (index / rate) * 40,
        time: index / rate,
        angle: Math.PI - 0.2 + (index / rate) * 0.4,
      });
    return state;
  };
  const coarse = run(30);
  const fine = run(144);
  assert.ok(Math.abs(coarse.heel - fine.heel) < 0.004);
  assert.ok(Math.abs(coarse.pitch - fine.pitch) < 0.004);
  assert.ok(coarse.heel > 0, "crossing ±π still reads as a starboard turn");
});

test("paused, rewound, stalled, and reduced-motion clocks reset cleanly", () => {
  const moving = updateHullAttitude(updateHullAttitude(null, { speed: 150 }), {
    speed: 150,
    time: 0.1,
    angle: 0.3,
  });
  const paused = updateHullAttitude(moving, { speed: 150, time: 0.1 });
  assert.equal(paused.heelVelocity, 0);
  const rewound = updateHullAttitude(moving, { speed: 150, time: -1 });
  assert.equal(rewound.pitch, 0);
  const stalled = updateHullAttitude(moving, { speed: 150, time: 5 });
  assert.equal(stalled.heelVelocity, 0);
  const reduced = updateHullAttitude(moving, {
    speed: 150,
    time: 0.2,
    angle: 2,
    windAngle: 2 + Math.PI / 2,
    windStrength: 0.22,
    reducedMotion: true,
  });
  assert.equal(reduced.heel, 0);
  assert.equal(reduced.pitch, 0);
  assert.equal(reduced.swellPitch, 1);
  assert.equal(reduced.swellRoll, 1);
  assert.equal(updateHullAttitude().time, 0);
});

test("applying an attitude redistributes swell motion without mutation", () => {
  const motion = Object.freeze({ roll: 0.05, pitch: 0.02, heave: 1 });
  assert.equal(applyHullAttitude(motion, null), motion);
  const result = applyHullAttitude(motion, {
    heel: 0.1,
    pitch: -0.03,
    swellRoll: 1.4,
    swellPitch: 0.6,
  });
  close(result.roll, 0.05 * 1.4 + 0.1);
  close(result.pitch, 0.02 * 0.6 - 0.03);
  assert.equal(result.heave, 1);
});
