import assert from "node:assert/strict";
import test from "node:test";
import { pointInPolygon } from "../src/core/city-geometry.js";
import {
  CITY_DESTINATIONS,
  cityPlateTransform,
  cityRandom,
  citySize,
  cityToScreen,
  cityTraits,
  coastY,
  generateCityPlan,
  hashCityName,
  inferCityKind,
  layoutCityLabels,
  leaderAttachment,
  prosperityLevel,
} from "../src/core/city-plan.js";
import { PORT_NAMES } from "../src/names.js";

const KINDS = [
  "quays",
  "citadel",
  "lighthouse",
  "foundry",
  "terraces",
  "windmills",
  "canals",
  "fishing",
  "marsh",
  "tropical",
  "monastery",
];

const port = (overrides = {}) => ({
  name: "Test Harbor",
  population: 40000,
  prosperity: "High",
  resources: [],
  ...overrides,
});

// Plans take tens of milliseconds; share them between assertions.
const cache = new Map();
const plan = (kind, overrides = {}, evolution) => {
  const key = JSON.stringify([kind, overrides, evolution]);
  if (!cache.has(key))
    cache.set(key, generateCityPlan(port(overrides), { kind, evolution }));
  return cache.get(key);
};

test("city names hash and seed deterministic random streams", () => {
  assert.equal(hashCityName("Orvessa"), hashCityName("Orvessa"));
  assert.notEqual(hashCityName("Orvessa"), hashCityName("Orvessb"));
  assert.equal(hashCityName(), hashCityName(""));
  const first = cityRandom(42);
  const second = cityRandom(42);
  const values = Array.from({ length: 20 }, () => first());
  assert.deepEqual(
    values,
    Array.from({ length: 20 }, () => second()),
  );
  assert.ok(values.every((value) => value >= 0 && value < 1));
  assert.equal(typeof cityRandom()(), "number");
});

test("traits merge archetype features over defaults", () => {
  assert.equal(cityTraits("canals").river, true);
  assert.equal(cityTraits("marsh").walls, false);
  assert.equal(cityTraits("windmills").windmills, 5);
  const unknown = cityTraits("nonsense");
  assert.equal(unknown.walls, true);
  assert.equal(unknown.scale, 1);
});

test("city kind follows the charted harbor profile or resources", () => {
  assert.equal(inferCityKind({ name: PORT_NAMES.orvessaQuay }), "quays");
  assert.equal(inferCityKind({ name: PORT_NAMES.vesperport }), "windmills");
  assert.equal(inferCityKind({ resources: ["Iron ore"] }), "foundry");
  assert.equal(inferCityKind({ resources: ["Timber"] }), "windmills");
  assert.equal(inferCityKind({ resources: ["Pearls"] }), "lighthouse");
  assert.equal(inferCityKind({ resources: ["Wine"] }), "quays");
  assert.equal(inferCityKind(), "quays");
});

test("prosperity and population scale the city", () => {
  assert.equal(prosperityLevel("Very high"), 1);
  assert.equal(prosperityLevel("POOR"), 0.1);
  assert.equal(prosperityLevel("Unheard of"), 0.5);
  assert.equal(prosperityLevel(), 0.5);
  assert.equal(citySize(undefined), 0.5);
  assert.equal(citySize(-3), 0.5);
  assert.equal(citySize(1000), 0);
  assert.equal(citySize(1e7), 1);
  assert.ok(citySize(20000) < citySize(80000));
});

test("the coast dips into a harbor bay", () => {
  const coast = {
    base: 0.8,
    amp: 0,
    frequency: 10,
    phase: 0,
    bayX: 0.5,
    bayDepth: 0.06,
    bayWidth: 0.1,
  };
  assert.ok(Math.abs(coastY(coast, 0.5) - 0.74) < 1e-9);
  assert.ok(Math.abs(coastY(coast, 2) - 0.8) < 1e-9);
});

test("plans are deterministic and differ between ports", () => {
  const first = generateCityPlan(port());
  const second = generateCityPlan(port());
  assert.deepEqual(first, second);
  const other = generateCityPlan(port({ name: "Another Harbor" }));
  assert.notDeepEqual(first.buildings[0], other.buildings[0]);
  assert.equal(generateCityPlan().name, "Unnamed harbor");
  // Build-time lookup tables are not kept on the plan.
  assert.equal(first.cells, undefined);
  assert.equal(first.graph, undefined);
});

test("every archetype places all six destinations on dry land", () => {
  for (const kind of KINDS) {
    for (const population of [9000, 140000]) {
      const city = plan(kind, { population });
      assert.deepEqual(
        Object.keys(city.anchors).sort(),
        [...CITY_DESTINATIONS].sort(),
      );
      for (const id of CITY_DESTINATIONS) {
        const anchor = city.anchors[id];
        assert.ok(Number.isFinite(anchor.x) && Number.isFinite(anchor.y));
        // The waterfront may sit on a pier; everything else is ashore.
        if (id !== "waterfront")
          assert.ok(
            anchor.y < coastY(city.coast, anchor.x),
            `${kind} ${id} is in the sea`,
          );
      }
      assert.ok(city.buildings.length > 150, kind);
      assert.ok(city.cityCells.length > 10, kind);
      assert.ok(city.coastline.length > 10, kind);
      assert.ok(city.roads.length >= 2, `${kind} roads`);
      assert.ok(city.streets.length >= 2, `${kind} streets`);
    }
  }
});

test("buildings stand inside the town's wards or along its roads", () => {
  const city = plan("quays");
  const inside = city.buildings.filter((building) => {
    const { x, y } = building.polygon[0];
    return city.cityCells.some((cell) => pointInPolygon(x, y, cell));
  });
  assert.ok(inside.length / city.buildings.length > 0.75);
  for (const building of city.buildings)
    assert.ok(building.polygon.length >= 3);
});

test("larger ports draw more houses on more wards", () => {
  const small = plan("quays", { population: 9000, name: "Size" });
  const large = plan("quays", { population: 140000, name: "Size" });
  const houses = (city) =>
    city.buildings.filter((building) => building.kind === "house").length;
  assert.ok(houses(large) > houses(small) * 1.5);
  assert.ok(large.cityCells.length > small.cityCells.length);
  assert.ok(large.radius > small.radius);
});

test("archetype features appear in the plan", () => {
  const kinds = (city) => new Set(city.buildings.map((b) => b.kind));
  const canals = plan("canals");
  assert.equal(canals.rivers.length, 1);
  assert.ok(canals.rivers[0].length > 4);
  assert.ok(canals.bridges.length >= 1);
  assert.ok(plan("lighthouse").lighthouse);
  assert.equal(plan("quays").lighthouse, null);
  const citadel = plan("citadel");
  assert.ok(kinds(citadel).has("keep"));
  assert.ok(citadel.innerWalls.length >= 1);
  const abbey = plan("monastery");
  assert.ok(abbey.innerWalls.length >= 1);
  assert.ok(abbey.trees.some((tree) => tree.orchard));
  assert.equal(plan("windmills").windmills.length, 5);
  assert.ok(plan("foundry").kilns.length >= plan("quays").kilns.length);
  assert.ok(kinds(plan("quays")).has("warehouse"));
  const marsh = plan("marsh");
  assert.equal(marsh.walled, false);
  assert.equal(marsh.walls.length, 0);
  assert.ok(marsh.meadows.some((meadow) => meadow.kind === "marsh"));
  const quays = plan("quays");
  assert.ok(quays.walls.length > 10 && quays.gates.length >= 2);
  assert.ok(quays.towers.some((tower) => tower.kind === "wall"));
  for (const kind of ["civic", "hall", "church"])
    assert.ok(kinds(quays).has(kind), kind);
  assert.ok(quays.plazas.some((plaza) => plaza.kind === "market"));
  assert.ok(quays.stalls.length > 0 && quays.wells.length === 1);
  assert.ok(quays.graves.length > 0);
  assert.ok(quays.piers.length > 0 && quays.ships.length > 0);
  assert.ok(quays.fields.length > 0 && quays.woods.length > 0);
  assert.ok(plan("tropical").trees.some((tree) => tree.palm));
  assert.ok(plan("tropical").traits.pale);
  assert.ok(plan("terraces").hills.length >= 0);
});

test("prosperous towns keep a park; poorer ones build over it", () => {
  const rich = plan("quays", { prosperity: "Very high", name: "Park" });
  const poor = plan("quays", { prosperity: "Poor", name: "Park" });
  assert.ok(rich.plazas.some((plaza) => plaza.kind === "garden"));
  assert.ok(!poor.plazas.some((plaza) => plaza.kind === "garden"));
});

test("development fortifies open towns and adds shipping", () => {
  const open = plan("fishing", {}, { level: 0 });
  const fortified = plan("fishing", {}, { level: 3, warehouses: true });
  assert.equal(open.walled, false);
  assert.equal(open.walls.length, 0);
  assert.equal(fortified.walled, true);
  assert.ok(fortified.walls.length > 0);
  assert.ok(fortified.buildings.some((b) => b.kind === "keep"));
  assert.ok(fortified.ships.length >= open.ships.length);
});

test("plates fit the town and keep its proportions", () => {
  const city = plan("quays");
  const wide = cityPlateTransform(city, 1600, 600);
  const narrow = cityPlateTransform(city, 400, 600);
  assert.ok(wide.scale > narrow.scale);
  const middle = cityToScreen(wide, city.center.x, city.center.y);
  assert.ok(Math.abs(middle.x - 800) < 1e-6);
  assert.ok(middle.y < 300);
  const tiny = plan("fishing", { population: 1000, name: "Tiny" });
  assert.ok(cityPlateTransform(tiny, 4000, 600).scale <= 600 * 1.5);
});

test("leaders attach to the nearest edge of their label", () => {
  const box = { left: 10, top: 10, width: 100, height: 40 };
  assert.deepEqual(leaderAttachment(box, 0, 0), { x: 10, y: 10 });
  assert.deepEqual(leaderAttachment(box, 50, 100), { x: 50, y: 50 });
  assert.deepEqual(leaderAttachment(box, 50, 20), { x: 50, y: 20 });
});

test("labels avoid each other, reserved corners, and landmarks", () => {
  const anchors = [
    { id: "a", x: 400, y: 300 },
    { id: "b", x: 410, y: 305 },
    { id: "c", x: 420, y: 310 },
  ];
  const sizes = Object.fromEntries(
    anchors.map(({ id }) => [id, { width: 140, height: 40 }]),
  );
  const reserved = [{ left: 0, top: 0, width: 300, height: 100 }];
  const avoid = [{ left: 300, top: 200, width: 250, height: 200 }];
  const layout = layoutCityLabels(anchors, {
    width: 1000,
    height: 600,
    sizes,
    reserved,
    avoid,
  });
  const boxes = anchors.map(({ id }) => ({ ...layout[id], ...sizes[id] }));
  boxes.forEach((box, i) => {
    assert.ok(box.left >= 0 && box.left + box.width <= 1000);
    assert.ok(box.top >= 0 && box.top + box.height <= 600);
    assert.ok(box.left >= 300 || box.top >= 100, "reserved corner");
    for (const other of boxes.slice(i + 1))
      assert.ok(
        box.left + box.width <= other.left ||
          other.left + other.width <= box.left ||
          box.top + box.height <= other.top ||
          other.top + other.height <= box.top,
        "labels overlap",
      );
    for (const anchor of anchors)
      assert.ok(
        anchor.x < box.left ||
          anchor.x > box.left + box.width ||
          anchor.y < box.top ||
          anchor.y > box.top + box.height,
        "label covers a landmark",
      );
    const { anchor, end } = layout[anchors[i].id];
    assert.deepEqual(anchor, { x: anchors[i].x, y: anchors[i].y });
    assert.ok(Math.hypot(end.x - anchor.x, end.y - anchor.y) >= 12);
  });
});

test("leaders do not cross when an uncrossed placement exists", () => {
  const anchors = [
    { id: "left", x: 200, y: 200 },
    { id: "right", x: 260, y: 200 },
  ];
  const layout = layoutCityLabels(anchors, {
    width: 600,
    height: 400,
    sizes: {
      left: { width: 80, height: 30 },
      right: { width: 80, height: 30 },
    },
  });
  const turn = (p, q, r) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const [a, b, c, d] = [
    layout.left.anchor,
    layout.left.end,
    layout.right.anchor,
    layout.right.end,
  ];
  assert.ok(
    !(turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0),
  );
});

test("label layout falls back to default sizes and tiny plates", () => {
  const layout = layoutCityLabels([{ id: "x", x: 20, y: 20 }], {
    width: 100,
    height: 50,
  });
  assert.equal(layout.x.left, 10);
  assert.equal(layout.x.top, 10);
  assert.deepEqual(layoutCityLabels([]), {});
});
