import test from "node:test";
import assert from "node:assert/strict";
import {
  MARGIN_VESSELS,
  compassNeedleAngle,
  createCompassNeedle,
  needleTarget,
  ornamentBob,
  updateCompassNeedle,
  windGodBreath,
  windGodPlacement,
} from "../src/core/idle-ornaments.js";

const NORTH = -Math.PI / 2;
const close = (actual, expected, epsilon = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} ≈ ${expected}`);

test("margin vessels sit on the sheet and are frozen", () => {
  assert.ok(Object.isFrozen(MARGIN_VESSELS));
  for (const vessel of MARGIN_VESSELS) {
    assert.ok(vessel.u >= 0 && vessel.u <= 1 && vessel.v >= 0 && vessel.v <= 1);
    assert.ok(Object.isFrozen(vessel));
  }
});

test("ornaments bob gently, vary by seed, and hold still for reduced motion", () => {
  let lift = 0;
  let tilt = 0;
  for (let step = 0; step < 600; step++) {
    const bob = ornamentBob(step * 0.05, 2);
    lift = Math.max(lift, Math.abs(bob.lift));
    tilt = Math.max(tilt, Math.abs(bob.tilt));
    assert.ok(bob.ripple >= 0 && bob.ripple < 1);
  }
  assert.ok(lift > 1 && lift <= 3.7);
  assert.ok(tilt > 0.03 && tilt <= 0.055);
  assert.notEqual(ornamentBob(3, 1).lift, ornamentBob(3, 2).lift);
  const still = { lift: 0, tilt: 0, ripple: 0 };
  assert.deepEqual(ornamentBob(3, 1, { reducedMotion: true }), still);
  assert.deepEqual(ornamentBob(Number.NaN), still);
  assert.ok(ornamentBob(-50, -3).ripple >= 0);
});

test("a needle starts off north, swings past it, and settles", () => {
  for (let seed = 0; seed < 8; seed++) {
    const needle = createCompassNeedle(seed);
    assert.ok(Math.abs(needle.angle - NORTH) >= 0.35);
  }
  let needle = createCompassNeedle(3);
  const start = Math.sign(needle.angle - needleTarget(0, 3));
  let crossed = false;
  for (let frame = 1; frame <= 600; frame++) {
    needle = updateCompassNeedle(needle, {
      dt: 1 / 60,
      time: frame / 60,
      seed: 3,
    });
    if (Math.sign(needle.angle - needleTarget(frame / 60, 3)) === -start)
      crossed = true;
  }
  assert.ok(crossed, "underdamped: overshoots north at least once");
  assert.ok(Math.abs(needle.angle - needleTarget(10, 3)) < 0.01);
  assert.ok(Math.abs(needleTarget(1e4, 0) - NORTH) <= 0.035 + 1e-12);
  assert.equal(needleTarget(Number.NaN), NORTH);
});

test("needle swings are frame-rate independent and kicks disturb it", () => {
  const run = (rate) => {
    let needle = createCompassNeedle(1);
    for (let index = 1; index <= rate; index++)
      needle = updateCompassNeedle(needle, {
        dt: 1 / rate,
        time: index / rate,
      });
    return needle.angle;
  };
  assert.ok(Math.abs(run(30) - run(144)) < 0.01);
  const settled = { angle: needleTarget(0), velocity: 0 };
  const kicked = updateCompassNeedle(settled, { dt: 1 / 60, kick: 2 });
  assert.ok(kicked.angle > settled.angle);
  const held = updateCompassNeedle(settled, {
    dt: Number.NaN,
    kick: Number.NaN,
  });
  assert.deepEqual(held, settled);
  const reduced = updateCompassNeedle(createCompassNeedle(1), {
    dt: 1 / 60,
    time: 4,
    reducedMotion: true,
  });
  assert.deepEqual(reduced, { angle: needleTarget(4), velocity: 0 });
  // A needle far past ±π still returns the short way round.
  const wrapped = updateCompassNeedle(
    { angle: NORTH + Math.PI * 4 + 0.2, velocity: 0 },
    { dt: 1 / 60 },
  );
  assert.ok(Math.abs(wrapped.angle - NORTH) < 0.3);
  assert.deepEqual(updateCompassNeedle(settled), settled);
});

test("the drawn needle trembles by under a degree, livelier while swinging", () => {
  const settled = { angle: NORTH, velocity: 0 };
  const swinging = { angle: NORTH, velocity: 3 };
  let calm = 0;
  let busy = 0;
  for (let step = 0; step < 400; step++) {
    calm = Math.max(
      calm,
      Math.abs(compassNeedleAngle(settled, step * 0.011) - NORTH),
    );
    busy = Math.max(
      busy,
      Math.abs(compassNeedleAngle(swinging, step * 0.011) - NORTH),
    );
  }
  assert.ok(calm > 0 && calm < Math.PI / 180);
  assert.ok(busy > calm);
  assert.equal(compassNeedleAngle(settled, 1, { reducedMotion: true }), NORTH);
  assert.equal(compassNeedleAngle(settled, Number.NaN), NORTH);
});

test("the wind god sits on the upwind margin facing downwind", () => {
  const view = { width: 1000, height: 600 };
  const east = windGodPlacement(0, view);
  close(east.x, 0);
  close(east.y, 300);
  close(east.facing, 0);
  const south = windGodPlacement(Math.PI / 2, view);
  close(south.x, 500);
  close(south.y, 0);
  const inset = windGodPlacement(Math.PI, {
    ...view,
    inset: { left: 50, right: 100, top: 200, bottom: 80 },
  });
  close(inset.x, 900);
  close(inset.y, 200 + (600 - 280) / 2);
  const corner = windGodPlacement(Math.PI / 4, view);
  assert.ok(corner.y >= -1e-9 && corner.x >= -1e-9);
  assert.ok(Math.abs(corner.y) < 1e-9 || Math.abs(corner.x) < 1e-9);
  const tilted = windGodPlacement(Math.PI / 4, { ...view, tilt: 0.5 });
  assert.ok(Math.abs(tilted.facing) < Math.PI / 4);
  close(windGodPlacement(Number.NaN, view).facing, 0);
  const tiny = windGodPlacement(0, {
    width: 10,
    height: 10,
    inset: { left: 20 },
  });
  assert.ok(Number.isFinite(tiny.x));
});

test("the wind god inhales, then blows puffs that scale with the wind", () => {
  const calm = windGodBreath(1, 0);
  const gale = windGodBreath(1, 0.22);
  assert.equal(calm.puffs.length, 5);
  assert.equal(gale.strength, 1);
  for (let index = 0; index < 5; index++) {
    assert.ok(gale.puffs[index].alpha >= calm.puffs[index].alpha);
    assert.ok(gale.puffs[index].distance >= calm.puffs[index].distance);
    assert.ok(gale.puffs[index].travel >= 0 && gale.puffs[index].travel < 1);
  }
  close(windGodBreath(0, 0.1).inflate, 0);
  close(windGodBreath(3.4 * 0.4, 0.1).inflate, 1);
  assert.ok(windGodBreath(3.4 * 0.7, 0.1).inflate < 1);
  assert.ok(windGodBreath(-2, 0.1).puffs.every((puff) => puff.travel >= 0));
  const still = windGodBreath(7, 0.22, { reducedMotion: true, puffs: 3 });
  assert.equal(still.puffs.length, 3);
  assert.deepEqual(
    still,
    windGodBreath(99, 0.22, { reducedMotion: true, puffs: 3 }),
  );
  assert.equal(windGodBreath(Number.NaN, Number.NaN).strength, 0);
});
