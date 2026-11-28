import test from "node:test";
import assert from "node:assert/strict";
import {
  INK_WAKE_LIFETIME,
  createInkWakeSystem,
  inkTremor,
  inkWakeStrokes,
  sampleInkWake,
} from "../src/core/ink-wake.js";

const WIDTH = 1000;

function sail(system, { id = "a", from = 0, frames = 40, step = 400 } = {}) {
  for (let frame = 0; frame < frames; frame++)
    system.update(
      [{ id, x: from + frame * 20, y: 100, angle: 0, speed: 55 }],
      frame * step,
    );
}

test("ink trails sample sparsely, newest first, and only while underway", () => {
  const system = createInkWakeSystem(WIDTH);
  sail(system, { frames: 10 });
  const trail = system.trails.get("a");
  assert.equal(trail.points.length, 10);
  assert.ok(trail.points[0].time > trail.points[1].time);
  assert.equal(trail.points.at(-1).breakBefore, true);
  assert.equal(trail.points[0].breakBefore, false);
  // Too soon and too close: no new sample.
  system.update([{ id: "a", x: 181, y: 100, speed: 55 }], 3700);
  assert.equal(trail.points.length, 10);
  // Anchored vessels lay no ink, and the next sample starts a new stroke.
  system.update([{ id: "a", x: 400, y: 100, anchored: true }], 5000);
  assert.equal(trail.points.length, 10);
  system.update([{ id: "a", x: 410, y: 100, speed: 55 }], 5100);
  assert.equal(trail.points[0].breakBefore, true);
  // Non-finite positions are ignored entirely.
  system.update([{ id: "b", x: Number.NaN, y: 0 }], 5200);
  assert.equal(system.trails.has("b"), false);
});

test("ink trails break across long jumps and the wrapped seam is continuous", () => {
  const system = createInkWakeSystem(WIDTH);
  system.update([{ id: "a", x: 990, y: 50, speed: 30 }], 0);
  system.update([{ id: "a", x: 1010, y: 50, speed: 30 }], 400);
  assert.equal(system.trails.get("a").points[0].breakBefore, false);
  system.update([{ id: "a", x: 1400, y: 50, speed: 30 }], 800);
  assert.equal(system.trails.get("a").points[0].breakBefore, true);
  system.update([{ id: "a", x: 1420, y: 50, speed: 30 }], 4000);
  assert.equal(system.trails.get("a").points[0].breakBefore, true);
});

test("ink fades out after its lifetime and vanished vessels are forgotten", () => {
  const system = createInkWakeSystem(WIDTH, { lifetime: 2000, maxPoints: 4 });
  sail(system, { frames: 8 });
  assert.equal(system.trails.get("a").points.length, 4);
  system.update([], 9000);
  assert.equal(system.trails.has("a"), false);
  sail(system, { frames: 2 });
  system.clear();
  assert.equal(system.trails.size, 0);
  assert.equal(createInkWakeSystem(WIDTH).lifetime, INK_WAKE_LIFETIME);
});

test("ink arms widen with age, pale, and freeze for reduced motion", () => {
  const point = { time: 0, strength: 1 };
  const fresh = sampleInkWake(point, 0);
  const settled = sampleInkWake(point, 8000);
  const old = sampleInkWake(point, 30000);
  assert.equal(fresh.alpha, 0);
  assert.ok(settled.spread > fresh.spread && old.spread > settled.spread);
  assert.ok(settled.alpha > old.alpha);
  assert.equal(sampleInkWake(point, INK_WAKE_LIFETIME * 2).alpha, 0);
  const still = sampleInkWake(point, 30000, { reducedMotion: true });
  assert.equal(
    still.spread,
    sampleInkWake(point, 0, { reducedMotion: true }).spread,
  );
  assert.ok(sampleInkWake({ time: 0 }, 1000).spread > 0);
  assert.ok(
    sampleInkWake({ time: 0, strength: 0.2 }, 20000).spread <
      sampleInkWake({ time: 0, strength: 1 }, 20000).spread,
  );
});

test("hand tremor is seeded, bounded, and differs between arms", () => {
  for (let seed = 0; seed < 50; seed++) {
    const value = inkTremor(seed * 0.37, 1);
    assert.ok(value >= -1 && value <= 1);
    assert.equal(value, inkTremor(seed * 0.37, 1));
  }
  assert.notEqual(inkTremor(3.1, 1), inkTremor(3.1, 2));
});

test("strokes pair two arms per link, skip breaks, and unwrap near the camera", () => {
  assert.deepEqual(inkWakeStrokes(null, 0, WIDTH, 0), []);
  assert.deepEqual(inkWakeStrokes([{ x: 0, y: 0, time: 0 }], 0, WIDTH, 0), []);
  const points = [
    { x: 5, y: 10, angle: 0, time: 9000, strength: 1, breakBefore: false },
    { x: 990, y: 10, angle: 0, time: 8600, strength: 1, breakBefore: false },
    { x: 970, y: 10, angle: 0, time: 8200, strength: 1, breakBefore: true },
    { x: 700, y: 10, angle: 0, time: 7800, strength: 1, breakBefore: true },
  ];
  const strokes = inkWakeStrokes(points, 10000, WIDTH, 2000);
  const arms = strokes.filter((stroke) => stroke.kind === "arm");
  assert.equal(
    arms.length,
    4,
    "the broken link to the oldest point is skipped",
  );
  for (const stroke of strokes) {
    assert.ok(stroke.from.x > 1900 && stroke.from.x < 2100);
    assert.ok(stroke.to.x > 1900 && stroke.to.x < 2100);
    assert.ok(stroke.alpha > 0);
  }
  // Heading east, the arms straddle the keel north and south.
  assert.ok(arms[0].from.y > 10 && arms[1].from.y < 10);
  assert.ok(strokes.some((stroke) => stroke.kind === "track"));
  // Fully faded ink yields nothing to draw.
  assert.deepEqual(
    inkWakeStrokes(points, 9000 + INK_WAKE_LIFETIME, WIDTH, 0),
    [],
  );
  // Ink that has not yet soaked in (fresh at the stern) is not drawn either.
  assert.deepEqual(inkWakeStrokes(points.slice(0, 2), 9000, WIDTH, 0), []);
  // Points without a heading or timestamp still produce finite geometry.
  const bare = inkWakeStrokes(
    [
      { x: 0, y: 0, time: 0 },
      { x: 10, y: 0 },
    ],
    5000,
    WIDTH,
    0,
  );
  for (const stroke of bare) assert.ok(Number.isFinite(stroke.from.y));
});
