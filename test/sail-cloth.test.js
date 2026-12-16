import test from "node:test";
import assert from "node:assert/strict";
import {
  FORE_AFT_SWING_LIMIT,
  SQUARE_BRACE_LIMIT,
  sailFacingBrace,
  updateSailResponse,
  sampleSailPoint,
} from "../src/core/sail-cloth.js";

const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≈ ${expected}`);

test("cloth pressure stays bounded and responds to wind in ship space", () => {
  assert.deepEqual(updateSailResponse(), {
    x: 0,
    y: -0.25,
    brace: -SQUARE_BRACE_LIMIT,
    swing: 0,
    vx: 0,
    vy: 0,
    vbrace: 0,
    vswing: 0,
    braceTarget: -SQUARE_BRACE_LIMIT,
    swingTarget: 0,
    time: 0,
  });
  for (const strength of [-1, 0, 0.11, 0.22, 9]) {
    const pose = updateSailResponse(null, {
      windStrength: strength,
      windAngle: Math.PI / 2,
    });
    assert.ok(pose.x >= 0.25 && pose.x <= 2);
    close(pose.y, 0);
    const wrapped = updateSailResponse(null, {
      windStrength: strength,
      windAngle: Math.PI / 2 + Math.PI * 2,
    });
    close(pose.x, wrapped.x);
    close(pose.y, wrapped.y);
  }
});

test("a turn leaves the cloth behind briefly, then settles without overshooting", () => {
  const options = { windStrength: 0.22 };
  const initial = updateSailResponse(null, options);
  const target = updateSailResponse(null, { ...options, angle: Math.PI / 2 });
  let state = updateSailResponse(initial, {
    ...options,
    angle: Math.PI / 2,
    time: 1 / 60,
  });
  assert.ok(state.x > target.x && state.x < initial.x);
  assert.ok(state.y < target.y && state.y > initial.y);
  assert.ok(state.vx < 0 && state.vy > 0);
  for (let index = 2; index <= 240; index++) {
    state = updateSailResponse(state, {
      ...options,
      angle: Math.PI / 2,
      time: index / 60,
    });
    assert.ok(state.x >= target.x && state.y <= target.y);
  }
  assert.ok(Math.abs(state.x - target.x) < 1e-6);
  assert.ok(Math.abs(state.y - target.y) < 1e-6);
  assert.deepEqual(
    initial,
    updateSailResponse(null, options),
    "input state is immutable",
  );
});

test("cloth response is independent of frame rate and repeated wrap-copy draws", () => {
  const initial = updateSailResponse(null, { windStrength: 0.22 });
  const options = {
    windStrength: 0.11,
    angle: -Math.PI + 0.02,
    windAngle: Math.PI - 0.02,
  };
  const sample = (rate) => {
    let state = initial;
    for (let index = 1; index <= rate; index++)
      state = updateSailResponse(state, { ...options, time: index / rate });
    return state;
  };
  for (const rate of [30, 60, 144]) {
    const result = sample(rate);
    for (const field of ["x", "y", "vx", "vy"])
      close(result[field], sample(1)[field]);
    assert.deepEqual(
      updateSailResponse(result, { ...options, time: 1 }),
      result,
    );
  }
});

test("reduced motion, a clock reset, and a long absence reset cloth to equilibrium", () => {
  const initial = updateSailResponse(null, { time: 4 });
  for (const options of [
    { time: 2 },
    { time: 8 },
    { time: 4.1, reducedMotion: true },
  ]) {
    const environment = { ...options, angle: 0.9, windStrength: 0.22 };
    assert.deepEqual(
      updateSailResponse(initial, environment),
      updateSailResponse(null, environment),
    );
  }
});

const a = [-6, 0, 20],
  b = [6, 0, 20],
  center = [0, 1, 12];

test("curved cloth holds attachments steady and moves its belly and loose foot", () => {
  const options = { x: 0.8, y: -1.7, time: 1.2, freeEdge: true };
  assert.deepEqual(sampleSailPoint(a, b, center, 0, 0, options), a);
  sampleSailPoint(a, b, center, 1, 0, options).forEach((value, axis) =>
    close(value, b[axis]),
  );
  const belly = sampleSailPoint(a, b, center, 0, 1, options);
  close(belly[0], center[0] + options.x * 1.35);
  close(belly[1], center[1] + options.y * 1.35);
  close(belly[2], center[2]);
  const head = sampleSailPoint(a, b, center, 0.5, 0, {
    ...options,
    freeEdge: false,
  });
  assert.deepEqual(head, [0, 0, 20]);
  const foot = sampleSailPoint(a, b, center, 0.5, 0, options);
  assert.ok(foot[2] < head[2]);
  assert.notDeepEqual(
    foot,
    sampleSailPoint(a, b, center, 0.5, 0, { ...options, time: 2.1 }),
  );
  assert.notDeepEqual(
    sampleSailPoint(a, b, center, 0.3, 0.4, options),
    sampleSailPoint(a, b, center, 0.3, 0.4, { ...options, seed: 3, panel: 2 }),
  );
});

test("neighboring cloth fans share every moving boundary point", () => {
  const next = [6, 1.4, 5];
  for (const time of [0, 1, 4]) {
    const options = { x: -0.5, y: 2, time, freeEdge: true };
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      const left = sampleSailPoint(a, b, center, 1 - v, v, options);
      const right = sampleSailPoint(b, next, center, 0, v, options);
      left.forEach((value, axis) => close(value, right[axis]));
    }
  }
});

test("loose hems form a readable wind-filled curve while corners stay tied", () => {
  const options = { x: 0, y: 2, freeEdge: true, reducedMotion: true };
  const heights = [0, 0.25, 0.5, 0.75, 1].map(
    (u) => sampleSailPoint(a, b, center, u, 0, options)[2],
  );
  close(heights[0], a[2]);
  close(heights[4], b[2]);
  close(heights[1], heights[3]);
  assert.ok(heights[2] < heights[1]);
  assert.ok(a[2] - heights[2] > 1, "the curved foot reads at sailing scale");
  const slack = sampleSailPoint(a, b, center, 0.5, 0, { ...options, y: 0.25 });
  assert.ok(slack[2] > heights[2], "stronger wind rounds the loose foot");
});

test("reduced motion freezes folds while keeping a rounded sail under pressure", () => {
  const options = { x: 1, y: -1, reducedMotion: true, freeEdge: true };
  for (const [u, v] of [
    [0.3, 0.3],
    [0.5, 0],
    [0, 1],
  ]) {
    assert.deepEqual(
      sampleSailPoint(a, b, center, u, v, { ...options, time: 1 }),
      sampleSailPoint(a, b, center, u, v, { ...options, time: 99 }),
    );
  }
  sampleSailPoint(a, b, center, 0.3, 0.3, { x: 0, y: 0 }).forEach(
    (value, axis) => close(value, [-0.6, 0.3, 17.6][axis]),
  );
});

// Visible fraction of a vertical sail plane, from its normal's map y.
const shown = (heading, normalAngle, brace) =>
  Math.abs(Math.sin(normalAngle + brace + heading));

test("sails turn about the mast to show their face, within the brace limits", () => {
  for (let step = -16; step <= 16; step++) {
    const heading = (step * Math.PI) / 8 + 0.01;
    for (const [normal, limit] of [
      [Math.PI / 2, SQUARE_BRACE_LIMIT],
      [0, FORE_AFT_SWING_LIMIT],
    ]) {
      const brace = sailFacingBrace(heading, normal, limit);
      assert.ok(Math.abs(brace) <= limit + 1e-12);
      // No brace in range shows more canvas than the chosen one.
      for (let probe = -limit; probe <= limit; probe += limit / 20)
        assert.ok(
          shown(heading, normal, brace) >= shown(heading, normal, probe) - 1e-9,
        );
      assert.ok(shown(heading, normal, brace) >= Math.sin(limit) - 1e-9);
    }
  }
  // Square sails across a beam that already faces the viewer stay square.
  close(sailFacingBrace(0, Math.PI / 2, SQUARE_BRACE_LIMIT), 0);
  close(sailFacingBrace(Math.PI, Math.PI / 2, SQUARE_BRACE_LIMIT), 0);
  // Full turns of heading give the same brace.
  close(
    sailFacingBrace(0.4, 0, FORE_AFT_SWING_LIMIT),
    sailFacingBrace(0.4 + Math.PI * 4, 0, FORE_AFT_SWING_LIMIT),
  );
});

test("near the crossover the yards keep their side instead of flipping back", () => {
  const limit = SQUARE_BRACE_LIMIT;
  const before = sailFacingBrace(Math.PI / 2 - 0.02, Math.PI / 2, limit);
  const after = sailFacingBrace(Math.PI / 2 + 0.02, Math.PI / 2, limit);
  assert.equal(before, -limit);
  assert.equal(after, limit);
  // Having braced one way, a small wobble across the turn keeps that side.
  assert.equal(
    sailFacingBrace(Math.PI / 2 + 0.02, Math.PI / 2, limit, before),
    before,
  );
  // Well past the turn the better side wins regardless of the history.
  assert.equal(
    sailFacingBrace(Math.PI / 2 + 0.6, Math.PI / 2, limit, before),
    limit,
  );
  // Unknown history and a same-side history agree with the plain choice.
  close(sailFacingBrace(0.3, Math.PI / 2, limit, NaN), -0.3);
  close(sailFacingBrace(0.3, Math.PI / 2, limit, -limit), -0.3);
});

test("the brace eases round with the cloth spring when the vessel turns", () => {
  const options = { windStrength: 0.22 };
  const start = updateSailResponse(null, { ...options, angle: -Math.PI / 2 });
  close(start.brace, 0);
  let state = start;
  const target = updateSailResponse(null, { ...options, angle: -0.6 });
  state = updateSailResponse(state, { ...options, angle: -0.6, time: 1 / 60 });
  assert.ok(
    Math.abs(state.brace) > 0 && Math.abs(state.brace) < Math.abs(target.brace),
  );
  for (let index = 2; index <= 240; index++)
    state = updateSailResponse(state, {
      ...options,
      angle: -0.6,
      time: index / 60,
    });
  close(
    Math.round(state.brace * 1e6) / 1e6,
    Math.round(target.brace * 1e6) / 1e6,
  );
  assert.equal(state.braceTarget, target.braceTarget);
  // Older states without a brace start the spring at its target.
  const legacy = updateSailResponse(
    { x: 0, y: -2, vx: 0, vy: 0, time: 0 },
    { ...options, angle: -0.6, time: 1 / 60 },
  );
  assert.equal(legacy.brace, target.brace);
  assert.equal(legacy.vbrace, 0);
});
