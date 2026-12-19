import assert from "node:assert/strict";
import test from "node:test";
import { commissionFleetShip } from "../src/core/fleet.js";
import { goods, ports } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const messages = (world) => world.effects.log.messages.map((m) => m.text);
const newsTitles = (world) => world.game.news.map((item) => item.title);

function trafficWorld(overrides) {
  const world = getTestWorld(overrides);
  world.initializeMerchantShips();
  return world;
}

// A square of sight around the ship, as the visibility polygon would be.
function seeAround(world, size = 400) {
  const { ship, visibility } = world;
  visibility.radius = size;
  visibility.polygon = [
    { x: ship.x - size, y: ship.y - size },
    { x: ship.x + size, y: ship.y - size },
    { x: ship.x + size, y: ship.y + size },
    { x: ship.x - size, y: ship.y + size },
  ];
}

function fleetWorld(overrides) {
  const world = trafficWorld({
    isWorldPointExplored: () => true,
    ...overrides,
  });
  world.game.coins = 100000;
  const result = commissionFleetShip(world.game, "cutter", "Tern", { seed: 3 });
  assert.ok(result.ok, result.reason);
  return { world, vessel: world.game.fleet.ships[0] };
}

test("one merchant sails each lane, loaded from its origin's surplus", () => {
  const world = trafficWorld();
  assert.equal(world.merchantShips.length, world.merchantRoutePaths.length);
  for (const merchant of world.merchantShips) {
    assert.ok(goods[merchant.cargoKey]);
    assert.ok(merchant.cargoUnits >= 3 && merchant.cargoUnits <= 7);
    assert.ok(merchant.routeLength > 0);
    assert.notEqual(merchant.origin, merchant.destination);
  }
});

test("merchants sail their lanes, deliver, and take the next leg", () => {
  const world = trafficWorld();
  const [merchant] = world.merchantShips;
  const { destination, cargoKey, cargoUnits } = merchant;
  const port = world.getPortByName(destination);
  const state = world.economyState(port, cargoKey);
  state.stock = 0;
  const before = { x: merchant.x, y: merchant.y };
  world.updateMerchantShips(0.5);
  assert.notDeepEqual({ x: merchant.x, y: merchant.y }, before);
  merchant.distance = merchant.routeLength;
  world.updateMerchantShips(0.01);
  assert.ok(state.stock > 0, `the ${cargoUnits} units were landed`);
  assert.equal(merchant.origin, destination);
  assert.ok(newsTitles(world).includes("Merchant relief arrives"));
  assert.equal(merchant.legCount, 1);
});

test("sea ice slows merchants", () => {
  const free = trafficWorld();
  const iced = trafficWorld({
    localSeaIce: () => ({ exposure: 1, speedMultiplier: 0.25 }),
  });
  free.updateMerchantShips(1);
  iced.updateMerchantShips(1);
  assert.ok(iced.merchantShips[0].distance < free.merchantShips[0].distance);
});

test("rival ships in sight are noted, a few times a second", () => {
  const world = trafficWorld();
  const rival = world.merchantShips.find((merchant) => merchant.rivalId);
  world.ship.x = rival.x;
  world.ship.y = rival.y;
  seeAround(world);
  world.updateMerchantShips(0);
  const captain = world.game.rivals.captains[rival.rivalId];
  assert.ok(captain.sighting, "sighted");
  assert.ok(world.pointCurrentlyVisible(rival.x, rival.y));
  assert.ok(!world.pointCurrentlyVisible(rival.x, rival.y + 2000));
  assert.ok(world.merchantVisible(rival));
  world.noteRivalSighting({ id: "plain" });
  assert.match(world.merchantActivityLine(rival), /\w/);
});

test("tracked or visible merchants can be picked out near a point", () => {
  const world = trafficWorld();
  const [merchant] = world.merchantShips;
  world.visibility.radius = 0;
  world.visibility.polygon = [];
  assert.equal(world.nearestVisibleMerchant(merchant.x, merchant.y, 30), null);
  world.trackRivalShips(merchant.rivalId, world.game.day + 3);
  assert.equal(
    world.nearestVisibleMerchant(merchant.x, merchant.y, 30),
    merchant,
  );
  assert.ok(world.merchantEta(merchant) >= 1);
  world.recordMerchantSighting(merchant);
  const sighting = world.game.merchantSightings[merchant.id];
  assert.equal(sighting.name, merchant.name);
  assert.equal(sighting.day, world.game.day);
});

test("a fleet vessel near a point is found unless laid up", () => {
  const { world, vessel } = fleetWorld();
  vessel.x = 100;
  vessel.y = 100;
  vessel.status = "sailing";
  assert.equal(world.nearestFleetShip(110, 100, 30), vessel);
  vessel.status = "laidUp";
  assert.equal(world.nearestFleetShip(110, 100, 30), null);
  assert.equal(getTestWorld().nearestFleetShip(0, 0, 30), null);
});

test("fleet routes are offered between charted harbors only", () => {
  const charted = fleetWorld().world;
  assert.ok(charted.fleetRouteSuggestions().length > 0);
  assert.deepEqual(
    charted.knownFleetPorts(),
    ports.map((port) => port.name),
  );
  const uncharted = trafficWorld();
  assert.deepEqual(uncharted.fleetRouteSuggestions(), []);
  assert.deepEqual(uncharted.knownFleetPorts(), []);
});

test("a fleet vessel can be routed, sailed, and laid up", () => {
  const { world, vessel } = fleetWorld();
  const lane = world.merchantRoutePaths[0];
  const result = world.startFleetRoute(vessel.id, [lane.a, lane.b]);
  assert.equal(result.ok, true, result.reason);
  assert.ok(vessel.route);
  for (let step = 0; step < 2000 && vessel.status !== "laidUp"; step++)
    world.updateFleetShips(1);
  assert.ok(vessel.x !== undefined);
  const preview = world.fleetLayUpPreview(vessel.id);
  assert.ok(preview === null || typeof preview === "object");
  assert.equal(world.fleetLayUpPreview("nobody"), null);
  assert.equal(world.layUpFleetShip(vessel.id).ok, true);
  assert.equal(world.startFleetRoute("nobody", [lane.a, lane.b]).ok, false);
});

test("an idle fleet makes no reports", () => {
  const world = trafficWorld();
  world.updateFleetShips(1);
  world.game.fleet = null;
  world.updateFleetShips(1);
  assert.deepEqual(world.effects.log.messages, []);
});

test("fleet events are reported as news or passing notices", () => {
  const { world, vessel } = fleetWorld({
    isWorldPointExplored: () => true,
  });
  const lane = world.merchantRoutePaths[0];
  world.startFleetRoute(vessel.id, [lane.a, lane.b]);
  // Run long enough for deliveries, loads and the hazards of the sea.
  for (let step = 0; step < 6000; step++) world.updateFleetShips(1);
  const said = [...messages(world), ...newsTitles(world)].join("\n");
  assert.match(said, /delivered|loaded|Fleet/);
});

test("a vessel waiting on stores resumes when the purse can pay", () => {
  const { world, vessel } = fleetWorld();
  const lane = world.merchantRoutePaths[0];
  world.startFleetRoute(vessel.id, [lane.a, lane.b]);
  vessel.status = "awaitingStores";
  world.game.coins = 0;
  world.updateFleetShips(1);
  world.game.coins = 100000;
  world.updateFleetShips(1);
  assert.notEqual(vessel.status, "awaitingStores");
});

test("fleet earnings while docked tell the port to redraw its prices", () => {
  let redraws = 0;
  const { world, vessel } = fleetWorld({
    onFleetPurseChange: () => redraws++,
  });
  world.updateFleetShips(1);
  assert.equal(redraws, 0, "an unmoved purse asks for no redraw");
  const lane = world.merchantRoutePaths[0];
  world.startFleetRoute(vessel.id, [lane.a, lane.b]);
  const before = world.game.coins;
  for (let step = 0; step < 6000 && world.game.coins === before; step++)
    world.updateFleetShips(1);
  assert.notEqual(world.game.coins, before);
  assert.ok(redraws > 0);
});
