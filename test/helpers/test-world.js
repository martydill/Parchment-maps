// A seeded game world wired from the real src/game modules, for tests of
// modules that depend on several others. Building it transforms the shared
// world data in place, which is safe because every test file runs in its own
// process; build it once per file with `getTestWorld()`.
import { createMapTransform } from "../../src/core/map-generation.js";
import { LEGACY_SCENARIO } from "../../src/core/merchant-scenario.js";
import { createMerchantRoutePaths } from "../../src/data/merchant-lanes.js";
import { createEncounterState } from "../../src/core/encounters.js";
import { createWrappedPolygonLookup } from "../../src/core/geometry.js";
import { createCalendar } from "../../src/game/calendar.js";
import { createCampaign } from "../../src/game/campaign.js";
import { createConditions } from "../../src/game/conditions.js";
import { createContractsFlow } from "../../src/game/contracts-flow.js";
import { createEconomySetup } from "../../src/game/economy-setup.js";
import { createExplorationFlow } from "../../src/game/exploration-flow.js";
import { createIntelFlow } from "../../src/game/intel-flow.js";
import { createMarket } from "../../src/game/market.js";
import { createPortActions } from "../../src/game/port-actions.js";
import { createRivalActions } from "../../src/game/rival-actions.js";
import { createRoutePlanning } from "../../src/game/route-planning.js";
import { createSeaThreats } from "../../src/game/sea-threats.js";
import { createShipCondition } from "../../src/game/ship-condition.js";
import { createShipwreckFlow } from "../../src/game/shipwreck-flow.js";
import { createTraffic } from "../../src/game/traffic.js";
import { createUnderway, MAP_MARGIN } from "../../src/game/underway.js";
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
  const onLand = createWrappedPolygonLookup(
    lands.map(({ poly }) => poly),
    WORLD.w,
  );
  return { mapTransform, WORLD, navigation, lanes, councils, onLand };
}

/**
 * A fresh campaign on the shared seeded world. `overrides` replaces any
 * dependency (for example a stubbed `scenario`).
 */
export function getTestWorld(overrides = {}) {
  built ??= buildWorld();
  const { WORLD, navigation, lanes, mapTransform, councils, onLand } = built;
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
    settledVoyageWatches: () => deps.settledVoyageWatches(),
    generateScenario: () => LEGACY_SCENARIO,
    queueNotice: (text, seconds) => effects.log.queued.push({ text, seconds }),
    refreshOpenShipPanel: () => {},
    revealContractDestination: () => {},
    // Browser-side state and drawing app.js would provide.
    MAP_MARGIN,
    onLand,
    camera: { x: 0, y: 0, zoom: 1 },
    encounters: createEncounterState(),
    merchantShips: [],
    automationConfig: null,
    reducedMotion: { matches: true },
    storage: createMemoryStorage(),
    readInput: () => ({ active: false, desiredAngle: 0, power: 0 }),
    localSeaIce: () => ({ exposure: 0, speedMultiplier: 1 }),
    isWorldPointExplored: () => false,
    isWorldCircleInViewport: () => true,
    fundedLighthousePositions: () => [],
    briskPassageDays: (days) => days,
    combatCargoValue: () => 0,
    encounterRollLike: () => 0.5,
    modalPanelOpen: () => false,
    combatReportOpen: () => false,
    encounterTitleShowing: () => false,
    now: () => 0,
    ...uiCalls(effects.log),
    ...overrides,
  };
  // Modules read a dependency once, when they are created; one defined by a
  // module installed later is reached through a forwarding function.
  const ctx = new Proxy(deps, {
    get: (target, key) =>
      key in target ? target[key] : (...args) => target[key](...args),
  });
  // Each module's functions join the dependencies; overrides always win.
  const install = (create) => Object.assign(deps, create(ctx), overrides);
  install(createCampaign);
  install(createConditions);
  install(createShipCondition);
  install(createEconomySetup);
  deps.initializeCargoState();
  deps.initializeEconomy();
  install(createMarket);
  install(createRoutePlanning);
  install(createCalendar);
  install(createPortActions);
  install(createContractsFlow);
  install(createIntelFlow);
  install(createExplorationFlow);
  install(createRivalActions);
  install(createTraffic);
  install(createShipwreckFlow);
  install(createSeaThreats);
  install(createUnderway);
  return { ...deps, effects, game, ship, session, visibility };
}

/** A localStorage stand-in whose writes report success, as app.js's does. */
export function createMemoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => (items.set(key, String(value)), true),
    removeItem: (key) => items.delete(key),
  };
}

// The panel, HUD and save calls the game modules make, recorded by name.
const UI_CALLS = [
  "saveGameState",
  "updateHud",
  "renderPortSystems",
  "renderShipPanel",
  "renderLedger",
  "showIntelReport",
  "closeExpeditionPanel",
  "openCombatReport",
  "openDiscoveryDetails",
  "revealExplorationSurvey",
  "hideMessage",
  "showShipwreck",
  "openCombatEncounter",
  "startEncounterIntro",
  "updateBroadside",
  "revealCurrentView",
];

function uiCalls(log) {
  log.ui = [];
  return Object.fromEntries(
    UI_CALLS.map((name) => [name, (...args) => log.ui.push({ name, args })]),
  );
}
