import assert from "node:assert/strict";
import test from "node:test";
import { goods, HOME_PORT, ports } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const destination = ports.find((port) => port.name !== HOME_PORT.name);
const titles = (world) => world.game.news.map((item) => item.title);

// A ship just come into `port` after a passage of `distance` from home.
function arriving(port = destination, { distance = 400, coins = 500 } = {}) {
  const world = getTestWorld();
  const { game, session, ship } = world;
  Object.assign(ship, { x: port.x, y: port.y, speed: 40, anchored: false });
  session.currentPort = port;
  game.coins = coins;
  game.departedFromPort = HOME_PORT.name;
  game.voyageDistance = distance;
  return world;
}

test("a passage ends with dues paid, a receipt and the voyage reset", () => {
  const world = arriving();
  const { game, ship } = world;
  world.settleArrival();
  assert.equal(ship.speed, 0);
  assert.equal(ship.anchored, true);
  assert.ok(game.coins < 500, "harbor dues");
  assert.ok(titles(world).includes(`Docked at ${destination.name}`));
  assert.equal(game.departedFromPort, null);
  assert.equal(game.voyageDistance, 0);
  const receipt = game.voyageLedger.history[0];
  assert.equal(receipt.destination, destination.name);
  assert.equal(receipt.origin, HOME_PORT.name);
});

test("a short hop in harbor pays no dues and keeps the passage open", () => {
  const world = arriving(destination, { distance: 10 });
  world.settleArrival();
  assert.equal(world.game.coins, 500);
  assert.equal(world.game.departedFromPort, HOME_PORT.name);
  assert.ok(!titles(world).some((title) => title.startsWith("Docked at")));
});

test("dues the captain cannot pay stir the harbor's unrest", () => {
  const world = arriving(destination, { coins: 0 });
  const unrest = () => world.game.regionalEconomy[destination.name].unrest;
  const before = unrest();
  world.settleArrival();
  assert.equal(world.game.coins, 0);
  assert.ok(unrest() > before);

  const paid = arriving(destination);
  const calm = paid.game.regionalEconomy[destination.name].unrest;
  paid.settleArrival();
  assert.ok(paid.game.regionalEconomy[destination.name].unrest < unrest());
  assert.ok(Number.isFinite(calm));
});

test("a call that honors a faction's obligation raises standing", () => {
  const world = arriving();
  const { game } = world;
  const faction = destination.factions[0].name;
  game.operations.obligations = [
    { faction, dueDay: game.day + 5, fulfilled: false, failed: false },
  ];
  const before = game.factionStanding[faction] || 0;
  world.settleArrival();
  assert.ok(game.factionStanding[faction] > before);
  assert.ok(titles(world).includes("Faction obligation honored"));
});

test("with contracts aboard the next course is plotted on arrival", () => {
  const world = arriving();
  const { game } = world;
  const onward = ports.find(
    (port) => port.name !== destination.name && port.name !== HOME_PORT.name,
  );
  game.navigation.destination = null;
  game.activeContracts = [
    {
      id: "c1",
      destination: onward.name,
      origin: destination.name,
      good: Object.keys(goods)[0],
      units: 1,
      reward: 10,
      deadline: game.day + 30,
    },
  ];
  world.settleArrival();
  assert.equal(game.navigation.destination, onward.name);
});

const lots = (count, fields) =>
  Array.from({ length: count }, (_, index) => ({
    id: `L${index}`,
    key: Object.keys(goods)[0],
    units: 1,
    cost: 10,
    origin: HOME_PORT.name,
    legalStatus: "legal",
    fragility: 0,
    ...fields,
  }));

test("a long, hungry passage breaks fragile cargo and tells of it", () => {
  const world = arriving(destination, { distance: 3000 });
  const { game } = world;
  game.operations.provisions = 0;
  game.cargoLots = lots(30, { fragility: 40 });
  world.settleArrival();
  for (const title of [
    "Cargo damaged at sea",
    "Provisions exhausted",
    "Voyage wear",
  ])
    assert.ok(titles(world).includes(title), title);
  assert.ok(game.cargoLots.length < 30);
  assert.ok(
    world.effects.log.messages.some((m) => m.text.startsWith("ROUGH VOYAGE")),
  );
});

test("past the early grace, customs inspect and seize contraband", () => {
  const world = arriving();
  const { game } = world;
  Object.assign(game, { completedContracts: 10, day: 60 });
  game.cargoLots = lots(60, { legalStatus: "contraband" });
  world.settleArrival();
  assert.ok(titles(world).includes("Customs inspection"));
  assert.ok(game.cargoLots.length < 60);
});

test("an officer's promised port is announced on arrival", () => {
  const world = arriving(ports.find((port) => port.name === "Narthkel"));
  const navigator = world.game.specialists.officers.find(
    (officer) => officer.id === "navigator",
  );
  navigator.ambition.status = "accepted";
  world.settleArrival();
  assert.ok(
    world.effects.log.messages.some((m) =>
      m.text.startsWith("An officer’s promise can be fulfilled here"),
    ),
  );
});
