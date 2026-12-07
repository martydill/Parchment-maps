import assert from "node:assert/strict";
import test from "node:test";
import { RUMOR_COST } from "../src/core/rumors.js";
import { discoverySites, explorationSites, ports } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const uiNames = (world) => world.effects.log.ui.map((call) => call.name);
const newsTitles = (world) => world.game.news.map((item) => item.title);

function harborWorld(overrides) {
  const world = getTestWorld(overrides);
  world.initializeWorldSchedule();
  world.initializeMerchantShips();
  world.session.currentPort = ports[0];
  world.game.coins = 500;
  return world;
}

test("a harbor sells a forecast, a price circular and a sailing list", () => {
  const world = harborWorld();
  const offers = world.ensureIntelOffers(ports[0]);
  assert.deepEqual(
    offers.map((offer) => offer.type),
    ["forecast", "market", "shipping"],
  );
  const market = offers[1];
  assert.equal(market.margin, market.sellQuote - market.buyQuote);
  assert.equal(world.ensureIntelOffers(ports[0]), offers, "kept for 3 watches");
  world.game.day += 5;
  assert.notEqual(world.ensureIntelOffers(ports[0]), offers, "refreshed");
});

test("without upcoming events there is no forecast to sell", () => {
  const world = harborWorld({ upcomingEvents: () => [] });
  const types = world.ensureIntelOffers(ports[0]).map((offer) => offer.type);
  assert.deepEqual(types, ["market", "shipping"]);
});

test("buying a forecast marks its event known and reports it", () => {
  const world = harborWorld();
  const [forecast] = world.ensureIntelOffers(ports[0]);
  const coins = world.game.coins;
  world.buyIntel(forecast.id);
  assert.ok(world.game.coins < coins);
  assert.equal(world.game.intelligence[0].id, forecast.id);
  assert.equal(world.game.intelligence[0].origin, ports[0].name);
  const event = world.game.scheduledEvents.find(
    (candidate) => candidate.id === forecast.eventId,
  );
  assert.equal(event.known, true);
  assert.ok(newsTitles(world).includes("Intelligence purchased"));
  assert.deepEqual(uiNames(world), [
    "renderPortSystems",
    "updateHud",
    "showIntelReport",
  ]);
  assert.ok(!world.ensureIntelOffers(ports[0]).includes(forecast));
});

test("a sailing list tracks its merchant on the chart", () => {
  const sightings = [];
  const world = harborWorld({
    recordMerchantSighting: (merchant) => sightings.push(merchant.id),
  });
  const shipping = world
    .ensureIntelOffers(ports[0])
    .find((offer) => offer.type === "shipping");
  world.buyIntel(shipping.id);
  const merchant = world.merchantShips.find(
    (candidate) => candidate.id === shipping.merchantId,
  );
  assert.ok(merchant.trackedUntil > world.game.day);
  assert.deepEqual(sightings, [merchant.id]);
});

test("a price circular reveals both harbors it names", () => {
  const revealed = [];
  const world = harborWorld({
    revealContractDestination: (port) => revealed.push(port.name),
  });
  const market = world
    .ensureIntelOffers(ports[0])
    .find((offer) => offer.type === "market");
  world.buyIntel(market.id);
  assert.deepEqual(revealed, [market.buyPort, market.sellPort]);
});

test("intelligence is not sold at sea, unknown, or beyond the purse", () => {
  const world = harborWorld();
  world.buyIntel("I-none");
  assert.deepEqual(world.game.intelligence, []);
  world.game.coins = 0;
  world.buyIntel(world.ensureIntelOffers(ports[0])[0].id);
  assert.match(world.effects.log.messages[0].text, /cannot afford/);
  world.session.currentPort = null;
  world.buyIntel("anything");
  world.buyRumorLead();
  assert.equal(world.effects.log.messages.length, 1);
});

test("a tavern rumor costs crowns and marks a search circle", () => {
  const world = harborWorld();
  world.game.day = 2;
  world.buyRumorLead();
  assert.equal(world.game.coins, 500 - RUMOR_COST);
  const [lead] = world.game.discoveries.rumorLeads;
  assert.ok(lead.radius > 0 && lead.expiresDay > world.game.day);
  assert.deepEqual(world.activeRumorLeads(), [lead]);
  assert.match(world.effects.log.messages[0].text, /^RUMOR LEAD · /);
  assert.ok(uiNames(world).includes("saveGameState"));
});

test("rumors cannot be bought without crowns or fresh targets", () => {
  const world = harborWorld();
  world.game.coins = 0;
  world.buyRumorLead();
  assert.match(world.effects.log.messages[0].text, /cannot afford/);
  world.game.coins = 500;
  for (const site of discoverySites) world.game.discoveries.found[site.id] = {};
  for (const site of explorationSites)
    world.game.exploration.sites[site.id] = {};
  world.buyRumorLead();
  assert.match(world.effects.log.messages[1].text, /No fresh rumors/);
});

test("a navigator or naturalist sharpens the rumors bought", () => {
  const world = harborWorld();
  world.game.specialists.officers = [{ id: "navigator", loyalty: 80 }];
  world.game.day = 4;
  world.buyRumorLead();
  assert.equal(world.game.discoveries.rumorLeads.length, 1);
});

test("reaching a rumor's circle claims its discovery", () => {
  const claimed = [];
  const world = harborWorld({ claimDiscovery: (site) => claimed.push(site) });
  const site = discoverySites[0];
  world.game.discoveries.rumorLeads = [
    {
      id: "R1",
      targetKind: "discovery",
      targetId: site.id,
      x: world.ship.x,
      y: world.ship.y,
      radius: 50,
      expiresDay: world.game.day + 5,
      clue: "east",
    },
  ];
  world.checkRumorLeads();
  assert.deepEqual(claimed, [site]);
  assert.equal(
    world.game.discoveries.rumorLeads[0].resolvedDay,
    world.game.day,
  );
  assert.deepEqual(world.activeRumorLeads(), []);
});

test("an expedition rumor sketches its site; a false one finds nothing", () => {
  const world = harborWorld();
  const near = { x: world.ship.x, y: world.ship.y, radius: 50 };
  const expiresDay = world.game.day + 5;
  world.game.discoveries.rumorLeads = [
    {
      ...near,
      targetKind: "expedition",
      targetId: explorationSites[0].id,
      expiresDay,
      clue: "a",
    },
    { ...near, falseLead: true, expiresDay, clue: "b" },
    {
      ...near,
      targetKind: "expedition",
      targetId: "gone",
      expiresDay,
      clue: "c",
    },
    {
      ...near,
      targetKind: "discovery",
      targetId: "gone",
      expiresDay,
      clue: "d",
    },
  ];
  world.checkRumorLeads();
  assert.equal(world.effects.log.ui[0].name, "revealExplorationSurvey");
  assert.ok(newsTitles(world).includes("Expedition lead confirmed"));
  assert.ok(newsTitles(world).includes("False rumor"));
  assert.match(world.effects.log.messages.at(-1).text, /^FALSE RUMOR/);
});

test("rumors past their day expire with a notice", () => {
  const world = harborWorld();
  world.game.day = 30;
  world.game.discoveries.rumorLeads = [
    { id: "old", expiresDay: 10, clue: "stale", x: 0, y: 0, radius: 1 },
  ];
  world.checkRumorLeads();
  assert.ok(newsTitles(world).includes("Rumor expired"));
  assert.deepEqual(world.activeRumorLeads(), []);
});
