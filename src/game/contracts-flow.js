import { PORT_NAMES } from "../names.js";
import {
  compassDirection,
  courseBearing,
  plotCourse,
} from "../core/navigation.js";
import {
  contractCargoCount as countContractCargo,
  contractDeadline,
  contractOffersForPort,
  createContractOffer,
  createSurveyContractOffer,
  deliveryScheduleConflict,
  surveyContractProgress,
  surveyMatchingSites,
} from "../core/contracts.js";
import { contractCargoNames, contractRoutes } from "../data/contract-routes.js";
import { contractConflict } from "../core/factions.js";
import {
  contractOutcome,
  maybeCreateObligation,
  promisedContractReward,
} from "../core/operations.js";
import { discoverySites, explorationSites, ports } from "../world-data.js";
import { formatCrowns } from "../core/economy.js";
import { inEarlyVoyageGrace } from "../core/early-voyage.js";
import { leaguesText } from "../core/sailing.js";
import { recordVoyageEntry } from "../core/voyage-ledger.js";
import { specialistRewardMultiplier } from "../core/specialists.js";

export function createContractsFlow(ctx) {
  const {
    WORLD,
    addNews,
    briskPassageDays,
    cargoCount,
    changeStanding,
    game,
    getPortByName,
    maybeStartShortage,
    playCue,
    portVoyageEstimate,
    renderPortSystems,
    revealContractDestination,
    routeDistanceBetween,
    saveGameState,
    scenario,
    session,
    ship,
    showMessage,
    updateHud,
    updateMilestoneCompletion,
    wrappedDistance,
  } = ctx;
  function makeContractOffer(origin, index) {
    const result = createContractOffer({
      origin,
      index,
      day: game.day,
      serial: game.contractSerial,
      destinations: contractRoutes[origin.name],
      cargoNames: contractCargoNames,
      getPort: getPortByName,
      distanceBetween: (destination, source) =>
        routeDistanceBetween(source.name, destination.name) ??
        wrappedDistance(destination.x, destination.y, source.x, source.y),
      estimateDays: (_distance, { origin: source, destination }) =>
        portVoyageEstimate(source, destination).days,
      estimateWatches: (_distance, { origin: source, destination }) =>
        portVoyageEstimate(source, destination).watches,
    });
    game.contractSerial = result.nextSerial;
    return result.offer;
  }

  function makeSurveyContractOffer(origin, index) {
    const result = createSurveyContractOffer({
      origin,
      index,
      day: game.day,
      serial: game.contractSerial,
    });
    game.contractSerial = result.nextSerial;
    return result.offer;
  }

  function ensureContractOffers(port) {
    const cache = contractOffersForPort({
      cache: game.contractOffers[port.name],
      day: game.day,
      createOffer: (index) =>
        index === 2
          ? makeSurveyContractOffer(port, index)
          : makeContractOffer(port, index),
    });
    game.contractOffers[port.name] = cache;
    // Refresh unaccepted legacy offers and quotes after ship or route-plan changes.
    // Existing commissions retain their agreed deadlines.
    for (const offer of cache.offers) {
      if (!offer.destination) continue;
      const estimate = portVoyageEstimate(
        port,
        getPortByName(offer.destination),
      );
      offer.estimatedDays = estimate.days;
      offer.estimatedWatches = estimate.watches;
    }
    return cache.offers;
  }

  function contractCargoCount() {
    return countContractCargo(game.activeContracts);
  }

  function acceptContract(id) {
    if (!session.currentPort) return;
    const offers = ensureContractOffers(session.currentPort),
      index = offers.findIndex((c) => c.id === id);
    if (index < 0) return;
    const contract = offers[index];
    const conflict = contractConflict(
      contract,
      game.activeContracts,
      game.factionCharter,
    );
    if (conflict) return showMessage(conflict);
    if (game.activeContracts.length >= 3)
      return showMessage("You can manage at most three active commissions.");
    if (cargoCount() + contract.cargoUnits > game.holdMax)
      return showMessage(
        "Not enough hold space for the sealed contract cargo.",
      );
    contract.acceptedDay = game.day;
    contract.deadline = contractDeadline(contract, game.day, {
      newCaptain: inEarlyVoyageGrace(game),
    });
    game.activeContracts.push(contract);
    offers.splice(index, 1);
    let coursePlotted = false;
    if (contract.destination) {
      revealContractDestination(getPortByName(contract.destination));
      if (!game.navigation.destination)
        coursePlotted = plotCourse(
          game.navigation,
          contract.destination,
          ports.map((port) => port.name),
        );
    }
    addNews(
      "Contract accepted",
      contract.title +
        " for " +
        contractRewardFor(contract) +
        " crowns. Due by Day " +
        contract.deadline +
        ".",
    );
    // Warn when no order of passages delivers every commission on time.
    const schedule = deliveryScheduleConflict({
      origin: session.currentPort.name,
      day: game.day,
      contracts: game.activeContracts,
      travelDays: (from, to) =>
        briskPassageDays(
          portVoyageEstimate(getPortByName(from), getPortByName(to)),
        ),
    });
    const deadlineWarning = schedule
      ? `⚠ Deadlines clash: ${schedule.late.map((late) => `${late.title} (Day ${late.deadline})`).join(", ")} cannot be met alongside your other commissions.`
      : "";
    if (deadlineWarning) addNews("Deadline warning", deadlineWarning.slice(2));
    showMessage(
      (contract.kind === "survey"
        ? `${contract.title} accepted. Review its requirements in Ledger → Contracts.`
        : `${contract.title} accepted. ${coursePlotted ? "Course plotted" : "Destination added to your chart"}.`) +
        (deadlineWarning ? ` ${deadlineWarning}` : ""),
      deadlineWarning ? 6 : 3,
    );
    renderPortSystems();
    updateHud();
    saveGameState();
  }

  function completeSurveyContracts(event) {
    const remaining = [];
    for (const contract of game.activeContracts) {
      const progress = surveyContractProgress(contract, event);
      if (!progress?.complete) {
        remaining.push(contract);
        if (progress)
          addNews(
            "Survey progress",
            `${contract.title}: ${progress.completed}/${progress.required} logged.`,
          );
        continue;
      }
      const rewards = contract.survey.rewards;
      game.coins += rewards.coins;
      recordVoyageEntry(
        game.voyageLedger,
        "commissions",
        rewards.coins,
        session.currentPort?.name,
      );
      changeStanding(contract.faction, rewards.standing);
      game.completedContracts++;
      playCue("contract");
      addNews(
        "Survey commission fulfilled",
        `${contract.title} earned ${formatCrowns(rewards.coins)}, +${rewards.standing} standing with ${contract.faction}${rewards.charter ? `, and ${rewards.charter}` : ""}${rewards.upgradeDiscount ? `, plus ${rewards.upgradeDiscount}` : ""}${rewards.recruit ? `, plus access to ${rewards.recruit}` : ""}.`,
      );
    }
    game.activeContracts = remaining;
  }

  // A pointer to the nearest site that would count toward a survey commission:
  // its distance and direction from the ship and the harbor it lies nearest.
  function surveyLeadFor(contract) {
    const sites = surveyMatchingSites(contract, {
      discovery: discoverySites,
      exploration: explorationSites,
    });
    let nearest = null;
    let best = Infinity;
    for (const site of sites) {
      const distance = wrappedDistance(ship.x, ship.y, site.x, site.y);
      if (distance < best) {
        best = distance;
        nearest = site;
      }
    }
    if (!nearest) return null;
    let harbor = null;
    let harborDistance = Infinity;
    for (const port of ports) {
      const distance = wrappedDistance(port.x, port.y, nearest.x, nearest.y);
      if (distance < harborDistance) {
        harborDistance = distance;
        harbor = port;
      }
    }
    const bearing = courseBearing(ship, nearest, WORLD.w);
    return `Nearest matching site: ~${leaguesText(bearing.distance)} ${compassDirection(bearing.angle)} of your ship${harbor ? `, nearest ${harbor.name}` : ""}.`;
  }

  function contractRewardFor(contract) {
    return promisedContractReward(
      contract,
      game.factionStanding[contract.faction] || 0,
      specialistRewardMultiplier(game.specialists),
    );
  }

  function resolveContractsAtPort(port, arrivalDay = game.day) {
    const remaining = [];
    const resolved = [];
    for (const contract of game.activeContracts) {
      if (contract.kind === "survey" || contract.destination !== port.name) {
        remaining.push(contract);
      } else {
        resolved.push(contract);
      }
    }

    if (resolved.length === 0) return;

    let rewardTotal = 0;
    const influenceGains = {};

    for (const contract of resolved) {
      const standing = game.factionStanding[contract.faction] || 0;
      const outcome = contractOutcome(contract, arrivalDay, standing);
      outcome.reward = Math.round(
        outcome.reward * specialistRewardMultiplier(game.specialists),
      );
      game.coins += outcome.reward;
      recordVoyageEntry(
        game.voyageLedger,
        "commissions",
        outcome.reward,
        port.name,
      );
      rewardTotal += outcome.reward;
      changeStanding(contract.faction, outcome.standing);
      if (outcome.standing !== 0) {
        influenceGains[contract.faction] =
          (influenceGains[contract.faction] || 0) + outcome.standing;
      }

      if (outcome.completed) {
        game.completedContracts++;
        playCue("contract");
        const patron = scenario().faction;
        if (
          (contract.origin === scenario().port ||
            contract.origin === PORT_NAMES.orvessaQuay) &&
          contract.faction !== patron
        ) {
          changeStanding(patron, 4);
          influenceGains[patron] = (influenceGains[patron] || 0) + 4;
        }
        addNews(
          "Contract fulfilled",
          contract.title +
            " earned " +
            outcome.reward +
            " crowns and +" +
            contract.influence +
            " influence with " +
            contract.faction +
            ".",
        );
        const obligation = maybeCreateObligation(
          game.operations,
          contract.faction,
          game.factionStanding[contract.faction] || 0,
          game.day,
        );
        game.operations = obligation.operations;
        if (obligation.obligation)
          addNews(
            "Favor carries an obligation",
            `${contract.faction} now expects you to call at one of its ports by Day ${obligation.obligation.dueDay}.`,
          );
      } else {
        game.failedContracts++;
        addNews(
          outcome.grade + " delivery",
          contract.title +
            (outcome.reward
              ? " arrived late. You received " + outcome.reward + " crowns."
              : contract.perishable
                ? " spoiled in the hold and was refused without payment."
                : " was refused without payment."),
        );
      }
    }

    game.activeContracts = remaining;

    const influenceEntries = Object.entries(influenceGains);
    let influenceText = "";
    if (influenceEntries.length > 0) {
      influenceText =
        " Reputation: " +
        influenceEntries
          .map(([f, amt]) => (amt > 0 ? "+" + amt : amt) + " " + f)
          .join(", ");
    }

    if (resolved.length === 1) {
      showMessage(
        `${resolved[0].title} delivered. Earned ${rewardTotal} crowns.${influenceText}`,
        4.5,
      );
    } else {
      showMessage(
        `${resolved.length} contracts delivered. Earned ${rewardTotal} crowns.${influenceText}`,
        5,
      );
    }

    maybeStartShortage();
    updateMilestoneCompletion();
  }

  return {
    acceptContract,
    completeSurveyContracts,
    contractCargoCount,
    contractRewardFor,
    ensureContractOffers,
    resolveContractsAtPort,
    surveyLeadFor,
  };
}
