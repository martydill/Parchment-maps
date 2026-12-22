import assert from "node:assert/strict";
import test from "node:test";
import { Worker } from "node:worker_threads";
import {
  bakeMerchantLanes,
  buildNavigation,
  landSightGeometry,
  transformWorldData,
} from "../src/game/world-setup.js";
import { DOCK_RADIUS } from "../src/game/underway.js";
import { wrappedDelta } from "../src/core/math.js";
import { buildSeaField, segmentClear } from "../src/core/navfield.js";
import { coursePathLength } from "../src/core/navigation.js";

const isSea = (field, x, y) => segmentClear(field, x, y, x, y);

// transformWorldData rewrites the shared world-data module in place, so each
// seeded build runs in a worker with its own fresh module graph.
function buildInWorker(seed) {
  const source = `
    const { parentPort, workerData } = await import("node:worker_threads");
    const base = workerData.base;
    const { createMapTransform } = await import(base + "core/map-generation.js");
    const { createMerchantRoutePaths } = await import(base + "data/merchant-lanes.js");
    const setup = await import(base + "game/world-setup.js");
    const data = await import(base + "world-data.js");
    const { segmentClear } = await import(base + "core/navfield.js");
    const { coursePathLength } = await import(base + "core/navigation.js");
    const isSea = (field, x, y) => segmentClear(field, x, y, x, y);
    const transform = createMapTransform(workerData.seed);
    const world = { w: transform.width, h: transform.height };
    setup.transformWorldData(transform);
    const nav = setup.buildNavigation({ lands: data.lands, shoals: data.worldShoals, ...world });
    const { lanes, landCrossings } = setup.bakeMerchantLanes(
      createMerchantRoutePaths(), data.ports, nav.seaField);
    parentPort.postMessage({
      world,
      landCrossings,
      home: { x: data.HOME_PORT.x, y: data.HOME_PORT.y },
      ports: data.ports.map((p) => ({ name: p.name, x: p.x, y: p.y,
        sea: isSea(nav.seaField, p.x, p.y) })),
      lanes: lanes.map((l) => {
        const port = (name) => data.ports.find((p) => p.name === name);
        return { a: l.a, b: l.b, points: l.points,
          passage: coursePathLength(
            nav.planEstimateCourse(port(l.a), port(l.b)), world.w) };
      }),
      firstLand: data.lands[0].poly.slice(0, 4),
    });
  `;
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL(`data:text/javascript,${encodeURIComponent(source)}`),
      {
        workerData: { seed, base: new URL("../src/", import.meta.url).href },
      },
    );
    worker.once("message", (message) => {
      resolve(message);
      worker.terminate();
    });
    worker.once("error", reject);
  });
}

test("the same seed builds the same world and different seeds differ", async () => {
  const [first, again, other] = await Promise.all([
    buildInWorker("alpha"),
    buildInWorker("alpha"),
    buildInWorker("omega"),
  ]);
  assert.deepEqual(again, first);
  assert.notDeepEqual(other.firstLand, first.firstLand);
});

test("seeded worlds keep ports in bounds and baked lanes off land", async () => {
  // crises-6b has a lane whose detour outgrew the ordinary search budget.
  for (const seed of ["alpha", "baseline", "crises-6b"]) {
    const built = await buildInWorker(seed);
    assert.equal(built.landCrossings, 0, `${seed}: lane crosses land`);
    for (const port of built.ports) {
      assert.ok(port.x >= 0 && port.x <= built.world.w, port.name);
      assert.ok(port.y >= 0 && port.y <= built.world.h, port.name);
    }
    const names = new Set(built.ports.map((port) => port.name));
    for (const lane of built.lanes) {
      assert.ok(names.has(lane.a) && names.has(lane.b));
      assert.ok(lane.points.length >= 2);
    }
  }
});

test("merchant lanes run harbor to harbor, no longer than the captain's passage", async () => {
  // Under s1, s2 and s4 lanes once ended far from Heliovar and wandered to
  // many times the length of the passage.
  const seeds = ["s1", "s2", "s4"];
  const worlds = await Promise.all(seeds.map(buildInWorker));
  for (const [index, built] of worlds.entries()) {
    const width = built.world.w;
    const port = (name) => built.ports.find((entry) => entry.name === name);
    const offPort = ([x, y], { x: px, y: py }) =>
      Math.hypot(wrappedDelta(x, px, width), y - py);
    for (const lane of built.lanes) {
      const label = `${seeds[index]}: ${lane.a} to ${lane.b}`;
      assert.ok(offPort(lane.points[0], port(lane.a)) < DOCK_RADIUS, label);
      assert.ok(offPort(lane.points.at(-1), port(lane.b)) < DOCK_RADIUS, label);
      const length = coursePathLength(lane.points, width);
      assert.ok(length <= lane.passage * 1.1, `${label}: ${length}`);
    }
  }
});

// A square island in the middle of a 400 × 200 sea.
const island = [
  {
    poly: [
      [150, 50],
      [250, 50],
      [250, 150],
      [150, 150],
    ],
  },
];

test("bakeMerchantLanes plots each lane between its ports around land", () => {
  // The sea is wide enough that the short way does not cross the seam.
  const seaField = buildSeaField(island, { width: 1000, height: 200 });
  const harbors = [
    { name: "East", x: 400, y: 100 },
    { name: "West", x: 100, y: 100 },
  ];
  const lanes = [{ a: "West", b: "East" }];
  const result = bakeMerchantLanes(lanes, harbors, seaField);
  assert.equal(result.lanes, lanes);
  const points = lanes[0].points;
  assert.deepEqual(points[0], [100, 100]);
  assert.deepEqual(points.at(-1), [400, 100]);
  assert.ok(points.length > 2, "the lane goes around the island");
  assert.equal(result.landCrossings, 0);
  for (let i = 0; i + 1 < points.length; i++)
    assert.ok(segmentClear(seaField, ...points[i], ...points[i + 1]));
});

test("bakeMerchantLanes falls back to a straight lane where no course exists", () => {
  // Land covers the whole sea.
  const solid = [
    {
      poly: [
        [0, 0],
        [400, 0],
        [400, 200],
        [0, 200],
      ],
    },
  ];
  const seaField = buildSeaField(solid, { width: 400, height: 200 });
  const lanes = [{ a: "A", b: "B" }];
  const harbors = [
    { name: "A", x: 50, y: 100 },
    { name: "B", x: 150, y: 100 },
  ];
  const { landCrossings } = bakeMerchantLanes(lanes, harbors, seaField);
  assert.deepEqual(lanes[0].points, [
    [50, 100],
    [150, 100],
  ]);
  assert.equal(landCrossings, 1);
});

test("buildNavigation plans courses around shoals that lanes ignore", () => {
  const nav = buildNavigation({
    lands: island,
    shoals: [[300, 100, 20, 20]],
    w: 400,
    h: 200,
  });
  assert.ok(isSea(nav.seaField, 300, 100), "lanes may cross the shoal");
  assert.equal(typeof nav.planCourse, "function");
  assert.equal(typeof nav.planEstimateCourse, "function");
  assert.notEqual(nav.planCourse, nav.planEstimateCourse);
  assert.ok(nav.passagePlanner);
});

test("landSightGeometry pads each coastline's bounds and finds its centre", () => {
  const [geometry] = landSightGeometry(island);
  assert.equal(geometry.poly, island[0].poly);
  assert.deepEqual(geometry.bounds, {
    left: 149,
    right: 251,
    top: 49,
    bottom: 151,
  });
  assert.deepEqual(geometry.center, { x: 200, y: 100 });
});

test("transformWorldData moves the home port and its spawn onto the seeded map", async () => {
  // Runs last in this file: it rewrites the shared world data in place.
  const { createMapTransform } = await import("../src/core/map-generation.js");
  const data = await import("../src/world-data.js");
  const transform = createMapTransform("in-process");
  const before = { x: data.HOME_PORT.x, spawnX: data.HOME_PORT.spawnX };
  transformWorldData(transform);
  assert.notDeepEqual(
    { x: data.HOME_PORT.x, spawnX: data.HOME_PORT.spawnX },
    before,
  );
  for (const port of data.ports) {
    assert.ok(port.x >= 0 && port.x <= transform.width);
    assert.ok(port.y >= 0 && port.y <= transform.height);
  }
  for (const sea of data.roughSeas) assert.ok(sea.rx > 0 && sea.ry > 0);
});
