import assert from "node:assert/strict";
import test from "node:test";
import { RAIDER_GIVE_UP_DISTANCE } from "../src/core/sea-raiders.js";
import { sampleCreatureAppearance } from "../src/core/seascape.js";
import { ports, worldMonsters } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const messages = (world) => world.effects.log.messages.map((m) => m.text);
const uiNames = (world) => world.effects.log.ui.map((call) => call.name);
const uiCalls = (world, name) =>
  world.effects.log.ui.filter((call) => call.name === name);

// The leviathan (every third creature) is fully risen at this moment.
const LEVIATHAN_RISEN = 11600;

// A moment when no leviathan has surfaced.
const ALL_SUBMERGED = (() => {
  for (let time = 0; ; time += 100)
    if (
      worldMonsters.every(
        (_, index) =>
          index % 3 !== 2 || sampleCreatureAppearance(time, index).rise < 0.65,
      )
    )
      return time;
})();

function creatureWorld(overrides) {
  const intros = [];
  const world = getTestWorld({
    reducedMotion: { matches: false },
    pointCurrentlyVisible: () => true,
    onLand: () => false,
    startEncounterIntro: (encounter) => (intros.push(encounter), true),
    ...overrides,
  });
  world.ship.anchored = false;
  return { world, intros };
}

test("a surfaced leviathan in view starts an encounter", () => {
  const { world, intros } = creatureWorld();
  world.checkCreatureEncounters(LEVIATHAN_RISEN);
  assert.equal(intros.length, 1);
  assert.equal(intros[0].kind, "monster");
  assert.equal(intros[0].x, worldMonsters[intros[0].index][0]);
});

test("creatures stay ambient while sleeping, anchored, cooling down or busy", () => {
  const sleeping = creatureWorld();
  sleeping.world.checkCreatureEncounters(ALL_SUBMERGED);
  assert.equal(sleeping.intros.length, 0);

  const blocked = [
    (world) => (world.ship.anchored = true),
    (world) => (world.encounters.cooldown = 5),
    (world) => (world.encounters.active = { kind: "monster" }),
    (world) => (world.session.pendingCombat = {}),
  ];
  for (const block of blocked) {
    const { world, intros } = creatureWorld();
    block(world);
    world.checkCreatureEncounters(LEVIATHAN_RISEN);
    assert.equal(intros.length, 0);
  }
});

test("an open panel or an unseen creature holds the encounter back", () => {
  const panel = creatureWorld({ modalPanelOpen: () => true });
  panel.world.checkCreatureEncounters(LEVIATHAN_RISEN);
  assert.equal(panel.intros.length, 0);
  const unseen = creatureWorld({ pointCurrentlyVisible: () => false });
  unseen.world.checkCreatureEncounters(LEVIATHAN_RISEN);
  assert.equal(unseen.intros.length, 0);
  const declined = creatureWorld({ startEncounterIntro: () => false });
  declined.world.checkCreatureEncounters(LEVIATHAN_RISEN);
});

test("raiders appear only in open water clear of every coast", () => {
  const world = getTestWorld();
  const { WORLD, MAP_MARGIN } = world;
  assert.equal(world.raiderOpenWater(100, MAP_MARGIN), false, "map edge");
  assert.equal(world.raiderOpenWater(100, WORLD.h), false);
  const land = ports[0];
  assert.equal(
    world.raiderOpenWater(land.x, land.y),
    !world.onLand(land.x, land.y),
  );
  const sea = { x: world.ship.x, y: world.ship.y };
  assert.equal(world.raiderOpenWater(sea.x, sea.y), true);
  const coastal = getTestWorld({ onLand: (x) => x > 1000 });
  assert.equal(coastal.raiderSpawnWater(990, 1000), false, "hull near shore");
  assert.equal(coastal.raiderSpawnWater(500, 1000), true);
});

test("a raider can plot a course toward the ship through open water", () => {
  const world = getTestWorld();
  const from = { x: world.ship.x + 200, y: world.ship.y };
  const path = world.raiderRouteToward(from, world.ship);
  assert.ok(path === null || Array.isArray(path));
  const encounter = world.raiderEncounter({
    seed: 4,
    attackStrength: 1,
    x: 1,
    y: 2,
  });
  assert.equal(encounter.id, "raider:4");
  assert.equal(encounter.kind, "raider");
});

function raidingWorld(overrides) {
  const world = getTestWorld({
    encounterRollLike: () => 0,
    combatCargoValue: () => 500,
    ...overrides,
  });
  world.game.day = 30;
  world.game.completedContracts = 5;
  world.game.departedFromPort = ports[0].name;
  world.game.voyageDistance = 300;
  world.ship.anchored = false;
  return world;
}

test("a long passage may bring an unfamiliar sail", () => {
  const world = raidingWorld();
  world.updateSeaRaid(0.1);
  assert.equal(world.game.seaRaid.checkedThisVoyage, true);
  assert.ok(world.game.seaRaid.raider, "spawned");
  assert.match(messages(world)[0], /^LOOKOUT/);
  world.updateSeaRaid(0.1);
  assert.equal(
    messages(world).filter((m) => m.startsWith("LOOKOUT")).length,
    1,
  );
});

test("short passages, lucky rolls and pending combats bring no raid", () => {
  const short = raidingWorld();
  short.game.voyageDistance = 10;
  short.updateSeaRaid(0.1);
  assert.equal(short.game.seaRaid.raider ?? null, null);

  const lucky = raidingWorld({ encounterRollLike: () => 0.999 });
  lucky.game.navigation.destination = ports[1].name;
  lucky.updateSeaRaid(0.1);
  assert.equal(lucky.game.seaRaid.checkedThisVoyage, true);
  assert.equal(lucky.game.seaRaid.raider ?? null, null);

  const pending = raidingWorld();
  pending.session.pendingEncounterCombat = {};
  pending.updateSeaRaid(0.1);
  assert.equal(pending.game.seaRaid.checkedThisVoyage, false);
});

function raider(world, mode, dx) {
  return {
    seed: 7,
    attackStrength: 1,
    mode,
    x: world.ship.x + dx,
    y: world.ship.y,
    angle: Math.PI,
    speed: 0,
  };
}

test("a raider that spots the ship gives chase", () => {
  const world = raidingWorld();
  world.game.seaRaid.checkedThisVoyage = true;
  world.game.seaRaid.raider = raider(world, "patrol", 60);
  world.updateSeaRaid(0.1);
  assert.equal(world.game.seaRaid.raider.mode, "chase");
  assert.match(messages(world)[0], /^RAIDER · /);
  assert.equal(uiCalls(world, "startEncounterIntro").length, 1);
});

test("a raider that catches the ship opens combat, or waits for the title", () => {
  const world = raidingWorld();
  world.game.seaRaid.checkedThisVoyage = true;
  world.game.seaRaid.raider = raider(world, "chase", 10);
  world.updateSeaRaid(0.1);
  assert.equal(uiCalls(world, "openCombatEncounter").length, 1);
  const [encounter, stats] = uiCalls(world, "openCombatEncounter")[0].args;
  assert.equal(encounter.seed, 7);
  assert.ok(stats.defense >= 0);

  const titled = raidingWorld();
  titled.encounters.active = { kind: "raider" };
  titled.game.seaRaid.checkedThisVoyage = true;
  titled.game.seaRaid.raider = raider(titled, "chase", 10);
  titled.updateSeaRaid(0.1);
  assert.ok(titled.session.pendingEncounterCombat);
  assert.equal(uiCalls(titled, "openCombatEncounter").length, 0);
});

test("outrunning a raider is logged and honored", () => {
  const world = raidingWorld();
  world.game.seaRaid.checkedThisVoyage = true;
  world.game.seaRaid.raider = raider(
    world,
    "chase",
    RAIDER_GIVE_UP_DISTANCE + 50,
  );
  world.updateSeaRaid(0.1);
  assert.ok(!world.game.seaRaid.raider);
  assert.match(messages(world)[0], /^RAIDER EVADED/);
  assert.equal(world.game.news[0].title, "Raider evaded");
});

test("a chasing raider keeps its title card up", () => {
  const world = raidingWorld();
  world.game.seaRaid.checkedThisVoyage = true;
  world.game.seaRaid.raider = raider(world, "chase", 300);
  world.updateSeaRaid(0.1);
  assert.equal(uiCalls(world, "startEncounterIntro").length, 1);
});

test("a storm or shoal taken too fast damages the ship", () => {
  const world = getTestWorld({ encounterRollLike: () => 0 });
  world.game.cargoLots = [{ key: "grain", units: 1 }];
  world.ship.speed = 200;
  const hull = world.game.operations.components.hull;
  assert.equal(world.resolveUnderwayDanger("storm", 1, 200, "A squall"), true);
  assert.ok(world.game.operations.components.hull < hull);
  assert.ok(world.ship.speed < 200);
  assert.match(
    world.game.news[0].body,
    /^A squall: .*A lot of Crown Grain was lost overboard\./,
  );
  // The toast names the lost cargo, not only the ledger's news.
  assert.match(messages(world).at(-1), /lost overboard/);
  assert.ok(uiNames(world).includes("updateHud"));

  world.ship.speed = 100;
  assert.equal(world.resolveUnderwayDanger("shoal", 1, 100, "Sandbar"), true);
  assert.equal(
    world.resolveUnderwayDanger("shoal", 0.1, 100, "Sandbar"),
    false,
  );
});

test("a hazard's blow jolts the view and thuds", () => {
  const jolts = [];
  const world = getTestWorld({ jolt: (strength) => jolts.push(strength) });
  world.ship.speed = 200;
  world.resolveUnderwayDanger("storm", 1, 200, "A squall");
  assert.equal(jolts.length, 1);
  assert.ok(jolts[0] >= 0.35 && jolts[0] <= 1);
  assert.ok(world.effects.log.cues.some((cue) => cue.name === "impact"));
  world.resolveUnderwayDanger("shoal", 0.1, 100, "Sandbar");
  assert.equal(jolts.length, 1, "a harmless pass does not jolt");
});

test("a hull stove in by a hazard sinks the flagship", () => {
  let cause = null;
  const world = getTestWorld({
    checkFlagshipFoundering: (text) => ((cause = text), true),
  });
  world.resolveUnderwayDanger("storm", 1, 200, "A gale");
  assert.equal(cause, "A gale stove in her hull.");
  assert.ok(!uiNames(world).includes("updateHud"));
});

test("hazard advice says whether the current speed is safe", () => {
  const world = getTestWorld();
  world.ship.speed = 10;
  assert.match(world.hazardSpeedAdvice(50), /^speed safe below [\d.]+ knots$/);
  world.ship.speed = 90;
  assert.match(world.hazardSpeedAdvice(50), /^slow below [\d.]+ knots/);
});
