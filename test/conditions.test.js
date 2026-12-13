import assert from "node:assert/strict";
import test from "node:test";
import { createGameState } from "../src/core/state.js";
import { specialistExplorationBonus } from "../src/core/specialists.js";
import { createConditions } from "../src/game/conditions.js";
import { WEATHER_PATTERN_DISTANCE } from "../src/core/weather.js";
import {
  roughSeas,
  weatherPatterns,
  worldCurrents,
} from "../src/world-data.js";

const WORLD = { w: 6000, h: 3000 };

function setup({ position = { x: 100, y: 2900 }, session = {} } = {}) {
  const game = createGameState();
  const ship = { angle: 0, ...position };
  const visibility = { horizonKm: 12, lastRadius: 40 };
  const conditions = createConditions({
    WORLD,
    game,
    session,
    ship,
    visibility,
  });
  return { conditions, game, ship, visibility, session };
}

test("weather on day one at the start of the voyage is the first pattern", () => {
  const { conditions, game } = setup();
  game.day = 1;
  game.voyageDistance = 0;
  const weather = conditions.getInterpolatedWeather();
  assert.equal(weather.name, weatherPatterns[0].name);
  assert.equal(weather.visibilityKm, weatherPatterns[0].visibilityKm);
  assert.equal(weather.roughness, weatherPatterns[0].roughness);
  assert.ok(weather.front, "the front is sampled");
});

test("weather blends towards the next pattern as the voyage goes on", () => {
  const { conditions, game } = setup();
  game.day = 1;
  game.calmPassage = false;
  game.voyageDistance = WEATHER_PATTERN_DISTANCE * 0.75;
  const weather = conditions.getInterpolatedWeather();
  const [first, second] = weatherPatterns;
  assert.equal(weather.name, second.name);
  const low = Math.min(first.visibilityKm, second.visibilityKm);
  const high = Math.max(first.visibilityKm, second.visibilityKm);
  assert.ok(weather.visibilityKm > low && weather.visibilityKm < high);
  // The same progress reuses the cached front.
  assert.equal(conditions.getInterpolatedWeather().front, weather.front);
});

test("a calm first passage keeps clear skies and calm squall waters", () => {
  const [sea] = roughSeas;
  const { conditions, game } = setup();
  game.calmPassage = true;
  game.voyageDistance = WEATHER_PATTERN_DISTANCE * 2.5;
  const weather = conditions.getInterpolatedWeather();
  assert.equal(weather.name, "Clear");
  assert.ok(weather.roughness <= 0.08);
  const calm = { name: "Clear", roughness: 0.05, visibilityKm: 20 };
  assert.equal(conditions.weatherInSeaZone(calm, { x: sea.x, y: sea.y }), calm);
});

test("setWeatherForDay records the day's weather and forces a sight update", () => {
  const { conditions, game, visibility } = setup();
  conditions.setWeatherForDay();
  assert.equal(game.weatherName, conditions.getInterpolatedWeather().name);
  assert.equal(typeof game.weatherVisibilityKm, "number");
  assert.equal(visibility.lastRadius, -1);
});

test("rough seas worsen the weather and close in the horizon", () => {
  const [sea] = roughSeas;
  const { conditions, game } = setup();
  game.calmPassage = false;
  const calm = { name: "Clear", roughness: 0.1, visibilityKm: 20 };
  assert.equal(conditions.weatherInSeaZone(calm, { x: 10, y: 10 }), calm);
  const inside = conditions.weatherInSeaZone(calm, { x: sea.x, y: sea.y });
  assert.equal(inside.name, "Squall waters");
  assert.ok(inside.roughness > calm.roughness);
  assert.ok(inside.visibilityKm < calm.visibilityKm);
  assert.ok(inside.visibilityKm >= 2);
  // At the very edge the exposure is too slight to rename the weather.
  const edge = conditions.weatherInSeaZone(calm, {
    x: sea.x + sea.rx * 0.9,
    y: sea.y,
  });
  assert.equal(edge.name, "Clear");
});

test("debug weather overrides the simulated weather everywhere", () => {
  const debugWeather = { name: "Heavy storm", visibilityKm: 3, roughness: 0.9 };
  const { conditions } = setup({ session: { debugWeather } });
  assert.equal(conditions.getInterpolatedWeather(), debugWeather);
  assert.equal(conditions.currentWeather(), debugWeather);
  const [sea] = roughSeas;
  assert.equal(
    conditions.weatherInSeaZone(debugWeather, { x: sea.x, y: sea.y }),
    debugWeather,
  );
});

test("sight is limited by both the weather and the dark", () => {
  const session = {};
  const { conditions } = setup({ session });
  const weather = conditions.currentWeather();
  assert.ok(weather.visibilityKm > 0);
  session.debugTimeOfDay = 0.5; // noon
  const noon = conditions.currentVisibilityKm();
  session.debugTimeOfDay = 0;
  const midnight = conditions.currentVisibilityKm();
  assert.ok(noon <= weather.visibilityKm + 1e-9);
  assert.ok(midnight < noon, "night closes the horizon");
  assert.equal(conditions.sceneTimeOfDay(), 0);
  delete session.debugTimeOfDay;
});

test("sceneTimeOfDay follows the clock unless debug time is set", () => {
  const { conditions, game } = setup();
  game.timeOfDay = 0.4;
  assert.equal(conditions.sceneTimeOfDay(), 0.4);
});

test("storm arcs come from the front unless overridden", () => {
  const session = {};
  const { conditions } = setup({ session });
  assert.equal(typeof conditions.currentStormArc().stage, "string");
  session.debugStormArc = { stage: "tempest" };
  assert.equal(conditions.currentStormArc(), session.debugStormArc);
  assert.equal(conditions.stormArcPhrase(), " · all hands scrambling");
  session.debugStormArc = { stage: "calm" };
  assert.equal(conditions.stormArcPhrase(), "");
});

test("seamanship is a quarter of the naturalist's exploration bonus", () => {
  const { conditions, game } = setup();
  assert.equal(
    conditions.seamanshipBonus(),
    specialistExplorationBonus(game.specialists) / 4,
  );
  assert.ok(conditions.seamanshipBonus() > 0);
});

test("local currents are felt near a charted current and not far away", () => {
  const [x, y] = worldCurrents[0];
  const { conditions } = setup({ position: { x, y } });
  const here = conditions.localCurrent();
  assert.ok(here.strength > 0.9);
  assert.equal(here.label, worldCurrents[0][3]);
  assert.equal(conditions.localCurrent({ x: x + 3000, y: 0 }).strength, 0);
});
