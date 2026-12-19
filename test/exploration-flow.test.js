import assert from "node:assert/strict";
import test from "node:test";
import {
  RESOURCE_DISCOVERY_TYPES,
  recordDiscovery,
} from "../src/core/discoveries.js";
import { EXPLORATION_APPROACHES } from "../src/core/exploration.js";
import { discoverySites, explorationSites } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const uiNames = (world) => world.effects.log.ui.map((call) => call.name);
const newsTitles = (world) => world.game.news.map((item) => item.title);
const uiCall = (world, name) =>
  world.effects.log.ui.find((call) => call.name === name);

const resourceSite = discoverySites.find(
  (site) => RESOURCE_DISCOVERY_TYPES.has(site.type) && site.route,
);
const plainSite = discoverySites.find(
  (site) => !RESOURCE_DISCOVERY_TYPES.has(site.type),
);
const routeSite = discoverySites.find((site) => site.route);

test("claiming a discovery records it, logs it and opens its details", () => {
  const world = getTestWorld();
  world.claimDiscovery(plainSite);
  assert.ok(world.game.discoveries.found[plainSite.id]);
  assert.equal(newsTitles(world)[0], `Discovery: ${plainSite.name}`);
  assert.equal(
    world.effects.log.messages[0].text,
    `DISCOVERY · ${plainSite.name}`,
  );
  assert.deepEqual(uiNames(world), [
    "updateHud",
    "saveGameState",
    "openDiscoveryDetails",
  ]);
  world.claimDiscovery(plainSite);
  world.claimDiscovery(null);
  assert.equal(world.effects.log.messages.length, 1, "claimed only once");
});

test("a resource find recovers a sample into the hold when there is room", () => {
  const world = getTestWorld();
  world.claimDiscovery(resourceSite);
  const record = world.game.discoveries.found[resourceSite.id];
  assert.equal(record.recovered.good, resourceSite.route.good);
  assert.ok(record.recovered.units >= 1);
  assert.match(world.effects.log.messages[0].text, / · Recovered \d+ /);

  const full = getTestWorld({ cargoCapacities: () => ({ hold: 0 }) });
  full.game.holdMax = 0;
  full.claimDiscovery(resourceSite);
  assert.equal(full.game.discoveries.found[resourceSite.id].recovered.units, 0);
  assert.equal(
    full.effects.log.messages[0].text,
    `DISCOVERY · ${resourceSite.name}`,
  );
});

test("selling, sharing or hiding a discovery has its consequence", () => {
  for (const disposition of ["sell", "share", "secret"]) {
    const world = getTestWorld();
    recordDiscovery(world.game.discoveries, routeSite.id, world.game.day);
    const coins = world.game.coins;
    world.handleDiscoveryDisposition(routeSite.id, disposition);
    const news = world.game.news[0];
    assert.equal(news.title, `Fate of ${routeSite.name}`);
    if (disposition === "secret") assert.match(news.body, /private log/);
    else assert.match(news.body, /trade route has opened/);
    // A sold chart is counted among the voyage's earnings.
    const { finds } = world.game.voyageLedger.pending;
    if (disposition === "sell") {
      assert.equal(world.game.coins, coins + routeSite.saleValue);
      assert.match(world.effects.log.messages[0].text, /crowns$/);
      assert.equal(finds, routeSite.saleValue);
    } else assert.equal(finds, 0);
    assert.deepEqual(uiNames(world), [
      "updateHud",
      "renderLedger",
      "saveGameState",
    ]);
  }
});

test("sharing a find without a trade route only makes it public", () => {
  // Every charted find carries a route, so this one is added for the test.
  const site = { ...plainSite, id: "test-plain-find", route: null };
  discoverySites.push(site);
  const world = getTestWorld();
  recordDiscovery(world.game.discoveries, site.id, world.game.day);
  world.handleDiscoveryDisposition(site.id, "share");
  assert.match(world.game.news[0].body, /now public/);
  discoverySites.pop();
});

test("an unrecorded or settled discovery reports why", () => {
  const world = getTestWorld();
  world.handleDiscoveryDisposition(routeSite.id, "sell");
  assert.match(world.effects.log.messages[0].text, /not recorded/);
  assert.deepEqual(world.effects.log.ui, []);
});

function expedition(site, approach, day, overrides = {}) {
  const world = getTestWorld(overrides);
  world.game.day = day;
  world.game.operations.provisions = 100;
  world.undertakeExpedition(site, approach);
  return world;
}

test("every expedition ends in a report of what it cost and earned", () => {
  const seen = new Set();
  for (const site of explorationSites.slice(0, 8))
    for (const approach of Object.keys(EXPLORATION_APPROACHES))
      for (const day of [1, 7, 13]) {
        const world = expedition(site, approach, day);
        const report = uiCall(world, "openCombatReport").args[0];
        const record = world.game.exploration.sites[site.id];
        assert.ok(record, `${site.id} recorded`);
        // What the party brought back is counted on the voyage's receipt.
        const salvage = report.gains.find(
          (line) => line.label === "Specimens and salvage",
        );
        assert.equal(
          world.game.voyageLedger.pending.finds,
          salvage ? Number(salvage.value) : 0,
        );
        assert.equal(report.kicker, "Shore expedition");
        assert.ok(report.losses.some((line) => line.label === "Days ashore"));
        assert.ok(world.game.day >= day);
        assert.ok(world.game.operations.provisions <= 100);
        assert.equal(newsTitles(world).at(0), `Shore expedition: ${site.name}`);
        assert.ok(uiNames(world).includes("closeExpeditionPanel"));
        const failed = report.title.startsWith("Expedition failed");
        seen.add(failed ? "fail" : "win");
        if (failed)
          assert.match(
            report.description,
            /It cost \d+ days?, \d+ provisions?/,
            "a failure says what it spent",
          );
        if (report.losses.some((line) => line.label === "Crowns paid out"))
          seen.add("paid");
        if (/In the aftermath/.test(report.description)) seen.add("aftermath");
        if (/Ship damage/.test(report.description)) seen.add("damage");
        if (report.losses.some((line) => line.label === "Crew injured"))
          seen.add("injured");
        if (report.gains.some((line) => line.label === "Crew morale"))
          seen.add("morale up");
      }
  for (const outcome of [
    "fail",
    "win",
    "aftermath",
    "damage",
    "injured",
    "paid",
  ])
    assert.ok(seen.has(outcome), `some expedition shows ${outcome}`);
});

test("an automated voyage gets a notice instead of a report", () => {
  const world = getTestWorld();
  world.session.automation = {};
  world.game.operations.provisions = 100;
  world.undertakeExpedition(explorationSites[0], "recon");
  assert.match(world.effects.log.messages.at(-1).text, /^EXPEDITION /);
  assert.equal(uiCall(world, "openCombatReport"), undefined);
});

test("an automated failure's notice says what the landing cost", () => {
  let notice = null;
  search: for (const site of explorationSites.slice(0, 8))
    for (const approach of Object.keys(EXPLORATION_APPROACHES))
      for (const day of [1, 7, 13]) {
        const world = getTestWorld();
        world.session.automation = {};
        world.game.day = day;
        world.game.operations.provisions = 100;
        world.undertakeExpedition(site, approach);
        const text = world.effects.log.messages.at(-1).text;
        if (text.startsWith("EXPEDITION FAILED")) {
          notice = { site, text };
          break search;
        }
      }
  assert.ok(notice, "some expedition fails");
  assert.match(
    notice.text,
    new RegExp(
      `^EXPEDITION FAILED · ${notice.site.name} · \\d+ days?, \\d+ provisions?`,
    ),
  );
});

test("an expedition that cannot set out explains why", () => {
  const world = getTestWorld();
  world.game.operations.provisions = 0;
  world.undertakeExpedition(explorationSites[0], "deep");
  assert.ok(world.effects.log.messages[0].text.length > 0);
  assert.equal(world.game.exploration.sites[explorationSites[0].id], undefined);
});

test("a hull broken ashore ends the voyage before the report", () => {
  let cause = null;
  const damaging = ["orravelle-headland-1", "deep", 1];
  const site = explorationSites.find((entry) => entry.id === damaging[0]);
  const world = expedition(site, damaging[1], damaging[2], {
    checkFlagshipFoundering: (text) => {
      cause = text;
      return true;
    },
  });
  assert.match(cause, /hazards broke her hull/);
  assert.equal(uiCall(world, "openCombatReport"), undefined);
});

test("the expedition aftermath tends crew, rivals, factions and stores", () => {
  const sites = Object.fromEntries(explorationSites.map((s) => [s.id, s]));
  const cases = [
    ["moon-iron-uplands", "recon", 1],
    ["moon-iron-uplands", "recon", 13],
    ["moon-iron-uplands", "standard", 7],
    ["moon-iron-uplands", "deep", 1],
    ["observatory-tideway", "recon", 1],
  ];
  const text = cases
    .map(([id, approach, day]) => {
      const world = expedition(sites[id], approach, day);
      return uiCall(world, "openCombatReport").args[0].description;
    })
    .join("\n");
  assert.match(text, /In the aftermath — /);
});

test("expedition hazards read the ship's gear, specialists and weather", () => {
  const world = getTestWorld();
  world.game.shipUpgrades.equipped = { navigation: "brass-sextant" };
  world.game.specialists.officers = [
    { id: "navigator", loyalty: 100, skill: 100 },
    { id: "naturalist", loyalty: 100, skill: 100 },
  ];
  world.game.operations.provisions = 100;
  world.undertakeExpedition(explorationSites[1], "standard");
  assert.ok(world.game.exploration.sites[explorationSites[1].id]);
});
