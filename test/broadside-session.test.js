import assert from "node:assert/strict";
import test from "node:test";
import { MAX_BROADSIDE_EFFECTS } from "../src/game/broadside-session.js";
import { getTestWorld, openSea } from "./helpers/test-world.js";

const helmIdle = { active: false, desiredAngle: 0, power: 0 };
const messages = (world) => world.effects.log.messages.map((m) => m.text);
const announced = (world) =>
  world.effects.log.ui
    .filter((call) => call.name === "announceBroadside")
    .map((call) => call.args[0]);

function duelWorld(overrides, { start = true } = {}) {
  const world = getTestWorld(overrides);
  const { ship, game, session } = world;
  Object.assign(ship, openSea(world), { anchored: false, angle: 0, speed: 50 });
  session.edgeMessageCooldown = 0;
  world.visibility.revealCooldown = 0;
  game.seaRaid.raider = {
    x: ship.x + 200,
    y: ship.y,
    angle: Math.PI,
    seed: 5,
    attackStrength: 2,
    mode: "chase",
  };
  world.beginCombat(
    { attackStrength: 2, seed: 5 },
    { ...world.operationalShipStats(), defense: 3, maxSpeed: 150 },
  );
  if (start) {
    world.beginBroadside();
    world.enterBroadside();
  }
  return world;
}

// Runs the duel until its guns have fired or the steps run out.
function fireUntil(world, side, predicate, steps = 400) {
  for (let step = 0; step < steps && !predicate(); step++) {
    world.queueBroadsideFire(side);
    world.stepDuel(1 / 20, helmIdle);
    if (world.session.broadside.outcome) break;
  }
}

test("a duel opens from the encounter with both ships on station", () => {
  const world = duelWorld({}, { start: false });
  const profile = world.beginBroadside();
  assert.equal(profile, world.session.pendingCombat.profile);
  const duel = world.session.broadside;
  assert.equal(duel.strength, 2);
  assert.ok(duel.player.speed <= duel.player.maxSpeed);
  world.enterBroadside();
  assert.equal(world.ship.x, duel.player.x);
  assert.equal(world.game.seaRaid.raider.x, duel.enemy.x);
  assert.equal(world.game.seaRaid.raider.mode, "chase");
});

test("a ship caught over the coast is floated off before the duel", () => {
  let coast = -Infinity;
  const world = duelWorld({ onLand: (x) => x < coast }, { start: false });
  coast = world.ship.x + 1;
  const before = world.ship.x;
  world.beginBroadside();
  assert.notEqual(world.ship.x, before);
  assert.ok(world.ship.x >= coast);
});

test("without a raider in sight the enemy opens off the bow", () => {
  const world = duelWorld({}, { start: false });
  world.game.seaRaid.raider = null;
  world.beginBroadside();
  world.enterBroadside();
  assert.ok(world.session.broadside.enemy);
});

test("a duel in progress is saved and resumed", () => {
  const world = duelWorld();
  world.stepDuel(0.1, helmIdle);
  world.rememberBroadside();
  const saved = JSON.parse(JSON.stringify(world.game.seaRaid.duel));
  assert.equal(saved.attackStrength, 2);
  assert.equal(saved.seed, 5);

  const resumed = duelWorld({}, { start: false });
  resumed.session.pendingCombat = null;
  resumed.game.seaRaid.raider = null;
  resumed.ship.anchored = true;
  resumed.game.seaRaid.duel = saved;
  const profile = resumed.restoreSavedBroadside();
  assert.equal(profile.label, world.session.pendingCombat.profile.label);
  assert.equal(resumed.session.broadside.strength, 2);
  assert.equal(resumed.game.seaRaid.raider.mode, "chase");
  assert.equal(resumed.ship.anchored, false);
  assert.equal(resumed.game.seaRaid.duel, null, "taken off the save");
  assert.equal(resumed.restoreSavedBroadside(), null, "nothing left to resume");
});

test("outside a duel nothing is remembered", () => {
  const world = duelWorld({}, { start: false });
  world.game.seaRaid.duel = { stale: true };
  world.rememberBroadside();
  assert.equal(world.game.seaRaid.duel, null);
});

test("orders are only taken during a duel, and shot must be known", () => {
  const idle = duelWorld({}, { start: false });
  assert.equal(idle.selectBroadsideAmmo("chain"), false);
  idle.queueBroadsideFire("port");
  idle.strikeColors();

  const world = duelWorld();
  assert.equal(world.selectBroadsideAmmo("cannonballs"), false);
  assert.equal(world.selectBroadsideAmmo("chain"), true);
  assert.equal(world.session.broadside.player.ammo, "chain");
});

test("firing a battery fills the sea with flashes and smoke", () => {
  const world = duelWorld();
  fireUntil(world, "bearing", () =>
    world.effects.log.cues.some((cue) => cue.name === "cannon"),
  );
  assert.ok(world.effects.log.cues.some((cue) => cue.name === "cannon"));
  const kinds = new Set(world.broadsideEffects().map((effect) => effect.type));
  assert.ok(kinds.has("smoke"));
  assert.ok(world.session.broadside.tally.playerShotsFired > 0);
});

test("each step frames both ships, reveals the chart and lays a wake", () => {
  const world = duelWorld();
  world.camera.x = world.ship.x - 500;
  world.camera.zoom = 3;
  const readout = world.stepDuel(0.1, {
    active: true,
    desiredAngle: 1,
    power: 1,
  });
  assert.ok(readout.distance > 0);
  assert.ok(world.camera.x > world.ship.x - 500);
  assert.ok(world.camera.zoom < 3);
  assert.ok(world.ship.trail.length > 0);
  assert.ok(
    world.effects.log.ui.some((call) => call.name === "revealCurrentView"),
  );
  for (let step = 0; step < 40; step++) world.stepDuel(0.1, helmIdle);
  assert.ok(world.ship.trail.length <= 28);
});

test("effects fade with age and their number is capped", () => {
  const world = duelWorld();
  const events = Array.from({ length: 120 }, () => ({
    type: "splash",
    x: 0,
    y: 0,
  }));
  world.handleBroadsideEvents(events);
  world.handleBroadsideEvents(events);
  assert.equal(world.broadsideEffects().length, MAX_BROADSIDE_EFFECTS);
  for (let step = 0; step < 20; step++) world.stepDuel(0.1, helmIdle);
  assert.ok(
    world.broadsideEffects().every((effect) => effect.age < effect.life),
  );
});

test("grapnels, cutting free and shoal water are told to the captain", () => {
  const world = duelWorld();
  world.handleBroadsideEvents([{ type: "grapple" }, { type: "cutFree" }]);
  assert.match(messages(world)[0], /^GRAPNELS/);
  assert.match(messages(world)[1], /^Grapnels cut/);
  assert.deepEqual(announced(world), [
    "Grappled. Boarding fight under way.",
    "Cut free. The ships are no longer grappled.",
  ]);
  world.handleBroadsideEvents([{ type: "aground" }, { type: "aground" }]);
  assert.equal(
    messages(world).filter((text) => text.startsWith("Shoal water")).length,
    1,
  );
  const titled = duelWorld({ encounterTitleShowing: () => true });
  titled.handleBroadsideEvents([{ type: "aground" }]);
  assert.deepEqual(messages(titled), []);
});

test("broadsides and hits shake the view unless motion is reduced", () => {
  const calm = duelWorld();
  calm.handleBroadsideEvents([{ type: "hit", owner: "enemy", x: 0, y: 0 }]);
  assert.deepEqual(calm.broadsideShakeOffset(1000), { x: 0, y: 0 });

  const world = duelWorld({ reducedMotion: { matches: false } });
  assert.deepEqual(world.broadsideShakeOffset(1000), { x: 0, y: 0 });
  const { player } = world.session.broadside;
  world.handleBroadsideEvents([
    {
      type: "broadside",
      owner: "player",
      guns: 1,
      x: player.x,
      y: player.y,
      angle: 0,
    },
    { type: "hit", owner: "player", x: 0, y: 0, ammo: "round" },
  ]);
  const offset = world.broadsideShakeOffset(1000);
  assert.ok(Math.hypot(offset.x, offset.y) > 0);
});

test("striking the colors settles the duel as a surrender", () => {
  const world = duelWorld();
  world.strikeColors();
  for (let step = 0; step < 200 && !world.session.broadside.outcome; step++)
    world.stepDuel(0.1, helmIdle);
  assert.equal(world.session.broadside.outcome, "surrendered");
  const { aftermath, tally } = world.settleBroadside();
  assert.equal(world.session.broadside, null);
  assert.equal(world.game.seaRaid.duel, null);
  assert.equal(tally, " Your guns never fired.");
  assert.ok(aftermath.title);
  assert.equal(world.game.news[0].title, "Sea encounter: surrendered");
  assert.deepEqual(world.broadsideEffects(), []);
});

test("the gunnery tally reports how much shot struck home", () => {
  const world = duelWorld();
  fireUntil(
    world,
    "bearing",
    () => world.session.broadside.tally.playerShotsFired > 0,
  );
  const { playerHits } = world.session.broadside.tally;
  world.session.broadside.outcome ||= "escaped";
  const { tally } = world.settleBroadside();
  if (playerHits) assert.match(tally, /^ \d+% of your shot struck home\.$/);
  else assert.equal(tally, " None of your shot struck home.");
});
