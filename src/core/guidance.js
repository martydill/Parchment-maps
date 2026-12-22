import { PORT_NAMES } from "../names.js";
import {
  SCENARIO_LAW_COST,
  scenarioOf,
  theFaction,
} from "./merchant-scenario.js";
import { questObjective } from "./quests.js";
import { lateDeliveryGraceDays, surveyContractBrief } from "./contracts.js";
import { crewReadiness } from "./crew-readiness.js";
import { jurisdictionLaw, lawDetails } from "./jurisdictions.js";
// How a delivery past its deadline stands: still payable at a reduced rate
// for a short grace, or lost. Null while the delivery is on time.
export function overdueDelivery(contract, day) {
  const late = day - contract.deadline;
  if (late <= 0) return null;
  const lastDay = contract.deadline + lateDeliveryGraceDays(contract);
  return day <= lastDay
    ? `Overdue since Day ${contract.deadline} · a late delivery pays about half through Day ${lastDay}.`
    : `Overdue since Day ${contract.deadline} · the contract has lapsed and will be cancelled.`;
}

// Warns when customs at the shortage port stand in the way of the trade the
// milestone asks for, so the guidance never sends cargo into confiscation.
function shortageCustomsNote(plan, legalStatusAt) {
  const status = legalStatusAt(plan.port, plan.good);
  const good = plan.goodName.toLowerCase();
  if (status === "prohibited")
    return ` Warning: ${plan.port} currently prohibits ${good}; customs seize it on arrival, so wait until the ban lifts.`;
  if (status === "rationed")
    return ` Warning: ${plan.port} currently rations ${good}; customs confiscate anything over ${lawDetails(status).limit} units, so wait until the ration lifts.`;
  if (status === "licensed")
    return ` ${plan.port} requires a commodity permit to trade ${good}; obtain one from its market before you sell.`;
  return "";
}

export function currentObjective({
  game,
  currentPortName = null,
  nearPortName = null,
  homePortName = PORT_NAMES.orvessaQuay,
  // What a delivery will actually pay; the posted reward by default.
  rewardFor = (contract) => contract.reward,
  // The law a port applies to a good today; its standing law by default.
  legalStatusAt = (portName, good) => jurisdictionLaw(portName, good),
}) {
  const active = game.activeContracts || [];
  if (active.length) {
    // Follow the commission the captain has plotted a course for, so the
    // guidance card and the plotted course name the same harbor. Otherwise
    // the most pressing deadline leads.
    const plotted = game.navigation?.destination;
    const contract =
      active.find(
        (item) =>
          plotted && item.destination === plotted && item.kind !== "survey",
      ) ||
      active.slice().sort((left, right) => left.deadline - right.deadline)[0];
    const daysLeft = contract.deadline - game.day;
    const survey = surveyContractBrief(contract);
    if (survey) {
      return {
        id: "survey-contract",
        title: contract.title,
        detail: `${survey.instruction} ${survey.progress} · Due Day ${contract.deadline}.`,
        action: "contracts",
        destination: null,
        urgency: daysLeft <= 1 ? "danger" : "normal",
      };
    }
    const overdue = overdueDelivery(contract, game.day);
    if (overdue)
      return {
        id: "overdue-contract",
        title: `Overdue: ${contract.destination}`,
        detail: overdue,
        action: nearPortName === contract.destination ? "dock" : "map",
        destination: contract.destination,
        urgency: "danger",
      };
    if (nearPortName === contract.destination) {
      return {
        id: "deliver-contract",
        title: `Deliver at ${contract.destination}`,
        detail: `Dock now to deliver ${contract.cargoName} and collect ${rewardFor(contract)} crowns.`,
        action: "dock",
        destination: contract.destination,
        urgency: daysLeft <= 1 ? "danger" : "ready",
      };
    }
    if (currentPortName) {
      const provisions = game.operations?.provisions || 0;
      return {
        id: provisions < 4 ? "prepare-contract" : "sail-contract",
        title:
          provisions < 4
            ? `Prepare for ${contract.destination}`
            : `Sail to ${contract.destination}`,
        detail:
          provisions < 4
            ? `Buy provisions in Dock → Passage before casting off. The contract is due Day ${contract.deadline}.`
            : `${contract.cargoName} is aboard. Reach ${contract.destination} by Day ${contract.deadline} (${daysLeft} day${daysLeft === 1 ? "" : "s"} left).`,
        action: provisions < 4 ? "vessel" : "map",
        destination: contract.destination,
        urgency: daysLeft <= 1 ? "danger" : "normal",
      };
    }
    return {
      id: "sail-contract",
      title: `Sail to ${contract.destination}`,
      detail: `Deliver ${contract.cargoName} by Day ${contract.deadline} for ${rewardFor(contract)} crowns.`,
      action: "map",
      destination: contract.destination,
      deadline: contract.deadline,
      urgency: daysLeft <= 1 ? "danger" : "normal",
    };
  }

  const trackedQuest = questObjective(game);
  if (trackedQuest) return trackedQuest;

  // Every harbor posts Guild commissions, so the first jobs are offered
  // wherever the captain is: docked, lying off a port, or (at sea) home.
  if (game.completedContracts < 3) {
    if (currentPortName) {
      return {
        id: "accept-contract",
        title: game.completedContracts
          ? "Accept another contract"
          : "Accept your first contract",
        detail: `Open Guildhall → Contracts and choose a contract at ${currentPortName}. Delivery cargo loads automatically and its destination appears on the chart.`,
        action: "trade",
        destination: currentPortName,
        urgency: "ready",
      };
    }
    if (nearPortName) {
      return {
        id: "dock-home",
        title: `Dock at ${nearPortName}`,
        detail:
          "The Guild contract board is waiting. Dock, open Guildhall → Contracts, and accept a contract.",
        action: "dock",
        destination: nearPortName,
        urgency: "ready",
      };
    }
    return {
      id: "return-home",
      title: `Return to ${homePortName}`,
      detail:
        "Dock at your home port, or any harbor, and open Guildhall → Contracts to take a Guild contract.",
      action: "map",
      destination: homePortName,
      urgency: "normal",
    };
  }

  const plan = scenarioOf(game);
  if (!game.milestone.shortageExploited) {
    // Dwarf-forged Iron is easily confused with Iron Ore on the market board.
    const goodLabel =
      plan.good === "iron" ? `${plan.goodName} (not Iron Ore)` : plan.goodName;
    return {
      id: "exploit-shortage",
      title: game.milestone.shortageProfit
        ? `Continue the ${plan.goodName} trade`
        : `Exploit ${plan.port}’s ${plan.goodName} shortage`,
      detail: `Buy ${goodLabel} cheaply in ${plan.suppliers.join(" or ")}, then sell ${goodPronoun(plan.goodName)} in ${plan.port} until you earn ${plan.profitTarget} crowns of shortage profit.${shortageCustomsNote(plan, legalStatusAt)}`,
      action: "map",
      destination: game.milestone.shortageProfit
        ? plan.port
        : plan.suppliers[0],
      urgency: "normal",
    };
  }

  const patronStanding = game.factionStanding?.[plan.faction] || 0;
  if (!game.milestone.lawChanged) {
    const ready = patronStanding >= SCENARIO_LAW_COST;
    return {
      id: "change-law",
      title: ready
        ? `Pass the ${plan.law.title}`
        : `Build influence with ${theFaction(plan.faction)}`,
      detail: ready
        ? `Dock at ${plan.port} and open Council → Factions & law to spend ${SCENARIO_LAW_COST} influence on the ${plan.law.title}.`
        : `Complete contracts for ${theFaction(plan.faction)}, or from ${plan.port}, until your standing reaches ${SCENARIO_LAW_COST}.`,
      action: currentPortName === plan.port && ready ? "politics" : "map",
      destination: plan.port,
      urgency: "normal",
    };
  }

  return (
    questObjective(game, true) || {
      id: "merchant-prince",
      title: "Merchant Prince",
      detail:
        "Your charter is secure. Trade, explore, invest in ports, build faction alliances, and expand your fleet.",
      action: "ledger",
      destination: null,
      urgency: "complete",
    }
  );
}

export function voyageWarnings(operations, estimate, contracts = []) {
  const warnings = [];
  // A commission bound for this port that the passage may reach too late.
  for (const contract of contracts) {
    if (
      !contract?.destination ||
      contract.destination !== estimate.destination ||
      !Number.isFinite(contract.deadline) ||
      !(estimate.arrivalDay > contract.deadline)
    )
      continue;
    const earliest = estimate.earliestArrivalDay ?? estimate.arrivalDay;
    // Past the grace days a late delivery is refused, so say whether the
    // passage still earns the reduced fee or nothing at all.
    const lastPaidDay = contract.deadline + lateDeliveryGraceDays(contract);
    warnings.push(
      earliest > lastPaidDay
        ? `${contract.title} is due Day ${contract.deadline}; this passage arrives too late to be paid.`
        : earliest > contract.deadline
          ? `${contract.title} is due Day ${contract.deadline}; this passage arrives after it, for about half the pay.`
          : `${contract.title} is due Day ${contract.deadline}; only a brisk passage makes it.`,
    );
  }
  if (operations.provisions < estimate.provisionsNeeded) {
    const shortage = estimate.provisionsNeeded - operations.provisions;
    warnings.push(
      `Load ${shortage} more provision${shortage === 1 ? "" : "s"}.`,
    );
  }
  if (operations.condition < 55) {
    warnings.push("Repair the ship before a demanding passage.");
  }
  if (operations.morale < 35) {
    warnings.push("Low morale will slow the ship and worsen voyage risks.");
  }
  if (crewReadiness(operations).fatigue > 60)
    warnings.push("Tired crew need shore leave before another long passage.");
  if (operations.wagesDueDay <= estimate.arrivalDay) {
    warnings.push(
      `Crew wages fall due before arrival on Day ${estimate.arrivalDay}.`,
    );
  }
  return warnings;
}

// "it" for a mass good (Crown Grain, Starweave Silk), "them" for a plural one
// (Nacre Pearls, Ship Fittings).
export function goodPronoun(name) {
  return /s$/i.test(String(name ?? "").trim()) ? "them" : "it";
}
