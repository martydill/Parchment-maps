import test from "node:test";
import assert from "node:assert/strict";
import {
  averageVoyageRoughness,
  createVoyageWeather,
  normalizeVoyageWeather,
  recordVoyageWeather,
} from "../src/core/voyage-weather.js";

test("a passage averages its weather by distance sailed", () => {
  const state = createVoyageWeather();
  recordVoyageWeather(state, 300, 0.8);
  recordVoyageWeather(state, 100, 0);
  assert.equal(state.distance, 400);
  assert.equal(averageVoyageRoughness(state, 0), 0.6);
});

test("calm arrival weather does not erase a stormy passage", () => {
  const state = createVoyageWeather();
  recordVoyageWeather(state, 500, 1);
  assert.equal(averageVoyageRoughness(state, 0), 1);
});

test("no distance falls back to the current weather", () => {
  assert.equal(averageVoyageRoughness(createVoyageWeather(), 0.4), 0.4);
  assert.equal(averageVoyageRoughness(undefined, 0.3), 0.3);
  assert.equal(averageVoyageRoughness(null, -2), 0);
});

test("invalid stretches are ignored", () => {
  const state = createVoyageWeather();
  recordVoyageWeather(state, 0, 1);
  recordVoyageWeather(state, -5, 1);
  recordVoyageWeather(state, Number.NaN, 1);
  assert.deepEqual(state, { distance: 0, exposure: 0 });
  recordVoyageWeather(state, 10, Number.NaN);
  assert.deepEqual(state, { distance: 10, exposure: 0 });
});

test("saves without voyage weather are repaired", () => {
  assert.deepEqual(normalizeVoyageWeather(undefined), {
    distance: 0,
    exposure: 0,
  });
  assert.deepEqual(normalizeVoyageWeather("x"), { distance: 0, exposure: 0 });
  assert.deepEqual(normalizeVoyageWeather({ distance: "20", exposure: -1 }), {
    distance: 20,
    exposure: 0,
  });
});
