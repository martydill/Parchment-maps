import assert from "node:assert/strict";
import test from "node:test";
import {
  contractCargoNames,
  contractPerishableCargoNames,
  contractRoutes,
} from "../src/data/contract-routes.js";
import {
  DEBUG_DAMAGE_PRESETS,
  debugWeatherPatterns,
} from "../src/data/debug-presets.js";
import { ARC_STAGE_PHRASES, TIER_LABELS } from "../src/data/labels.js";
import {
  createMerchantRoutePaths,
  merchantColors,
  merchantVesselClasses,
} from "../src/data/merchant-lanes.js";
import { eventTemplates } from "../src/data/world-events.js";
import * as storageKeys from "../src/storage-keys.js";
import { goods, ports, weatherPatterns } from "../src/world-data.js";
import { factionRivals } from "../src/core/factions.js";

const portNames = new Set(ports.map((port) => port.name));
const factionNames = new Set(
  ports.flatMap((port) => port.factions.map((faction) => faction.name)),
);

test("contract routes only name real ports and never route a port to itself", () => {
  assert.ok(Object.keys(contractRoutes).length > 0);
  for (const [origin, destinations] of Object.entries(contractRoutes)) {
    assert.ok(portNames.has(origin), `unknown origin ${origin}`);
    assert.ok(destinations.length > 0, `${origin} has no destinations`);
    assert.equal(new Set(destinations).size, destinations.length);
    for (const destination of destinations) {
      assert.ok(portNames.has(destination), `unknown port ${destination}`);
      assert.notEqual(destination, origin);
    }
  }
  assert.ok(contractCargoNames.length > 0);
  assert.equal(new Set(contractCargoNames).size, contractCargoNames.length);
  assert.ok(contractPerishableCargoNames.length > 0);
  assert.equal(
    new Set(contractPerishableCargoNames).size,
    contractPerishableCargoNames.length,
  );
});

test("world event templates reference real ports, goods and factions", () => {
  for (const [key, template] of Object.entries(eventTemplates)) {
    assert.ok(portNames.has(template.port), `${key}: port ${template.port}`);
    assert.ok(goods[template.good], `${key}: good ${template.good}`);
    assert.ok(
      // Seated on a harbor council, or a campaign faction with a rival.
      factionNames.has(template.faction) ||
        factionRivals(template.faction).length > 0,
      `${key}: unknown faction ${template.faction}`,
    );
    assert.ok(template.title && template.description && template.forecast);
    assert.ok(Number.isInteger(template.duration) && template.duration > 0);
    assert.ok(template.priceMultiplier > 0);
    for (const field of ["productionDelta", "consumptionDelta", "stockDelta"])
      assert.equal(typeof template[field], "number", `${key}: ${field}`);
  }
});

test("merchant lanes join two distinct real ports with at least two waypoints", () => {
  const lanes = createMerchantRoutePaths();
  assert.ok(lanes.length > 20);
  for (const lane of lanes) {
    assert.ok(portNames.has(lane.a), `unknown port ${lane.a}`);
    assert.ok(portNames.has(lane.b), `unknown port ${lane.b}`);
    assert.notEqual(lane.a, lane.b);
    assert.ok(lane.points.length >= 2);
    for (const [x, y] of lane.points) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      assert.ok(x >= 0 && y >= 0);
    }
  }
});

test("every port is reachable on the merchant lane network", () => {
  const lanes = createMerchantRoutePaths();
  const neighbours = new Map();
  for (const { a, b } of lanes) {
    neighbours.set(a, [...(neighbours.get(a) || []), b]);
    neighbours.set(b, [...(neighbours.get(b) || []), a]);
  }
  const start = lanes[0].a;
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length)
    for (const next of neighbours.get(queue.shift()) || [])
      if (!seen.has(next)) seen.add(next) && queue.push(next);
  assert.deepEqual([...seen].sort(), [...neighbours.keys()].sort());
});

test("createMerchantRoutePaths returns an independent copy each call", () => {
  const first = createMerchantRoutePaths();
  first[0].points[0][0] = -999;
  first[0].points.push([1, 1]);
  const second = createMerchantRoutePaths();
  assert.notEqual(second[0].points[0][0], -999);
  assert.equal(second[0].points.length, first[0].points.length - 1);
});

test("merchant liveries and vessel classes are unique", () => {
  for (const colour of merchantColors) assert.match(colour, /^#[0-9a-f]{6}$/i);
  assert.equal(new Set(merchantColors).size, merchantColors.length);
  assert.equal(
    new Set(merchantVesselClasses).size,
    merchantVesselClasses.length,
  );
});

test("debug damage presets describe every ship component as a percentage", () => {
  const components = ["hull", "rigging", "rudder", "fittings", "weapons"];
  for (const [key, preset] of Object.entries(DEBUG_DAMAGE_PRESETS)) {
    assert.ok(preset.label, key);
    assert.deepEqual(Object.keys(preset.components).sort(), components.sort());
    for (const value of Object.values(preset.components))
      assert.ok(value >= 0 && value <= 100, `${key}: ${value}`);
  }
  assert.equal(DEBUG_DAMAGE_PRESETS.patched.patchedToday, true);
});

test("debug weather lists each pattern once plus a heavy storm", () => {
  const names = debugWeatherPatterns.map((weather) => weather.name);
  assert.equal(new Set(names).size, names.length);
  for (const weather of weatherPatterns)
    assert.ok(names.includes(weather.name));
  assert.equal(names.at(-1), "Heavy storm");
});

test("labels cover every quality tier and storm stage", () => {
  assert.deepEqual(Object.keys(TIER_LABELS).sort(), ["high", "low", "medium"]);
  for (const phrase of Object.values(ARC_STAGE_PHRASES))
    assert.equal(typeof phrase, "string");
});

test("storage keys are distinct and namespaced", () => {
  const values = Object.values(storageKeys);
  assert.equal(new Set(values).size, values.length);
  for (const value of values) assert.match(value, /^parchment-maps-/);
});
