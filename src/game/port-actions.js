import { clamp } from "../core/math.js";
import { SCENARIO_LAW_COST, theFaction } from "../core/merchant-scenario.js";
import {
  adjustSpecialistLoyalty,
  normalizeSpecialistState,
} from "../core/specialists.js";
import { applyCrisisAftermath } from "../core/crises.js";
import { applyLivery, renameShip } from "../core/ship-identity.js";
import { goods } from "../world-data.js";
import { previewShoreLeave } from "../core/crew-readiness.js";
import { recordVoyageEntry } from "../core/voyage-ledger.js";

export function createPortActions(ctx) {
  const {
    addNews,
    advanceDays,
    canPassConvoyLaw,
    changeStanding,
    dominantFaction,
    economyState,
    game,
    getPortByName,
    rememberLocalMarket,
    renderPortSystems,
    renderShipPanel,
    saveGameState,
    scenario,
    session,
    showMessage,
    updateHud,
    updateMilestoneCompletion,
    worldEvents,
  } = ctx;
  function announceHonors(honors) {
    for (const honor of honors) {
      addNews(`Battle honor: ${honor.name}`, honor.description);
      showMessage(`HONOR AWARDED · ${honor.name}`, 4.5);
    }
  }

  function renameFlagship(name) {
    const result = renameShip(game.flagship, name, game.day);
    // A name that already ends in a stop needs no second one.
    showMessage(
      result.ok
        ? `She sails now as ${result.name}${/[.!?…]$/.test(result.name) ? "" : "."}`
        : result.reason,
    );
    if (!result.ok) return false;
    renderShipPanel();
    saveGameState();
    return true;
  }

  function refitFlagship(changes) {
    if (!session.currentPort) {
      showMessage("Dock at a port to have a shipwright paint and carve her.");
      return false;
    }
    const result = applyLivery(game.flagship, changes, {
      day: game.day,
      coins: game.coins,
    });
    if (!result.ok) {
      showMessage(result.reason);
      return false;
    }
    game.coins -= result.cost;
    recordVoyageEntry(
      game.voyageLedger,
      "repairs",
      result.cost,
      session.currentPort.name,
    );
    showMessage(`REFIT COMPLETE · ${game.flagship.name} wears her new colors.`);
    renderShipPanel();
    updateHud();
    saveGameState();
    return true;
  }

  function passConvoyLaw() {
    if (!canPassConvoyLaw())
      return showMessage(
        `You have not yet secured enough contracts, proof of trade, and influence with ${theFaction(scenario().faction)}.`,
      );
    const plan = scenario();
    changeStanding(plan.faction, -SCENARIO_LAW_COST);
    game.laws.charter = true;
    game.milestone.lawChanged = true;
    worldEvents.shortage.active = false;
    const relief = economyState(getPortByName(plan.port), plan.good);
    relief.stock = clamp(relief.stock + plan.law.stockRelief, 0, 70);
    addNews(
      `${plan.law.title} Passed`,
      `Your petition passed with the backing of ${theFaction(plan.faction)}. ${plan.law.effect}`,
    );
    showMessage(
      `LAW CHANGED · The ${plan.law.title} is now in force. Regional ${plan.goodName} trade has shifted.`,
      5,
    );
    updateMilestoneCompletion();
    renderPortSystems();
    updateHud();
  }

  function grantShoreLeave() {
    if (!session.currentPort)
      return { ok: false, reason: "Dock before granting shore leave." };
    const preview = previewShoreLeave(
      game.operations,
      game.coins,
      game.day,
      game.activeContracts,
    );
    if (!preview.ok)
      return { ok: false, reason: "Not enough crowns for shore leave." };
    game.operations = preview.operations;
    game.coins -= preview.cost;
    recordVoyageEntry(
      game.voyageLedger,
      "leave",
      preview.cost,
      session.currentPort.name,
    );
    const coinsBeforeDay = game.coins;
    advanceDays(preview.days);
    rememberLocalMarket();
    // Wages and other charges that fell due while the crew was ashore.
    const dueAshore = Math.max(0, coinsBeforeDay - game.coins);
    showMessage(
      `Shore leave restored the crew · ${preview.cost} crowns · 1 day${dueAshore ? ` · ${dueAshore} crowns in wages and dues paid while ashore` : ""}.`,
      5,
    );
    renderPortSystems();
    updateHud();
    saveGameState();
    return { ok: true, cost: preview.cost, days: preview.days };
  }

  function describeCargoRequirements(requirements) {
    return Object.entries(requirements || {})
      .map(([key, units]) => `${units} ${goods[key]?.name || key}`)
      .join(" + ");
  }

  function resolveCrisisIntervention(result, body, standingReward) {
    game.regionalCrises = result.state;
    if (Number.isFinite(result.coins)) game.coins = result.coins;
    applyCrisisAftermath(
      game.regionalEconomy[session.currentPort.name],
      result.template,
      "resolved",
    );
    changeStanding(dominantFaction(session.currentPort).name, standingReward);
    addNews(result.template.title + ": intervention succeeds", body);
    showMessage(
      `STORY ARC RESOLVED · ${result.template.title} leaves a lasting recovery.`,
      5,
    );
    renderPortSystems();
    updateHud();
    saveGameState();
  }

  function leadingVoyageMentor(specialists) {
    const officer = normalizeSpecialistState(specialists)
      .officers.filter((candidate) => candidate.loyalty >= 70)
      .sort((a, b) => b.loyalty - a.loyalty || b.events - a.events)[0];
    return officer?.id || null;
  }

  function applyCrewVoyageEvent(event) {
    for (const [component, amount] of Object.entries(event.repair || {})) {
      if (game.operations.components[component] === undefined) continue;
      game.operations.components[component] = clamp(
        game.operations.components[component] + amount,
        0,
        100,
      );
    }
    if (event.provisions) {
      game.operations.provisions = clamp(
        game.operations.provisions + event.provisions,
        0,
        30,
      );
    }
    game.operations.condition =
      Object.values(game.operations.components).reduce(
        (sum, value) => sum + value,
        0,
      ) / Object.values(game.operations.components).length;
    game.operations.morale = clamp(
      game.operations.morale + event.morale,
      0,
      100,
    );
    if (event.officer && event.officerLoyalty) {
      game.specialists = adjustSpecialistLoyalty(
        game.specialists,
        event.officer,
        event.officerLoyalty,
      );
    }
    addNews(
      event.title,
      `${event.body} ${event.roleLabel} gained ${event.traitLabel}.`,
    );
    showMessage(`CREW PROGRESSION · ${event.traitLabel} gained.`, 4);
  }

  return {
    announceHonors,
    applyCrewVoyageEvent,
    describeCargoRequirements,
    grantShoreLeave,
    leadingVoyageMentor,
    passConvoyLaw,
    refitFlagship,
    renameFlagship,
    resolveCrisisIntervention,
  };
}
