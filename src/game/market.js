import { availableMarketGoods } from "../core/regional.js";
import {
  bestTradeOpportunity as findBestTradeOpportunity,
  upcomingEvents as findUpcomingEvents,
} from "../core/intelligence.js";
import {
  buyPrice,
  economyCondition as classifyEconomy,
  sellPrice,
} from "../core/economy.js";
import { crisisAtPort, crisisEconomyModifiers } from "../core/crises.js";
import { eventTemplates } from "../data/world-events.js";
import { goods, ports, productionChains } from "../world-data.js";
import { jurisdictionLaw, tradeQuote } from "../core/jurisdictions.js";
import { rivalPriceMultiplier } from "../core/rivals.js";
import {
  scenarioLawPriceMultiplier,
  scenarioShortagePriceMultiplier,
} from "../core/merchant-scenario.js";
import { warEconomyModifiers } from "../core/faction-wars.js";

export function createMarket(ctx) {
  const { dominantFaction, game, scenario, session, worldEvents } = ctx;
  function activeEventsAt(portName) {
    return game.activeWorldEvents.filter(
      (e) => !e.ended && eventTemplates[e.templateId].port === portName,
    );
  }

  function eventForRoute(routeName) {
    return game.activeWorldEvents.find(
      (e) => !e.ended && eventTemplates[e.templateId].routeName === routeName,
    );
  }

  function dynamicEventModifiers(port, key) {
    let price = 1,
      production = 0,
      consumption = 0;
    for (const e of activeEventsAt(port.name)) {
      const t = eventTemplates[e.templateId];
      if (t.good === key) {
        price *= t.priceMultiplier;
        production += t.productionDelta;
        consumption += t.consumptionDelta;
      }
    }
    const crisis = crisisEconomyModifiers(game.regionalCrises, port.name, key);
    price *= crisis.price;
    price *= warEconomyModifiers(game.factionWars, port.name, key).price;
    production += crisis.production;
    consumption += crisis.consumption;
    return { price, production, consumption };
  }

  function economyState(port, key) {
    return game.economy[port.name][key];
  }

  function economyCondition(port, key) {
    return classifyEconomy(economyState(port, key));
  }

  function eventPriceMultiplier(port, key) {
    let multiplier = scenarioShortagePriceMultiplier(
      scenario(),
      worldEvents.shortage.active,
      port.name,
      key,
    );
    multiplier *= dynamicEventModifiers(port, key).price;
    multiplier *= rivalPriceMultiplier(game.rivals, port.name, key, game.day);
    return multiplier;
  }

  function lawPriceMultiplier(port, key) {
    return scenarioLawPriceMultiplier(
      scenario(),
      game.laws.charter,
      port.name,
      key,
    );
  }

  function goodName(key) {
    return goods[key]?.name || key;
  }

  function upcomingEvents(days = 9) {
    return findUpcomingEvents(game.scheduledEvents, game.day, days);
  }

  function bestTradeOpportunity() {
    return findBestTradeOpportunity(
      Object.keys(goods),
      ports,
      buyPriceFor,
      sellPriceFor,
    );
  }

  function marketAssessment(port, key) {
    const buy = buyPriceFor(port, key),
      sell = sellPriceFor(port, key),
      mid = (buy + sell) / 2,
      ratio = mid / goods[key].base;
    const label =
      ratio < 0.84 ? "Bargain" : ratio > 1.22 ? "Expensive" : "Fair";
    return { buy, sell, label };
  }

  function pricingOptions(port, key) {
    return {
      state: economyState(port, key),
      good: { ...goods[key], key },
      bias: port.bias[key],
      day: game.day,
      portName: port.name,
      eventMultiplier: eventPriceMultiplier(port, key),
      lawMultiplier: lawPriceMultiplier(port, key),
    };
  }

  function buyPriceFor(port, key) {
    return buyPrice(pricingOptions(port, key));
  }

  function sellPriceFor(port, key) {
    return sellPrice(pricingOptions(port, key));
  }

  function rememberLocalMarket() {
    if (session.currentPort) rememberMarket(session.currentPort);
  }

  // Records a harbor's sale quotes in the ledger: on a visit, or daily from a
  // trading post's factor.
  function rememberMarket(port) {
    game.marketNotes[port.name] = {
      day: game.day,
      prices: Object.fromEntries(
        [
          ...availableMarketGoods(
            game.regionalEconomy[port.name],
            productionChains,
            Object.keys(goods),
            port.industries,
          ),
        ].map((key) => [
          key,
          tradeQuote(sellPriceFor(port, key), legalStatusAt(port, key), "sell"),
        ]),
      ),
    };
  }

  function legalStatusAt(port, key) {
    return jurisdictionLaw(port.name, key, {
      crises: crisisAtPort(game.regionalCrises, port.name),
      dominantFaction: dominantFaction(port).name,
    });
  }

  return {
    activeEventsAt,
    bestTradeOpportunity,
    buyPriceFor,
    dynamicEventModifiers,
    economyCondition,
    economyState,
    eventForRoute,
    goodName,
    legalStatusAt,
    marketAssessment,
    pricingOptions,
    rememberLocalMarket,
    rememberMarket,
    sellPriceFor,
    upcomingEvents,
  };
}
