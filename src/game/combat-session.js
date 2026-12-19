import { clamp } from "../core/math.js";
import {
  SHIP_COMPONENTS,
  applyComponentDamage,
  combatActionOdds,
  combatEnemyProfile,
  resolveCombatAction,
} from "../core/operations.js";
import {
  adjustSpecialistLoyalty,
  specialistCombatBonus,
  specialistPower,
  specialistsAboard,
} from "../core/specialists.js";
import { broadsideGunCount } from "../core/broadside.js";
import { combatAftermath } from "../core/combat-aftermath.js";
import { formatCrowns } from "../core/economy.js";
import { goods } from "../world-data.js";
import { isFoundering } from "../core/shipwreck.js";
import { recordBattle } from "../core/ship-identity.js";
import { recordVoyageEntry } from "../core/voyage-ledger.js";
import { syncCargoCounts } from "../core/cargo.js";
import { crewVoyageModifiers, woundCrewInBattle } from "../core/crew.js";

// The rules of a sea encounter between the flee, parley, surrender and fight
// choices: the odds each choice is offered at, what the chosen one costs, and
// the record it leaves. The combat panel and the duel draw from these.
export function createCombatSession(ctx) {
  const { addNews, announceHonors, currentWeather, game, session, ship } = ctx;
  // Opens the encounter: the crew's fighting quality counts here as it does
  // in the register and in duels with rivals.
  function beginCombat(encounter, shipStats) {
    const stats = {
      ...shipStats,
      defense:
        shipStats.defense + crewVoyageModifiers(game.operations.crew).defense,
    };
    const seed =
      encounter.seed ?? game.day + (game.departedFromPort?.length || 0) + 31;
    const profile = combatEnemyProfile(seed, encounter.attackStrength);
    session.pendingCombat = { encounter, stats, profile, seed };
    // Whatever the captain chooses, the harbor pilot's watch is over: left
    // aboard, he would take the helm again once the fight is settled.
    session.harborPilot = null;
    return session.pendingCombat;
  }

  function resolveChosenAction(action) {
    return resolveCombatAction(combatActionOptions(action));
  }

  function endCombat() {
    session.pendingCombat = null;
    game.seaRaid.raider = null;
  }

  function encounterRollLike(seed) {
    const value = Math.sin(Number(seed || 0) * 12.9898) * 43758.5453;
    return value - Math.floor(value);
  }

  function combatCargoValue() {
    return game.cargoLots.reduce(
      (sum, lot) => sum + (goods[lot.key]?.base || 0),
      0,
    );
  }

  function combatLocationAdvantage() {
    const weather = currentWeather(ship.angle);
    let advantage = 0;
    if (weather.visibilityKm < 8) advantage += 0.04;
    if ((weather.roughness || 0) > 0.35) advantage += 0.03;
    if (session.nearPort && session.nearPort === session.currentPort)
      advantage += 0.03;
    return advantage;
  }

  function combatOfficerBonus(action) {
    if (action === "fight")
      return specialistPower(specialistsAboard(game), "gunner") * 0.42;
    if (action === "flee")
      return specialistPower(specialistsAboard(game), "navigator") * 0.28;
    if (action === "parley")
      return specialistPower(specialistsAboard(game), "factor") * 0.32;
    if (action === "surrender")
      return specialistPower(specialistsAboard(game), "purser") * 0.18;
    return 0;
  }

  function combatOfficerNote(action) {
    if (
      action === "fight" &&
      specialistPower(specialistsAboard(game), "gunner") > 0
    )
      return "Gunner steadies the batteries";
    if (
      action === "flee" &&
      specialistPower(specialistsAboard(game), "navigator") > 0
    )
      return "Navigator finds broken water";
    if (
      action === "parley" &&
      specialistPower(specialistsAboard(game), "factor") > 0
    )
      return "Factor bargains down the ransom";
    if (
      action === "surrender" &&
      specialistPower(specialistsAboard(game), "purser") > 0
    )
      return "Purser hides the strongbox";
    return "";
  }

  function prizedCargoLot(profile) {
    if (!game.cargoLots.length) return null;
    const preferred = profile.cargoPreference || [];
    return (
      preferred
        .map((key) => game.cargoLots.find((lot) => lot.key === key))
        .find(Boolean) ||
      [...game.cargoLots].sort(
        (a, b) => (goods[b.key]?.base || 0) - (goods[a.key]?.base || 0),
      )[0]
    );
  }

  function removeCombatCargo(profile) {
    const lot = prizedCargoLot(profile);
    if (!lot) return null;
    game.cargoLots = game.cargoLots.filter((item) => item.id !== lot.id);
    syncCargoCounts(game, goods);
    return lot;
  }

  function combatActionOptions(action) {
    return {
      action,
      attackStrength: session.pendingCombat.encounter.attackStrength,
      defense:
        session.pendingCombat.stats.defense +
        specialistCombatBonus(specialistsAboard(game)),
      maxSpeed: session.pendingCombat.stats.maxSpeed,
      morale: game.operations.morale,
      coins: game.coins,
      seed: session.pendingCombat.seed,
      profile: session.pendingCombat.profile,
      cargoValue: combatCargoValue(),
      officerBonus: combatOfficerBonus(action),
      locationAdvantage: combatLocationAdvantage(),
    };
  }

  function previewCombatAction(action) {
    return resolveCombatAction(combatActionOptions(action));
  }

  // Gambles show their odds and both branches; only certain outcomes are
  // described as settled, so the tooltip never reveals this encounter's roll.
  function describeCombatPreview(action) {
    const { chance, success, failure } = combatActionOdds(
      combatActionOptions(action),
    );
    const settled = failure ? (success ? null : failure) : success;
    if (settled)
      return {
        description: settled.preview,
        consequence: describeCombatConsequence(action, settled),
      };
    const percent = Math.round(chance * 100);
    const goal = action === "flee" ? "break pursuit" : "repel the raiders";
    return {
      description: `About a ${percent}% chance to ${goal}. If it fails: ${failure.preview}`,
      consequence: `${percent}%: ${describeCombatConsequence(action, success, false)}  ·  ${100 - percent}%: ${describeCombatConsequence(action, failure)}`,
    };
  }

  function broadsidePreviewGuns() {
    return broadsideGunCount(
      session.pendingCombat.stats.defense +
        specialistCombatBonus(specialistsAboard(game)),
      game.operations.components?.weapons,
    );
  }

  function describeCombatConsequence(action, result, withNotes = true) {
    const outcomeLabels = {
      escaped: "Escapes",
      caught: "Caught",
      parleyed: "Pays them off",
      repelled: "Repels boarders",
      boarded: "Boarded",
      surrendered: "Surrenders",
    };
    const parts = [outcomeLabels[result.outcome] ?? result.outcome];
    const damage = Object.entries(result.componentDamage || {})
      .filter(([, amount]) => amount > 0)
      .map(
        ([key, amount]) => `${SHIP_COMPONENTS[key]?.label ?? key} -${amount}`,
      );
    if (damage.length) parts.push(damage.join(", "));
    if (
      (result.componentDamage?.hull ?? 0) > 0 &&
      result.componentDamage.hull >= game.operations.components.hull
    )
      parts.push(
        game.fleet?.ships?.length
          ? "SHIP FOUNDERS · cargo lost"
          : "SHIP FOUNDERS · voyage ends",
      );
    if (result.moraleChange)
      parts.push(
        `${result.moraleChange > 0 ? "+" : ""}${result.moraleChange} morale`,
      );
    if (result.coinsLost) parts.push(`−${formatCrowns(result.coinsLost)}`);
    if (result.prizeValue) parts.push(`+${result.prizeValue} salvage`);
    if (result.cargoLossRisk > 0) {
      const risk = Math.round(result.cargoLossRisk * 100);
      parts.push(`${risk}% cargo risk`);
    }
    if (!withNotes) return parts.join(", ");
    const note = combatOfficerNote(action);
    if (note) parts.push(note);
    if (action === "surrender") parts.push("Gunner loyalty -8");
    return parts.join("  ·  ");
  }

  function applyCombatResult(action, result) {
    const hullBefore = game.operations.components.hull;
    const coinsBefore = game.coins;
    const componentsBefore = { ...game.operations.components };
    const moraleBefore = game.operations.morale;
    let cargoSeized = null;
    game.operations = applyComponentDamage(
      game.operations,
      result.componentDamage,
    ).operations;
    game.operations.morale = clamp(
      game.operations.morale + result.moraleChange,
      0,
      100,
    );
    if (action === "surrender")
      game.specialists = adjustSpecialistLoyalty(
        game.specialists,
        "gunner",
        -8,
      );
    if (result.outcome === "repelled" || result.victory) {
      game.legacyProgress ||= { piratesRepelled: 0 };
      game.legacyProgress.piratesRepelled += 1;
    }
    let cargoText = "";
    if (
      result.cargoLossRisk &&
      encounterRollLike(session.pendingCombat.seed + 23) < result.cargoLossRisk
    ) {
      const lost = removeCombatCargo(session.pendingCombat.profile);
      if (lost) recordVoyageEntry(game.voyageLedger, "cargoLost", lost.cost);
      if (lost) cargoText = ` Raiders seized ${goods[lost.key].name}.`;
      if (lost) cargoSeized = { name: goods[lost.key].name, cost: lost.cost };
    }
    // Striking the colors with cargo aboard risks a share of it; say which.
    if (action === "surrender" && result.cargoLossRisk && !cargoSeized)
      cargoText = " They found nothing in the hold worth taking.";
    // Hands lost in a duel's fighting are wounded, not just disheartened.
    const wounds = woundCrewInBattle(
      game.operations.crew,
      result.crewCasualtyShare,
    );
    if (wounds.injured) game.operations.crew = wounds.crew;
    if (result.prizeValue) game.coins += result.prizeValue;
    game.coins -= result.coinsLost;
    recordVoyageEntry(game.voyageLedger, "salvage", result.prizeValue);
    recordVoyageEntry(game.voyageLedger, "encounters", result.coinsLost);
    announceHonors(
      recordBattle(game.flagship, {
        day: game.day,
        outcome: result.outcome,
        victory: Boolean(result.victory),
        description: `${result.description}${cargoText}`,
        hullBefore,
        hullAfter: game.operations.components.hull,
      }),
    );
    addNews(
      `Sea encounter: ${result.outcome}`,
      `${result.description}${cargoText}${result.prizeValue ? ` Prize salvage yielded ${result.prizeValue} crowns.` : ""}`,
    );
    session.pendingShipwreckCause = isFoundering(game.operations)
      ? "Raiders holed her below the waterline."
      : null;
    return combatAftermath({
      outcome: result.outcome,
      description: `${result.description}${cargoText}`,
      victory: Boolean(result.victory),
      coinsBefore,
      coinsAfter: game.coins,
      componentsBefore,
      componentsAfter: game.operations.components,
      moraleBefore,
      moraleAfter: game.operations.morale,
      cargoSeized,
      prizeValue: result.prizeValue,
      founders: Boolean(session.pendingShipwreckCause),
      crewInjured: wounds.injured,
    });
  }

  return {
    applyCombatResult,
    beginCombat,
    broadsidePreviewGuns,
    combatActionOptions,
    combatCargoValue,
    combatLocationAdvantage,
    combatOfficerBonus,
    combatOfficerNote,
    describeCombatConsequence,
    describeCombatPreview,
    encounterRollLike,
    endCombat,
    previewCombatAction,
    removeCombatCargo,
    resolveChosenAction,
  };
}
