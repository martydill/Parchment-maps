import assert from "node:assert/strict";
import test from "node:test";
import {
  DEBUG_DAMAGE_PRESETS,
  debugWeatherPatterns,
} from "../src/data/debug-presets.js";
import { wrappedDistance } from "../src/core/math.js";
import { getTestWorld, openSea } from "./helpers/test-world.js";

const auto = {
  weather: "auto",
  arc: "auto",
  time: "auto",
  season: "auto",
  damage: "auto",
  paused: false,
};
const staged = (world) =>
  world.effects.log.ui.filter((call) => call.name === "startEncounterIntro");

test("menu choices override the scene, and auto leaves it alone", () => {
  const world = getTestWorld();
  const [pattern] = debugWeatherPatterns;
  const [damage] = Object.keys(DEBUG_DAMAGE_PRESETS);
  world.applyDebugSettings({
    weather: pattern.name,
    arc: "peak",
    time: "0.5",
    season: "120",
    damage,
    paused: true,
  });
  const { session } = world;
  assert.equal(session.debugWeather.name, pattern.name);
  assert.ok(session.debugWeather.front, "a sampled weather front");
  assert.ok(session.debugStormArc);
  assert.equal(session.debugTimeOfDay, 0.5);
  assert.equal(session.debugSeasonDay, 120);
  assert.equal(session.debugDamagePreset, DEBUG_DAMAGE_PRESETS[damage]);
  assert.equal(session.debugPaused, true);

  world.applyDebugSettings({ ...auto, weather: "no such weather" });
  assert.equal(session.debugWeather, null);
  assert.equal(session.debugStormArc, null);
  assert.equal(session.debugTimeOfDay, null);
  assert.equal(session.debugSeasonDay, null);
  assert.equal(session.debugDamagePreset, null);
  assert.equal(session.debugPaused, false);
});

test("resetting clears every override", () => {
  const world = getTestWorld();
  world.applyDebugSettings({ ...auto, time: "0.2", paused: true });
  world.resetDebugScene();
  assert.equal(world.session.debugTimeOfDay, null);
  assert.equal(world.session.debugPaused, false);
});

test("an encounter is staged on open water near the ship", () => {
  const world = getTestWorld();
  Object.assign(world.ship, openSea(world), { angle: 0 });
  const point = world.stagingPoint();
  assert.ok(world.raiderOpenWater(point.x, point.y));
  const away = wrappedDistance(
    point.x,
    point.y,
    world.ship.x,
    world.ship.y,
    world.WORLD.w,
  );
  assert.ok(away >= 25 && away <= 121, `at ${away}`);
});

test("with no water in reach the encounter is staged at the ship", () => {
  const world = getTestWorld({
    raiderOpenWater: () => false,
    raiderSpawnWater: () => false,
  });
  assert.deepEqual(world.stagingPoint(), { x: world.ship.x, y: world.ship.y });
});

test("a raider staged for combat opens the encounter choices", () => {
  const world = getTestWorld();
  Object.assign(world.ship, openSea(world));
  let closed = 0;
  assert.equal(
    world.runDebugEncounter("raider", {
      startCombat: true,
      strength: 2,
      beforeIntro: () => closed++,
    }),
    true,
  );
  assert.equal(closed, 1);
  const [intro] = staged(world);
  assert.equal(intro.args[0].id, "debug:raider");
  assert.equal(intro.args[0].vesselClass, "brig");
  assert.equal(world.game.seaRaid.raider.mode, "chase");
  assert.equal(
    world.session.pendingEncounterCombat.encounter.attackStrength,
    2,
  );
  assert.equal(
    world.runDebugEncounter("raider"),
    false,
    "one encounter at a time",
  );
});

test("sea creatures have no encounter to stage, and a weak raider is a cutter", () => {
  const world = getTestWorld();
  let closed = 0;
  assert.equal(
    world.runDebugEncounter("creature", {
      startCombat: true,
      beforeIntro: () => closed++,
    }),
    false,
  );
  assert.equal(closed, 0);
  assert.deepEqual(staged(world), []);
  assert.equal(world.debugEncounterSubject("creature", world.ship, 1), null);
  assert.equal(world.session.pendingEncounterCombat ?? null, null);
  assert.equal(world.game.seaRaid.raider, null);
  const raider = world.debugEncounterSubject("raider", world.ship, 1);
  assert.equal(raider.vesselClass, "cutter");
});

test("an intro that cannot play stages nothing", () => {
  const world = getTestWorld({ startEncounterIntro: () => false });
  assert.equal(world.runDebugEncounter("raider", { startCombat: true }), false);
  assert.equal(world.session.pendingEncounterCombat ?? null, null);
});
