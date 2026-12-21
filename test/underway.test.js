import assert from "node:assert/strict";
import test from "node:test";
import {
  DOCK_RADIUS,
  EDGE_RECOVERY_ZONE,
  MAP_MARGIN,
  steer,
} from "../src/game/underway.js";
import {
  discoverySites,
  explorationSites,
  ports,
  roughSeas,
  worldShoals,
} from "../src/world-data.js";
import { NOTICE_REARM_SECONDS } from "../src/core/notices.js";
import { createHarborPilot } from "../src/core/helm.js";
import { commissionFleetShip } from "../src/core/fleet.js";
import { createShip } from "./helpers/game-fixture.js";
import { getTestWorld, openSea } from "./helpers/test-world.js";

const calm = { strength: 0, x: 0, y: 0 };
const helm = (desiredAngle, power = 1) => ({
  active: true,
  desiredAngle,
  power,
});
const idleHelm = { active: false, desiredAngle: 0, power: 0 };
const messages = (world) => world.effects.log.messages.map((m) => m.text);

test("the helm turns the ship toward its heading and drives her forward", () => {
  const ship = createShip({ angle: 0, speed: 0 });
  steer(ship, helm(1), calm, 0.1);
  assert.ok(ship.angle > 0 && ship.angle < 1, "turned part way");
  assert.ok(ship.speed > 0);
});

test("a heading astern gives no thrust until she comes round", () => {
  const ship = createShip({ angle: 0, speed: 0 });
  steer(ship, helm(Math.PI), calm, 0.01);
  assert.equal(ship.speed, 0);
});

test("near the chart's edge the crew turns harder, and brings her round unbidden", () => {
  const plain = createShip({ angle: 0 });
  const edged = createShip({ angle: 0 });
  steer(plain, helm(1), calm, 0.05);
  steer(edged, helm(1), { strength: 0.8, x: 0, y: 1 }, 0.05);
  assert.ok(edged.angle > plain.angle);

  const drifting = createShip({ angle: 0, anchored: false, speed: 50 });
  steer(drifting, idleHelm, { strength: 0.9, x: 0, y: 1 }, 0.1);
  assert.ok(drifting.angle > 0, "turned inward toward open water");
  assert.ok(drifting.speed < 50, "she loses way without the helm");

  const anchored = createShip({ angle: 0, anchored: true });
  steer(anchored, idleHelm, { strength: 0.9, x: 0, y: 1 }, 0.1);
  assert.equal(anchored.angle, 0);
});

function sailing(overrides = {}, { input = idleHelm } = {}) {
  const world = getTestWorld({ readInput: () => input, ...overrides });
  const { ship, session } = world;
  Object.assign(ship, openSea(world), { anchored: false, angle: 0, speed: 60 });
  world.camera.x = ship.x;
  world.camera.y = ship.y;
  session.gameStarted = true;
  world.visibility.revealCooldown = 0;
  return world;
}

test("nothing sails before the voyage starts, in port, or with a panel open", () => {
  const notStarted = getTestWorld();
  assert.equal(notStarted.advance(0.1), "idle");
  for (const hold of [
    "currentPort",
    "selectedTown",
    "selectedMerchant",
    "pendingCombat",
  ]) {
    const world = sailing();
    world.session[hold] = {};
    const { x } = world.ship;
    assert.equal(world.advance(0.1), "idle", hold);
    assert.equal(world.ship.x, x);
  }
  const reported = sailing({ combatReportOpen: () => true });
  assert.equal(reported.advance(0.1), "idle");
  // The ledger, register, menu or chart covering the sea holds the voyage:
  // no drift, no passing days, no stores eaten behind the panel.
  const covered = sailing({ panelCoversSea: () => true });
  const { x, y } = covered.ship;
  const day = covered.game.day;
  const distance = covered.game.voyageDistance;
  assert.equal(covered.advance(5), "idle");
  assert.deepEqual([covered.ship.x, covered.ship.y], [x, y]);
  assert.equal(covered.game.day, day);
  assert.equal(covered.game.voyageDistance, distance);
});

test("the fleet waits while the captain is docked and sails on at sea", () => {
  const world = sailing({ isWorldPointExplored: () => true });
  world.initializeMerchantShips();
  world.game.coins = 100000;
  assert.ok(commissionFleetShip(world.game, "cutter", "Tern", { seed: 3 }).ok);
  const vessel = world.game.fleet.ships[0];
  const lane = world.merchantRoutePaths[0];
  assert.equal(world.startFleetRoute(vessel.id, [lane.a, lane.b]).ok, true);
  const snapshot = () => JSON.stringify([vessel, world.game.coins]);

  world.session.currentPort = {};
  const docked = snapshot();
  for (let step = 0; step < 600; step++) world.advance(1);
  assert.equal(snapshot(), docked, "no sailing, trade or pay in port");

  world.session.currentPort = null;
  world.session.selectedTown = {};
  world.advance(1);
  assert.notEqual(snapshot(), docked, "a dossier at sea does not hold her");
});

test("a broadside duel runs instead of sailing", () => {
  const world = sailing();
  world.session.broadside = {};
  assert.equal(world.advance(0.1), "duel");
  assert.equal(world.effects.log.ui.at(-1).name, "updateBroadside");
});

test("under way the ship moves, the voyage lengthens and the camera follows", () => {
  const world = sailing({
    currentWeather: () => ({ name: "Fair", visibilityKm: 12, roughness: 0 }),
  });
  const { ship, game } = world;
  const start = { x: ship.x, y: ship.y };
  const windAngle = game.windAngle;
  world.camera.x -= 100;
  assert.equal(world.advance(0.1), "sailing");
  assert.ok(ship.x > start.x);
  assert.ok(game.voyageDistance > 0);
  assert.ok(game.windAngle > windAngle);
  assert.equal(game.weatherName, "Fair");
  assert.ok(world.camera.x > start.x - 100, "camera eased toward the ship");
  assert.ok(ship.trail.length >= 1);
  assert.equal(world.effects.log.ui[0].name, "revealCurrentView");
});

test("taking the helm at anchor weighs anchor and starts the voyage clock", () => {
  let reset = 0;
  const world = getTestWorld({
    readInput: () => helm(0),
    resetVoyageTimeState: () => reset++,
  });
  world.session.gameStarted = true;
  world.visibility.revealCooldown = 1;
  world.ship.anchored = true;
  world.advance(0.1);
  assert.equal(world.ship.anchored, false);
  assert.equal(
    world.game.departedFromPort,
    world.departurePortAtAnchor()?.name ?? null,
  );
  assert.equal(reset, world.game.departedFromPort ? 1 : 0);
});

test("weighing anchor off a harbor begins the voyage's receipt that day", () => {
  const world = getTestWorld({ readInput: () => helm(0) });
  const port = ports[0];
  Object.assign(world.ship, { x: port.x, y: port.y, anchored: true });
  world.session.gameStarted = true;
  world.session.nearPort = port;
  world.game.day = 4;
  world.advance(0.1);
  assert.equal(world.game.departedFromPort, port.name);
  assert.equal(world.game.voyageLedger.active.origin, port.name);
  assert.equal(world.game.voyageLedger.active.departedDay, 4);
});

test("at anchor with the helm idle she holds still", () => {
  const world = sailing();
  world.ship.anchored = true;
  const { x, y } = world.ship;
  world.advance(0.1);
  assert.equal(world.ship.speed, 0);
  assert.ok(Math.hypot(world.ship.x - x, world.ship.y - y) < 1);
});

test("the chart's edge turns the ship back and warns once per incident", () => {
  const world = sailing();
  const { ship, WORLD } = world;
  ship.y = WORLD.h - MAP_MARGIN - 1;
  ship.angle = Math.PI / 2;
  ship.speed = 150;
  world.advance(0.1);
  assert.ok(ship.y <= WORLD.h - MAP_MARGIN);
  assert.ok(ship.speed <= 14);
  assert.equal(world.session.edgeRecoveryActive, true);
  assert.match(messages(world)[0], /^The chart ends here/);
  world.advance(0.1);
  assert.equal(messages(world).length, 1, "one warning for one incident");
  assert.ok(EDGE_RECOVERY_ZONE > MAP_MARGIN);
});

test("running onto land backs her off into open water", () => {
  let coast = Infinity;
  const world = sailing({ onLand: (x) => x > coast });
  coast = world.ship.x + 5;
  const { ship } = world;
  ship.angle = 0;
  ship.speed = 150;
  const x = ship.x;
  world.advance(0.1);
  assert.ok(ship.x <= x + 5, "never onto land");
  assert.ok(ship.speed <= 14);
  assert.match(messages(world)[0], /^AGROUND/);
  // Grinding along the coast does not repeat the warning.
  for (let i = 0; i < 40; i++) {
    ship.angle = 0;
    ship.speed = 150;
    coast = ship.x + 5;
    world.advance(0.1);
  }
  assert.equal(
    messages(world).filter((text) => text.startsWith("AGROUND")).length,
    1,
  );
});

test("running aground jolts the view and thuds once per incident", () => {
  let coast = Infinity;
  const jolts = [];
  const world = sailing({
    onLand: (x) => x > coast,
    jolt: (strength) => jolts.push(strength),
  });
  coast = world.ship.x + 5;
  world.ship.angle = 0;
  world.ship.speed = 150;
  world.advance(0.1);
  assert.equal(jolts.length, 1);
  assert.ok(jolts[0] > 0 && jolts[0] <= 1);
  for (let i = 0; i < 10; i++) {
    world.ship.angle = 0;
    world.ship.speed = 150;
    coast = world.ship.x + 5;
    world.advance(0.1);
  }
  assert.equal(jolts.length, 1, "one jolt for one incident");
  assert.equal(
    world.effects.log.cues.filter((cue) => cue.name === "impact").length,
    1,
  );
});

test("the shallows warning returns after a spell in open water", () => {
  let coast = Infinity;
  const world = sailing({ onLand: (x) => x > coast });
  const { ship } = world;
  const runAground = () => {
    ship.angle = 0;
    ship.speed = 150;
    coast = ship.x + 5;
    world.advance(0.1);
  };
  runAground();
  coast = Infinity;
  for (let t = 0; t < NOTICE_REARM_SECONDS + 1; t += 0.5) world.advance(0.5);
  runAground();
  assert.equal(
    messages(world).filter((text) => text.startsWith("AGROUND")).length,
    2,
  );
});

test("a title card on screen holds the edge and shallows notices back", () => {
  const world = sailing({ encounterTitleShowing: () => true });
  world.ship.y = world.WORLD.h - MAP_MARGIN - 1;
  world.ship.angle = Math.PI / 2;
  world.advance(0.1);
  assert.deepEqual(messages(world), []);
});

test("crossing the first meridian is an honor, once", () => {
  const world = sailing();
  const { ship, WORLD, game, onLand } = world;
  // Open water astride the chart's seam.
  let y = 400;
  while ([-40, -2, 20, 40].some((dx) => onLand(WORLD.w + dx, y))) y += 13;
  Object.assign(ship, { x: WORLD.w - 2, y, angle: 0, speed: 100 });
  world.advance(0.1);
  assert.equal(game.firstMeridianCrossed, true);
  assert.match(messages(world).join("\n"), /FIRST MERIDIAN CROSSED/);
  Object.assign(ship, { x: WORLD.w * 2 - 2, y });
  world.advance(0.1);
  assert.equal(
    messages(world).filter((text) => text.startsWith("FIRST MERIDIAN")).length,
    1,
  );
});

test("land rising after open water is announced", () => {
  const world = sailing();
  world.visibility.landInSight = false;
  world.advance(0.1);
  world.game.voyageDistance += 2000;
  world.visibility.landInSight = true;
  world.visibility.revealCooldown = 0;
  world.advance(0.1);
  assert.ok(world.effects.log.cues.some((cue) => cue.name === "land"));
  assert.ok(messages(world).some((text) => text.startsWith("LAND HO")));
});

test("drifting slowly into a harbor's roads moors her there", () => {
  const world = sailing();
  const port = ports[0];
  Object.assign(world.ship, {
    x: port.x,
    y: port.y + DOCK_RADIUS / 2,
    speed: 0,
  });
  world.game.voyageDistance = 5000;
  world.advance(0.016);
  assert.equal(world.session.nearPort, port);
  assert.equal(world.ship.anchored, true);
});

test("a slow ship by an expedition site or a find can act on it", () => {
  const site = explorationSites[0];
  const world = sailing({ onLand: () => false });
  Object.assign(world.ship, { x: site.x, y: site.y, speed: 0 });
  world.advance(0.016);
  if (!world.session.nearPort)
    assert.equal(world.session.nearExplorationSite, site);

  const finder = sailing({ onLand: () => false });
  const { wrappedDistance } = finder;
  const find = discoverySites.find(
    (entry) =>
      !entry.requiresExpedition &&
      ports.every(
        (port) => wrappedDistance(entry.x, entry.y, port.x, port.y) > 200,
      ) &&
      explorationSites.every(
        (other) =>
          wrappedDistance(entry.x, entry.y, other.x, other.y) >
          other.radius + 50,
      ),
  );
  Object.assign(finder.ship, { x: find.x, y: find.y, speed: 0 });
  finder.advance(0.016);
  assert.equal(finder.session.nearDiscovery, find);
  finder.game.discoveries.found[find.id] = {};
  finder.advance(0.016);
  assert.notEqual(finder.session.nearDiscovery, find);
});

test("a crew on short rations loses morale while still at sea", () => {
  const world = sailing({ onLand: () => false }, { input: helm(0, 1) });
  world.game.departedFromPort = ports[0].name;
  Object.assign(world.game.operations, { provisions: 0, morale: 80 });
  for (let step = 0; step < 30 * 25; step++) world.advance(1 / 30);
  assert.ok(world.game.operations.hungerCharged > 0);
  assert.ok(world.game.operations.morale < 80, "hunger bites under way");
});

test("a find beside a quay can be investigated from the harbor's roads", () => {
  const world = sailing({ onLand: () => false });
  const { wrappedDistance } = world;
  const portNear = (site) =>
    ports.find(
      (port) => wrappedDistance(site.x, site.y, port.x, port.y) < DOCK_RADIUS,
    );
  const find = discoverySites.find(
    (entry) =>
      !entry.requiresExpedition &&
      portNear(entry) &&
      explorationSites.every(
        (other) =>
          wrappedDistance(entry.x, entry.y, other.x, other.y) >
          other.radius + 50,
      ),
  );
  assert.ok(find, "the world has a find inside a harbor's roads");
  const port = portNear(find);

  // Atop the find, within the harbor's reach: both can be acted on.
  Object.assign(world.ship, { x: find.x, y: find.y, speed: 0 });
  world.advance(0.016);
  assert.equal(world.session.nearPort, port);
  assert.equal(world.session.nearDiscovery, find);

  // In the roads but off the find, it is not sighted from the quay.
  const away = Math.atan2(port.y - find.y, port.x - find.x);
  const reach = find.radius + 4;
  Object.assign(world.ship, {
    x: find.x + Math.cos(away) * reach,
    y: find.y + Math.sin(away) * reach,
    speed: 0,
  });
  world.advance(0.016);
  if (world.session.nearPort === port)
    assert.equal(world.session.nearDiscovery, null);
});

test("a shoal taken at speed is a hazard, then not again for a while", () => {
  const dangers = [];
  const world = sailing({
    onLand: () => false,
    resolveUnderwayDanger: (type, exposure, speed, name) => {
      dangers.push({ type, name });
      return true;
    },
  });
  const [x, y] = worldShoals[0];
  Object.assign(world.ship, { x, y, speed: 120 });
  world.game.voyageDistance = 1000;
  world.advance(0.016);
  assert.equal(dangers[0]?.type, "shoal");
  assert.ok(world.effects.log.ui.some((call) => call.name === "saveGameState"));
  world.advance(0.016);
  assert.equal(dangers.length, 1);
});

test("squall waters may bring a storm on the passage", () => {
  const dangers = [];
  const world = sailing({
    onLand: () => false,
    resolveUnderwayDanger: (type) => (dangers.push(type), true),
  });
  const squall = roughSeas[0];
  Object.assign(world.ship, { x: squall.x, y: squall.y, speed: 150 });
  world.game.voyageDistance = 5000;
  world.game.day = 20;
  world.game.calmPassage = false;
  world.advance(0.016);
  assert.deepEqual(dangers, ["storm"]);
  assert.equal(world.game.maritimeHazards.lastStormDay, 20);
});

test("a calm first passage brings no storm through squall waters", () => {
  const dangers = [];
  const world = sailing({
    onLand: () => false,
    resolveUnderwayDanger: (type) => (dangers.push(type), true),
  });
  const squall = roughSeas[0];
  Object.assign(world.ship, { x: squall.x, y: squall.y, speed: 150 });
  world.game.voyageDistance = 5000;
  world.game.day = 20;
  world.game.calmPassage = true;
  world.advance(0.016);
  assert.deepEqual(dangers, []);
});

test("during an encounter the camera holds unless motion is reduced", () => {
  const world = sailing({ reducedMotion: { matches: false } });
  world.encounters.active = { kind: "raider" };
  world.camera.x = 0;
  world.advance(0.1);
  assert.equal(world.camera.x, 0);
});

test("after casting off, the harbor pilot sails her out along the course", () => {
  const heading = Math.PI / 2;
  const world = sailing({
    onLand: () => false,
    pilotHeading: () => ({ angle: heading, distance: 900 }),
  });
  const { ship, session } = world;
  Object.assign(ship, { anchored: true, speed: 0, angle: heading });
  session.harborPilot = createHarborPilot(ship.x, ship.y);
  const y = ship.y;
  world.advance(0.5);
  assert.equal(ship.anchored, false, "the pilot weighs anchor");
  assert.ok(ship.speed > 0);
  assert.ok(ship.y > y, "she sails along the course");
  assert.ok(session.harborPilot, "still piloting");
  for (let i = 0; i < 40 && session.harborPilot; i++) world.advance(0.5);
  assert.equal(session.harborPilot, null);
  assert.ok(messages(world).some((text) => /hands you the wheel/.test(text)));
});

test("the pilot hands over off the harbor she was bound for, and she moors", () => {
  const world = sailing({
    onLand: () => false,
    pilotHeading: () => ({ angle: 0, distance: 30 }),
  });
  const { game, session, ship } = world;
  const port = ports[1];
  Object.assign(ship, { x: port.x + DOCK_RADIUS / 2, y: port.y, speed: 60 });
  game.navigation.destination = port.name;
  game.voyageDistance = 5000;
  session.nearPort = port;
  session.harborPilot = createHarborPilot(port.x - 600, port.y);
  world.advance(0.1);
  assert.equal(session.harborPilot, null, "the pilot lets go in the roads");
  assert.ok(
    messages(world).some((text) =>
      text.includes(`brings her into ${port.name}'s roads`),
    ),
  );
  assert.ok(!messages(world).some((text) => /hands you the wheel/.test(text)));
  for (let i = 0; i < 40 && !ship.anchored; i++) world.advance(0.25);
  assert.equal(ship.anchored, true, "with the helm idle she moors");
});

test("the captain's own helm dismisses the harbor pilot", () => {
  const world = sailing(
    { pilotHeading: () => ({ angle: 0, distance: 900 }) },
    { input: helm(Math.PI / 2) },
  );
  world.session.harborPilot = createHarborPilot(world.ship.x, world.ship.y);
  world.advance(0.1);
  assert.equal(world.session.harborPilot, null);
  assert.ok(!messages(world).some((text) => /hands you the wheel/.test(text)));
});

test("the leadsman calls a coast ahead before she strikes it", () => {
  let coast = Infinity;
  const world = sailing({ onLand: (x) => x > coast }, { input: helm(0) });
  const { ship } = world;
  coast = ship.x + 120;
  Object.assign(ship, { angle: 0, speed: 120 });
  world.advance(0.05);
  const [call] = messages(world);
  assert.match(call, /^SHOAL WATER AHEAD · .*bear away to the (N|NW|W|SW|S)\./);
  assert.ok(ship.x < coast, "still afloat");
  // He calls once per incident, however long she keeps on.
  for (let i = 0; i < 5; i++) world.advance(0.05);
  assert.equal(
    messages(world).filter((text) => text.startsWith("SHOAL WATER")).length,
    1,
  );
});

test("the leadsman keeps quiet with no hand on the helm, at a drift, or under the pilot", () => {
  for (const setup of [
    { input: idleHelm, speed: 120 },
    { input: helm(0), speed: 20 },
    // The pilot steers with the captain's hands off the wheel.
    { input: idleHelm, speed: 120, pilot: true },
  ]) {
    let coast = Infinity;
    const world = sailing(
      {
        onLand: (x) => x > coast,
        pilotHeading: () => ({ angle: 0 }),
      },
      { input: setup.input },
    );
    const { ship, session } = world;
    coast = ship.x + 60;
    Object.assign(ship, { angle: 0, speed: setup.speed });
    if (setup.pilot) session.harborPilot = createHarborPilot(ship.x, ship.y);
    world.advance(0.016);
    assert.ok(
      !messages(world).some((text) => text.startsWith("SHOAL WATER")),
      JSON.stringify(setup),
    );
  }
});

test("making for a harbor, its quay ahead is no shoal", () => {
  const port = ports[0];
  const world = sailing(
    { onLand: (x, y) => Math.abs(y - port.y) < 400 && x > port.x - 30 },
    { input: helm(0) },
  );
  Object.assign(world.ship, {
    x: port.x - 140,
    y: port.y,
    angle: 0,
    speed: 120,
  });
  world.advance(0.016);
  assert.ok(!messages(world).some((text) => text.startsWith("SHOAL WATER")));
});

test("the leadsman calls a charted shoal ahead only while she makes way to strike it", () => {
  const [x, y, rx] = worldShoals[0];
  for (const [speed, called] of [
    [120, true],
    [40, false],
  ]) {
    const world = sailing({ onLand: () => false }, { input: helm(0) });
    Object.assign(world.ship, { x: x - rx - 30, y, angle: 0, speed });
    world.advance(0.016);
    const call = messages(world).find((text) => text.startsWith("SHOAL WATER"));
    if (called) assert.match(call, /ease her or bear away to the \w+\./);
    else assert.equal(call, undefined);
  }
});
