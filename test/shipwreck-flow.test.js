import assert from "node:assert/strict";
import test from "node:test";
import { commissionFleetShip } from "../src/core/fleet.js";
import { parseLeaderboard } from "../src/core/leaderboard.js";
import { LEADERBOARD_KEY } from "../src/storage-keys.js";
import { createShipUpgradeState } from "../src/core/upgrades.js";
import { HOME_PORT, ports } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const uiNames = (world) => world.effects.log.ui.map((call) => call.name);

function sinkingWorld(overrides) {
  const world = getTestWorld(overrides);
  world.game.day = 12;
  world.game.operations.components.hull = 0;
  world.ship.speed = 40;
  world.ship.trail = [{ x: 0, y: 0 }];
  return world;
}

test("a sound hull does not founder", () => {
  const world = getTestWorld();
  assert.equal(world.checkFlagshipFoundering("Rocks"), false);
  assert.deepEqual(world.effects.log.ui, []);
});

test("losing the only ship ends the voyage and enters the hall of fame", () => {
  const world = sinkingWorld();
  assert.equal(world.checkFlagshipFoundering("She struck a reef."), true);
  assert.ok(world.game.shipwreck);
  assert.equal(world.ship.speed, 0);
  assert.deepEqual(world.ship.trail, []);
  assert.match(world.game.news[0].title, /foundered$/);
  assert.deepEqual(uiNames(world), [
    "hideMessage",
    "showShipwreck",
    "saveGameState",
  ]);
  const board = world.readLeaderboard();
  assert.equal(board.length, 1);
  assert.equal(board[0].outcome, "foundered");
  assert.equal(world.checkFlagshipFoundering("Again"), false, "already lost");
});

test("with a fleet, the captain takes command of the soundest vessel", () => {
  const world = sinkingWorld();
  world.game.coins = 100000;
  const commissioned = commissionFleetShip(
    world.game,
    "cutter",
    "Second Wind",
    {
      seed: 1,
    },
  );
  assert.ok(commissioned.ok, commissioned.reason);
  const [vessel] = world.game.fleet.ships;
  vessel.status = "docked";
  vessel.homePort = ports[2].name;
  assert.equal(world.checkFlagshipFoundering("Holed in a gale."), true);
  assert.equal(world.game.shipwreck, null);
  assert.equal(world.game.flagship.name, vessel.name);
  assert.equal(world.ship.x, world.camera.x);
  assert.ok(!world.onLand(world.ship.x, world.ship.y));
  // The survivors are found at the harbor where she lay, not sent home.
  assert.ok(
    Math.hypot(world.ship.x - ports[2].x, world.ship.y - ports[2].y) <= 170,
    `${ports[2].name} is where the replacement lay`,
  );
  assert.match(world.effects.log.messages[0].text, /^SHIP LOST · /);
  assert.deepEqual(uiNames(world), ["updateHud", "saveGameState"]);
});

test("a replacement under sail is found where she was at sea", () => {
  const world = sinkingWorld();
  world.game.coins = 100000;
  commissionFleetShip(world.game, "cutter", "Far Rover", { seed: 2 });
  const [vessel] = world.game.fleet.ships;
  vessel.status = "sailing";
  vessel.x = world.ship.x + 10;
  vessel.y = world.ship.y;
  world.checkFlagshipFoundering("Burned to the waterline.");
  assert.ok(Number.isFinite(world.ship.x) && Number.isFinite(world.ship.y));
});

test("a pending wreck waits for the open combat report, then settles", () => {
  let reportOpen = true;
  const world = sinkingWorld({ combatReportOpen: () => reportOpen });
  world.session.pendingShipwreckCause = "Sunk by raiders.";
  world.settlePendingShipwreck();
  assert.equal(world.game.shipwreck, null);
  reportOpen = false;
  world.settlePendingShipwreck();
  assert.equal(world.game.shipwreck.cause, "Sunk by raiders.");
  assert.equal(world.session.pendingShipwreckCause, null);
  world.settlePendingShipwreck();
});

test("automated runs and empty voyages never touch the hall of fame", () => {
  const automated = sinkingWorld({ automationConfig: { seed: 1 } });
  automated.checkFlagshipFoundering("Test");
  assert.equal(automated.storage.getItem(LEADERBOARD_KEY), null);

  const fresh = getTestWorld();
  assert.equal(fresh.recordVoyageOnLeaderboard("retired"), null);
});

test("a hall of fame that cannot be saved warns but keeps playing", () => {
  const warnings = [];
  const warn = console.warn;
  console.warn = (text) => warnings.push(text);
  const world = sinkingWorld({
    storage: { getItem: () => null, setItem: () => false },
  });
  world.checkFlagshipFoundering("Test");
  console.warn = warn;
  assert.deepEqual(warnings, ["Unable to save the hall of fame."]);
});

test("a legacy capstone is refused until it is ready", () => {
  const world = getTestWorld();
  const result = world.completeLegacyCapstoneAndRecord(world.game);
  assert.equal(result.ok, false);
  assert.deepEqual(parseLeaderboard(null), world.readLeaderboard());
});

test("with a hull laid up, the crew row to harbor and take her out", () => {
  for (const departed of [ports[3].name, null]) {
    const world = sinkingWorld();
    const upgrades = createShipUpgradeState();
    upgrades.activeClass = "sloop";
    upgrades.ownedClasses = ["cutter", "sloop"];
    world.game.shipUpgrades = upgrades;
    world.game.departedFromPort = departed;
    assert.equal(world.checkFlagshipFoundering("Holed on a reef."), true);
    assert.equal(world.game.shipwreck, null, "the voyage goes on");
    assert.equal(world.game.shipUpgrades.activeClass, "cutter");
    const harbor = departed ?? HOME_PORT.name;
    assert.match(
      world.game.news[0].body,
      new RegExp(`made for ${harbor}, where you took the .* out of the yard`),
    );
    assert.ok(Number.isFinite(world.ship.x) && Number.isFinite(world.ship.y));
  }
});
