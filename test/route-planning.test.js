import assert from "node:assert/strict";
import test from "node:test";
import {
  LEGACY_SCENARIO,
  SCENARIO_LAW_COST,
} from "../src/core/merchant-scenario.js";
import { eventTemplates } from "../src/data/world-events.js";
import { HOME_PORT, ports, roughSeas, worldShoals } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const portNamed = (name) => ports.find((port) => port.name === name);

test("routes from a port are the lanes that touch it, oriented outwards", () => {
  const world = getTestWorld();
  const lane = world.merchantRoutePaths[0];
  const outward = world.routesFrom(lane.a);
  assert.ok(outward.length >= 1);
  const oriented = world.orientRoute(lane, lane.b, lane.a);
  assert.ok(Array.isArray(oriented) && oriented.length >= 2);
  const distance = world.routeDistanceBetween(lane.a, lane.b);
  assert.ok(distance > 0);
  const back = world.routeDistanceBetween(lane.b, lane.a);
  assert.ok(Math.abs(back - distance) < 1e-6);
  assert.equal(world.routeDistanceBetween(lane.a, "Nowhere"), null);
});

test("route risk reports a world event on the route, else the charted risk", () => {
  const world = getTestWorld();
  const [id, template] = Object.entries(eventTemplates)[0];
  const route = { name: template.routeName, risk: "Moderate" };
  assert.equal(world.routeRisk(route), "Moderate");
  world.game.activeWorldEvents.push({ templateId: id, ended: false });
  assert.equal(
    world.routeRisk(route),
    `${template.routeRisk} · ${template.title}`,
  );
});

test("a passed charter law makes its protected route safe", () => {
  const scenario = {
    ...LEGACY_SCENARIO,
    routeName: "The Iron Road",
    law: { ...LEGACY_SCENARIO.law, protectsRoute: true },
  };
  const world = getTestWorld({ scenario: () => scenario });
  const route = { name: "the Iron Road", risk: "High" };
  assert.equal(world.routeRisk(route), "High");
  world.game.laws.charter = true;
  assert.equal(world.routeRisk(route), "Low · Charter convoy");
});

test("hostile risk grades routes as low, moderate or high", () => {
  const world = getTestWorld();
  const lane =
    world.merchantRoutePaths.find((candidate) =>
      portNamed(candidate.a).routes.some((route) =>
        candidate.b.includes(route.to),
      ),
    ) ?? world.merchantRoutePaths[0];
  const risk = world.hostileRiskBetween(lane.a, lane.b);
  assert.ok([0.1, 0.2, 0.34].includes(risk));
  assert.equal(world.hostileRiskBetween(lane.a, "Nowhere"), 0.2);
  const origin = portNamed(lane.a);
  const saved = origin.routes;
  origin.routes = [{ to: lane.b, name: "Test", risk: "Severe beasts" }];
  assert.equal(world.hostileRiskBetween(lane.a, lane.b), 0.34);
  origin.routes = [{ to: lane.b, name: "Test", risk: "Safe waters" }];
  assert.equal(world.hostileRiskBetween(lane.a, lane.b), 0.1);
  origin.routes = saved;
});

test("law text names the scenario law at its port and the ruling bloc elsewhere", () => {
  const world = getTestWorld();
  const scenario = world.scenario();
  const lawPort = portNamed(scenario.port);
  assert.match(
    world.currentLawText(lawPort),
    new RegExp(scenario.law.previousTitle),
  );
  world.game.laws.charter = true;
  assert.match(world.currentLawText(lawPort), new RegExp(scenario.law.title));
  const other = ports.find((port) => port.name !== scenario.port);
  assert.match(world.currentLawText(other), /strongest bloc/);
});

test("the convoy law can be passed only at its port once the guild is won", () => {
  const world = getTestWorld();
  const { game, session } = world;
  const scenario = world.scenario();
  session.currentPort = portNamed(scenario.port);
  assert.ok(!world.canPassConvoyLaw());
  game.completedContracts = 3;
  game.milestone.shortageExploited = true;
  game.factionStanding[scenario.faction] = SCENARIO_LAW_COST;
  assert.ok(world.canPassConvoyLaw());
  session.currentPort = ports.find((port) => port.name !== scenario.port);
  assert.ok(!world.canPassConvoyLaw());
  session.currentPort = portNamed(scenario.port);
  game.laws.charter = true;
  assert.ok(!world.canPassConvoyLaw(), "already passed");
});

test("the charter path runs from the scenario's supplier to its port", () => {
  const world = getTestWorld();
  const path = world.scenarioCharterPath();
  const { supplier, port } = world.scenario();
  if (
    world.merchantRoutePaths.some(
      (lane) =>
        (lane.a === supplier && lane.b === port) ||
        (lane.b === supplier && lane.a === port),
    )
  )
    assert.ok(path.length >= 2);
  else assert.equal(path, null);
});

test("the departure port is the nearby harbor, or the nearest within reach", () => {
  const world = getTestWorld();
  const { ship, session } = world;
  ship.x = HOME_PORT.x;
  ship.y = HOME_PORT.y;
  assert.equal(world.departurePortAtAnchor().name, HOME_PORT.name);
  session.nearPort = ports[3];
  assert.equal(world.departurePortAtAnchor(), ports[3]);
  session.nearPort = null;
  ship.y = -5000;
  assert.equal(world.departurePortAtAnchor(), null, "open sea");
});

test("voyage estimates lengthen with distance and are cached per passage", () => {
  const world = getTestWorld();
  const [origin, destination, far] = [ports[0], ports[1], ports.at(-1)];
  const near = world.portVoyageEstimate(origin, destination);
  assert.ok(near.distance > 0 && near.days > 0 && near.provisionsNeeded > 0);
  assert.equal(world.passageDistances.size, 1);
  assert.deepEqual(world.portVoyageEstimate(origin, destination), near);
  assert.equal(world.passageDistances.size, 1);
  const longer = world.portVoyageEstimate(origin, far);
  if (longer.distance > near.distance) assert.ok(longer.days >= near.days);
});

test("days to a port follow the course from the harbor or from the ship", () => {
  const world = getTestWorld();
  const { ship, session } = world;
  const [origin, destination] = [ports[0], ports.at(-1)];
  const docked = world.portVoyageEstimate(origin, destination).days;
  session.currentPort = origin;
  Object.assign(ship, { x: destination.x, y: destination.y });
  assert.equal(world.voyageDaysTo(destination), docked, "from her berth");
  session.currentPort = null;
  assert.equal(world.voyageDaysTo(destination), 1, "already lying off it");
  Object.assign(ship, { x: origin.x, y: origin.y });
  assert.equal(world.voyageDaysTo(destination), docked);

  const astray = getTestWorld({ planEstimateCourse: () => null });
  Object.assign(astray.ship, { x: destination.x, y: destination.y });
  assert.equal(astray.voyageDaysTo(destination), 1, "straight line");
});

test("a voyage estimate can be read for a sailing plan other than the chosen one", () => {
  const world = getTestWorld();
  const [origin, destination] = [ports[0], ports.at(-1)];
  const chosen = world.portVoyageEstimate(origin, destination);
  assert.deepEqual(
    world.portVoyageEstimate(origin, destination, "balanced"),
    chosen,
  );
  const fast = world.portVoyageEstimate(origin, destination, "fast");
  const cautious = world.portVoyageEstimate(origin, destination, "cautious");
  assert.equal(fast.distance, chosen.distance);
  assert.ok(fast.watches < cautious.watches);
  assert.ok(cautious.conditionRisk < fast.conditionRisk);
});

test("an unplottable passage falls back to the lane, then the straight line", () => {
  const world = getTestWorld({
    planEstimateCourse: () => null,
    passagePlanner: { plan: () => null },
  });
  const lane = world.merchantRoutePaths[0];
  const [a, b] = [portNamed(lane.a), portNamed(lane.b)];
  const byLane = world.portVoyageEstimate(a, b);
  assert.equal(byLane.direct, false);
  assert.equal(
    byLane.distance,
    Math.round(world.routeDistanceBetween(a.name, b.name)),
  );
  const unconnected = ports.find(
    (port) =>
      port !== a &&
      !world.merchantRoutePaths.some(
        (candidate) =>
          (candidate.a === a.name && candidate.b === port.name) ||
          (candidate.b === a.name && candidate.a === port.name),
      ),
  );
  const direct = world.portVoyageEstimate(a, unconnected);
  assert.equal(direct.direct, true);
  assert.equal(
    direct.distance,
    Math.round(world.wrappedDistance(a.x, a.y, unconnected.x, unconnected.y)),
  );
});

test("the delivery reserve sizes stores for the next commission due", () => {
  const world = getTestWorld();
  assert.equal(world.deliveryReserve(), null, "no commissions");
  const destination = ports[2];
  world.game.activeContracts = [
    { destination: destination.name, deadline: 30 },
    { destination: destination.name, deadline: 12 },
  ];
  const reserve = world.deliveryReserve();
  assert.equal(reserve.destination, destination.name);
  assert.equal(reserve.deadline, 12);
  assert.ok(reserve.provisions > 0 && reserve.days > 0);
  world.game.activeContracts = [{ destination: destination.name }];
  assert.equal(world.deliveryReserve().deadline, null);
  world.game.activeContracts = [{ destination: "Nowhere" }];
  assert.equal(world.deliveryReserve(), null);
});

test("the course card's helpers: wages due, guidance and leg hazards", () => {
  const world = getTestWorld();
  const { game, ship } = world;
  game.operations.wagesDueDay = 9;
  const wages = world.nextWages();
  assert.equal(wages.day, 9);
  assert.ok(wages.amount > 0);
  const destination = ports.find(
    (port) => port.name !== world.session.currentPort?.name,
  );
  const guidance = world.routeGuidanceTo(destination);
  assert.ok(guidance === null || typeof guidance === "object");
  const clear = world.courseLegHazardOn({ angle: 0, distance: 0 });
  assert.equal(clear, null);
  // A shoal dead ahead is reported.
  const [sx, sy] = worldShoals[0];
  Object.assign(ship, { x: sx - 200, y: sy });
  assert.ok(world.courseLegHazardOn({ angle: 0, distance: 400 }));
});

test("a calm first passage warns of shoals but not of squall water", () => {
  const world = getTestWorld();
  const { game, ship } = world;
  const [sea] = roughSeas;
  Object.assign(ship, { x: sea.x - sea.rx - 100, y: sea.y });
  const leg = { angle: 0, distance: sea.rx + 200 };
  game.calmPassage = false;
  assert.equal(world.courseLegHazardOn(leg)?.type, "storm");
  game.calmPassage = true;
  assert.notEqual(world.courseLegHazardOn(leg)?.type, "storm");
});
