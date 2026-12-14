// Reading and restoring saved voyages. Saves written by every earlier
// version must keep loading, so restoreGame normalizes each field that may be
// missing or malformed. Nothing here touches the DOM or the canvas: the caller
// applies the restored ship and merchants and repaints the chart.
import { createEconomyState } from "../core/economy.js";
import { normalizeCargoLot, normalizeCargoLots } from "../core/cargo.js";
import { normalizeCrewState } from "../core/crew.js";
import { normalizeCrisisState } from "../core/crises.js";
import { normalizeDiscoveryState } from "../core/discoveries.js";
import { normalizeExplorationState } from "../core/exploration.js";
import {
  advanceFactionWars,
  FACTION_WARS,
  normalizeFactionWarState,
} from "../core/faction-wars.js";
import { normalizeFleetState } from "../core/fleet.js";
import { normalizeFortuneState } from "../core/fortune.js";
import { normalizeLegalState } from "../core/jurisdictions.js";
import { createVoyageId } from "../core/leaderboard.js";
import { normalizeLegacyState } from "../core/legacies.js";
import { normalizeTimeOfDay } from "../core/lighting.js";
import { normalizeMaritimeHazardState } from "../core/maritime-hazards.js";
import { normalizeMarketNotes } from "../core/market-memory.js";
import { clamp } from "../core/math.js";
import {
  LEGACY_SCENARIO,
  legacyScenarioInProgress,
  normalizeMerchantScenario,
  replaceRestrictedScenario,
} from "../core/merchant-scenario.js";
import { normalizeNavigationState } from "../core/navigation.js";
import { normalizeOperationsState } from "../core/operations.js";
import { parseSave } from "../core/persistence.js";
import { normalizePortProjectState } from "../core/port-projects.js";
import { normalizeQuestState } from "../core/quests.js";
import { normalizeRegionalState } from "../core/regional.js";
import {
  normalizeRivalState,
  RIVAL_CAPTAINS,
  rivalForMerchant,
} from "../core/rivals.js";
import { normalizeRumorLeads } from "../core/rumors.js";
import { normalizeSeaRaidState } from "../core/sea-raiders.js";
import { normalizeShipIdentity } from "../core/ship-identity.js";
import { normalizeShipwreckState } from "../core/shipwreck.js";
import { normalizeSpecialistState } from "../core/specialists.js";
import { recoverNavigablePosition } from "../core/startup.js";
import { normalizeCampaignCounters } from "../core/state.js";
import { SHIP_CLASSES } from "../core/upgrades.js";
import { clockTimeOfDay, normalizeClock } from "../core/voyage-time.js";
import { normalizeVoyageLedger } from "../core/voyage-ledger.js";
import { normalizeVoyageWeather } from "../core/voyage-weather.js";
import { normalizeWarehouseState } from "../core/warehouses.js";
import { merchantVesselClasses } from "../data/merchant-lanes.js";
import { restoredMerchantShipName } from "../names.js";
import { goods, HOME_PORT, ports, productionChains } from "../world-data.js";

/**
 * Reads the save under `saveKey`. A save that exists but cannot be parsed
 * (damaged, or written by a newer version) is copied to `backupKey` before
 * the next autosave can replace it. Storage errors read as "no save".
 */
export function readStoredSave(storage, { saveKey, backupKey }) {
  try {
    const serialized = storage.getItem(saveKey);
    const saved = parseSave(serialized);
    if (!saved && serialized) {
      storage.setItem(backupKey, serialized);
      return { saved: null, keptUnreadable: true };
    }
    return { saved, keptUnreadable: false };
  } catch (error) {
    console.warn("Unable to load game state.", error);
    return { saved: null, keptUnreadable: false };
  }
}

/**
 * Restores `saved.game` into `game` (in place) and normalizes it for this
 * version. Returns the ship and merchants to apply, moved onto the seeded map
 * when the save predates seeded maps.
 *
 * deps: { mapSeed, mapTransform, generateScenario(seed),
 *   applyWarOccupation(template, victor), regionalPortSpecifications(),
 *   cargoCapacities(), normalizeVoyageTimeState(), onLand(x, y), wrapX(x) }
 */
export function restoreGame(game, saved, deps) {
  const {
    mapSeed,
    generateScenario,
    applyWarOccupation,
    regionalPortSpecifications,
    cargoCapacities,
    normalizeVoyageTimeState,
  } = deps;
  Object.assign(game, saved.game);
  normalizeCampaignCounters(game);
  game.voyageLedger = normalizeVoyageLedger(saved.game.voyageLedger);
  game.marketNotes = normalizeMarketNotes(
    saved.game.marketNotes,
    ports.map((port) => port.name),
    Object.keys(goods),
  );
  game.mapSeed = mapSeed;
  // Saves from before seeded scenarios keep the iron emergency they began.
  game.scenario = replaceRestrictedScenario(
    normalizeMerchantScenario(saved.game.scenario, {
      portNames: ports.map((port) => port.name),
      goodKeys: Object.keys(goods),
      fallback: legacyScenarioInProgress(saved.game, saved.worldEvents)
        ? LEGACY_SCENARIO
        : generateScenario(mapSeed),
    }),
    {
      savedGame: saved.game,
      savedEvents: saved.worldEvents,
      replacement: () => generateScenario(mapSeed),
    },
  );
  game.laws = {
    charter: Boolean(saved.game.laws?.charter ?? saved.game.laws?.amberConvoy),
  };
  game.clock = normalizeClock({
    ...game.clock,
    timeOfDay: normalizeTimeOfDay(game.timeOfDay),
  });
  game.timeOfDay = clockTimeOfDay(game.clock.watch, game.clock.progress);
  game.firstMeridianCrossed = Boolean(game.firstMeridianCrossed);
  // Saves from before calm opening passages sail in ordinary weather.
  game.calmPassage = game.calmPassage === true;
  normalizeVoyageTimeState();
  game.windStrength = clamp(
    Number.isFinite(game.windStrength) ? game.windStrength : 0.14,
    0.08,
    0.22,
  );
  game.discoveries = normalizeDiscoveryState(game.discoveries);
  game.discoveries.rumorLeads = normalizeRumorLeads(
    game.discoveries.rumorLeads,
  );
  game.exploration = normalizeExplorationState(game.exploration);
  game.regionalCrises = normalizeCrisisState(game.regionalCrises);
  game.factionWars = normalizeFactionWarState(game.factionWars);
  // Saves from before border wars catch up silently to the campaign day.
  if (!saved.game.factionWars)
    game.factionWars = advanceFactionWars(game.factionWars, game.day, {
      standings: game.factionStanding,
      seed: game.mapSeed ?? "",
    }).state;
  for (const arc of Object.values(game.factionWars.wars))
    if (arc.phase === "settled" && arc.victor)
      applyWarOccupation(FACTION_WARS[arc.id], arc.victor);
  game.operations = normalizeOperationsState(game.operations);
  game.operations.crew = normalizeCrewState(game.operations.crew);
  game.specialists = normalizeSpecialistState(game.specialists);
  game.rivals = normalizeRivalState(game.rivals);
  game.maritimeHazards = normalizeMaritimeHazardState(game.maritimeHazards);
  game.seaRaid = normalizeSeaRaidState(game.seaRaid);
  game.voyageWeather = normalizeVoyageWeather(game.voyageWeather);
  game.legacy = normalizeLegacyState(game.legacy);
  game.quests = normalizeQuestState(saved.game.quests);
  game.legacyProgress ||= { piratesRepelled: 0 };
  game.legacyProgress.piratesRepelled = Math.max(
    0,
    Math.floor(Number(game.legacyProgress.piratesRepelled) || 0),
  );
  game.legacyProgress.fleetRevenue = Math.max(
    0,
    Math.floor(Number(game.legacyProgress.fleetRevenue) || 0),
  );
  game.legacyProgress.fleetDeliveries = Math.max(
    0,
    Math.floor(Number(game.legacyProgress.fleetDeliveries) || 0),
  );
  game.fleet = normalizeFleetState(game.fleet);
  game.shipwreck = normalizeShipwreckState(game.shipwreck);
  // Saves from before the hall of fame receive their voyage's identity now.
  if (typeof game.voyageId !== "string" || !game.voyageId)
    game.voyageId = createVoyageId();
  game.flagship = normalizeShipIdentity(saved.game.flagship, {
    day: game.day,
    piratesRepelled: game.legacyProgress.piratesRepelled,
    name: SHIP_CLASSES[game.shipUpgrades?.activeClass]?.vesselName,
  });
  game.navigation = normalizeNavigationState(
    game.navigation,
    ports.map((port) => port.name),
  );
  game.legal = normalizeLegalState(game.legal);
  game.warehouses = normalizeWarehouseState(game.warehouses);
  game.portProjects = normalizePortProjectState(game.portProjects);
  game.fortune = normalizeFortuneState(game.fortune);
  game.regionalEconomy = normalizeRegionalState(
    game.regionalEconomy,
    regionalPortSpecifications(),
    productionChains,
  );
  for (const key of Object.keys(goods)) {
    game.cargo[key] ??= 0;
    game.cargoCost[key] = Array.isArray(game.cargoCost[key])
      ? game.cargoCost[key]
      : [];
  }
  normalizeCargoLots(game, goods, "Legacy manifest", cargoCapacities());
  for (const [portName, warehouse] of Object.entries(game.warehouses))
    warehouse.lots = warehouse.lots
      .filter((lot) => goods[lot?.key])
      .map((lot, index) =>
        normalizeCargoLot(
          lot,
          lot.key,
          goods[lot.key],
          portName,
          game.day,
          index,
        ),
      );
  game.productionReports ||= {};
  const freshEconomy = createEconomyState(ports, goods);
  for (const port of ports) {
    game.economy[port.name] ||= {};
    for (const key of Object.keys(goods))
      game.economy[port.name][key] ||= freshEconomy[port.name][key];
  }
  const savedMapSeed = saved.mapSeed ?? saved.game.mapSeed;
  // Saves from before seeded maps hold positions on the authored chart.
  const mapPosition = savedMapSeed ? null : deps.mapTransform.point;
  const restored = restoreShipPosition(saved.ship, { ...deps, mapPosition });
  return {
    ...restored,
    merchants: restoreMerchants(saved.merchants, game, mapPosition),
    shortage: restoreShortage(saved.worldEvents),
    savedMapSeed,
    gameStarted: saved.gameStarted,
  };
}

/**
 * The saved ship, moved off land if the coastline it was saved beside has
 * changed. A recovered ship is anchored with its wake cleared.
 */
export function restoreShipPosition(savedShip, { mapPosition, onLand, wrapX }) {
  const ship = { ...savedShip };
  if (mapPosition) {
    const mapped = mapPosition(ship.x, ship.y);
    ship.x = mapped.x;
    ship.y = mapped.y;
    ship.trail = [];
  }
  ship.trail = Array.isArray(ship.trail) ? ship.trail : [];
  const position = recoverNavigablePosition({
    position: ship,
    fallback: { x: HOME_PORT.spawnX, y: HOME_PORT.spawnY },
    isBlocked: onLand,
    wrapX,
  });
  const recoveredFromLand = position.x !== ship.x || position.y !== ship.y;
  ship.x = position.x;
  ship.y = position.y;
  if (!Number.isFinite(ship.angle)) ship.angle = 0;
  if (!Number.isFinite(ship.speed)) ship.speed = 0;
  if (recoveredFromLand) {
    ship.speed = 0;
    ship.anchored = true;
    ship.trail = [];
  }
  return { ship, recoveredFromLand };
}

/**
 * Saved rival merchants with their current names, captains and hull classes.
 * Sightings in `game` that remember a renamed hull are carried over.
 */
export function restoreMerchants(savedMerchants, game, mapPosition = null) {
  const indexOf = (merchant) =>
    Math.max(0, (Number(merchant.id?.slice(1)) || 1) - 1);
  const merchants = savedMerchants.map((merchant) => {
    const merchantIndex = indexOf(merchant);
    const rival =
      rivalForMerchant(merchant) ||
      RIVAL_CAPTAINS[merchantIndex % RIVAL_CAPTAINS.length];
    const restored = {
      ...merchant,
      name: restoredMerchantShipName(merchant.name, merchantIndex),
      rivalId: rival?.id,
      vesselClass:
        merchant.vesselClass ||
        merchantVesselClasses[merchantIndex % merchantVesselClasses.length],
    };
    if (!mapPosition) return restored;
    const mapped = mapPosition(merchant.x, merchant.y);
    return { ...restored, x: mapped.x, y: mapped.y };
  });
  // Sightings remember the name a vessel sailed under.
  for (const merchant of merchants) {
    const sighting = game.merchantSightings?.[merchant.id];
    if (sighting && sighting.name !== merchant.name)
      sighting.name = restoredMerchantShipName(
        sighting.name,
        indexOf(merchant),
      );
  }
  return merchants;
}

/** The world shortage, read from current or pre-rename (`ironShortage`) saves. */
export function restoreShortage(worldEvents) {
  const saved = worldEvents?.shortage ?? worldEvents?.ironShortage ?? {};
  return {
    active: Boolean(saved.active),
    startDay: Number(saved.startDay) || 0,
  };
}
