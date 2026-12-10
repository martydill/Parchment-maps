import assert from "node:assert/strict";
import test from "node:test";
import { Worker } from "node:worker_threads";
import { createMerchantRoutePaths } from "../src/data/merchant-lanes.js";
import {
  bakeMerchantLanes,
  buildNavigation,
  landSightGeometry,
  transformWorldData,
} from "../src/game/world-setup.js";
import { buildSeaField, segmentClear } from "../src/core/navfield.js";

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
    const isSea = (field, x, y) => segmentClear(field, x, y, x, y);
    const transform = createMapTransform(workerData.seed);
    const world = { w: transform.width, h: transform.height };
    const mapPoint = setup.transformWorldData(transform);
    const nav = setup.buildNavigation({ lands: data.lands, shoals: data.worldShoals, ...world });
    const { lanes, landCrossings } = setup.bakeMerchantLanes(
      createMerchantRoutePaths(), mapPoint, nav.seaField);
    parentPort.postMessage({
      world,
      landCrossings,
      home: { x: data.HOME_PORT.x, y: data.HOME_PORT.y },
      ports: data.ports.map((p) => ({ name: p.name, x: p.x, y: p.y,
        sea: isSea(nav.seaField, p.x, p.y) })),
      lanes: lanes.map((l) => ({ a: l.a, b: l.b, points: l.points })),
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

test("bakeMerchantLanes maps waypoints and detours around land", () => {
  const seaField = buildSeaField(island, { width: 1000, height: 200 });
  const lanes = [
    {
      a: "West",
      b: "East",
      points: [
        [50, 50],
        [200, 50],
      ],
    },
  ];
  // The mapping doubles both axes, so the lane now runs through the island.
  // The sea is wide enough that the short way does not cross the seam.
  const double = (x, y) => ({ x: x * 2, y: y * 2 });
  const result = bakeMerchantLanes(lanes, double, seaField);
  assert.equal(result.lanes, lanes);
  const points = lanes[0].points;
  assert.deepEqual(points[0], [100, 100]);
  assert.deepEqual(points.at(-1), [400, 100]);
  assert.ok(points.length > 2, "the lane gains detour waypoints");
  assert.equal(result.landCrossings, 0);
  for (let i = 0; i + 1 < points.length; i++)
    assert.ok(segmentClear(seaField, ...points[i], ...points[i + 1]));
});

test("bakeMerchantLanes counts segments it cannot clear", () => {
  // Land covers the whole sea, so no detour exists.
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
  const lanes = [
    {
      a: "A",
      b: "B",
      points: [
        [50, 100],
        [350, 100],
      ],
    },
  ];
  const { landCrossings } = bakeMerchantLanes(
    lanes,
    (x, y) => ({ x, y }),
    seaField,
  );
  assert.ok(landCrossings >= 1);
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

test("authored lanes are untouched until baked", () => {
  const before = createMerchantRoutePaths();
  const after = createMerchantRoutePaths();
  const openSea = buildSeaField([], { width: 6000, height: 3000 });
  bakeMerchantLanes(after, (x, y) => ({ x: x + 1, y }), openSea);
  assert.notDeepEqual(after[0].points[0], before[0].points[0]);
});

test("transformWorldData moves the home port and its spawn onto the seeded map", async () => {
  // Runs last in this file: it rewrites the shared world data in place.
  const { createMapTransform } = await import("../src/core/map-generation.js");
  const data = await import("../src/world-data.js");
  const transform = createMapTransform("in-process");
  const before = { x: data.HOME_PORT.x, spawnX: data.HOME_PORT.spawnX };
  const mapPoint = transformWorldData(transform);
  assert.equal(typeof mapPoint, "function");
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
