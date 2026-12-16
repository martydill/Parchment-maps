import assert from "node:assert/strict";
import test from "node:test";

import {
  CALM_PASSAGE_WEATHER,
  calmPassageWeather,
  directionalVisibilityRadius,
  visibilityRadiusByBearing,
  localWeatherAtBearing,
  sampleWeatherFront,
  WEATHER_DAY_DRIFT,
  WEATHER_PATTERN_DISTANCE,
  weatherAppearance,
  weatherLightning,
  weatherRainfall,
  weatherProgress,
  weatherReading,
} from "../src/core/weather.js";

const baseWeather = { name: "Sea mist", visibilityKm: 6, roughness: 0.2 };
const position = { x: 1234, y: 567 };

test("local weather varies by bearing around the ship", () => {
  const ahead = localWeatherAtBearing({
    baseWeather,
    position,
    angle: 0,
    day: 3,
    voyageDistance: 900,
    horizonKm: 20,
  });
  const astern = localWeatherAtBearing({
    baseWeather,
    position,
    angle: Math.PI,
    day: 3,
    voyageDistance: 900,
    horizonKm: 20,
  });

  assert.notEqual(ahead.visibilityKm, astern.visibilityKm);
  assert.notEqual(ahead.roughness, astern.roughness);
});

test("directional visibility respects weather and horizon bounds", () => {
  const radius = directionalVisibilityRadius({
    baseWeather,
    position,
    angle: 1.2,
    day: 4,
    voyageDistance: 1200,
    horizonKm: 5,
    worldUnitsPerKm: 20,
  });

  assert.ok(radius > 0);
  assert.ok(radius <= 100);
});

test("radii by bearing equal directional visibility bit for bit, with defaults", () => {
  const cases = [
    {
      baseWeather,
      position,
      day: 4,
      voyageDistance: 1200,
      horizonKm: 5,
      worldUnitsPerKm: 20,
    },
    { baseWeather: { visibilityKm: 3 }, position: { x: -931.5, y: 77 } },
    { baseWeather: { visibilityKm: 14 }, position, day: 2.75, horizonKm: 30 },
    { baseWeather: {}, position: null, voyageDistance: 98765.4321 },
    { position: { x: 4800, y: 0 }, day: 0, horizonKm: 12, worldUnitsPerKm: 3 },
  ];
  for (const options of cases) {
    const options20 = { worldUnitsPerKm: 20, ...options };
    const radiusAt = visibilityRadiusByBearing(options20);
    for (let ray = -3; ray <= 200; ray++) {
      const angle = (ray / 192) * Math.PI * 2;
      assert.ok(
        Object.is(
          radiusAt(angle),
          directionalVisibilityRadius({ ...options20, angle }),
        ),
      );
    }
  }
});

test("local weather defaults and clamps malformed inputs", () => {
  const poor = localWeatherAtBearing({
    baseWeather: { visibilityKm: -2, roughness: 2 },
    position: null,
    angle: -2,
    horizonKm: 99,
  });
  const fallback = localWeatherAtBearing({
    angle: 2,
    horizonKm: 8,
  });

  assert.equal(fallback.name, "Fair");
  assert.ok(poor.visibilityKm >= 0);
  assert.ok(poor.visibilityKm <= 99);
  assert.ok(poor.roughness >= 0);
  assert.ok(poor.roughness <= 1);
  assert.ok(fallback.visibilityKm <= 8);
});

const patterns = [
  { name: "Clear", roughness: 0.08, visibilityKm: 24 },
  { name: "Rain squalls", roughness: 0.5, visibilityKm: 6 },
  { name: "Clear", roughness: 0.08, visibilityKm: 24 },
];

test("weather appearance combines named and physical conditions", () => {
  assert.deepEqual(weatherAppearance(), {
    storm: 0,
    fog: 0,
    cloud: 0,
    rain: 0,
    lightning: 0,
  });
  assert.equal(weatherAppearance({ name: "Sea mist" }).fog, 0.62);
  assert.equal(weatherAppearance({ name: "Mist and fog" }).fog, 0.82);
  assert.equal(weatherAppearance({ name: "High haze" }).fog, 0.26);
  assert.equal(weatherAppearance({ name: "Low cloud" }).cloud, 0.5);
  assert.equal(weatherAppearance({ name: "Rain", roughness: 0.1 }).rain, 0.4);
  assert.equal(weatherAppearance({ visibilityKm: -5 }).fog, 1);
  assert.deepEqual(
    weatherAppearance({ name: null, roughness: Infinity, visibilityKm: NaN }),
    weatherAppearance(),
  );
  const storm = weatherAppearance({ roughness: 2 });
  assert.equal(storm.storm, 1);
  assert.equal(storm.rain, 1);
  assert.equal(storm.lightning, 1);
});

test("storm approach leads with cloud, then rain, then lightning", () => {
  const approach = sampleWeatherFront(patterns, 0.35);
  const wet = sampleWeatherFront(patterns, 0.65);
  const peak = sampleWeatherFront(patterns, 1);
  assert.equal(approach.phase, "approaching");
  assert.ok(approach.cloud > 0.4);
  assert.equal(approach.rain, 0);
  assert.equal(approach.lightning, 0);
  assert.ok(wet.rain > 0);
  assert.equal(wet.lightning, 0);
  assert.equal(peak.phase, "storm");
  assert.equal(peak.storm, 1);
  assert.equal(peak.rain, 1);
  assert.equal(peak.lightning, 1);
  assert.ok(peak.seaDarkness > approach.seaDarkness);
});

test("clearing rain leaves cloud and sunlight; fog retains its own structure", () => {
  const clearing = sampleWeatherFront(patterns, 1.65);
  assert.equal(clearing.phase, "clearing");
  assert.equal(clearing.rain, 0);
  assert.equal(clearing.lightning, 0);
  assert.ok(clearing.cloud > 0.4);
  assert.ok(clearing.sunbreak > 0.5);
  const fog = sampleWeatherFront([
    { name: "Morning fog", roughness: 0.1, visibilityKm: 4 },
  ]);
  assert.equal(fog.phase, "fog");
  assert.equal(fog.sunbreak, 0);
  assert.equal(sampleWeatherFront(patterns, 2.5).phase, "fair");
});

test("front channels remain continuous across pattern boundaries and world cycles", () => {
  const channels = [
    "storm",
    "cloud",
    "rain",
    "lightning",
    "fog",
    "sunbreak",
    "seaDarkness",
  ];
  for (let boundary = 0; boundary <= 3; boundary++) {
    const before = sampleWeatherFront(patterns, boundary - 1e-7);
    const after = sampleWeatherFront(patterns, boundary + 1e-7);
    for (const channel of channels)
      assert.ok(Math.abs(before[channel] - after[channel]) < 1e-5, channel);
  }
  assert.deepEqual(
    sampleWeatherFront(patterns, -0.35),
    sampleWeatherFront(patterns, 2.65),
  );
  assert.deepEqual(
    sampleWeatherFront(patterns, NaN),
    sampleWeatherFront(patterns),
  );
  for (const malformed of [undefined, null, {}, []])
    assert.equal(sampleWeatherFront(malformed).phase, "fair");
  assert.equal(sampleWeatherFront([null, undefined], 0.5).phase, "fair");
});

test("bearing-dependent weather retains the shared visual front", () => {
  const front = sampleWeatherFront(patterns, 0.4);
  const local = localWeatherAtBearing({
    baseWeather: { ...baseWeather, front },
    position,
    angle: 0,
  });
  assert.equal(local.front, front);
});

test("the HUD names a fair sky for what the captain can see", () => {
  assert.equal(weatherReading("Bright"), "Bright");
  assert.equal(weatherReading("Bright", { night: 0.9 }), "Clear night");
  assert.equal(
    weatherReading("Clear", { night: 0.9, visibilityKm: 3 }),
    "Clear night",
  );
  assert.equal(weatherReading("Clear", { visibilityKm: 3 }), "Murky");
  assert.equal(
    weatherReading("Sea mist", { night: 1, visibilityKm: 2 }),
    "Sea mist",
  );
  assert.equal(weatherReading(""), "Clear");
});

test("weather patterns pass slowly with distance sailed and the calendar", () => {
  assert.equal(weatherProgress(1, 0), 0);
  assert.equal(weatherProgress(1, WEATHER_PATTERN_DISTANCE), 1);
  assert.equal(
    weatherProgress(3, 0),
    (2 * WEATHER_DAY_DRIFT) / WEATHER_PATTERN_DISTANCE,
  );
  // About half a minute of cruising (~87 world units a second) per pattern,
  // not the dozen seconds the sky used to change in.
  assert.ok(WEATHER_PATTERN_DISTANCE / 87 >= 30);
  // Malformed input never runs the sky backwards.
  assert.equal(weatherProgress(-4, -100), 0);
  assert.equal(weatherProgress("x", "y"), 0);
});

test("a calm passage keeps fair weather however the cycle turns", () => {
  const squall = {
    name: "Rain squalls",
    visibilityKm: 6.2,
    roughness: 0.5,
    front: sampleWeatherFront([{ name: "Rain squalls", roughness: 0.5 }], 0),
    extra: "kept",
  };
  const calm = calmPassageWeather(squall);
  assert.equal(calm.name, CALM_PASSAGE_WEATHER.name);
  assert.equal(calm.roughness, CALM_PASSAGE_WEATHER.roughness);
  assert.equal(calm.visibilityKm, CALM_PASSAGE_WEATHER.visibilityKm);
  assert.equal(calm.extra, "kept");
  assert.equal(calm.front.storm, 0);
  assert.equal(calm.front.rain, 0);
  assert.equal(calm.front.lightning, 0);
  // Fair weather already better than the floor is left as it is.
  const bright = calmPassageWeather({ visibilityKm: 24, roughness: 0.02 });
  assert.equal(bright.visibilityKm, 24);
  assert.equal(bright.roughness, 0.02);
  // Missing readings take the calm values.
  const empty = calmPassageWeather();
  assert.equal(empty.visibilityKm, CALM_PASSAGE_WEATHER.visibilityKm);
  assert.equal(empty.roughness, 0);
});

test("weather rainfall follows the drawn front, not the cloud ahead of it", () => {
  const patterns = [
    { name: "Fair", roughness: 0.05, visibilityKm: 12 },
    { name: "Gale", roughness: 0.6, visibilityKm: 4 },
  ];
  // Early in a squall's approach the clouds are up but no rain falls yet.
  const approach = sampleWeatherFront(patterns, 0.4);
  assert.ok(approach.cloud > 0.4);
  assert.equal(
    weatherRainfall({ name: "Fair", roughness: 0.05, front: approach }),
    0,
  );
  const squall = sampleWeatherFront(patterns, 1);
  assert.equal(weatherRainfall({ name: "Gale", front: squall }), squall.rain);
  assert.ok(squall.rain > 0.9);
  // Overcast skies alone bring no rain.
  assert.equal(weatherRainfall({ name: "Overcast", roughness: 0.1 }), 0);
  assert.equal(weatherRainfall({ name: "Light rain", roughness: 0.1 }), 0.4);
  assert.equal(weatherRainfall(), 0);
  // A front without a rain channel reads as dry.
  assert.equal(weatherRainfall({ name: "Fair", front: { cloud: 1 } }), 0);
  // Squall waters force their own downpour over a fair front.
  const fair = sampleWeatherFront([patterns[0]], 0);
  assert.equal(
    weatherRainfall({ name: "Squall waters", roughness: 0.7, front: fair }),
    1,
  );
  assert.equal(
    weatherRainfall({
      name: "Squall waters",
      roughness: 0.05,
      front: { rain: 0.3 },
    }),
    0.3,
  );
});

test("weather lightning follows the drawn strikes, not the cloud ahead", () => {
  const patterns = [
    { name: "Fair", roughness: 0.05, visibilityKm: 12 },
    { name: "Gale", roughness: 0.6, visibilityKm: 4 },
  ];
  // Clouds and rain arrive before the first strike.
  const approach = sampleWeatherFront(patterns, 0.6);
  assert.ok(approach.cloud > 0.5);
  assert.equal(weatherLightning({ name: "Fair", front: approach }), 0);
  const squall = sampleWeatherFront(patterns, 1);
  assert.equal(weatherLightning({ name: "Gale", front: squall }), 1);
  assert.equal(weatherLightning({ name: "Overcast", roughness: 0.1 }), 0);
  assert.equal(weatherLightning({ name: "Gale", roughness: 0.6 }), 1);
  assert.equal(weatherLightning(), 0);
  assert.equal(weatherLightning({ name: "Fair", front: { rain: 1 } }), 0);
  const fair = sampleWeatherFront([patterns[0]], 0);
  assert.equal(
    weatherLightning({ name: "Squall waters", roughness: 0.7, front: fair }),
    1,
  );
  assert.equal(
    weatherLightning({ name: "Squall waters", roughness: 0.3, front: fair }),
    0,
  );
});
