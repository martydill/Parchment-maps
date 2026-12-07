// A seeded game world wired from the real src/game modules, for tests of
// modules that depend on several others. Building it transforms the shared
// world data in place, which is safe because every test file runs in its own
// process; build it once per file with `getTestWorld()`.
import { createMapTransform } from "../../src/core/map-generation.js";
import { LEGACY_SCENARIO } from "../../src/core/merchant-scenario.js";
import { createMerchantRoutePaths } from "../../src/data/merchant-lanes.js";
import { createConditions } from "../../src/game/conditions.js";
import { createEconomySetup } from "../../src/game/economy-setup.js";
import { createMarket } from "../../src/game/market.js";
import { createRoutePlanning } from "../../src/game/route-planning.js";
import { createShipCondition } from "../../src/game/ship-condition.js";
import {
  bakeMerchantLanes,
  buildNavigation,
  transformWorldData,
} from "../../src/game/world-setup.js";
import { lands, ports, worldShoals } from "../../src/world-data.js";
import { createEffects, createFixture } from "./game-fixture.js";

export const TEST_SEED = "test-world";
let built = null;

function buildWorld() {
  const mapTransform = createMapTransform(TEST_SEED);
  const WORLD = { w: mapTransform.width, h: mapTransform.height };
  const mapPoint = transformWorldData(mapTransform);
  const navigation = buildNavigation({ lands, shoals: worldShoals, ...WORLD });
  const { lanes } = bakeMerchantLanes(
    createMerchantRoutePaths(),
    mapPoint,
    navigation.seaField,
  );
  return { mapTransform, WORLD, navigation, lanes };
}

const wrap = (x, w) => ((x % w) + w) % w;

/**
 * A fresh campaign on the shared seeded world. `overrides` replaces any
 * dependency (for example a stubbed `scenario`).
 */
export function getTestWorld(overrides = {}) {
  built ??= buildWorld();
  const { WORLD, navigation, lanes, mapTransform } = built;
  const fixture = createFixture({ WORLD });
  const { game, ship, session, visibility } = fixture;
  const effects = createEffects();
  const worldEvents = { shortage: { active: false, startDay: 0 } };
  const deps = {
    ...fixture,
    ...effects,
    mapTransform,
    mapSeed: TEST_SEED,
    worldEvents,
    merchantRoutePaths: lanes,
    passageDistances: new Map(),
    ...navigation,
    contractCargoCount: () => 0,
    settledVoyageWatches: () => 0,
    scenario: () => game.scenario || LEGACY_SCENARIO,
    generateScenario: () => LEGACY_SCENARIO,
    getPortByName: (name) => ports.find((port) => port.name === name),
    dominantFaction: (port) =>
      port.factions.slice().sort((a, b) => b.influence - a.influence)[0],
    guildStanding: () =>
      game.factionStanding[(game.scenario || LEGACY_SCENARIO).faction] || 0,
    wrapX: (x) => wrap(x, WORLD.w),
    wrappedDistance(x1, y1, x2, y2) {
      const dx = Math.abs(wrap(x1, WORLD.w) - wrap(x2, WORLD.w));
      return Math.hypot(Math.min(dx, WORLD.w - dx), y1 - y2);
    },
    ...overrides,
  };
  Object.assign(deps, createConditions(deps));
  Object.assign(deps, createShipCondition(deps));
  Object.assign(deps, createEconomySetup(deps));
  deps.initializeCargoState();
  deps.initializeEconomy();
  Object.assign(deps, createMarket(deps));
  Object.assign(deps, createRoutePlanning(deps));
  Object.assign(deps, overrides);
  return { ...deps, effects, game, ship, session, visibility };
}
