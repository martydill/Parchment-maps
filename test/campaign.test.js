import assert from "node:assert/strict";
import test from "node:test";
import { LEGACY_SCENARIO } from "../src/core/merchant-scenario.js";
import { createCampaign } from "../src/game/campaign.js";
import { ports } from "../src/world-data.js";
import { createFixture } from "./helpers/game-fixture.js";

function setup() {
  const fixture = createFixture();
  return { ...fixture, campaign: createCampaign(fixture) };
}

test("ports are found by name", () => {
  const { campaign } = setup();
  assert.equal(campaign.getPortByName(ports[2].name), ports[2]);
  assert.equal(campaign.getPortByName("Nowhere"), undefined);
});

test("positions and distances wrap around the world's east-west seam", () => {
  const { campaign, WORLD } = setup();
  assert.equal(campaign.wrapX(-10), WORLD.w - 10);
  assert.equal(campaign.wrapX(WORLD.w + 5), 5);
  assert.equal(campaign.wrappedDistance(10, 0, WORLD.w - 10, 0), 20);
  assert.equal(campaign.wrappedDistance(0, 0, 30, 40), 50);
  assert.equal(campaign.nearestWrappedX(WORLD.w - 10, 10), -10);
});

test("news is recorded on the game with the day it happened", () => {
  const { campaign, game } = setup();
  game.day = 4;
  campaign.addNews("Title", "Body");
  assert.deepEqual(game.news[0], { day: 4, title: "Title", body: "Body" });
});

test("standing changes and the guild standing follow the scenario faction", () => {
  const { campaign, game } = setup();
  assert.equal(campaign.scenario(), LEGACY_SCENARIO);
  assert.equal(campaign.guildStanding(), 0);
  campaign.changeStanding(LEGACY_SCENARIO.faction, 12);
  assert.equal(campaign.guildStanding(), 12);
  game.scenario = { ...LEGACY_SCENARIO, faction: "Someone Else" };
  assert.equal(campaign.guildStanding(), 0);
});

test("the dominant faction holds the most influence", () => {
  const { campaign } = setup();
  const port = {
    factions: [
      { name: "A", influence: 20 },
      { name: "B", influence: 50 },
      { name: "C", influence: 30 },
    ],
  };
  assert.equal(campaign.dominantFaction(port).name, "B");
  assert.equal(port.factions[0].name, "A", "the council is not reordered");
});

test("shifting influence takes it from the rest of the council", () => {
  const { campaign } = setup();
  const port = {
    factions: [
      { name: "A", influence: 40 },
      { name: "B", influence: 30 },
      { name: "C", influence: 30 },
    ],
  };
  campaign.shiftFactionInfluence(port, "A", 20);
  const [a, b, c] = port.factions;
  assert.ok(a.influence > 40);
  assert.ok(b.influence < 30 && c.influence < 30);
  assert.ok(Math.abs(a.influence + b.influence + c.influence - 100) <= 2);
  // Influence stays within the 5–70 band before normalizing.
  campaign.shiftFactionInfluence(port, "A", 500);
  assert.ok(port.factions.every((faction) => faction.influence > 0));
  const before = structuredClone(port.factions);
  campaign.shiftFactionInfluence(port, "Unknown", 10);
  assert.deepEqual(port.factions, before);
});
