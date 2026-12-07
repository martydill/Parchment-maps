import assert from "node:assert/strict";
import test from "node:test";
import { getTestWorld, openSea } from "./helpers/test-world.js";

const clearDay = {
  visibilityKm: 20,
  roughness: 0,
  name: "Clear",
};

function sighted(overrides) {
  const world = getTestWorld({
    getInterpolatedWeather: () => clearDay,
    sceneTimeOfDay: () => 0.5,
    ...overrides,
  });
  world.visibility.polygon = [];
  world.visibility.terrainPolygon = [];
  return world;
}

test("from open water every bearing reaches the horizon", () => {
  const world = sighted();
  const { ship, visibility } = world;
  Object.assign(ship, openSea(world));
  world.buildVisibilityPolygon(true);
  assert.equal(visibility.polygon.length, visibility.rays);
  assert.equal(visibility.terrainPolygon.length, visibility.rays);
  assert.ok(visibility.radius > 0);
  assert.equal(visibility.lastX, ship.x);
  for (const point of visibility.polygon)
    assert.ok(Math.hypot(point.x - ship.x, point.y - ship.y) > 0);
});

test("the sight lines are only rebuilt once the ship has moved", () => {
  const world = sighted();
  const { ship, visibility } = world;
  Object.assign(ship, openSea(world));
  world.buildVisibilityPolygon(true);
  const revision = visibility.revision;
  world.buildVisibilityPolygon();
  assert.equal(visibility.revision, revision, "still in place");
  ship.x += 2;
  world.buildVisibilityPolygon();
  assert.equal(visibility.revision, revision, "a small drift");
  ship.x += 10;
  world.buildVisibilityPolygon();
  assert.equal(visibility.revision, revision + 1);
  world.buildVisibilityPolygon(true);
  assert.equal(visibility.revision, revision + 2, "forced");
});

test("a coast cuts the sight lines short and is noted in sight", () => {
  const world = sighted();
  const { ship, visibility, visibilityLandGeometry, WORLD } = world;
  // Stand just off the first point of a coast, beside the land.
  const land = visibilityLandGeometry.find(({ poly }) =>
    poly.some(([, y]) => y > 200 && y < WORLD.h - 200),
  );
  const [x, y] = land.poly.find(([, py]) => py > 200 && py < WORLD.h - 200);
  let spot = null;
  for (let r = 10; r < 120 && !spot; r += 5)
    for (let a = 0; a < 16 && !spot; a++) {
      const sx = x + Math.cos((a * Math.PI) / 8) * r;
      const sy = y + Math.sin((a * Math.PI) / 8) * r;
      if (!world.onLand(sx, sy)) spot = { x: sx, y: sy };
    }
  Object.assign(ship, spot);
  world.buildVisibilityPolygon(true);
  assert.equal(visibility.landInSight, true);
  assert.ok(visibility.nearShoreLandIndices.length > 0);
  const reaches = visibility.polygon.map((point) =>
    Math.hypot(point.x - ship.x, point.y - ship.y),
  );
  assert.ok(Math.min(...reaches) < Math.max(...reaches) - 1);
  // Terrain is drawn a little past the shore so coasts are not clipped flat.
  const terrain = visibility.terrainPolygon.map((point) =>
    Math.hypot(point.x - ship.x, point.y - ship.y),
  );
  assert.ok(terrain.some((reach, index) => reach > reaches[index]));
});

test("a dark night shortens the sight lines", () => {
  const noon = sighted();
  Object.assign(noon.ship, openSea(noon));
  noon.buildVisibilityPolygon(true);
  const night = sighted({ sceneTimeOfDay: () => 0 });
  Object.assign(night.ship, noon.ship);
  night.buildVisibilityPolygon(true);
  const reach = (world) =>
    Math.max(
      ...world.visibility.polygon.map((point) =>
        Math.hypot(point.x - world.ship.x, point.y - world.ship.y),
      ),
    );
  assert.ok(reach(night) < reach(noon));
});
