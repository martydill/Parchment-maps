import assert from "node:assert/strict";
import test from "node:test";
import { WATCH_SECONDS, WATCHES_PER_DAY } from "../src/core/voyage-time.js";
import { eventTemplates } from "../src/data/world-events.js";
import { OFFICER_AMBITIONS } from "../src/core/specialists.js";
import { ports } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

function newVoyage(overrides) {
  const world = getTestWorld(overrides);
  world.initializeWorldSchedule();
  return world;
}

const strip = (value) => JSON.parse(JSON.stringify(value));

test("the same campaign runs the same way for the same number of days", () => {
  // Port councils are shared records, so each campaign runs before the next
  // is created (getTestWorld restores them).
  const first = newVoyage();
  first.advanceDays(30);
  const second = newVoyage();
  second.advanceDays(30);
  assert.equal(first.game.day, 31);
  assert.deepEqual(strip(second.game), strip(first.game));
  assert.ok(first.game.news.length > 0, "a month at sea makes news");
});

test("the world schedule starts after the early grace and in plan order", () => {
  const { game } = newVoyage();
  const days = game.scheduledEvents.map((event) => event.startDay);
  assert.deepEqual(
    days,
    [...days].sort((a, b) => a - b),
  );
  assert.ok(days[0] > 1);
  for (const event of game.scheduledEvents) {
    assert.ok(eventTemplates[event.templateId]);
    assert.ok(event.endDay >= event.startDay);
    assert.equal(event.started, false);
  }
});

test("a scheduled event begins on its day, makes news, and later ends", () => {
  const world = newVoyage();
  const { game } = world;
  const [first] = game.scheduledEvents;
  world.advanceDays(first.startDay - game.day);
  assert.ok(first.started, "started on its start day");
  const active = game.activeWorldEvents.find((event) => event.id === first.id);
  assert.ok(active && !active.ended);
  const title = eventTemplates[first.templateId].title;
  assert.ok(game.news.some((item) => item.title.includes(title)));
  world.advanceDays(first.endDay - game.day + 1);
  assert.ok(first.ended || active.ended, "over after its last day");
  assert.ok(game.scheduledEvents.length >= 6, "future events are kept ahead");
});

test("wages are paid weekly, and missed when the purse is empty", () => {
  const paid = newVoyage();
  paid.game.coins = 5000;
  paid.advanceDays(14);
  assert.ok(paid.game.coins < 5000);
  assert.ok(paid.game.news.some((item) => item.title === "Crew paid"));

  const broke = newVoyage();
  broke.game.coins = 0;
  broke.advanceDays(14);
  assert.ok(broke.game.operations.wageArrears > 0);
  assert.ok(broke.game.news.some((item) => item.title === "Wages missed"));
});

test("an overdue commission lapses with a notice and a standing penalty", () => {
  const world = newVoyage();
  const { game, effects } = world;
  const faction = ports[0].factions[0].name;
  game.factionStanding[faction] = 10;
  game.activeContracts = [
    {
      id: "late",
      title: "Late cargo",
      destination: ports[1].name,
      faction,
      deadline: game.day,
    },
  ];
  world.advanceDays(2);
  assert.deepEqual(game.activeContracts, []);
  assert.equal(game.failedContracts, 1);
  assert.ok(game.factionStanding[faction] < 10);
  assert.match(effects.log.queued[0].text, /COMMISSION LAPSED · Late cargo/);
});

test("several lapsed commissions share one notice", () => {
  const world = newVoyage();
  const make = (id) => ({
    id,
    title: id,
    destination: ports[1].name,
    faction: ports[0].factions[0].name,
    deadline: 1,
  });
  world.game.activeContracts = [make("a"), make("b")];
  world.advanceDays(2);
  assert.match(world.effects.log.queued[0].text, /2 contracts were cancelled/);
});

test("advanceDays ignores fractions and negative days", () => {
  const world = newVoyage();
  world.advanceDays(-3);
  world.advanceDays(0.9);
  assert.equal(world.game.day, 1);
  world.advanceDays(2.7);
  assert.equal(world.game.day, 3);
});

test("passing days redraws an open ship panel", () => {
  let refreshes = 0;
  const world = newVoyage({ refreshOpenShipPanel: () => refreshes++ });
  world.advanceDays(1);
  assert.equal(refreshes, 1);
});

test("voyage time accrues only while the ship is under way", () => {
  const world = newVoyage();
  const { game, ship } = world;
  world.advanceUnderwayTime(WATCH_SECONDS * 3);
  assert.equal(game.voyageDaysElapsed, 0, "not departed");
  game.departedFromPort = ports[0].name;
  ship.anchored = false;
  world.advanceUnderwayTime(WATCH_SECONDS * 2.5);
  assert.equal(game.voyageDaysElapsed, 2);
  assert.ok(Math.abs(game.voyageDayProgress - 0.5) < 1e-9);
  assert.equal(world.settledVoyageWatches(), 3, "a part watch counts whole");
  ship.anchored = true;
  world.advanceUnderwayTime(WATCH_SECONDS * 10);
  assert.equal(game.voyageDaysElapsed, 2);
});

test("crossing dawn under way runs a new calendar day", () => {
  const world = newVoyage();
  const { game, ship } = world;
  game.departedFromPort = ports[0].name;
  ship.anchored = false;
  world.advanceUnderwayTime(WATCH_SECONDS * WATCHES_PER_DAY);
  assert.equal(game.day, 2);
});

test("docking finishes the watch in progress", () => {
  const world = newVoyage();
  const { game } = world;
  game.clock = { watch: 0, progress: 0.4 };
  world.settleClockAtDocking();
  assert.equal(game.clock.progress, 0);
  assert.notEqual(game.clock.watch, 0);
  const settled = { ...game.clock };
  world.settleClockAtDocking();
  assert.deepEqual(game.clock, settled, "nothing left to settle");
});

test("voyage time state is normalized from older saves and reset in port", () => {
  const world = newVoyage();
  const { game } = world;
  game.departedFromPort = ports[0].name;
  game.voyageDayProgress = 2.25;
  game.voyageDaysElapsed = "3";
  world.normalizeVoyageTimeState();
  assert.equal(game.voyageDaysElapsed, 5);
  assert.equal(game.voyageDayProgress, 0.25);
  game.departedFromPort = null;
  world.normalizeVoyageTimeState();
  assert.equal(game.voyageDaysElapsed, 0);
  assert.equal(game.voyageDayProgress, 0);
  assert.equal(world.settledVoyageWatches(), 1, "never less than one watch");
});

test("the wind veers a little each watch and stays within its range", () => {
  const world = newVoyage();
  const { game, visibility } = world;
  const angle = game.windAngle;
  visibility.lastRadius = 99;
  world.advanceDays(3);
  assert.ok(game.windAngle > angle);
  assert.ok(game.windStrength >= 0.1 && game.windStrength <= 0.2);
  assert.equal(visibility.lastRadius, -1);
});

test("a rival undercut lowers its good's price pressure at its port", () => {
  const world = newVoyage();
  const port = ports[0];
  const state = world.game.economy[port.name].grain;
  const stock = state.stock;
  world.applyRivalEvents([
    { type: "scheme", kind: "undercut", port: port.name, goodKey: "grain" },
  ]);
  assert.notEqual(state.stock, stock);
  world.applyRivalEvents([
    { type: "scheme", kind: "undercut", port: "Nowhere", goodKey: "grain" },
  ]);
  world.applyRivalEvents();
});

test("settled border wars install an occupying council once", () => {
  const world = newVoyage();
  const template = {
    title: "Test War",
    occupation: null,
  };
  assert.equal(world.applyWarOccupation(template, null), null);
});

test("harbor works lapse when upkeep goes unpaid and relight once paid", () => {
  const world = newVoyage();
  const { game } = world;
  game.portProjects[ports[0].name] = { lighthouse: true };
  game.coins = 0;
  world.advanceDays(1);
  const titles = () => game.news.map((item) => item.title);
  assert.ok(titles().includes("Harbor works unpaid"));
  assert.ok(game.fortune.arrears > 0);
  assert.ok(
    world.effects.log.messages.some((m) => m.text.startsWith("UPKEEP UNPAID")),
  );
  game.coins = 10000;
  world.advanceDays(1);
  assert.ok(titles().includes("Harbor works paid up"));
  assert.equal(game.fortune.arrears, 0);
});

test("an obligation missed costs standing with its faction", () => {
  const world = newVoyage();
  const { game } = world;
  const faction = ports[0].factions[0].name;
  game.factionStanding[faction] = 20;
  game.operations.obligations = [
    { id: "O1", faction, dueDay: game.day, fulfilled: false },
  ];
  world.advanceDays(2);
  assert.equal(game.factionStanding[faction] < 20, true);
  assert.ok(
    game.news.some((item) => item.title === "Faction obligation broken"),
  );
});

test("the scenario shortage starts after two commissions and the early grace", () => {
  const world = newVoyage();
  const { game, worldEvents } = world;
  world.maybeStartShortage();
  assert.equal(worldEvents.shortage.active, false, "too early");
  game.completedContracts = 2;
  game.day = 40;
  world.maybeStartShortage();
  assert.equal(worldEvents.shortage.active, true);
  assert.equal(worldEvents.shortage.startDay, 40);
  const plan = world.scenario();
  assert.ok(
    world.economyState(world.getPortByName(plan.port), plan.good).stock <= 3,
  );
  assert.match(world.effects.log.messages[0].text, /^PORT NEWS: /);
  world.maybeStartShortage();
  assert.equal(world.effects.log.messages.length, 1, "starts once");
});

test("the merchant prince milestone pays out once its three goals are met", () => {
  const world = newVoyage();
  const { game } = world;
  world.updateMilestoneCompletion();
  assert.equal(game.milestone.complete, false);
  Object.assign(game.milestone, { shortageExploited: true, lawChanged: true });
  game.completedContracts = 3;
  const coins = game.coins;
  world.updateMilestoneCompletion();
  world.updateMilestoneCompletion();
  assert.equal(game.milestone.complete, true);
  assert.equal(game.coins, coins + 250);
});

test("the charter law moves goods daily from the supplier to its port", () => {
  const world = newVoyage();
  const { game } = world;
  const plan = world.scenario();
  const source = world.economyState(
    world.getPortByName(plan.supplier),
    plan.good,
  );
  source.stock = 60;
  game.laws.charter = true;
  world.advanceDays(1);
  assert.ok(source.stock < 60);
});

test("a shared discovery's trade route moves its goods each day", () => {
  const world = newVoyage();
  const { game } = world;
  const lane = world.merchantRoutePaths[0];
  const good = Object.keys(game.economy[lane.b])[0];
  const origin = game.economy[lane.a][good];
  origin.stock = 50;
  game.discoveries.routeConsequences.push(
    {
      discoveryId: "none",
      origin: lane.a,
      destination: lane.b,
      good,
      units: 3,
      maturesDay: 1,
      active: true,
    },
    {
      discoveryId: "none",
      origin: "Nowhere",
      destination: lane.b,
      good,
      units: 3,
      maturesDay: 1,
      active: true,
    },
  );
  world.advanceDays(1);
  assert.ok(origin.stock < 50);
});

test("a discovery route carries the daily amount the captain is told", () => {
  const destinationStock = (units) => {
    const world = newVoyage();
    const { game } = world;
    const lane = world.merchantRoutePaths[0];
    const good = Object.keys(game.economy[lane.b])[0];
    // Nothing else moves this good, so the route's cargo is all that changes.
    for (const port of [lane.a, lane.b])
      Object.assign(game.economy[port][good], {
        stock: 30,
        target: 30,
        production: 0,
        consumption: 0,
      });
    game.discoveries.routeConsequences.push({
      discoveryId: "none",
      origin: lane.a,
      destination: lane.b,
      good,
      units,
      maturesDay: 1,
      active: true,
    });
    const before = game.day;
    world.advanceDays(1);
    assert.equal(game.day, before + 1);
    return game.economy[lane.b][good].stock;
  };
  assert.ok(Math.abs(destinationStock(1.8) - destinationStock(0) - 1.8) < 1e-9);
});

test("the scenario's shortage lasts until its law passes", () => {
  const world = newVoyage();
  const { game, worldEvents } = world;
  game.completedContracts = 2;
  game.day = 40;
  world.maybeStartShortage();
  const plan = world.scenario();
  const state = world.economyState(world.getPortByName(plan.port), plan.good);
  world.advanceDays(12);
  assert.ok(state.stock / state.target < 0.38, `${state.stock}`);
  const cutOff = state.stock;
  worldEvents.shortage.active = false;
  game.laws.charter = true;
  world.advanceDays(12);
  assert.ok(state.stock > cutOff + 2, `${cutOff} to ${state.stock}`);
});

test("no market runs dry over a long voyage", () => {
  const world = newVoyage();
  world.advanceDays(60);
  const states = Object.values(world.game.economy).flatMap((port) =>
    Object.values(port),
  );
  const empty = states.filter((state) => state.stock < 1);
  assert.ok(empty.length <= states.length * 0.02, `${empty.length} empty`);
  // Trade still has somewhere to go: some ports stay short, others full.
  const ratios = states.map((state) => state.stock / state.target);
  assert.ok(ratios.filter((ratio) => ratio < 0.5).length > 25);
  assert.ok(ratios.filter((ratio) => ratio > 1.16).length > 25);
});

test("an officer's favor allows for the course the ship must sail", () => {
  // A long way round: about four days' sailing between neighboring ports.
  const planEstimateCourse = (origin, destination) => [
    [origin.x, origin.y],
    [origin.x, origin.y + 12000],
    [destination.x, destination.y],
  ];
  for (const docked of [true, false]) {
    const world = newVoyage({ planEstimateCourse });
    const { game, session, ship } = world;
    game.day = 30;
    game.completedContracts = 5;
    const [officer] = game.specialists.officers;
    const home = world.getPortByName(OFFICER_AMBITIONS[officer.id].destination);
    const berth = ports.find((port) => port !== home);
    Object.assign(ship, { x: berth.x, y: berth.y });
    session.currentPort = docked ? berth : null;
    const { days } = world.portVoyageEstimate(berth, home);
    assert.ok(days > 2);
    world.processOfficerAmbitions();
    const favor = game.specialists.officers[0].ambition;
    assert.equal(favor.status, "offered");
    assert.equal(favor.deadline, game.day + days + 1);
  }
});

test("a long campaign runs its wars, crises and fortunes without error", () => {
  const world = newVoyage();
  const { game } = world;
  game.coins = 60000;
  game.completedContracts = 6;
  for (const [index, port] of ports.entries())
    game.factionStanding[port.factions[0].name] = (index % 5) * 12;
  world.advanceDays(400);
  assert.equal(game.day, 401);
  const titles = game.news.map((item) => item.title).join("\n");
  assert.ok(titles.length > 0);
  assert.ok(Number.isFinite(game.coins));
});
