// Season days follow the 48-day year: summer 13, autumn 25, winter 37.
import assert from "node:assert/strict";
import test from "node:test";
import { sceneLighting } from "../src/core/lighting.js";
import { seasonalAppearance } from "../src/core/seasons.js";
import {
  PORT_ARRIVAL_DURATION,
  portArrivalFrame,
  portLayerOffset,
  portPlateLighting,
  portScenePalette,
} from "../src/core/port-scene.js";

test("painted harbors inherit daylight, sunset, night, and storms", () => {
  const noon = portScenePalette();
  const dusk = portScenePalette(sceneLighting(0.75));
  const night = portScenePalette(sceneLighting(0));
  const storm = portScenePalette(sceneLighting(0.5, 0.8));
  assert.notDeepEqual(noon, dusk);
  assert.notDeepEqual(noon, night);
  assert.notDeepEqual(noon, storm);
  for (const palette of [noon, dusk, night, storm])
    for (const color of Object.values(palette))
      assert.match(color, /^#[0-9a-f]{6}$/);
  assert.equal(noon.sky, "#d6decb");
  assert.equal(night.sky, "#152536");
});

test("lighting cache buckets are stable, bounded, and change across the cycle", () => {
  assert.deepEqual(portPlateLighting(), portPlateLighting(sceneLighting(0.5)));
  assert.deepEqual(
    portPlateLighting(sceneLighting(0.5001)),
    portPlateLighting(sceneLighting(0.5)),
  );
  assert.notDeepEqual(
    portPlateLighting(sceneLighting(0.5)),
    portPlateLighting(sceneLighting(0)),
  );
  const invalid = portPlateLighting({
    strength: 2,
    dusk: -1,
    storm: NaN,
    night: Infinity,
  });
  assert.equal(invalid.strength, 1);
  assert.equal(invalid.dusk, 0);
  assert.equal(invalid.storm, 0);
  assert.equal(invalid.night, 0);
  assert.deepEqual(invalid.sunDirection, portPlateLighting().sunDirection);
  // Equally bright morning/afternoon scenes still require different plates.
  const morning = portPlateLighting(sceneLighting(0.42));
  const afternoon = portPlateLighting(sceneLighting(0.58));
  assert.equal(morning.strength, afternoon.strength);
  assert.notDeepEqual(morning.sunDirection, afternoon.sunDirection);
  assert.notDeepEqual(morning.shadow, afternoon.shadow);
});

test("seasonal harbor pigments retain night and storm lighting through every season", () => {
  const daylight = [1, 13, 25, 37].map((day) =>
    portScenePalette(sceneLighting(0.5), seasonalAppearance(day)),
  );
  assert.equal(new Set(daylight.map((palette) => palette.sky)).size, 4);
  for (const day of [1, 13, 25, 37]) {
    const season = seasonalAppearance(day);
    assert.deepEqual(
      portScenePalette(sceneLighting(0), season),
      portScenePalette(sceneLighting(0)),
      "seasonal daytime washes preserve the night palette",
    );
    const storm = portScenePalette(sceneLighting(0.5, 0.8), season);
    assert.notDeepEqual(storm, portScenePalette(sceneLighting(0.5), season));
    for (const color of Object.values(storm))
      assert.match(color, /^#[0-9a-f]{6}$/);
  }
});

test("parallax separates depths, clamps input, and respects reduced motion", () => {
  assert.deepEqual(portLayerOffset(), { x: 0, y: 0 });
  assert.deepEqual(portLayerOffset({ x: 2, y: -2 }, 0.5), { x: 6, y: -3.5 });
  assert.deepEqual(portLayerOffset({ x: NaN, y: Infinity }), { x: 0, y: 0 });
  assert.deepEqual(portLayerOffset({ x: 1, y: 1 }, -1), { x: 0, y: 0 });
  assert.deepEqual(portLayerOffset({ x: 1, y: 1 }, 2, true), { x: 0, y: 0 });
  assert.ok(
    portLayerOffset({ x: 1 }, 1.7).x > portLayerOffset({ x: 1 }, 0.3).x,
  );
});

test("arrival sails to a stable berth before revealing the dock", () => {
  const start = portArrivalFrame();
  const middle = portArrivalFrame(PORT_ARRIVAL_DURATION * 0.4);
  const berthed = portArrivalFrame(PORT_ARRIVAL_DURATION * 0.8);
  const end = portArrivalFrame(PORT_ARRIVAL_DURATION);
  assert.equal(start.complete, false);
  assert.equal(start.opacity, 0);
  assert.equal(middle.reveal, 0);
  assert.ok(start.ship.x < middle.ship.x && middle.ship.x < end.ship.x);
  assert.ok(start.ship.speed > middle.ship.speed);
  assert.deepEqual(berthed.ship, end.ship);
  assert.equal(end.ship.speed, 0);
  assert.equal(end.reveal, 1);
  assert.equal(end.complete, true);
  assert.deepEqual(portArrivalFrame(-20), start);
  assert.deepEqual(portArrivalFrame(NaN), start);
  assert.deepEqual(portArrivalFrame(PORT_ARRIVAL_DURATION * 2), end);
  assert.deepEqual(portArrivalFrame(0, true), end);
});
