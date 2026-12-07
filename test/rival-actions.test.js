import assert from "node:assert/strict";
import test from "node:test";
import { RIVAL_CAPTAINS } from "../src/core/rivals.js";
import { goods, ports } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const [rival] = RIVAL_CAPTAINS;
const uiNames = (world) => world.effects.log.ui.map((call) => call.name);
const messages = (world) => world.effects.log.messages.map((m) => m.text);
const captain = (world) => world.game.rivals.captains[rival.id];

function rivalWorld(overrides) {
  const world = getTestWorld(overrides);
  world.game.coins = 5000;
  return world;
}

test("docking records the passage, pays dividends and notes rivals in the roads", () => {
  const sightings = [];
  const port = ports[1];
  const world = rivalWorld({
    noteRivalSighting: (merchant, where) =>
      sightings.push([merchant.id, where]),
  });
  world.merchantShips.push(
    { id: "near", rivalId: rival.id, x: port.x + 20, y: port.y },
    { id: "far", rivalId: rival.id, x: port.x + 900, y: port.y },
    { id: "plain", x: port.x, y: port.y },
  );
  captain(world).dividends = 40;
  world.rivalsAtDocking(port, ports[0].name);
  assert.equal(world.game.coins, 5040);
  assert.equal(world.game.news[0].title, "Partnership dividends");
  assert.deepEqual(sightings, [["near", `In the roads off ${port.name}`]]);
  assert.equal(captain(world).dividends, 0);
  world.rivalsAtDocking(port, null);
  assert.equal(world.game.coins, 5040, "dividends paid once");
});

test("whispers in port are announced and can be answered for crowns", () => {
  const applied = [];
  const port = ports[0];
  const world = rivalWorld({
    applyRivalEvents: (events) => applied.push(events),
  });
  captain(world).scheme = {
    kind: "rumor",
    port: port.name,
    day: 1,
    untilDay: 10,
  };
  world.rivalsAtDocking(port, null);
  assert.match(messages(world)[0], /^WHISPERS · /);

  world.answerRumor(rival.id);
  assert.match(messages(world)[1], /Dock at the port/);
  world.session.currentPort = port;
  world.answerRumor(rival.id);
  assert.equal(world.game.news[0].title, "Whispers answered");
  assert.equal(captain(world).scheme, null);
  assert.ok(world.game.coins < 5000);
  assert.equal(applied.length, 1);
  assert.deepEqual(uiNames(world), ["updateHud", "saveGameState"]);
  world.answerRumor(rival.id);
  assert.match(messages(world).at(-1), /No whispers/);
});

test("a duel needs a challenge, and is fought and logged once issued", () => {
  const world = rivalWorld();
  world.challengeRival(rival.id);
  assert.match(messages(world)[0], /issued no challenge/);
  captain(world).arc.path = "duel";
  const hull = world.game.operations.components.hull;
  world.challengeRival(rival.id);
  assert.match(messages(world)[1], /^DUEL (WON|LOST) · /);
  assert.ok(world.game.operations.components.hull <= hull);
  assert.ok(captain(world).arc.outcome);
  assert.deepEqual(uiNames(world), ["updateHud", "saveGameState"]);
});

test("a duel lost at sea may sink the flagship", () => {
  let cause = null;
  const world = rivalWorld({
    checkFlagshipFoundering: (text) => ((cause = text), true),
  });
  captain(world).arc.path = "duel";
  world.challengeRival(rival.id);
  assert.match(cause, /rival's broadsides/);
  assert.deepEqual(uiNames(world), []);
});

test("duel strength grows with the ship's defense", () => {
  const world = rivalWorld();
  const base = world.rivalDuelStrength();
  assert.ok(base >= 2);
  const stronger = rivalWorld({
    operationalShipStats: () => ({
      ...world.operationalShipStats(),
      defense: 9,
    }),
  });
  assert.ok(stronger.rivalDuelStrength() > base);
});

test("a proposed merger can be accepted for its price", () => {
  const world = rivalWorld();
  world.mergeWithRival(rival.id);
  assert.match(messages(world)[0], /has not proposed a merger/);
  captain(world).arc.path = "merger";
  world.mergeWithRival(rival.id);
  assert.match(messages(world)[1], /^MERGER · /);
  assert.equal(captain(world).arc.outcome, "merged");
  assert.ok(world.game.coins < 5000);
  world.mergeWithRival("nobody");
  assert.match(messages(world)[2], /Unknown rival/);
});

test("a sale is recorded, and one undercutting a rival is news", () => {
  const world = getTestWorld();
  const { game } = world;
  const [key] = Object.keys(goods);
  const port = { name: ports[0].name };
  world.recordRivalSale(port, key, 3);
  assert.deepEqual(game.rivals.playerTrades.at(-1), {
    port: port.name,
    goodKey: key,
    units: 3,
    day: game.day,
  });
  assert.equal(game.news.length, 0, "an open market is no news");

  game.rivals.claims.push({
    rivalId: rival.id,
    port: port.name,
    goodKey: key,
    day: game.day,
  });
  const relationship = captain(world).relationship;
  world.recordRivalSale(port, key, 1);
  assert.equal(captain(world).relationship, relationship - 3);
  assert.equal(game.news[0].title, `Market contested with ${rival.house}`);
  assert.match(game.news[0].body, new RegExp(goods[key].name));
});
