import assert from "node:assert/strict";
import test from "node:test";
import { LEGACY_SCENARIO } from "../src/core/merchant-scenario.js";
import { createEconomySetup } from "../src/game/economy-setup.js";
import { eventTemplates } from "../src/data/world-events.js";
import { createMarket } from "../src/game/market.js";
import { goods, ports } from "../src/world-data.js";
import { createFixture } from "./helpers/game-fixture.js";

const portByName = (name) => ports.find((port) => port.name === name);

function setup() {
  const fixture = createFixture();
  const { game } = fixture;
  createEconomySetup({
    game,
    mapSeed: "market-test",
    generateScenario: () => LEGACY_SCENARIO,
  }).initializeEconomy();
  const worldEvents = { shortage: { active: false, startDay: 0 } };
  const market = createMarket({
    ...fixture,
    worldEvents,
    scenario: () => LEGACY_SCENARIO,
    dominantFaction: (port) =>
      port.factions.slice().sort((a, b) => b.influence - a.influence)[0],
  });
  return { ...fixture, market, worldEvents };
}

function startEvent(game, templateId, ended = false) {
  game.activeWorldEvents.push({ templateId, ended });
}

test("buying costs more than selling the same good at the same port", () => {
  const { market } = setup();
  for (const port of ports.slice(0, 5))
    for (const key of Object.keys(goods)) {
      const buy = market.buyPriceFor(port, key);
      const sell = market.sellPriceFor(port, key);
      assert.ok(buy > 0 && sell > 0, `${port.name} ${key}`);
      assert.ok(buy >= sell, `${port.name} ${key}: ${buy} < ${sell}`);
    }
});

test("an active world event moves its good's price at its port only", () => {
  const { market, game } = setup();
  const [id, template] = Object.entries(eventTemplates)[0];
  const port = portByName(template.port);
  const other = ports.find((candidate) => candidate !== port);
  const before = market.buyPriceFor(port, template.good);
  const elsewhere = market.buyPriceFor(other, template.good);
  startEvent(game, id);
  assert.deepEqual(market.activeEventsAt(port.name).length, 1);
  assert.equal(market.eventForRoute(template.routeName).templateId, id);
  const modifiers = market.dynamicEventModifiers(port, template.good);
  assert.equal(modifiers.price, template.priceMultiplier);
  assert.equal(modifiers.production, template.productionDelta);
  assert.notEqual(market.buyPriceFor(port, template.good), before);
  assert.equal(market.buyPriceFor(other, template.good), elsewhere);
  // An ended event no longer counts.
  game.activeWorldEvents[0].ended = true;
  assert.deepEqual(market.activeEventsAt(port.name), []);
  assert.equal(market.eventForRoute(template.routeName), undefined);
});

test("events on other goods leave a port's price modifiers neutral", () => {
  const { market, game } = setup();
  const [id, template] = Object.entries(eventTemplates)[0];
  startEvent(game, id);
  const otherGood = Object.keys(goods).find((key) => key !== template.good);
  const modifiers = market.dynamicEventModifiers(
    portByName(template.port),
    otherGood,
  );
  assert.deepEqual(modifiers, { price: 1, production: 0, consumption: 0 });
});

test("the scenario shortage raises prices of its good at its port", () => {
  const { market, worldEvents } = setup();
  const port = portByName(LEGACY_SCENARIO.port);
  const options = () => market.pricingOptions(port, LEGACY_SCENARIO.good);
  const calm = options().eventMultiplier;
  worldEvents.shortage.active = true;
  assert.ok(options().eventMultiplier > calm);
  assert.equal(options().portName, port.name);
  assert.equal(options().good.key, LEGACY_SCENARIO.good);
});

test("market assessment labels bargains, fair prices and expensive goods", () => {
  const { market, game } = setup();
  const port = ports[0];
  const key = Object.keys(goods)[0];
  const labels = new Set();
  for (const stock of [999, game.economy[port.name][key].stock, 0]) {
    game.economy[port.name][key].stock = stock;
    const assessment = market.marketAssessment(port, key);
    assert.equal(assessment.buy, market.buyPriceFor(port, key));
    labels.add(assessment.label);
  }
  assert.ok(labels.size >= 2, [...labels].join());
  for (const label of labels)
    assert.ok(["Bargain", "Fair", "Expensive"].includes(label));
});

test("economy condition classifies the port's stock against its target", () => {
  const { market, game } = setup();
  const port = ports[0];
  const key = Object.keys(goods)[0];
  const state = market.economyState(port, key);
  assert.equal(state, game.economy[port.name][key]);
  state.stock = state.target * 0.2;
  assert.equal(market.economyCondition(port, key), "Shortage");
  state.stock = state.target * 2;
  assert.equal(market.economyCondition(port, key), "Glut");
  state.stock = state.target;
  assert.equal(market.economyCondition(port, key), "Stable");
});

test("remembering a market records today's sale quotes", () => {
  const { market, game, session } = setup();
  game.day = 7;
  market.rememberLocalMarket();
  assert.deepEqual(game.marketNotes, {}, "nothing recorded at sea");
  session.currentPort = ports[0];
  market.rememberLocalMarket();
  const note = game.marketNotes[ports[0].name];
  assert.equal(note.day, 7);
  assert.ok(Object.keys(note.prices).length > 0);
  for (const quote of Object.values(note.prices))
    assert.ok(quote === null || typeof quote === "object" || quote > 0);
});

test("legal status, good names and trade intelligence are available", () => {
  const { market, game } = setup();
  const key = Object.keys(goods)[0];
  assert.ok(market.legalStatusAt(ports[0], key));
  assert.equal(market.goodName(key), goods[key].name);
  assert.equal(market.goodName("unknown-good"), "unknown-good");
  game.scheduledEvents = [{ startDay: game.day + 2, templateId: "x" }];
  assert.equal(market.upcomingEvents(5).length, 1);
  assert.equal(market.upcomingEvents(1).length, 0);
  const best = market.bestTradeOpportunity();
  assert.ok(best === null || typeof best === "object");
});
