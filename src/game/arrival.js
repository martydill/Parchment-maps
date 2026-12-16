import { clamp } from "../core/math.js";
import {
  OFFICER_AMBITIONS,
  specialistCustomsRelief,
  specialistsAboard,
} from "../core/specialists.js";
import { WATCHES_PER_DAY } from "../core/voyage-time.js";
import {
  arriveVoyageReceipt,
  recordVoyageEntry,
} from "../core/voyage-ledger.js";
import {
  componentEfficiency,
  fulfillObligationsAtPort,
} from "../core/operations.js";
import { createVoyageWeather } from "../core/voyage-weather.js";
import { dockingFee } from "../core/regional.js";
import { goods, ports } from "../world-data.js";
import {
  gracefulCustomsClearance,
  inEarlyVoyageGrace,
} from "../core/early-voyage.js";
import { lighterageFee, portProjectsAt } from "../core/port-projects.js";
import { nextContractDestination } from "../core/contracts.js";
import { plotCourse } from "../core/navigation.js";
import { recordPortCall } from "../core/ship-identity.js";
import { resolveCrewVoyageEvent } from "../core/crew.js";
import { resolveCustoms } from "../core/jurisdictions.js";
import { resolveVoyageCargo, syncCargoCounts } from "../core/cargo.js";

export function createArrival(ctx) {
  const {
    PASSAGE_SETTLE_DISTANCE,
    activeShipClass,
    addNews,
    announceHonors,
    applyCrewVoyageEvent,
    changeStanding,
    dominantFaction,
    game,
    leadingVoyageMentor,
    legalStatusAt,
    passageWear,
    rememberLocalMarket,
    resetVoyageTimeState,
    resolveContractsAtPort,
    rivalsAtDocking,
    session,
    settleClockAtDocking,
    settledVoyageWatches,
    ship,
    showMessage,
  } = ctx;
  // Coming to rest in harbor: dues, customs and the passage's wear, crew
  // events, the voyage receipt, faction obligations and contracts settled.
  function settleArrival() {
    ship.speed = 0;
    ship.anchored = true;
    const arrivedFrom = game.departedFromPort;
    // Commissions are judged on the day the ship actually tied up, before the
    // voyage clock settles any partial day.
    const arrivalDay = game.day;
    if (
      game.departedFromPort !== null &&
      game.voyageDistance > PASSAGE_SETTLE_DISTANCE
    ) {
      const lighterage = lighterageFee(
        activeShipClass(),
        portProjectsAt(game.portProjects, session.currentPort.name),
        game.regionalEconomy[session.currentPort.name],
      );
      const fee =
        dockingFee(game.regionalEconomy[session.currentPort.name]) + lighterage;
      const paid = Math.min(game.coins, fee);
      game.coins -= paid;
      recordVoyageEntry(game.voyageLedger, "harbor", paid);
      if (paid < fee)
        game.regionalEconomy[session.currentPort.name].unrest = clamp(
          game.regionalEconomy[session.currentPort.name].unrest + 3,
          0,
          100,
        );
      addNews(
        `Docked at ${session.currentPort.name}`,
        `${paid} crown${paid === 1 ? "" : "s"} paid in harbor dues${lighterage ? `, including ${lighterage} for lighters to work a deep keel in shallow berths` : ""}.${paid < fee ? " The unpaid balance angered local officials." : ""}`,
      );
      const watches = settledVoyageWatches();
      const distance = game.voyageDistance;
      settleClockAtDocking();
      const { operations, roughness } = passageWear(distance, watches);
      game.operations = operations.operations;
      const outcome = resolveVoyageCargo(game.cargoLots, {
        distance,
        roughness:
          roughness / componentEfficiency(game.operations.components.fittings),
        inspectionRisk: 0,
        seed: game.day + session.currentPort.name.length,
      });
      game.cargoLots = outcome.remaining;
      recordVoyageEntry(
        game.voyageLedger,
        "cargoLost",
        [...outcome.lost, ...outcome.confiscated].reduce(
          (sum, lot) => sum + lot.cost,
          0,
        ),
      );
      syncCargoCounts(game, goods);
      if (outcome.lost.length)
        addNews(
          "Cargo damaged at sea",
          `${outcome.lost.length} fragile cargo unit${outcome.lost.length === 1 ? "" : "s"} broke during the voyage.`,
        );
      if (outcome.confiscated.length) {
        const reputationLoss = outcome.counterfeits.length * 6;
        if (reputationLoss)
          changeStanding(session.currentPort.factions[0].name, -reputationLoss);
        addNews(
          "Customs seizure",
          `${outcome.confiscated.length} illegal cargo unit${outcome.confiscated.length === 1 ? "" : "s"} confiscated at ${session.currentPort.name}.${reputationLoss ? " Discovered counterfeits damaged your reputation." : ""}`,
        );
        showMessage("CUSTOMS SEIZURE · Illegal goods confiscated.", 4);
      } else if (outcome.lost.length)
        showMessage("ROUGH VOYAGE · Fragile cargo was damaged.", 4);
      const laws = Object.fromEntries(
        Object.keys(goods).map((key) => [
          key,
          legalStatusAt(session.currentPort, key),
        ]),
      );
      const customs = inEarlyVoyageGrace(game)
        ? gracefulCustomsClearance(game.legal)
        : resolveCustoms({
            state: game.legal,
            portName: session.currentPort.name,
            lots: game.cargoLots,
            day: game.day,
            reputation:
              game.factionStanding[dominantFaction(session.currentPort).name] ||
              0,
            laws,
            seed: `${game.departedFromPort}:${distance}`,
            scrutinyRelief: specialistCustomsRelief(specialistsAboard(game)),
          });
      if (!customs.admitted) {
        addNews("Entry refused at " + session.currentPort.name, customs.reason);
        showMessage("PORT BAN · Registered trade is unavailable.", 4);
      }
      const customsPaid = Math.min(
        game.coins,
        customs.fine + customs.remoteFee,
      );
      game.coins -= customsPaid;
      recordVoyageEntry(game.voyageLedger, "customs", customsPaid);
      if (customs.confiscated.length) {
        recordVoyageEntry(
          game.voyageLedger,
          "cargoLost",
          customs.confiscated.reduce((sum, lot) => sum + lot.cost, 0),
        );
        const seized = new Set(customs.confiscated.map((lot) => lot.id));
        game.cargoLots = game.cargoLots.filter((lot) => !seized.has(lot.id));
        syncCargoCounts(game, goods);
      }
      if (customs.standingChange)
        changeStanding(
          dominantFaction(session.currentPort).name,
          customs.standingChange,
        );
      if (customs.admitted && !customs.waived)
        addNews(
          customs.inspected ? "Customs inspection" : "Customs clearance",
          customs.inspected
            ? `${Math.round(customs.scrutiny * 100)}% scrutiny. ${customs.confiscated.length} units confiscated and ${customs.fine} crowns fined.${customs.forgeryDetected ? " The forged manifest was exposed." : ""}`
            : `The manifest cleared at ${Math.round(customs.scrutiny * 100)}% scrutiny.${customs.remoteFee ? " Cargo moved through a remote anchorage." : ""}`,
        );
      if (operations.shortage)
        addNews(
          "Provisions exhausted",
          `The crew went short by ${operations.shortage} provision${operations.shortage === 1 ? "" : "s"}. Morale fell sharply.`,
        );
      if (operations.damage)
        addNews(
          "Voyage wear",
          `The passage consumed ${operations.provisionsUsed} provision${operations.provisionsUsed === 1 ? "" : "s"} and caused ${operations.damage}% wear.`,
        );
      const crewProgress = resolveCrewVoyageEvent(game.operations.crew, {
        origin: game.departedFromPort,
        destination: session.currentPort.name,
        // Crew workload thresholds are tuned in watches.
        days: watches,
        distance,
        roughness,
        shortage: operations.shortage,
        routePlan: operations.routePlan,
        specialistId: leadingVoyageMentor(game.specialists),
        seed: `${game.departedFromPort}:${session.currentPort.name}:${game.day}:${Math.round(distance)}`,
      });
      game.operations.crew = crewProgress.crew;
      if (crewProgress.event) applyCrewVoyageEvent(crewProgress.event);
      arriveVoyageReceipt(
        game.voyageLedger,
        game.departedFromPort,
        session.currentPort.name,
        // The day she tied up, as the deadlines and the HUD reckon it.
        arrivalDay,
      );
      announceHonors(
        recordPortCall(game.flagship, {
          day: game.day,
          port: session.currentPort.name,
          origin: game.departedFromPort,
          days: Math.ceil(watches / WATCHES_PER_DAY),
        }),
      );
      game.voyageDistance = 0;
      game.voyageWeather = createVoyageWeather();
      resetVoyageTimeState();
      game.departedFromPort = null;
    }
    const obligations = fulfillObligationsAtPort(
      game.operations,
      session.currentPort.factions.map((faction) => faction.name),
      game.day,
    );
    game.operations = obligations.operations;
    for (const obligation of obligations.fulfilled) {
      changeStanding(obligation.faction, 4);
      addNews(
        "Faction obligation honored",
        `Your call at ${session.currentPort.name} satisfied ${obligation.faction}.`,
      );
    }
    resolveContractsAtPort(session.currentPort, arrivalDay);
    // A course that ended here is spent; offer the next delivery instead.
    if (
      !game.navigation.destination ||
      game.navigation.destination === session.currentPort.name
    ) {
      const next = nextContractDestination(
        game.activeContracts,
        session.currentPort.name,
      );
      if (next)
        plotCourse(
          game.navigation,
          next,
          ports.map((port) => port.name),
        );
    }
    rivalsAtDocking(session.currentPort, arrivedFrom);
    rememberLocalMarket();
    const officerAtPort = game.specialists.officers.find(
      (officer) =>
        officer.ambition.status === "accepted" &&
        OFFICER_AMBITIONS[officer.id].destination === session.currentPort.name,
    );
    if (officerAtPort)
      showMessage(
        "An officer’s promise can be fulfilled here · Open Dock → Officers",
        6,
      );
  }

  return { settleArrival };
}
