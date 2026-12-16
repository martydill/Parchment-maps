import assert from "node:assert/strict";
import test from "node:test";
import {
  createRenderCadence,
  createRenderQuality,
  RENDER_LANES,
  renderPixelRatio,
} from "../src/core/render-quality.js";

function feed(controller, frameMs, count) {
  let changes = 0;
  for (let frame = 0; frame < count; frame++)
    changes += Number(controller.sample(frameMs));
  return changes;
}

test("render resolution respects device density, the pixel budget, and quality below CSS resolution", () => {
  assert.equal(renderPixelRatio(390, 844, 2), 2);
  assert.equal(renderPixelRatio(390, 844, 3), 2);
  assert.equal(renderPixelRatio(1920, 1080, 1), 1);
  assert.equal(renderPixelRatio(390, 844), 1);
  const retina = renderPixelRatio(2560, 1440, 2);
  assert.ok(retina > 1 && retina < 2);
  assert.ok(Math.abs(2560 * 1440 * retina ** 2 - 5_000_000) < 1e-7);
  assert.equal(
    renderPixelRatio(3840, 2160, 2),
    Math.sqrt(5_000_000 / (3840 * 2160)),
  );
  assert.equal(renderPixelRatio(390, 844, 2, 0.5), 1);
  assert.equal(renderPixelRatio(390, 844, 2, 0.75), 1.5);
  assert.equal(renderPixelRatio(390, 844, 0.5), 1);
  assert.equal(renderPixelRatio(390, 844, 2, 0), 1);
  assert.equal(renderPixelRatio(1920, 1080, 1, 0.75), 0.75);
  assert.equal(renderPixelRatio(1920, 1080, 1, 0.5), 0.5);
  assert.equal(renderPixelRatio(1920, 1080, 1, 0), 0.5);
  assert.equal(renderPixelRatio(390, 844, 2, 2), 2);
  assert.equal(renderPixelRatio(390, 844, NaN), 1);
  assert.equal(renderPixelRatio(390, 844, 2, NaN), 2);
  for (const [width, height] of [
    [0, 600],
    [-1, 600],
    [800, 0],
    [800, -1],
    [NaN, 600],
    [800, Infinity],
  ])
    assert.equal(renderPixelRatio(width, height, 2), 1);
});

test("sustained slow frames lower quality while one isolated stall does not", () => {
  const controller = createRenderQuality();
  assert.equal(controller.quality, 1);
  feed(controller, 16, 40);
  controller.sample(180);
  feed(controller, 16, 12);
  assert.equal(controller.quality, 1);
  controller.reset();
  assert.equal(feed(controller, 40, 24), 0);
  assert.equal(controller.sample(40), true);
  assert.equal(controller.quality, 0.85);
  assert.ok(feed(controller, 100, 50) > 0);
  assert.equal(controller.quality, 0.5);
  assert.equal(feed(controller, 100, 10), 0);
  assert.equal(controller.quality, 0.5);
});

test("quality recovers slowly after stable frame times and stays capped", () => {
  const controller = createRenderQuality();
  feed(controller, 40, 25);
  assert.equal(feed(controller, 16, 629), 0);
  assert.equal(controller.quality, 0.85);
  assert.equal(controller.sample(16), true);
  assert.equal(controller.quality, 1);
  assert.equal(feed(controller, 16, 630), 0);
});

test("moderate frame times and suspension interrupt recovery without changing quality", () => {
  const controller = createRenderQuality();
  feed(controller, 40, 25);
  feed(controller, 16, 315);
  feed(controller, 18, 56);
  feed(controller, 16, 315);
  assert.equal(controller.quality, 0.85);
  for (const interval of [1001, 10000, 0, -1, NaN, Infinity, undefined]) {
    assert.equal(controller.sample(interval), false);
    assert.equal(controller.quality, 0.85);
  }
  assert.equal(feed(controller, 16, 629), 0);
  assert.equal(controller.sample(16), true);
});

test("sustained software-rendering frames below four FPS still lower resolution", () => {
  const controller = createRenderQuality();
  assert.equal(feed(controller, 300, 3), 0);
  assert.equal(controller.sample(300), true);
  assert.equal(controller.quality, 0.85);
  feed(controller, 1000, 8);
  assert.equal(controller.quality, 0.5);
});

test("a reset clears unfinished samples without losing the selected quality", () => {
  const controller = createRenderQuality();
  feed(controller, 40, 25);
  feed(controller, 40, 20);
  controller.reset();
  assert.equal(feed(controller, 40, 5), 0);
  assert.equal(controller.quality, 0.85);
  controller.reset();
  assert.equal(feed(controller, 18.5, 55), 0);
});

test("frame pacing below the 60 Hz budget triggers adjustment even around 50 FPS", () => {
  const controller = createRenderQuality();
  assert.equal(feed(controller, 20, 49), 0);
  assert.equal(controller.sample(20), true);
  assert.equal(controller.quality, 0.85);
});

test("drifting inputs wait for the interval while the clock runs", () => {
  const cadence = createRenderCadence();
  const frame = { x: 0, y: 0, width: 800, height: 600, key: "view", drift: 1 };
  assert.equal(cadence.shouldRender(1000, frame), true);
  assert.equal(cadence.shouldRender(1016, { ...frame, drift: 2 }), false);
  assert.equal(cadence.shouldRender(1033, { ...frame, drift: 3 }), false);
  assert.equal(cadence.shouldRender(1034, { ...frame, drift: 3 }), true);
  // A key change still redraws immediately, whatever the drift.
  assert.equal(
    cadence.shouldRender(1040, { ...frame, drift: 3, key: "zoom" }),
    true,
  );
});

test("drifting inputs redraw at once on a frozen clock", () => {
  const cadence = createRenderCadence();
  const frame = { x: 0, y: 0, width: 800, height: 600, key: "view", drift: 1 };
  assert.equal(cadence.shouldRender(0, frame), true);
  assert.equal(cadence.shouldRender(0, frame), false);
  assert.equal(cadence.shouldRender(0, { ...frame, drift: 2 }), true);
  assert.equal(cadence.shouldRender(0, { ...frame, drift: 2 }), false);
  // Frames that omit drift keep the earlier behavior.
  const plain = createRenderCadence();
  const bare = { x: 0, y: 0, width: 800, height: 600, key: "view" };
  assert.equal(plain.shouldRender(0, bare), true);
  assert.equal(plain.shouldRender(0, bare), false);
});

test("soft-layer cadence reuses nearby frames and refreshes on time or state changes", () => {
  const cadence = createRenderCadence();
  const frame = { x: 10, y: 20, width: 800, height: 600, key: "view" };
  assert.equal(cadence.shouldRender(1000, frame), true);
  assert.equal(cadence.shouldRender(1016, { ...frame, x: 12, y: 18 }), false);
  assert.equal(cadence.shouldRender(1033, frame), false);
  assert.equal(cadence.shouldRender(1034, frame), true);
  assert.equal(cadence.shouldRender(0, frame), true);
  assert.equal(cadence.shouldRender(0, frame), false);
  for (const change of [
    { x: 13 },
    { y: 23 },
    { width: 900 },
    { height: 900 },
    { key: "zoom" },
  ]) {
    cadence.reset();
    assert.equal(cadence.shouldRender(0, frame), true);
    assert.equal(cadence.shouldRender(1, { ...frame, ...change }), true);
  }
  cadence.reset();
  assert.equal(cadence.shouldRender(1, frame), true);
  const custom = createRenderCadence(100, 0);
  assert.equal(custom.shouldRender(0, frame), true);
  assert.equal(custom.shouldRender(99, frame), false);
  assert.equal(custom.shouldRender(100, frame), true);
  assert.equal(custom.shouldRender(101, { ...frame, x: 10.1 }), true);
});

test("phased cadences share 60 Hz frames instead of refreshing together", () => {
  const frame = { x: 0, y: 0, width: 800, height: 600, key: "view" };
  for (const fps of [50, 60, 64]) {
    const even = createRenderCadence(1000 / 30, 2, 0);
    const odd = createRenderCadence(1000 / 30, 2, 1);
    const plain = createRenderCadence();
    const renders = { even: [], odd: [], plain: [] };
    for (let tick = 0; tick <= fps * 10; tick++) {
      // Render timestamps jitter around the display interval.
      const time = 5000 + (tick * 1000) / fps + Math.sin(tick * 1.7) * 1.5;
      const view = { ...frame, tick };
      if (even.shouldRender(time, view)) renders.even.push(tick);
      if (odd.shouldRender(time, view)) renders.odd.push(tick);
      if (plain.shouldRender(time, frame)) renders.plain.push(tick);
    }
    const together = renders.even.filter(
      (tick) => tick > 2 && renders.odd.includes(tick),
    );
    assert.equal(together.length, 0, `${fps} FPS layers never share a frame`);
    for (const [name, list] of Object.entries(renders)) {
      if (name === "plain") continue;
      // Every second frame, exactly as often as the unphased layer at 60 Hz.
      assert.ok(list.length >= (fps * 10) / 2 - 1, `${fps} ${name}`);
      assert.ok(list.length <= (fps * 10) / 2 + 2, `${fps} ${name}`);
      for (let i = 2; i < list.length; i++)
        assert.equal(list[i] - list[i - 1], 2);
    }
  }
});

test("phased cadences match unphased ones below 48 FPS", () => {
  const frame = { x: 0, y: 0, width: 800, height: 600, key: "view" };
  for (const fps of [20, 30, 45]) {
    for (const phase of [0, 1]) {
      const phased = createRenderCadence(1000 / 30, 2, phase);
      const plain = createRenderCadence();
      for (let tick = 0; tick < 200; tick++) {
        const time = 1234 + (tick * 1000) / fps;
        assert.equal(
          phased.shouldRender(time, { ...frame, tick }),
          plain.shouldRender(time, frame),
          `${fps} FPS frame ${tick}`,
        );
      }
    }
  }
  // Frames without a tick are never phased.
  const phased = createRenderCadence(1000 / 30, 2, 1);
  const plain = createRenderCadence();
  for (let index = 0; index < 120; index++) {
    const time = (index * 1000) / 60;
    assert.equal(
      phased.shouldRender(time, frame),
      plain.shouldRender(time, frame),
    );
  }
});

test("at high refresh rates the 30 Hz lanes spread over more frames", () => {
  const frame = { x: 0, y: 0, width: 800, height: 600, key: "view" };
  const lanes = Object.entries(RENDER_LANES);
  assert.equal(new Set(Object.values(RENDER_LANES)).size, lanes.length);
  for (const [hz, slots] of [
    [72, 2],
    [90, 3],
    [120, 4],
    [144, 5],
    [180, 6],
    [240, 8],
  ]) {
    const layers = lanes.map(([name, phase]) => ({
      name,
      phase,
      cadence: createRenderCadence(1000 / 30, 2, phase),
      ticks: [],
    }));
    const frames = hz * 10;
    // Frame counts start once the lanes have settled into their slots.
    const settled = 4 * slots;
    const busy = new Map();
    for (let tick = 0; tick <= frames; tick++) {
      const time = 900 + (tick * 1000) / hz + Math.sin(tick * 1.3) * 0.4;
      for (const layer of layers)
        if (layer.cadence.shouldRender(time, { ...frame, tick })) {
          layer.ticks.push(tick);
          if (tick >= settled) busy.set(tick, (busy.get(tick) ?? 0) + 1);
        }
    }
    for (const layer of layers) {
      // Each lane keeps to its own slot once it has settled into it (a lane
      // whose slot is far off may first refresh late, at 1.6 intervals)...
      for (let i = 3; i < layer.ticks.length; i++)
        assert.equal(
          layer.ticks[i] - layer.ticks[i - 1],
          slots,
          `${hz} Hz ${layer.name}`,
        );
      // ...and so refreshes about thirty times a second.
      assert.ok(
        Math.abs(layer.ticks.length / 10 - hz / slots) <= 0.3,
        `${hz} Hz ${layer.name}`,
      );
    }
    // Two slots keep the 60 Hz split (the sea surface and depth wash against
    // the other five layers). With more, no frame carries over three of the
    // seven layers, and from five slots up no more than two.
    if (slots > 2)
      assert.ok(
        Math.max(...busy.values()) <= (slots >= 5 ? 2 : 3),
        `${hz} Hz busiest frame`,
      );
    // The heaviest layer, the sea surface, has a frame to itself from
    // 120 Hz up.
    if (slots >= 4) {
      const surface = layers.find((layer) => layer.name === "seaSurface");
      for (const tick of surface.ticks.filter((tick) => tick >= settled))
        assert.equal(busy.get(tick), 1, `${hz} Hz surface frame ${tick}`);
    }
  }
});

test("a phased cadence keeps its slot count at a half-way refresh rate", () => {
  const frame = { x: 0, y: 0, width: 800, height: 600, key: "view" };
  // 75 Hz is 2.5 frames per 30 Hz interval. However the pace jitters, the
  // cadence settles on one slot count and keeps to it.
  const cadence = createRenderCadence(1000 / 30, 2, 1);
  const ticks = [];
  for (let tick = 0; tick <= 750; tick++) {
    const time = (tick * 1000) / 75 + Math.sin(tick * 0.9) * 2;
    if (cadence.shouldRender(time, { ...frame, tick })) ticks.push(tick);
  }
  const gaps = new Set(ticks.slice(2).map((tick, i) => tick - ticks[i + 1]));
  assert.equal(gaps.size, 1);
  assert.ok([2, 3].includes([...gaps][0]));
  // A frame rate that settles somewhere else does change the slot count:
  // after a slow start, 144 Hz frames still end up in five slots.
  const late = createRenderCadence(1000 / 30, 2, 0);
  const seen = [];
  let time = 0;
  for (let tick = 0; tick < 400; tick++) {
    time += tick < 10 ? 1000 / 50 : 1000 / 144;
    if (late.shouldRender(time, { ...frame, tick }) && tick > 200)
      seen.push(tick);
  }
  for (let i = 1; i < seen.length; i++) assert.equal(seen[i] - seen[i - 1], 5);
  assert.equal(seen[0] % 5, 0);
});

test("phased cadences still redraw at once for real changes", () => {
  const frame = { x: 0, y: 0, width: 800, height: 600, key: "view", drift: 1 };
  const cadence = createRenderCadence(1000 / 30, 2, 1);
  const at = (tick, change = {}) =>
    cadence.shouldRender((tick * 1000) / 60, { ...frame, tick, ...change });
  assert.equal(at(0), true);
  assert.equal(at(1), false);
  // Due on an even tick, the odd layer waits one frame for its own.
  assert.equal(at(2), false);
  assert.equal(at(3), true);
  assert.equal(at(4), false);
  assert.equal(at(5), true);
  for (const change of [
    { x: 3 },
    { y: -3 },
    { width: 801 },
    { height: 601 },
    { key: "zoom" },
  ]) {
    assert.equal(at(6, change), true);
    assert.equal(at(7, change), false);
    // Back to the original view is itself a change.
    assert.equal(at(8), true);
    assert.equal(at(9), false);
    cadence.reset();
    assert.equal(at(10), true);
  }
  // A layer whose own ticks never come round still refreshes within 1.6
  // intervals (here the renderer reports only even ticks).
  assert.equal(at(11), false);
  assert.equal(at(12), false);
  assert.equal(at(13), true);
  for (const [tick, slot, expected] of [
    [14, 14, false],
    [16, 15, false],
    [18, 16, false],
    [20, 17, true],
  ])
    assert.equal(
      cadence.shouldRender((slot * 1000) / 60, { ...frame, tick }),
      expected,
    );
  // A frozen clock never waits for a phase.
  cadence.reset();
  assert.equal(cadence.shouldRender(100, { ...frame, tick: 0 }), true);
  assert.equal(
    cadence.shouldRender(100, { ...frame, tick: 1, drift: 2 }),
    true,
  );
  // Negative ticks keep a valid parity.
  const early = createRenderCadence(1000 / 30, 2, 1);
  assert.equal(early.shouldRender(0, { ...frame, tick: -4 }), true);
  for (let tick = -3; tick <= 0; tick++)
    assert.equal(
      early.shouldRender(((tick + 4) * 1000) / 60, { ...frame, tick }),
      tick === -1,
    );
});
