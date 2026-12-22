import { clamp } from "../core/math.js";
import {
  CRISIS_TEMPLATES,
  advanceCrises,
  applyCrisisAftermath,
} from "../core/crises.js";
import {
  FACTION_WARS,
  advanceFactionWars,
  warSettlementInfluence,
} from "../core/faction-wars.js";
import {
  OFFICER_AMBITIONS,
  advanceOfficerAmbitions,
  resolveSpecialistEvent,
} from "../core/specialists.js";
import {
  WATCHES_PER_DAY,
  WATCH_SECONDS,
  advanceClock,
  estimateVoyageDays,
  watchesToDays,
} from "../core/voyage-time.js";
import {
  activeDiscoveryTrade,
  advanceDiscoveryConsequences,
  seasonalSiteActive,
} from "../core/discoveries.js";
import { advanceEconomyState, formatCrowns } from "../core/economy.js";
import {
  advanceRegionalResources,
  runRegionalIndustries,
} from "../core/regional.js";
import { advanceRivalDay } from "../core/rivals.js";
import { ageCargo } from "../core/cargo.js";
import { ageWarehouseCargo } from "../core/warehouses.js";
import {
  collectTradingPostIncome,
  shipyardDemand,
  tradingPostPorts,
} from "../core/port-projects.js";
import {
  deferPastEarlyGrace,
  inEarlyVoyageGrace,
  storylineOpen,
} from "../core/early-voyage.js";
import {
  discoverySites,
  goods,
  ports,
  productionChains,
} from "../world-data.js";
import { eventTemplates } from "../data/world-events.js";
import {
  fortuneStanding,
  recordFortuneTier,
  resolveWarRaids,
  settleHarborUpkeep,
} from "../core/fortune.js";
import { isContractLapsed } from "../core/contracts.js";
import { processObligations, processWages } from "../core/operations.js";
import { recordVoyageEntry } from "../core/voyage-ledger.js";
import { resolveCrewIncident } from "../core/crew.js";
import { WIND_VEER_PER_WATCH } from "../core/wind.js";
import { runFleetDay } from "../core/fleet.js";
import {
  scenarioDailyTransfer,
  theFaction,
} from "../core/merchant-scenario.js";

export function createCalendar(ctx) {
  const {
    addNews,
    changeStanding,
    dominantFaction,
    dynamicEventModifiers,
    economyState,
    game,
    getInterpolatedWeather,
    getPortByName,
    goodName,
    operationalShipStats,
    queueNotice,
    refreshOpenShipPanel,
    rememberMarket,
    revealContractDestination,
    routeDistanceBetween,
    scenario,
    session,
    shiftFactionInfluence,
    ship,
    showMessage,
    trackRivalShips,
    visibility,
    worldEvents,
    wrappedDistance,
  } = ctx;
  function initializeWorldSchedule() {
    // Event timings are written in one-watch days; watchesToDays keeps their
    // spacing and length in play time on the six-watch calendar.
    const plan = [
      ["spiceAuction", 4],
      ["marchMobilization", 7],
      ["loomStrike", 10],
      ["courtSeason", 14],
      ["tunnelCollapse", 18],
      ["fenEmbargo", 22],
    ];
    // A new captain's first days stay quiet; the schedule starts after them.
    const firstStartDay = watchesToDays(plan[0][1]);
    game.scheduledEvents = plan.map(([templateId, watchDay]) => {
      const startDay = deferPastEarlyGrace(
        watchesToDays(watchDay),
        firstStartDay,
      );
      return {
        id: "E" + game.worldEventSerial++,
        templateId,
        startDay,
        endDay:
          startDay + watchesToDays(eventTemplates[templateId].duration) - 1,
        known: false,
        started: false,
        ended: false,
      };
    });
  }

  function ensureFutureEvents() {
    const future = game.scheduledEvents.filter(
      (e) => !e.ended && e.startDay > game.day,
    );
    if (future.length >= 2) return;
    const keys = Object.keys(eventTemplates);
    const last = Math.max(
      game.day,
      ...game.scheduledEvents.map((e) => e.startDay),
    );
    for (let i = future.length; i < 3; i++) {
      const templateId = keys[(game.worldEventSerial + i) % keys.length];
      const spacing = watchesToDays(4);
      const startDay = last + spacing + i * spacing;
      game.scheduledEvents.push({
        id: "E" + game.worldEventSerial++,
        templateId,
        startDay,
        endDay:
          startDay + watchesToDays(eventTemplates[templateId].duration) - 1,
        known: false,
        started: false,
        ended: false,
      });
    }
  }

  function processWorldEventsForDay() {
    for (const event of game.activeWorldEvents) {
      if (!event.ended && game.day > event.endDay) {
        event.ended = true;
        const t = eventTemplates[event.templateId];
        addNews(
          t.title + " ends",
          t.port +
            " markets are beginning to normalize, though the political consequences remain.",
        );
      }
    }
    game.activeWorldEvents = game.activeWorldEvents.filter((e) => !e.ended);
    for (const event of game.scheduledEvents) {
      if (event.started || event.startDay !== game.day) continue;
      event.started = true;
      const t = eventTemplates[event.templateId];
      const port = getPortByName(t.port);
      const state = economyState(port, t.good);
      state.stock = clamp(state.stock + t.stockDelta, 0, 70);
      shiftFactionInfluence(port, t.faction, t.factionShift);
      game.activeWorldEvents.push(event);
      addNews(
        t.title,
        t.description +
          " " +
          t.faction +
          " has gained influence in " +
          t.port +
          ".",
      );
    }
    ensureFutureEvents();
  }

  function processRegionalCrisesForDay() {
    const result = advanceCrises(game.regionalCrises, game.day);
    game.regionalCrises = result.state;
    for (const transition of result.transitions) {
      const arc = game.regionalCrises.arcs[transition.id];
      const template = CRISIS_TEMPLATES[transition.id];
      if (transition.phase === "warning") {
        addNews(template.title + ": warning signs", template.warning);
        continue;
      }
      if (transition.phase === "active") {
        const stock = game.economy[template.port]?.[template.good];
        if (stock) stock.stock = clamp(stock.stock - 8, 0, 70);
        addNews(template.title, template.active);
        showMessage(
          `REGIONAL CRISIS · ${template.title} in ${template.port}`,
          5,
        );
        continue;
      }
      applyCrisisAftermath(
        game.regionalEconomy[template.port],
        template,
        transition.outcome,
      );
      addNews(template.title + ": lasting aftermath", template.ignored);
      arc.outcome = transition.outcome;
    }
  }

  // A victorious faction installs a garrison council in the defeated harbor.
  // Port politics are rebuilt from world data on load, so this is idempotent and
  // re-applied from the saved war outcome.
  function applyWarOccupation(template, victor) {
    const occupation = warSettlementInfluence(template, victor);
    const port = occupation && getPortByName(occupation.port);
    if (!port || port.factions.some((f) => f.name === occupation.faction))
      return null;
    port.factions.push({
      name: occupation.faction,
      influence: 5,
      note: `Garrison council installed after ${template.title}.`,
    });
    shiftFactionInfluence(port, occupation.faction, occupation.amount);
    return occupation;
  }

  function processFactionWarsForDay() {
    const result = advanceFactionWars(game.factionWars, game.day, {
      standings: game.factionStanding,
      seed: game.mapSeed ?? "",
    });
    game.factionWars = result.state;
    for (const transition of result.transitions) {
      const template = FACTION_WARS[transition.id];
      const [left, right] = template.ports;
      if (transition.phase === "brewing") {
        addNews(`${template.title}: war clouds`, template.cause);
      } else if (transition.phase === "active") {
        addNews(
          template.title,
          `Fighting has begun between ${left} and ${right}. The border on your chart will move as the war turns. Iron, timber, provisions and medicine are dear in both harbors.`,
        );
        showMessage(`WAR · ${template.title} · ${left} against ${right}`, 5);
      } else if (transition.phase === "front") {
        const loser = transition.leader === left ? right : left;
        addNews(
          `${template.title}: the front moves`,
          `${transition.leader} has pushed its border deeper into the hinterland of ${loser}.`,
        );
      } else if (transition.phase === "settled") {
        if (!transition.victor) {
          addNews(
            `${template.title}: an armed truce`,
            `Neither ${left} nor ${right} could break the other. The new border is fixed where the armies halted.`,
          );
          continue;
        }
        const loser = transition.victor === left ? right : left;
        const occupation = applyWarOccupation(template, transition.victor);
        addNews(
          `${template.title}: ${transition.victor} triumphant`,
          `${loser} has ceded its borderlands. ${occupation ? `${occupation.faction} now sits on the harbor council of ${loser}, and its imports carry a war indemnity.` : ""}`.trim(),
        );
        showMessage(`WAR ENDS · ${transition.victor} redraws the border`, 5);
      }
    }
  }

  // Keepers, dredgers, factors, and shipwrights are paid daily. What the purse
  // cannot cover becomes arrears, and funded lights and slipways stand idle.
  function settleHarborWorksUpkeep() {
    const result = settleHarborUpkeep(
      game.fortune,
      game.portProjects,
      game.coins,
      game.factionWars,
    );
    game.coins = result.coins;
    if (result.paid)
      recordVoyageEntry(
        game.voyageLedger,
        "upkeep",
        result.paid,
        session.currentPort?.name,
      );
    if (result.lapsedNow) {
      addNews(
        "Harbor works unpaid",
        `Your purse could not cover ${result.upkeep} crowns of harbor upkeep. Your lighthouses go dark and your slipways stand idle until ${result.arrears} crowns of arrears are paid.`,
      );
      showMessage(
        `UPKEEP UNPAID · ${result.arrears} crowns in arrears. Funded lights and shipyards are idle.`,
        5,
      );
    } else if (result.restoredNow) {
      addNews(
        "Harbor works paid up",
        "Your arrears are settled. Keepers relight your beacons and the shipwrights return to the slipways.",
      );
    }
  }

  // War bands raid trading posts in harbors under attack. A garrison holds a
  // post; without one it may be sacked and its warehouse plundered.
  function processWarRaidsForDay() {
    const events = resolveWarRaids({
      projectState: game.portProjects,
      warState: game.factionWars,
      warehouses: game.warehouses,
      day: game.day,
      seed: game.mapSeed ?? "",
      pressure: fortuneStanding(game).pressure,
    });
    for (const event of events) {
      if (event.type !== "sacked") continue;
      addNews(
        `Trading post sacked at ${event.portName}`,
        `War bands broke into your factor's house at ${event.portName}${event.cargoLost ? ` and carried off ${event.cargoLost} lot${event.cargoLost === 1 ? "" : "s"} of stored cargo` : ""}. The post pays nothing until you rebuild it from Harbor works.`,
      );
      showMessage(`WAR · Your trading post at ${event.portName} was sacked`, 5);
    }
  }

  // A fortune that climbs into a new tier draws fresh attention.
  function announceFortuneTier() {
    const { tier } = fortuneStanding(game);
    const risen = recordFortuneTier(game.fortune, tier);
    if (!risen) return;
    addNews(`Your fortune is ${risen.name.toLowerCase()}`, risen.effect);
  }

  function runEconomyDay() {
    for (const port of ports) {
      const regional = game.regionalEconomy[port.name];
      const resourceModifiers = advanceRegionalResources(
        regional,
        game.economy[port.name],
        productionChains,
      );
      const yardDemand = shipyardDemand(game.portProjects, port.name);
      for (const key of Object.keys(goods)) {
        const state = economyState(port, key),
          mods = dynamicEventModifiers(port, key);
        advanceEconomyState(state, {
          production:
            mods.production + (resourceModifiers[key]?.production || 0),
          consumption: mods.consumption + (yardDemand?.[key] || 0),
        });
      }
      game.productionReports[port.name] = runRegionalIndustries(
        game.economy[port.name],
        productionChains,
        port.industries,
        regional,
      );
    }
    if (game.laws.charter) {
      const plan = scenario();
      const source = economyState(getPortByName(plan.supplier), plan.good);
      const dest = economyState(getPortByName(plan.port), plan.good);
      const moved = scenarioDailyTransfer(plan, source.stock);
      source.stock -= moved;
      dest.stock = clamp(dest.stock + moved, 0, 70);
    }
    for (const trade of activeDiscoveryTrade(game.discoveries)) {
      const site = discoverySites.find(
        (entry) => entry.id === trade.discoveryId,
      );
      if (site?.season && !seasonalSiteActive(site, game.day)) continue;
      const origin = getPortByName(trade.origin);
      const destination = getPortByName(trade.destination);
      if (
        !origin ||
        !destination ||
        !game.economy[destination.name]?.[trade.good]
      )
        continue;
      const source = game.economy[origin.name]?.[trade.good];
      const moved = source
        ? Math.min(trade.units, Math.max(0, source.stock - 5))
        : trade.units;
      if (source) source.stock -= moved;
      game.economy[destination.name][trade.good].stock = clamp(
        game.economy[destination.name][trade.good].stock + moved,
        0,
        70,
      );
    }
  }

  function maybeStartShortage() {
    const e = worldEvents.shortage;
    const plan = scenario();
    if (
      !e.active &&
      !game.laws.charter &&
      game.completedContracts >= 2 &&
      !inEarlyVoyageGrace(game)
    ) {
      e.active = true;
      e.startDay = game.day;
      const stock = economyState(getPortByName(plan.port), plan.good);
      stock.stock = Math.min(stock.stock, 3);
      addNews(
        plan.title,
        plan.description +
          ` ${theFaction(plan.faction).replace(/^t/, "T")} is seeking captains who can bring ${plan.goodName} from ${plan.suppliers.join(" or ")}.`,
      );
      showMessage(
        `PORT NEWS: ${plan.port} is suffering a shortage of ${plan.goodName}. Its buyers are paying a premium.`,
        4.5,
      );
    }
  }

  function updateMilestoneCompletion() {
    if (
      !game.milestone.complete &&
      game.completedContracts >= 3 &&
      game.milestone.shortageExploited &&
      game.milestone.lawChanged
    ) {
      game.milestone.complete = true;
      game.coins += 250;
      addNews(
        "A Merchant Prince Rises",
        "Your contracts, market coup, and political victory have earned you a chartered seat among the great trading houses. Bonus: 250 crowns.",
      );
      showMessage(
        "MILESTONE COMPLETE · You are recognized as a Merchant Prince! +250 crowns",
        6,
      );
    }
  }

  function processOfficerAmbitions() {
    // Officers wait until the captain has found their feet before asking favors.
    if (!storylineOpen("officerFavors", game)) return;
    const result = advanceOfficerAmbitions(
      game.specialists,
      game.day,
      (destination) => {
        const port = getPortByName(destination);
        const distance = session.currentPort
          ? (routeDistanceBetween(session.currentPort.name, destination) ??
            wrappedDistance(
              session.currentPort.x,
              session.currentPort.y,
              port.x,
              port.y,
            ))
          : wrappedDistance(ship.x, ship.y, port.x, port.y);
        return estimateVoyageDays(distance, {
          maxSpeed: operationalShipStats().maxSpeed,
        });
      },
    );
    game.specialists = result.state;
    for (const event of result.events) {
      addNews(event.title, event.body);
      revealContractDestination(
        getPortByName(OFFICER_AMBITIONS[event.officerId].destination),
      );
      showMessage(`${event.title} · Ship → Officers`, 6);
    }
  }

  // Rate processes (spoilage, markets, industry) run once per watch, at the
  // pace they were tuned for; a calendar day holds WATCHES_PER_DAY watches,
  // the last of which is run by runCalendarDay at dawn.
  function runWatchProcesses() {
    ageCargo(game.cargoLots, 1);
    ageWarehouseCargo(game.warehouses, 1);
    runEconomyDay();
  }

  // Pass whole calendar days (rest, expeditions, waiting in port). The time of
  // day is unchanged, so the sun stays where the calendar left it.
  function advanceDays(days) {
    days = Math.max(0, Math.floor(days));
    for (let i = 0; i < days; i++) {
      for (let watch = 1; watch < WATCHES_PER_DAY; watch++) runWatchProcesses();
      runCalendarDay();
    }
    settleElapsedTime(days, days * WATCHES_PER_DAY);
  }

  // Apply the watch and dawn boundaries the clock crossed while underway.
  function passClockBoundaries(boundaries) {
    let days = 0;
    for (const boundary of boundaries) {
      if (boundary === "dawn") {
        runCalendarDay();
        days++;
      } else runWatchProcesses();
    }
    settleElapsedTime(days, boundaries.length);
  }

  // A new calendar day at dawn: the daily simulation, with this watch's rate
  // processes.
  function runCalendarDay() {
    {
      game.day++;
      ageCargo(game.cargoLots, 1);
      ageWarehouseCargo(game.warehouses, 1);
      const wages = processWages(game.operations, game.day, game.coins);
      game.operations = wages.operations;
      game.coins = wages.coins;
      if (wages.paid)
        recordVoyageEntry(
          game.voyageLedger,
          "wages",
          wages.paid,
          session.currentPort?.name,
        );
      if (wages.paid)
        addNews(
          "Crew paid",
          wages.arrearsPaid
            ? `${formatCrowns(wages.paid)} paid in crew wages, including ${formatCrowns(wages.arrearsPaid)} of back pay.`
            : `${formatCrowns(wages.paid)} paid in crew wages.`,
        );
      if (wages.missed)
        addNews(
          "Wages missed",
          `${formatCrowns(wages.missed)} entered arrears. Crew morale has fallen.`,
        );
      const crewEvent = resolveCrewIncident(game.operations.crew, {
        day: game.day,
        arrears: game.operations.wageArrears,
        coins: game.coins,
      });
      game.operations.crew = crewEvent.crew;
      if (crewEvent.incident) {
        game.coins -= crewEvent.incident.coinsLost;
        game.operations.morale = clamp(
          game.operations.morale + crewEvent.incident.morale,
          0,
          100,
        );
        addNews(crewEvent.incident.title, crewEvent.incident.body);
      }
      const postIncome = collectTradingPostIncome(
        game.portProjects,
        game.regionalEconomy,
      );
      game.coins += postIncome.total;
      for (const portName of tradingPostPorts(game.portProjects)) {
        const port = getPortByName(portName);
        if (port) rememberMarket(port);
      }
      settleHarborWorksUpkeep();
      const specialistEvent = resolveSpecialistEvent(
        game.specialists,
        game.day,
      );
      game.specialists = specialistEvent.state;
      if (specialistEvent.event) {
        game.coins = Math.max(0, game.coins + specialistEvent.event.coins);
        game.operations.morale = clamp(
          game.operations.morale + specialistEvent.event.morale,
          0,
          100,
        );
        // Say what the event did, not only the officer's standing trait.
        const { body, morale, coins } = specialistEvent.event;
        const effects = [
          `morale ${morale > 0 ? "+" : "−"}${Math.abs(morale)}`,
          coins && `${coins > 0 ? "+" : "−"}${Math.abs(coins)} crowns`,
        ].filter(Boolean);
        addNews(specialistEvent.event.title, `${body} (${effects.join(", ")})`);
      }
      processOfficerAmbitions();
      processWorldEventsForDay();
      processRegionalCrisesForDay();
      processFactionWarsForDay();
      processWarRaidsForDay();
      runEconomyDay();
      runFleetDay(game);
      runRivalDay();
      announceFortuneTier();
      for (const route of advanceDiscoveryConsequences(
        game.discoveries,
        game.day,
      )) {
        const site = discoverySites.find(
          (entry) => entry.id === route.discoveryId,
        );
        addNews(
          site.name + " enters common use",
          "Merchants now work the route between " +
            route.origin +
            " and " +
            route.destination +
            ", changing the supply of " +
            goods[route.good].name +
            ".",
        );
      }
    }
  }

  function settleElapsedTime(days, watches) {
    const obligations = processObligations(game.operations, game.day);
    game.operations = obligations.operations;
    for (const obligation of obligations.failed) {
      changeStanding(obligation.faction, -8);
      addNews(
        "Faction obligation broken",
        `You failed to call on ${obligation.faction} before Day ${obligation.dueDay}.`,
      );
    }
    if (watches) {
      // The wind veers gradually each watch rather than swinging round.
      game.windAngle += WIND_VEER_PER_WATCH * watches;
      game.windStrength =
        0.1 +
        (((game.day * WATCHES_PER_DAY + game.clock.watch) * 41) % 10) / 100;
      const weather = getInterpolatedWeather();
      game.weatherName = weather.name;
      game.weatherVisibilityKm = weather.visibilityKm;
      visibility.lastRadius = -1;
    }
    const retained = [];
    const lapsed = [];
    for (const contract of game.activeContracts) {
      if (isContractLapsed(contract, game.day, session.currentPort?.name)) {
        lapsed.push(contract);
        game.failedContracts++;
        changeStanding(contract.faction, -3);
        addNews(
          "Contract failed",
          contract.kind === "survey"
            ? `${contract.title} expired before the survey was completed.`
            : contract.perishable
              ? `${contract.title} spoiled before reaching ${contract.destination}.`
              : `${contract.title} expired before reaching ${contract.destination}.`,
        );
      } else retained.push(contract);
    }
    game.activeContracts = retained;
    // A lapse otherwise only reaches the ledger's news, so the cargo simply
    // vanishes from the hold; say so where the captain is looking.
    if (lapsed.length)
      queueNotice(
        lapsed.length === 1
          ? `COMMISSION LAPSED · ${lapsed[0].title} was cancelled · −3 standing with ${lapsed[0].faction}.`
          : `CONTRACTS LAPSED · ${lapsed.length} contracts were cancelled. See Ledger → Reports → News.`,
        6,
      );
    maybeStartShortage();
    updateMilestoneCompletion();
    if (days) refreshOpenShipPanel();
  }

  function normalizeVoyageTimeState() {
    if (game.departedFromPort === null) return resetVoyageTimeState();
    const totalProgress = Math.max(0, Number(game.voyageDayProgress) || 0);
    const wholeProgressDays = Math.floor(totalProgress);
    game.voyageDayProgress = totalProgress - wholeProgressDays;
    game.voyageDaysElapsed =
      wholeProgressDays +
      Math.max(0, Math.floor(Number(game.voyageDaysElapsed) || 0));
  }

  function resetVoyageTimeState() {
    game.voyageDayProgress = 0;
    game.voyageDaysElapsed = 0;
    game.operations.hungerCharged = 0;
  }

  // Watches charged for the passage just completed.
  function settledVoyageWatches() {
    return Math.max(
      1,
      game.voyageDaysElapsed + (game.voyageDayProgress > 0.0001 ? 1 : 0),
    );
  }

  // Time passes while the ship is underway. The voyage tally (in watches)
  // prices the passage; the calendar clock moves the sun and the day.
  function advanceUnderwayTime(dt) {
    if (game.departedFromPort === null || ship.anchored) return;
    game.voyageDayProgress += Math.max(0, dt) / WATCH_SECONDS;
    const fullWatches = Math.floor(game.voyageDayProgress);
    game.voyageDayProgress -= fullWatches;
    game.voyageDaysElapsed += fullWatches;
    const clock = advanceClock(game.clock, dt);
    game.clock = {
      watch: clock.watch,
      progress: clock.progress,
      watches: clock.watches,
    };
    if (clock.boundaries.length) passClockBoundaries(clock.boundaries);
  }

  // Docking finishes the watch in progress, as a passage is reckoned in whole
  // watches; the sun moves on to the end of that watch.
  function settleClockAtDocking() {
    if (game.clock.progress <= 0) return;
    const clock = advanceClock(
      game.clock,
      (1 - game.clock.progress) * WATCH_SECONDS,
    );
    game.clock = { watch: clock.watch, progress: 0, watches: clock.watches };
    if (clock.boundaries.length) passClockBoundaries(clock.boundaries);
  }

  // Applies the world-side consequences of rival schemes and story beats.
  function applyRivalEvents(events = []) {
    for (const event of events) {
      if (event.type === "scheme" && event.kind === "undercut") {
        const port = getPortByName(event.port);
        const state = port && game.economy[port.name]?.[event.goodKey];
        if (state) state.stock = clamp(state.stock + event.stock, 0, 70);
      } else if (event.type === "scheme" && event.kind === "rumor") {
        const port = getPortByName(event.port);
        if (port)
          changeStanding(dominantFaction(port).name, -event.standingPenalty);
      } else if (event.type === "scheme" && event.kind === "shadow") {
        trackRivalShips(event.rivalId, game.day + watchesToDays(3));
      } else if (event.type === "betrayal") {
        const port = event.port && getPortByName(event.port);
        const state = port && game.economy[port.name]?.[event.goodKey];
        if (state) state.stock = clamp(state.stock + 8, 0, 70);
        const rumorPort = event.rumorPort && getPortByName(event.rumorPort);
        if (rumorPort)
          changeStanding(
            dominantFaction(rumorPort).name,
            -event.standingPenalty,
          );
      } else if (event.type === "arc" && event.path === "duel") {
        trackRivalShips(event.rivalId, game.day + watchesToDays(10));
        showMessage(
          `CHALLENGE · ${event.title}. Their ship is marked on your chart.`,
          5,
        );
      }
      addNews(event.title, event.body);
    }
  }

  function runRivalDay() {
    // Rival houses notice a new captain only once the opening days are past.
    if (!storylineOpen("rivalSchemes", game)) return;
    const result = advanceRivalDay(game.rivals, {
      day: game.day,
      goodName,
      pressure: fortuneStanding(game).pressure,
    });
    game.rivals = result.state;
    applyRivalEvents(result.events);
  }

  return {
    advanceDays,
    initializeWorldSchedule,
    advanceUnderwayTime,
    applyRivalEvents,
    applyWarOccupation,
    maybeStartShortage,
    normalizeVoyageTimeState,
    processOfficerAmbitions,
    processWorldEventsForDay,
    resetVoyageTimeState,
    settleClockAtDocking,
    settledVoyageWatches,
    updateMilestoneCompletion,
  };
}
