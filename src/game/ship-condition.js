import {
  SHIP_CLASSES,
  calculateShipStats,
  normalizeShipUpgradeState,
} from "../core/upgrades.js";
import { averageVoyageRoughness } from "../core/voyage-weather.js";
import { cargoCompartmentCapacities } from "../core/cargo.js";
import { cargoCount as countCargo } from "../core/state.js";
import {
  componentEfficiency,
  resolveVoyageOperations,
  routePlanEffects,
  voyageProvisionStatus,
  weatherRoughness,
} from "../core/operations.js";
import { crewVoyageModifiers } from "../core/crew.js";
import { shipDamageVisuals } from "../core/ship-damage.js";
import {
  specialistVoyageModifiers,
  specialistsAboard,
} from "../core/specialists.js";

// The flagship's working condition: upgrade stats derated by component wear,
// the passage's projected wear and stores, the damage picture, and hold space.
// `ctx.now` (default performance.now) times the throttled hull projection.
export function createShipCondition(ctx) {
  const {
    contractCargoCount,
    currentWeather,
    game,
    session,
    settledVoyageWatches,
    ship,
    visibility,
  } = ctx;
  const clock = ctx.now ?? (() => performance.now());
  // Below this hull condition the sea warning tells the captain she may sink.
  const HULL_CRITICAL = 20;

  function applyShipUpgrades() {
    game.shipUpgrades = normalizeShipUpgradeState(game.shipUpgrades);
    const stats = operationalShipStats();
    game.holdMax = stats.holdMax;
    ship.maxSpeed = stats.maxSpeed;
    ship.accel = stats.accel;
    ship.turnRate = stats.turnRate;
    visibility.eyeHeightM = stats.visibilityHeightM;
    visibility.horizonKm = 3.57 * Math.sqrt(visibility.eyeHeightM);
    visibility.lastRadius = -1;
    return stats;
  }

  function operationalShipStats() {
    const stats = calculateShipStats(game.shipUpgrades);
    const components = game.operations.components;
    const rigging = componentEfficiency(components.rigging);
    const rudder = componentEfficiency(components.rudder);
    const hull = componentEfficiency(components.hull);
    stats.maxSpeed *= rigging;
    stats.accel *= Math.min(rigging, hull);
    stats.turnRate *= rudder;
    stats.stormResistance *= hull;
    stats.defense *= componentEfficiency(components.weapons);
    return stats;
  }

  // The player vessel's damage state at sea: torn sails, list, splinters,
  // smoke, and fresh repair patches all read from the modeled components. A
  // debug-menu preset overrides the read without touching the saved state.
  function shipDamageState() {
    if (session.debugDamagePreset) {
      return shipDamageVisuals(
        {
          components: session.debugDamagePreset.components,
          patchedDay: session.debugDamagePreset.patchedToday ? game.day : 0,
        },
        { seed: 0, day: game.day },
      );
    }
    return shipDamageVisuals(game.operations, { seed: 0, day: game.day });
  }

  // The wear, stores and crew strain of the passage so far, priced as docking
  // will settle them. Pure: the HUD previews it at sea without changing state.
  function passageWear(distance, watches) {
    const routePlan = routePlanEffects(game.operations.routePlan);
    const stats = operationalShipStats();
    const crewModifiers = crewVoyageModifiers(game.operations.crew);
    stats.stormResistance *= crewModifiers.stormResistance;
    stats.defense += crewModifiers.defense;
    // Wear reflects the whole passage, not the weather over the harbor.
    const roughness = weatherRoughness(
      {
        roughness: averageVoyageRoughness(
          game.voyageWeather,
          currentWeather().roughness,
        ),
      },
      stats.stormResistance,
    );
    const specialistModifiers = specialistVoyageModifiers(
      specialistsAboard(game),
    );
    const operations = resolveVoyageOperations(game.operations, {
      distance: distance * specialistModifiers.distanceMultiplier,
      watches,
      roughness,
      routePlan: routePlan.id,
      stats: {
        ...stats,
        provisionMultiplier: specialistModifiers.provisionMultiplier,
        crewProvisionMultiplier: crewModifiers.provisionMultiplier,
        damageMultiplier: specialistModifiers.damageMultiplier,
        moraleLossMultiplier: specialistModifiers.moraleLossMultiplier,
      },
    });
    return { operations, roughness };
  }

  // Docking settles a passage only past this distance, so a ship that weighs
  // anchor and returns pays no voyage costs.
  const PASSAGE_SETTLE_DISTANCE = 35;

  // Hull as it will stand on arrival, once the passage's wear is settled, so the
  // sea HUD does not read healthier than the ship will be at the quay. Sampled a
  // few times a second: the projection changes only with distance and weather.
  const PASSAGE_HULL_SAMPLE_MS = 400;

  let passageSample = { at: -Infinity, operations: null, base: null };

  // The ship's operations (components and overall condition) as they will
  // stand at landfall, or null in port or before a passage counts.
  function projectedPassageOperations() {
    if (
      session.currentPort ||
      game.departedFromPort === null ||
      game.voyageDistance <= PASSAGE_SETTLE_DISTANCE
    )
      return null;
    const now = clock();
    // Damage taken since the last sample (a fight, a grounding, a repair)
    // invalidates it at once, so the HUD never shows the hull as it was.
    const base = Number(game.operations.components?.hull) || 0;
    if (
      now - passageSample.at < PASSAGE_HULL_SAMPLE_MS &&
      passageSample.base === base
    )
      return passageSample.operations;
    const { operations } = passageWear(
      game.voyageDistance,
      settledVoyageWatches(),
    );
    passageSample = { at: now, operations: operations.operations, base };
    return passageSample.operations;
  }

  function projectedPassageHull() {
    const operations = projectedPassageOperations();
    return operations ? operations.components.hull : null;
  }

  // Hull percentage for the sea HUD, honoring any debug damage override.
  function hullConditionReadout() {
    if (session.debugDamagePreset)
      return session.debugDamagePreset.components.hull;
    // During a duel, show the hull as it will stand once the damage taken so
    // far is applied (broadsideResult subtracts the points lost).
    const duelLoss = session.broadside
      ? Math.max(
          0,
          Math.round(
            session.broadside.player.maxHull - session.broadside.player.hull,
          ),
        )
      : 0;
    // At sea, include the wear the passage will settle on arrival.
    const hull =
      projectedPassageHull() ?? (Number(game.operations.components?.hull) || 0);
    return Math.round(Math.max(0, Math.min(100, hull - duelLoss)));
  }

  function activeShipClass() {
    return SHIP_CLASSES[game.shipUpgrades.activeClass];
  }

  function cargoCapacities() {
    return cargoCompartmentCapacities(game.holdMax, {
      concealedLocker: game.shipUpgrades.equipped.cargo === "smugglers-lockers",
    });
  }

  function cargoCount() {
    return countCargo(game, contractCargoCount());
  }

  // Stores are settled at landfall; this previews that bill while underway.
  function seaProvisionStatus() {
    if (game.departedFromPort === null || ship.anchored || session.currentPort)
      return null;
    const stats = operationalShipStats();
    const crewModifiers = crewVoyageModifiers(game.operations.crew);
    const specialistModifiers = specialistVoyageModifiers(
      specialistsAboard(game),
    );
    return voyageProvisionStatus(
      game.operations.provisions,
      settledVoyageWatches(),
      {
        ...stats,
        routePlan: game.operations.routePlan,
        provisionMultiplier: specialistModifiers.provisionMultiplier,
        crewProvisionMultiplier: crewModifiers.provisionMultiplier,
        moraleLossMultiplier: specialistModifiers.moraleLossMultiplier,
      },
    );
  }

  // Short rations bite as the stores give out, not only at landfall: morale
  // falls watch by watch while the crew goes hungry, and docking settles only
  // what the passage has not already taken.
  function chargeSeaHunger() {
    const stores = seaProvisionStatus();
    if (!stores) return 0;
    const due = stores.moralePenalty - game.operations.hungerCharged;
    if (!(due > 0)) return 0;
    game.operations.hungerCharged = stores.moralePenalty;
    game.operations.morale = Math.max(0, game.operations.morale - due);
    return due;
  }

  return {
    HULL_CRITICAL,
    chargeSeaHunger,
    PASSAGE_SETTLE_DISTANCE,
    activeShipClass,
    applyShipUpgrades,
    cargoCapacities,
    cargoCount,
    hullConditionReadout,
    operationalShipStats,
    passageWear,
    projectedPassageOperations,
    seaProvisionStatus,
    shipDamageState,
  };
}
