import {
  SCENARIO_LAW_COST,
  scenarioOf,
  theFaction,
} from "./merchant-scenario.js";
import {
  calculateShipStats,
  normalizeShipUpgradeState,
  SHIP_CLASSES,
} from "./upgrades.js";
import { contractCargoCount } from "./contracts.js";
import { formatCrowns } from "./economy.js";

export function harborSuggestion(game, portName, shortageActive) {
  const plan = scenarioOf(game);
  if (portName === plan.port) {
    if (
      shortageActive &&
      !game.milestone.shortageExploited &&
      game.cargo[plan.good] > 0
    )
      return {
        title: `Sell ${plan.goodName} toward the ${plan.law.title}`,
        detail: `${game.milestone.shortageProfit}/${plan.profitTarget} crowns of shortage profit earned.`,
        tab: "market",
        good: plan.good,
      };
    if (
      game.completedContracts >= 3 &&
      game.milestone.shortageExploited &&
      !game.laws.charter &&
      (game.factionStanding[plan.faction] || 0) >= SCENARIO_LAW_COST
    )
      return {
        title: `Pass the ${plan.law.title}`,
        detail: `Spend ${SCENARIO_LAW_COST} influence with ${theFaction(plan.faction)} for steady ${plan.goodName} shipments.`,
        tab: "politics",
      };
    if (
      shortageActive &&
      game.completedContracts >= 3 &&
      !game.milestone.shortageExploited
    )
      return {
        title: `Supply ${plan.port}’s ${plan.goodName} shortage`,
        detail: `Buy ${plan.good === "iron" ? `${plan.goodName} (not Iron Ore)` : plan.goodName} in ${plan.suppliers.join(" or ")}, then sell it here toward the ${plan.law.title}.`,
        tab: "chart",
        port: plan.suppliers[0],
      };
  }
  const state = normalizeShipUpgradeState(game.shipUpgrades);
  const current = calculateShipStats(state);
  const cargo =
    Object.values(game.cargo).reduce((sum, n) => sum + n, 0) +
    contractCargoCount(game.activeContracts);
  const ids = game.activeContracts.some((c) => c.kind === "survey")
    ? ["barque", "carrack"]
    : cargo > current.holdMax / 2
      ? ["carrack"]
      : ["sloop", "carrack"];
  for (const id of ids) {
    const vessel = SHIP_CLASSES[id];
    const stats = calculateShipStats({ ...state, activeClass: id });
    if (
      state.ownedClasses.includes(id) ||
      game.coins < vessel.cost + 60 ||
      stats.holdMax < cargo
    )
      continue;
    const benefit =
      id === "carrack"
        ? `${stats.holdMax} hold (${stats.holdMax - current.holdMax >= 0 ? "+" : ""}${stats.holdMax - current.holdMax}); trades agility for carrying space.`
        : id === "barque"
          ? "Greater lookout height, storm resistance, and crew comfort; less cargo space."
          : "Faster acceleration and turning for deliveries; less cargo space.";
    return {
      title: `Consider the ${vessel.name}`,
      detail: `${formatCrowns(vessel.cost)} · ${benefit}`,
      tab: "vessel",
      vessel: id,
    };
  }
  return null;
}
