import {
  RUMOR_COST,
  createRumorLead,
  expireRumorLeads,
  targetMatchesFaction,
} from "../core/rumors.js";
import { adjustedIntelCost } from "../core/operations.js";
import { discoverySites, explorationSites, goods } from "../world-data.js";
import { eventTemplates } from "../data/world-events.js";
import { watchesToDays } from "../core/voyage-time.js";

export function createIntelFlow(ctx) {
  const {
    WORLD,
    addNews,
    bestTradeOpportunity,
    buyPriceFor,
    claimDiscovery,
    game,
    getPortByName,
    merchantShips,
    recordMerchantSighting,
    renderPortSystems,
    revealContractDestination,
    revealExplorationSurvey,
    saveGameState,
    sellPriceFor,
    session,
    ship,
    showIntelReport,
    showMessage,
    upcomingEvents,
    updateHud,
    wrappedDistance,
  } = ctx;
  function makeIntelOffers(port) {
    const event =
      upcomingEvents(12).find(
        (e) => eventTemplates[e.templateId].port === port.name,
      ) || upcomingEvents(12)[0];
    const opportunity = bestTradeOpportunity();
    const connected = merchantShips.filter(
      (m) => m.origin === port.name || m.destination === port.name,
    );
    const merchant =
      connected[
        (game.day + port.name.length) % Math.max(1, connected.length)
      ] || merchantShips[(game.day + port.name.length) % merchantShips.length];
    const offers = [];
    if (event) {
      const t = eventTemplates[event.templateId];
      offers.push({
        id: "I" + game.intelSerial++,
        type: "forecast",
        title: "Political and market forecast",
        cost: 16,
        confidence: 88,
        eventId: event.id,
        affectedPort: t.port,
        startDay: event.startDay,
        expiresDay: event.endDay,
        body:
          t.forecast +
          " Expected near Day " +
          event.startDay +
          " in " +
          t.port +
          ".",
      });
    }
    const buyPort = getPortByName(opportunity.buy),
      sellPort = getPortByName(opportunity.sell),
      buyQuote = buyPriceFor(buyPort, opportunity.key),
      sellQuote = sellPriceFor(sellPort, opportunity.key);
    offers.push({
      id: "I" + game.intelSerial++,
      type: "market",
      title: "Factor’s price circular",
      cost: 10,
      confidence: 94,
      goodKey: opportunity.key,
      buyPort: opportunity.buy,
      sellPort: opportunity.sell,
      buyQuote,
      sellQuote,
      margin: sellQuote - buyQuote,
      expiresDay: game.day + watchesToDays(3),
      body:
        "Buy " +
        goods[opportunity.key].name +
        " in " +
        opportunity.buy +
        " for about " +
        buyQuote +
        " crowns and sell in " +
        opportunity.sell +
        " for about " +
        sellQuote +
        ". Estimated executable margin: " +
        (sellQuote - buyQuote) +
        " crowns per unit before prices move.",
    });
    offers.push({
      id: "I" + game.intelSerial++,
      type: "shipping",
      title: "Harbormaster’s sailing list",
      cost: 8,
      confidence: 96,
      merchantId: merchant.id,
      expiresDay: game.day + watchesToDays(5),
      body:
        merchant.name +
        " is carrying " +
        merchant.cargoUnits +
        " units of " +
        goods[merchant.cargoKey].name +
        " from " +
        merchant.origin +
        " to " +
        merchant.destination +
        ". The vessel will be tracked on your chart through Day " +
        (game.day + watchesToDays(5)) +
        ".",
    });
    return offers;
  }

  function ensureIntelOffers(port) {
    let cache = game.intelOffers[port.name];
    if (!cache || game.day - cache.refreshedDay >= watchesToDays(3)) {
      cache = { refreshedDay: game.day, offers: makeIntelOffers(port) };
      game.intelOffers[port.name] = cache;
    }
    return cache.offers;
  }

  function buyIntel(id) {
    if (!session.currentPort) return;
    const offers = ensureIntelOffers(session.currentPort),
      offer = offers.find((o) => o.id === id);
    if (!offer) return;
    const localStanding = Math.max(
      0,
      ...session.currentPort.factions.map(
        (faction) => game.factionStanding[faction.name] || 0,
      ),
    );
    const cost = adjustedIntelCost(offer.cost, localStanding);
    if (game.coins < cost)
      return showMessage("You cannot afford that intelligence report.");
    game.coins -= cost;
    offer.boughtDay = game.day;
    offer.origin = session.currentPort.name;
    const purchased = { ...offer };
    game.intelligence.unshift(purchased);
    offers.splice(offers.indexOf(offer), 1);
    if (offer.eventId) {
      const event = game.scheduledEvents.find((e) => e.id === offer.eventId);
      if (event) {
        event.known = true;
        const t = eventTemplates[event.templateId];
        revealContractDestination(getPortByName(t.port));
      }
    }
    if (offer.type === "market") {
      revealContractDestination(getPortByName(offer.buyPort));
      revealContractDestination(getPortByName(offer.sellPort));
    }
    if (offer.merchantId) {
      const merchant = merchantShips.find((m) => m.id === offer.merchantId);
      if (merchant) {
        merchant.trackedUntil = Math.max(
          merchant.trackedUntil,
          game.day + watchesToDays(5),
        );
        recordMerchantSighting(merchant);
      }
    }
    addNews(
      "Intelligence purchased",
      offer.title +
        " acquired in " +
        session.currentPort.name +
        " for " +
        cost +
        " crowns.",
    );
    renderPortSystems();
    updateHud();
    showIntelReport(purchased);
  }

  function activeRumorLeads() {
    return game.discoveries.rumorLeads.filter(
      (lead) =>
        !lead.resolvedDay && !lead.expiredDay && game.day <= lead.expiresDay,
    );
  }

  function hasRumorSpecialist() {
    return game.specialists.officers.some(
      (officer) =>
        ["navigator", "naturalist"].includes(officer.id) &&
        officer.loyalty >= 45,
    );
  }

  function rumorTargetsForPort(port) {
    const localFactions = port.factions.map((faction) => faction.name);
    const known = new Set([
      ...Object.keys(game.discoveries.found),
      ...Object.keys(game.exploration.sites),
      ...game.discoveries.rumorLeads
        .filter((lead) => !lead.resolvedDay && !lead.expiredDay)
        .map((lead) => lead.targetId),
    ]);
    const candidates = [
      ...discoverySites.filter((site) => !known.has(site.id)),
      ...explorationSites.filter((site) => !known.has(site.id)),
    ];
    const factional = candidates.filter((target) =>
      targetMatchesFaction(target, localFactions),
    );
    return factional.length ? factional : candidates;
  }

  function buyRumorLead() {
    if (!session.currentPort) return;
    if (game.coins < RUMOR_COST)
      return showMessage("You cannot afford tavern rumors.");
    const targets = rumorTargetsForPort(session.currentPort);
    if (!targets.length) return showMessage("No fresh rumors circulate here.");
    const target = targets[game.day % targets.length];
    const lead = createRumorLead({
      port: session.currentPort,
      target,
      day: game.day,
      worldWidth: WORLD.w,
      factionRelated: targetMatchesFaction(
        target,
        session.currentPort.factions.map((f) => f.name),
      ),
      specialistBonus: hasRumorSpecialist(),
      falseLead: game.day % 9 === 0,
    });
    game.coins -= RUMOR_COST;
    game.discoveries.rumorLeads.unshift(lead);
    addNews(
      "Rumor purchased",
      `${session.currentPort.name} whispers point ${lead.clue} The search circle has been marked on your chart through Day ${lead.expiresDay}.`,
    );
    showMessage(`RUMOR LEAD · ${lead.clue}`, 4);
    renderPortSystems();
    updateHud();
    saveGameState();
  }

  function resolveRumorLead(lead) {
    lead.resolvedDay = game.day;
    if (lead.falseLead) {
      addNews("False rumor", `${lead.clue} led only to empty water.`);
      showMessage("FALSE RUMOR · the clue found only empty water", 3.5);
      return;
    }
    if (lead.targetKind === "expedition") {
      const site = explorationSites.find((entry) => entry.id === lead.targetId);
      if (site) {
        revealExplorationSurvey(site, false);
        addNews(
          "Expedition lead confirmed",
          `${site.name} has been sketched onto your chart. Sail there slowly to launch an expedition.`,
        );
        showMessage(`EXPEDITION LEAD · ${site.name} marked`, 4);
      }
      return;
    }
    const site = discoverySites.find((entry) => entry.id === lead.targetId);
    if (site) claimDiscovery(site);
  }

  function checkRumorLeads() {
    for (const lead of expireRumorLeads(game.discoveries.rumorLeads, game.day))
      addNews(
        "Rumor expired",
        `${lead.clue} is no longer considered reliable.`,
      );
    for (const lead of activeRumorLeads()) {
      const distance = wrappedDistance(ship.x, ship.y, lead.x, lead.y);
      if (distance <= lead.radius) resolveRumorLead(lead);
    }
  }

  return {
    activeRumorLeads,
    buyIntel,
    buyRumorLead,
    checkRumorLeads,
    ensureIntelOffers,
  };
}
