import assert from "node:assert/strict";
import test from "node:test";
import { createChartMarkingsRendering } from "../src/chart-markings-rendering.js";
import { createHarborLightRendering } from "../src/harbor-light-rendering.js";
import { createRoughSeaParticles } from "../src/rendering.js";
import { createAlphaPalette } from "../src/style-palette.js";
import { createTradeWorldRendering } from "../src/trade-world-rendering.js";
import { HOME_PORT, roughSeas } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

// A 2D context that records every drawing call by name.
function recordingContext() {
  const calls = [];
  return new Proxy(
    { calls },
    {
      get(object, key) {
        if (key in object) return object[key];
        if (key === "measureText")
          return (text) => ({ width: text.length * 7 });
        if (/^create.*Gradient$/.test(key))
          return () => ({ addColorStop() {} });
        return (...args) => calls.push([key, ...args]);
      },
    },
  );
}
const named = (c, name) => c.calls.filter(([call]) => call === name);

function chartWorld(overrides = {}) {
  const world = getTestWorld();
  world.camera.x = world.ship.x;
  world.camera.y = world.ship.y;
  const sight = { explored: true, visible: true, inView: true };
  const deps = {
    ...world,
    view: { vw: 1280, vh: 800 },
    isWorldCircleInViewport: () => sight.inView,
    isWorldPointExplored: () => sight.explored,
    pointCurrentlyVisible: () => sight.visible,
    nearestWrappedX: (x) => x,
    portAccentColor: () => "#a33",
    portLabelWidth: (c, name) => name.length * 8 + 20,
    roughSeaParticles: createRoughSeaParticles(roughSeas, () => false),
    roughSeaCrestStyle: createAlphaPalette("249,232,184", 0.1, 0.3),
    roughSeaShadowStyle: createAlphaPalette("57,61,47", 0.12, 0.23),
    ...overrides,
  };
  return { world, deps, sight };
}

test("port labels appear only for charted harbors in view", () => {
  const { deps, sight } = chartWorld();
  const markings = createChartMarkingsRendering(deps);
  const c = recordingContext();
  markings.drawPortLabels(c, 1, 1);
  const labelled = named(c, "fillText").map(([, text]) => text);
  assert.ok(labelled.includes(HOME_PORT.name), "the home port, at the ship");

  sight.explored = false;
  const hidden = recordingContext();
  markings.drawPortLabels(hidden, 1, 1);
  assert.deepEqual(named(hidden, "fillText"), []);
});

test("rough seas are hatched and animated where they are in view", () => {
  const { deps, sight } = chartWorld();
  const markings = createChartMarkingsRendering(deps);
  const c = recordingContext();
  markings.drawNavigationalHazards(c, 1);
  assert.equal(named(c, "ellipse").length, roughSeas.length);
  const waves = recordingContext();
  markings.drawAnimatedRoughSeas(waves, 1000, 1, 0.5);
  assert.ok(waves.calls.length > roughSeas.length);

  sight.inView = false;
  const away = recordingContext();
  markings.drawNavigationalHazards(away, 1);
  markings.drawAnimatedRoughSeas(away, 1000, 1);
  assert.deepEqual(named(away, "ellipse"), []);
});

test("a trading post flies the house flag", () => {
  const { deps } = chartWorld();
  const c = recordingContext();
  createChartMarkingsRendering(deps).drawTradingPostFlag(c, 2);
  assert.ok(named(c, "quadraticCurveTo").length > 0);
});

test("harbor lights burn only at night, in sight", () => {
  // The glow stamp is painted once onto an offscreen canvas.
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({ getContext: () => recordingContext() }),
  };
  const drawn = [];
  const { deps, sight } = chartWorld({
    chartPortArt: { drawLights: (...args) => drawn.push(args) },
    portMiniaturePlacements: new Map(),
    seaRendering: { drawReflections: () => {} },
  });
  const lights = createHarborLightRendering(deps);
  const day = recordingContext();
  lights.drawHarborLights(day, { night: 0, storm: 0 }, 1, 0, 0);
  assert.deepEqual(day.calls, []);
  const night = recordingContext();
  lights.drawHarborLights(night, { night: 0.9, storm: 0 }, 1, 0, 0);
  assert.ok(night.calls.length > 0);
  sight.visible = false;
  const fogged = recordingContext();
  lights.drawHarborLights(fogged, { night: 0.9, storm: 0 }, 1, 0, 0);
  assert.ok(fogged.calls.length < night.calls.length);
  if (originalDocument === undefined) delete globalThis.document;
  else globalThis.document = originalDocument;
});

test("the trade world draws traffic the captain can see", () => {
  const merchants = [];
  const { world, deps } = chartWorld({
    chartPortArt: { beginFrame() {}, draw() {} },
    portMiniaturePlacements: new Map(),
    seaField: getTestWorld().seaField,
    offshoreFleetPlans: new Map(),
    fishingGrounds: [],
    drawMerchantShip: (c, merchant) => merchants.push(merchant.id),
    drawTradingPostFlag: () => {},
    getInterpolatedWeather: () => world.currentWeather(),
    harborEvolution: () => ({ stage: 0 }),
    portSeason: () => "spring",
    planCourse: () => null,
    seasonalWorldRendering: { biomeAt: () => "temperate" },
    siteMarkerRendering: { draw() {} },
    merchantVisible: () => true,
  });
  world.initializeMerchantShips();
  deps.merchantShips = world.merchantShips;
  const rendering = createTradeWorldRendering(deps);
  const lighting = { night: 0, storm: 0, ambient: 1 };
  rendering.drawDynamicTradeWorld(recordingContext(), 1, 0, lighting);
  assert.ok(merchants.length > 0, "merchants drawn");
});
