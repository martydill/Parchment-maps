// A seeded game world wired from the real src/game modules, for tests of
// modules that depend on several others. Building it transforms the shared
// world data in place, which is safe because every test file runs in its own
// process; build it once per file with `getTestWorld()`.
import { createMapTransform } from "../../src/core/map-generation.js";
import { LEGACY_SCENARIO } from "../../src/core/merchant-scenario.js";
import { createMerchantRoutePaths } from "../../src/data/merchant-lanes.js";
import { createCalendar } from "../../src/game/calendar.js";
import { createCampaign } from "../../src/game/campaign.js";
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
  // Campaigns shift harbor-council influence on the shared port records;
  // each test world starts again from the councils as built.
  const councils = ports.map((port) => structuredClone(port.factions));
  return { mapTransform, WORLD, navigation, lanes, councils };
}

/**
 * A fresh campaign on the shared seeded world. `overrides` replaces any
 * dependency (for example a stubbed `scenario`).
 */
export function getTestWorld(overrides = {}) {
  built ??= buildWorld();
  const { WORLD, navigation, lanes, mapTransform, councils } = built;
  ports.forEach((port, index) => {
    port.factions = structuredClone(councils[index]);
  });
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
    settledVoyageWatches: () => deps.settledVoyageWatches(),
    generateScenario: () => LEGACY_SCENARIO,
    queueNotice: (text, seconds) => effects.log.queued.push({ text, seconds }),
    refreshOpenShipPanel: () => {},
    revealContractDestination: () => {},
    trackRivalShips: () => {},
    ...overrides,
  };
  // Each module's functions join the dependencies; overrides always win.
  const install = (module) => Object.assign(deps, module, overrides);
  install(createCampaign(deps));
  install(createConditions(deps));
  install(createShipCondition(deps));
  install(createEconomySetup(deps));
  deps.initializeCargoState();
  deps.initializeEconomy();
  install(createMarket(deps));
  install(createRoutePlanning(deps));
  install(createCalendar(deps));
  return { ...deps, effects, game, ship, session, visibility };
}
