import test from "node:test";
import assert from "node:assert/strict";
import {
  FOLLOW_MAX_LAG,
  SHAKE_MAX_OFFSET,
  SHAKE_MAX_ROTATION,
  addShakeTrauma,
  cameraShakeOffset,
  createCameraFollow,
  createCameraShake,
  stormCrestTrauma,
  updateCameraFollow,
  updateCameraShake,
} from "../src/core/camera-feel.js";

test("follow eases in from rest and eases out without overshoot", () => {
  // A camera left off-centre (no recorded lag) eases home from where it is.
  let camera = { x: 0, y: 0, vx: 0, vy: 0 };
  const target = { x: 100, y: -40 };
  const steps = [];
  for (let frame = 0; frame < 240; frame++) {
    const next = updateCameraFollow(camera, target, 1 / 60);
    steps.push(Math.hypot(next.x - camera.x, next.y - camera.y));
    assert.ok(next.x <= target.x + 1e-9 && next.y >= target.y - 1e-9);
    camera = next;
  }
  assert.ok(steps[1] > steps[0], "accelerates out of rest");
  assert.ok(steps[120] < steps[10], "decelerates into the target");
  assert.ok(Math.abs(camera.x - 100) < 0.01 && Math.abs(camera.y + 40) < 0.01);
});

test("a moving target is trailed by a slight, capped lag", () => {
  let camera = createCameraFollow();
  for (let frame = 1; frame <= 600; frame++)
    camera = updateCameraFollow(camera, { x: frame * 0.5, y: 0 }, 1 / 60);
  const lag = 300 - camera.x;
  assert.ok(lag > 5 && lag <= FOLLOW_MAX_LAG + 1e-9, `lag ${lag}`);
  let fast = createCameraFollow();
  for (let frame = 1; frame <= 120; frame++)
    fast = updateCameraFollow(fast, { x: frame * 6, y: 0 }, 1 / 60);
  assert.ok(Math.abs(720 - fast.x - FOLLOW_MAX_LAG) < 1e-9);
});

test("follow is stable across frame rates", () => {
  const run = (rate) => {
    let camera = createCameraFollow();
    for (let index = 1; index <= rate; index++)
      camera = updateCameraFollow(camera, { x: 40, y: 20 }, 1 / rate);
    return camera;
  };
  const coarse = run(30);
  const fine = run(144);
  assert.ok(Math.abs(coarse.x - fine.x) < 1e-6);
  assert.ok(Math.abs(coarse.y - fine.y) < 1e-6);
});

test("teleports snap, zero and invalid steps hold, reduced motion lerps", () => {
  const camera = { x: 0, y: 0, vx: 3, vy: 1, lag: 0 };
  assert.deepEqual(updateCameraFollow(camera, { x: 5000, y: 0 }, 1 / 60), {
    x: 5000,
    y: 0,
    vx: 0,
    vy: 0,
    lag: 0,
  });
  const held = updateCameraFollow(camera, { x: 10, y: 0 }, 0);
  assert.deepEqual(held, camera);
  assert.notEqual(held, camera);
  assert.deepEqual(
    updateCameraFollow(camera, { x: 10, y: 0 }, Number.NaN),
    camera,
  );
  const reduced = updateCameraFollow(camera, { x: 10, y: 20 }, 0.1, {
    reducedMotion: true,
  });
  assert.ok(Math.abs(reduced.x - 4.5) < 1e-9 && Math.abs(reduced.y - 9) < 1e-9);
  assert.equal(reduced.vx, 0);
  assert.ok(Math.abs(reduced.lag - Math.hypot(5.5, 11)) < 1e-9);
  const huge = updateCameraFollow(camera, { x: 10, y: 0 }, 9, {
    reducedMotion: true,
  });
  assert.equal(huge.x, 10);
});

test("trauma accumulates, saturates, and decays", () => {
  let shake = createCameraShake();
  shake = addShakeTrauma(shake, 0.6);
  shake = addShakeTrauma(shake, 0.6);
  assert.equal(shake.trauma, 1);
  assert.equal(addShakeTrauma(shake, -1).trauma, 1);
  assert.equal(addShakeTrauma(createCameraShake(), Number.NaN).trauma, 0);
  shake = updateCameraShake(shake, 0.2);
  assert.ok(Math.abs(shake.trauma - 0.7) < 1e-9);
  assert.equal(updateCameraShake(shake, 10).trauma, 0);
  assert.equal(updateCameraShake(shake, Number.NaN).trauma, shake.trauma);
});

test("shake is subtle, bounded, and fully off when disabled", () => {
  const strong = { trauma: 1 };
  let moved = 0;
  for (let index = 0; index < 400; index++) {
    const offset = cameraShakeOffset(strong, index * 0.013);
    assert.ok(Math.abs(offset.x) <= SHAKE_MAX_OFFSET);
    assert.ok(Math.abs(offset.y) <= SHAKE_MAX_OFFSET);
    assert.ok(Math.abs(offset.rotation) <= SHAKE_MAX_ROTATION);
    moved = Math.max(moved, Math.abs(offset.x));
  }
  assert.ok(moved > SHAKE_MAX_OFFSET * 0.5);
  const light = cameraShakeOffset({ trauma: 0.2 }, 1.234);
  assert.ok(Math.abs(light.x) <= SHAKE_MAX_OFFSET * 0.04 + 1e-12);
  const still = { x: 0, y: 0, rotation: 0 };
  assert.deepEqual(cameraShakeOffset(strong, 1, { enabled: false }), still);
  assert.deepEqual(
    cameraShakeOffset(strong, 1, { reducedMotion: true }),
    still,
  );
  assert.deepEqual(cameraShakeOffset({ trauma: 0 }, 1), still);
  assert.ok(Number.isFinite(cameraShakeOffset(strong, Number.NaN).x));
});

test("only heavy seas jolt the view, at some swell crests", () => {
  const period = (Math.PI * 2) / 1.65;
  let jolts = 0;
  let crests = 0;
  for (let crest = 1; crest <= 200; crest++) {
    const before = crest * period - 0.01;
    const after = crest * period + 0.01;
    crests++;
    const trauma = stormCrestTrauma(before, after, { roughness: 1, swell: 1 });
    if (trauma > 0) {
      jolts++;
      assert.ok(Math.abs(trauma - 0.32) < 1e-9);
    }
  }
  assert.ok(jolts > crests * 0.3 && jolts < crests * 0.8, `${jolts}/${crests}`);
  assert.equal(stormCrestTrauma(1, 2, { roughness: 0.5 }), 0);
  assert.equal(stormCrestTrauma(0.1, 0.2, { roughness: 1 }), 0, "no crest");
  assert.equal(stormCrestTrauma(2, 1, { roughness: 1 }), 0, "rewound");
  assert.equal(stormCrestTrauma(0, 50, { roughness: 1 }), 0, "stalled");
  assert.equal(stormCrestTrauma(Number.NaN, 1, { roughness: 1 }), 0);
  assert.equal(stormCrestTrauma(0, 1), 0);
});
