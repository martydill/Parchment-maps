import { clamp } from "../core/math.js";
import { hazardImpactStrength } from "../core/impact.js";
import { EARLY_GRACE_DAYS } from "../core/early-voyage.js";
import {
  SHIP_COMPONENTS,
  applyComponentDamage,
  combatEnemyProfile,
  routePlanEffects,
} from "../core/operations.js";
import {
  advanceRaider,
  earlyRaidShelter,
  raidChance,
  rollRaiderStrength,
  spawnRaider,
} from "../core/sea-raiders.js";
import { findSeaPath, segmentClear, smoothSeaPath } from "../core/navfield.js";
import { goods } from "../world-data.js";
import {
  recordRaiderEvaded,
  recordStormWeathered,
} from "../core/ship-identity.js";
import { resolveUnderwayHazard } from "../core/maritime-hazards.js";
import { shipSpeedKnots } from "../core/sailing.js";
import { syncCargoCounts } from "../core/cargo.js";
import { recordVoyageEntry } from "../core/voyage-ledger.js";

export function createSeaThreats(ctx) {
  const {
    MAP_MARGIN,
    WORLD,
    addNews,
    announceHonors,
    checkFlagshipFoundering,
    combatCargoValue,
    currentVisibilityKm,
    encounterRollLike,
    encounters,
    game,
    hostileRiskBetween,
    onLand,
    openCombatEncounter,
    operationalShipStats,
    playCue = () => {},
    jolt = () => {},
    seaField,
    seamanshipBonus,
    session,
    ship,
    showMessage,
    startEncounterIntro,
    updateHud,
  } = ctx;
  function raiderEncounter(raider) {
    return {
      id: `raider:${raider.seed}`,
      kind: "raider",
      name: combatEnemyProfile(raider.seed, raider.attackStrength).label,
      caption: "Hostile sails turn toward you. Prepare to run.",
      x: raider.x,
      y: raider.y,
    };
  }

  function raiderRouteToward(from, to) {
    const path = findSeaPath(seaField, from.x, from.y, to.x, to.y, {
      maxNodes: 6000,
    });
    return path ? smoothSeaPath(seaField, path).slice(1) : null;
  }

  function raiderOpenWater(x, y) {
    return (
      y > MAP_MARGIN + 20 && y < WORLD.h - MAP_MARGIN - 20 && !onLand(x, y)
    );
  }

  // Where a raider may first appear: open water with room for her hull all
  // round, so she is never drawn over a coast.
  const RAIDER_HULL_ROOM = 22;

  function raiderSpawnWater(x, y) {
    if (!raiderOpenWater(x, y)) return false;
    for (let step = 0; step < 8; step++) {
      const angle = (step * Math.PI) / 4;
      if (
        onLand(
          x + Math.cos(angle) * RAIDER_HULL_ROOM,
          y + Math.sin(angle) * RAIDER_HULL_ROOM,
        )
      )
        return false;
    }
    return true;
  }

  function updateSeaRaid(dt) {
    if (session.pendingEncounterCombat) return;
    if (
      !game.seaRaid.checkedThisVoyage &&
      game.departedFromPort &&
      game.voyageDistance > 240
    ) {
      game.seaRaid.checkedThisVoyage = true;
      const destination =
        game.navigation.destination || game.activeContracts[0]?.destination;
      const risk = destination
        ? hostileRiskBetween(game.departedFromPort, destination)
        : 0.2;
      const seed =
        game.day * 23 +
        game.departedFromPort.length * 17 +
        Math.round(ship.x / 200) * 7 +
        Math.round(ship.y / 200);
      const chance = raidChance({
        risk,
        cargoValue: combatCargoValue(),
        deterrence: routePlanEffects(game.operations.routePlan)
          .hostileRiskMultiplier,
        shelter: earlyRaidShelter({
          day: game.day,
          completedContracts: game.completedContracts,
          graceDays: EARLY_GRACE_DAYS,
        }),
      });
      if (encounterRollLike(seed) < chance) {
        game.seaRaid.raider = spawnRaider({
          player: ship,
          worldWidth: WORLD.w,
          isOpen: raiderSpawnWater,
          seed,
          attackStrength: rollRaiderStrength(encounterRollLike(seed + 1), {
            day: game.day,
            completedContracts: game.completedContracts,
          }),
        });
        if (game.seaRaid.raider)
          showMessage(
            "LOOKOUT · An unfamiliar sail lies ahead. Change course or prepare to run.",
            5,
          );
      }
    }
    const raider = game.seaRaid.raider;
    if (!raider) return;
    const sightRange = Math.max(100, currentVisibilityKm() * 20);
    const result = advanceRaider({
      raider,
      player: ship,
      dt,
      worldWidth: WORLD.w,
      sightRange,
      hasSight: segmentClear(seaField, raider.x, raider.y, ship.x, ship.y),
      isOpen: raiderOpenWater,
    });
    game.seaRaid.raider = result.raider;
    if (result.event === "spotted") {
      startEncounterIntro(raiderEncounter(result.raider));
      showMessage(
        "RAIDER · Hostile sails turn toward you! Steer away to escape.",
        4,
      );
    } else if (result.event === "caught") {
      const stats = operationalShipStats();
      stats.defense += routePlanEffects(game.operations.routePlan).defenseBonus;
      const encounter = {
        encountered: true,
        attackStrength: raider.attackStrength,
        seed: raider.seed,
      };
      if (encounters.active?.kind !== "raider")
        startEncounterIntro(raiderEncounter(raider));
      if (encounters.active) {
        game.seaRaid.raider = raider;
        session.pendingEncounterCombat = { encounter, stats };
      } else openCombatEncounter(encounter, stats);
    } else if (result.event === "escaped") {
      showMessage("RAIDER EVADED · The hostile ship falls behind.", 4);
      addNews(
        "Raider evaded",
        "Your course and seamanship shook a hostile ship at sea.",
      );
      announceHonors(recordRaiderEvaded(game.flagship, { day: game.day }));
    } else if (result.raider?.mode === "chase" && !encounters.active) {
      startEncounterIntro(raiderEncounter(result.raider));
    }
  }

  function resolveUnderwayDanger(type, exposure, speed, label) {
    const result = resolveUnderwayHazard({
      type,
      exposure,
      speed,
      seamanship: seamanshipBonus(),
      stormResistance: operationalShipStats().stormResistance,
    });
    if (!result) return false;
    game.operations = applyComponentDamage(
      game.operations,
      result.componentDamage,
    ).operations;
    game.operations.morale = clamp(
      game.operations.morale + result.moraleChange,
      0,
      100,
    );
    ship.speed *= result.speedMultiplier;
    // The blow lands on screen and in the ear as well as in the ledger.
    jolt(hazardImpactStrength(result.componentDamage));
    playCue("impact");
    let cargoText = "";
    if (
      game.cargoLots.length &&
      encounterRollLike(game.day + game.voyageDistance + exposure * 100) <
        result.cargoLossRisk
    ) {
      const lost = game.cargoLots.shift();
      syncCargoCounts(game, goods);
      // The voyage receipt counts cargo lost at sea, as it does seized cargo.
      recordVoyageEntry(game.voyageLedger, "cargoLost", lost.cost);
      cargoText = ` A lot of ${goods[lost.key].name} was lost overboard.`;
    }
    const damage = Object.entries(result.componentDamage)
      .filter(([, amount]) => amount > 0)
      .map(([key, amount]) => `${SHIP_COMPONENTS[key].label} -${amount}`)
      .join(", ");
    addNews(result.outcome, `${label}: ${damage}.${cargoText}`);
    // Lost cargo is a real cost, so say it where the captain is looking,
    // not only in the ledger's news.
    showMessage(
      `${result.outcome.toUpperCase()} · ${damage}${cargoText ? ` ·${cargoText}` : ""}`,
      cargoText ? 5 : 4,
    );
    if (checkFlagshipFoundering(`${label} stove in her hull.`)) return true;
    if (type === "storm")
      announceHonors(
        recordStormWeathered(game.flagship, {
          day: game.day,
          label,
          detail: `${damage}.${cargoText}`,
          hullAfter: game.operations.components.hull,
        }),
      );
    updateHud();
    return true;
  }

  // Hazards only harm a ship above their safe speed, so say whether the
  // current speed already clears it.
  function hazardSpeedAdvice(safeSpeed) {
    const limit = shipSpeedKnots(safeSpeed).toFixed(1);
    return ship.speed <= safeSpeed
      ? `speed safe below ${limit} knots`
      : `slow below ${limit} knots or steer clear`;
  }

  return {
    hazardSpeedAdvice,
    raiderEncounter,
    raiderOpenWater,
    raiderRouteToward,
    raiderSpawnWater,
    resolveUnderwayDanger,
    updateSeaRaid,
  };
}
