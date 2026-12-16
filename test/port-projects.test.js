import assert from "node:assert/strict";
import test from "node:test";

import {
  collectTradingPostIncome,
  createPortProjectState,
  deepenMarket,
  DREDGE_COST,
  DREDGE_MARKET_DEPTH,
  guardedShoalExposure,
  harborWorks,
  infrastructureStepCost,
  LIGHTERAGE_FEE,
  LIGHTHOUSE_GUARD_RADIUS,
  LIGHTHOUSE_RAISE_COST,
  LIGHTHOUSE_RELIGHT_COST,
  LIGHTHOUSE_SHOAL_EXPOSURE,
  lighterageFee,
  normalizePortProjectState,
  PORT_PROJECTS,
  portProjectOptions,
  portProjectsAt,
  projectBeacon,
  projectEffect,
  repairCostScale,
  SHIPYARD_COST,
  SHIPYARD_DEMAND,
  SHIPYARD_REPAIR_SCALE,
  shipyardAt,
  shipyardDemand,
  TRADING_POST_COST,
  TRADING_POST_WAREHOUSE_CAPACITY,
  tradingPostIncome,
  tradingPostPorts,
  undertakePortProject,
} from "../src/core/port-projects.js";
import { SHIP_CLASSES } from "../src/core/upgrades.js";

const PORT = "Testhaven";

function regional(overrides = {}) {
  return { infrastructure: 1, population: 60000, unrest: 0, ...overrides };
}

function market() {
  return {
    grain: { stock: 20, target: 26, production: 1, consumption: 0.8 },
    iron: { stock: 60, target: 30, production: 0.5, consumption: 1 },
  };
}

function fund(state, projectId, options = {}) {
  return undertakePortProject({
    state,
    portName: PORT,
    projectId,
    coins: 20000,
    regional: regional(),
    ...options,
  });
}

function option(options, id) {
  return options.find((entry) => entry.id === id);
}

test("a fresh campaign has no harbor works anywhere", () => {
  const state = createPortProjectState();
  assert.deepEqual(state, {});
  assert.deepEqual(portProjectsAt(state, PORT), {
    lighthouse: false,
    dredged: false,
    tradingPost: null,
    shipyard: false,
    raised: 0,
    lapsed: false,
  });
  assert.deepEqual(harborWorks(state, PORT), {
    lighthouse: false,
    dredged: false,
    tradingPost: false,
    shipyard: false,
  });
  assert.deepEqual(portProjectsAt(undefined, PORT).raised, 0);
  assert.deepEqual(Object.keys(PORT_PROJECTS), [
    "lighthouse",
    "dredge",
    "infrastructure",
    "tradingPost",
    "shipyard",
  ]);
});

test("normalization keeps valid works and repairs damaged or older saves", () => {
  for (const value of [null, undefined, 7, "x", []])
    assert.deepEqual(normalizePortProjectState(value), {});
  const state = normalizePortProjectState({
    [PORT]: {
      lighthouse: true,
      dredged: "yes",
      shipyard: true,
      raised: "2.8",
      tradingPost: { foundedDay: -4, earned: "41.9" },
      lapsed: "yes",
    },
    Broken: null,
    Plain: { raised: "lots", tradingPost: "nope" },
  });
  assert.deepEqual(state[PORT], {
    lighthouse: true,
    dredged: false,
    tradingPost: { foundedDay: 1, earned: 41, sackedDay: 0, garrison: false },
    shipyard: true,
    raised: 2,
    lapsed: false,
  });
  assert.equal(state.Broken, undefined);
  assert.equal(state.Plain.raised, 0);
  assert.equal(state.Plain.tradingPost, null);
});

test("the lighthouse project relights a dark beacon or raises a new one", () => {
  const base = { state: {}, portName: PORT, regional: regional(), coins: 0 };
  const raise = option(portProjectOptions(base), "lighthouse");
  assert.equal(raise.title, "Raise a lighthouse");
  assert.equal(raise.cost, LIGHTHOUSE_RAISE_COST);
  assert.equal(raise.affordable, false);
  assert.equal(raise.available, false);

  const burning = option(
    portProjectOptions({ ...base, hasBeacon: true, coins: 99999 }),
    "lighthouse",
  );
  assert.match(burning.blocked, /already burning/);
  assert.equal(burning.available, false);

  for (const beaconCondition of ["dark", "guttering"]) {
    const relight = option(
      portProjectOptions({
        ...base,
        hasBeacon: true,
        beaconCondition,
        coins: LIGHTHOUSE_RELIGHT_COST,
      }),
      "lighthouse",
    );
    assert.equal(relight.title, "Relight the lighthouse");
    assert.equal(relight.cost, LIGHTHOUSE_RELIGHT_COST);
    assert.equal(relight.available, true);
  }

  const relit = {};
  const result = fund(relit, "lighthouse", {
    hasBeacon: true,
    beaconCondition: "dark",
  });
  assert.equal(result.ok, true);
  assert.equal(result.coins, 20000 - LIGHTHOUSE_RELIGHT_COST);
  const done = option(
    portProjectOptions({ ...base, state: relit, hasBeacon: true }),
    "lighthouse",
  );
  assert.equal(done.done, true);
  assert.equal(done.status, "Relit at your expense");
  const raised = {};
  fund(raised, "lighthouse");
  assert.equal(
    option(portProjectOptions({ ...base, state: raised }), "lighthouse").status,
    "Raised at your expense",
  );
  assert.deepEqual(fund(raised, "lighthouse"), {
    ok: false,
    reason: "That work is already complete.",
    coins: 20000,
  });
});

test("a funded beacon burns renewed whatever a crisis left behind", () => {
  const state = {};
  assert.deepEqual(projectBeacon(state, PORT, false, { lighthouse: "lit" }), {
    lit: false,
    lighthouse: "lit",
  });
  assert.deepEqual(projectBeacon(state, PORT, true), {
    lit: true,
    lighthouse: "lit",
  });
  assert.deepEqual(projectBeacon(state, PORT, true, { lighthouse: "dark" }), {
    lit: true,
    lighthouse: "dark",
  });
  fund(state, "lighthouse", { hasBeacon: true, beaconCondition: "dark" });
  assert.deepEqual(projectBeacon(state, PORT, true, { lighthouse: "dark" }), {
    lit: true,
    lighthouse: "renewed",
  });
});

test("pilots from a funded light reduce shoal danger nearby, across the seam", () => {
  const lights = [{ x: 10, y: 100 }];
  const width = 4000;
  assert.equal(
    guardedShoalExposure({ x: 3990, y: 100 }, 0.8, lights, width),
    0.8 * LIGHTHOUSE_SHOAL_EXPOSURE,
  );
  assert.equal(
    guardedShoalExposure(
      { x: 10 + LIGHTHOUSE_GUARD_RADIUS, y: 100 },
      0.8,
      lights,
      width,
    ),
    0.8 * LIGHTHOUSE_SHOAL_EXPOSURE,
  );
  assert.equal(
    guardedShoalExposure(
      { x: 11 + LIGHTHOUSE_GUARD_RADIUS, y: 100 },
      0.8,
      lights,
      width,
    ),
    0.8,
  );
  assert.equal(guardedShoalExposure({ x: 0, y: 0 }, 0.5, undefined, 100), 0.5);
});

test("dredging deepens every market at the harbor", () => {
  const state = {};
  const goods = market();
  const result = fund(state, "dredge", { market: goods });
  assert.equal(result.ok, true);
  assert.equal(result.cost, DREDGE_COST);
  assert.equal(goods.grain.target, Math.round(26 * DREDGE_MARKET_DEPTH));
  assert.equal(goods.grain.stock, 20 * DREDGE_MARKET_DEPTH);
  assert.equal(goods.grain.production, DREDGE_MARKET_DEPTH);
  assert.equal(goods.iron.consumption, DREDGE_MARKET_DEPTH);
  // Stock keeps the market ceiling.
  assert.equal(goods.iron.stock, 70);
  assert.equal(portProjectsAt(state, PORT).dredged, true);
  // Dredging without a market at hand still records the channel.
  const bare = {};
  assert.equal(fund(bare, "dredge").ok, true);
  assert.equal(deepenMarket({}, 2).constructor, Object);
});

test("raising the port climbs infrastructure until it is fully developed", () => {
  const state = {};
  const port = regional({ infrastructure: 0 });
  const costs = [];
  for (let step = 0; step < 3; step++) {
    const result = undertakePortProject({
      state,
      portName: PORT,
      projectId: "infrastructure",
      coins: 99999,
      regional: port,
    });
    assert.equal(result.ok, true);
    costs.push(result.cost);
  }
  assert.deepEqual(costs, [
    infrastructureStepCost(0),
    infrastructureStepCost(1),
    infrastructureStepCost(2),
  ]);
  assert.ok(costs[0] < costs[1] && costs[1] < costs[2]);
  assert.equal(infrastructureStepCost(9), infrastructureStepCost(2));
  assert.equal(port.infrastructure, 3);
  assert.equal(portProjectsAt(state, PORT).raised, 3);
  const options = portProjectOptions({
    state,
    portName: PORT,
    regional: port,
  });
  const done = option(options, "infrastructure");
  assert.equal(done.done, true);
  assert.equal(done.status, "Fully developed");
  const one = {};
  undertakePortProject({
    state: one,
    portName: PORT,
    projectId: "infrastructure",
    coins: 99999,
    regional: regional(),
  });
  const next = option(
    portProjectOptions({ state: one, portName: PORT, regional: regional() }),
    "infrastructure",
  );
  assert.equal(next.status, "Raised 1 level at your expense");
  assert.match(next.title, /level 2/);
  one[PORT].raised = 2;
  assert.match(
    option(
      portProjectOptions({ state: one, portName: PORT, regional: regional() }),
      "infrastructure",
    ).status,
    /2 levels/,
  );
  // A missing regional record reads as an established harbor.
  assert.match(
    option(portProjectOptions({ state: {}, portName: PORT }), "infrastructure")
      .title,
    /level 2/,
  );
});

test("a trading post pays its daily share, keeps a warehouse, and lists its port", () => {
  const state = {};
  const warehouses = {
    [PORT]: { leased: false, capacity: 12, lots: [{ id: "L1" }] },
  };
  const result = fund(state, "tradingPost", { warehouses, day: 9 });
  assert.equal(result.ok, true);
  assert.equal(result.cost, TRADING_POST_COST);
  assert.deepEqual(warehouses[PORT], {
    leased: true,
    capacity: TRADING_POST_WAREHOUSE_CAPACITY,
    lots: [{ id: "L1" }],
  });
  const fresh = {};
  fund(fresh, "tradingPost", { warehouses: {}, day: 2 });
  assert.deepEqual(fresh[PORT].tradingPost, {
    foundedDay: 2,
    earned: 0,
    sackedDay: 0,
    garrison: false,
  });
  fund(fresh, "dredge");
  assert.deepEqual(tradingPostPorts(fresh), [PORT]);

  const economy = { [PORT]: regional() };
  const daily = tradingPostIncome(economy[PORT]);
  // The base was set for two-watch days; a six-watch day pays three times it.
  assert.equal(daily, 3 * (6 + 4 + 3));
  const payout = collectTradingPostIncome(state, economy);
  assert.equal(payout.total, daily);
  assert.deepEqual(payout.payouts, [{ portName: PORT, amount: daily }]);
  collectTradingPostIncome(state, economy);
  assert.equal(state[PORT].tradingPost.earned, daily * 2);
  assert.match(
    option(
      portProjectOptions({ state, portName: PORT, regional: economy[PORT] }),
      "tradingPost",
    ).status,
    new RegExp(`${daily * 2} crowns earned`),
  );
  assert.equal(
    tradingPostIncome(regional({ unrest: 60 })),
    3 * Math.floor((6 + 4 + 3) / 2),
  );
  assert.equal(tradingPostIncome(null), 0);
  assert.equal(tradingPostIncome({ infrastructure: 0 }), 18);
  assert.deepEqual(collectTradingPostIncome(null, {}), {
    total: 0,
    payouts: [],
  });
  assert.deepEqual(tradingPostPorts(undefined), []);
});

test("a shipyard needs an industrial port and then draws materials and halves repairs", () => {
  const state = {};
  const small = fund(state, "shipyard");
  assert.equal(small.ok, false);
  assert.match(small.reason, /Industrial/);
  assert.equal(shipyardAt(state, PORT), false);
  assert.equal(shipyardDemand(state, PORT), null);
  assert.equal(repairCostScale(state, PORT), 1);

  const result = fund(state, "shipyard", {
    regional: regional({ infrastructure: 2 }),
  });
  assert.equal(result.ok, true);
  assert.equal(result.cost, SHIPYARD_COST);
  assert.equal(shipyardAt(state, PORT), true);
  assert.equal(shipyardDemand(state, PORT), SHIPYARD_DEMAND);
  assert.equal(repairCostScale(state, PORT), SHIPYARD_REPAIR_SCALE);
  assert.deepEqual(harborWorks(state, PORT).shipyard, true);
});

test("projects refuse unknown ids and short purses without charging", () => {
  const state = {};
  assert.deepEqual(fund(state, "canal"), {
    ok: false,
    reason: "Unknown harbor project.",
    coins: 20000,
  });
  const poor = fund(state, "dredge", { coins: 10 });
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, "Not enough crowns.");
  assert.equal(poor.coins, 10);
  assert.equal(poor.cost, DREDGE_COST);
  assert.deepEqual(state, {});
});

test("a deep keel pays lighterage only at shallow, undredged harbors", () => {
  const galleon = SHIP_CLASSES.galleon;
  assert.equal(lighterageFee(galleon, null, regional()), LIGHTERAGE_FEE);
  assert.equal(lighterageFee(galleon, { dredged: true }, regional()), 0);
  assert.equal(
    lighterageFee(galleon, null, regional({ infrastructure: 3 })),
    0,
  );
  assert.equal(lighterageFee(galleon, null, null), LIGHTERAGE_FEE);
  assert.equal(lighterageFee(SHIP_CLASSES.brig, null, regional()), 0);
  assert.equal(lighterageFee(undefined), 0);
});

test("lapsed works stop the slipways and the funded light; sacked posts pay nothing", () => {
  const state = normalizePortProjectState({
    [PORT]: {
      lighthouse: true,
      shipyard: true,
      lapsed: true,
      tradingPost: { foundedDay: 3, earned: 5, sackedDay: 8, garrison: true },
    },
  });
  assert.equal(state[PORT].lapsed, true);
  assert.deepEqual(state[PORT].tradingPost, {
    foundedDay: 3,
    earned: 5,
    sackedDay: 8,
    garrison: true,
  });
  assert.equal(shipyardAt(state, PORT), false);
  assert.equal(repairCostScale(state, PORT), 1);
  assert.equal(shipyardDemand(state, PORT), null);
  assert.deepEqual(projectBeacon(state, PORT, false, null), {
    lit: false,
    lighthouse: "lit",
  });
  const economy = { [PORT]: regional() };
  assert.deepEqual(collectTradingPostIncome(state, economy), {
    total: 0,
    payouts: [],
  });
  const option = portProjectOptions({
    state,
    portName: PORT,
    regional: regional(),
  }).find((entry) => entry.id === "tradingPost");
  assert.match(option.status, /Sacked on day 8/);

  state[PORT].lapsed = false;
  assert.equal(shipyardAt(state, PORT), true);
  assert.equal(projectBeacon(state, PORT, false, null).lighthouse, "renewed");
});

test("each work states its effect in plain numbers", () => {
  assert.match(
    projectEffect("lighthouse"),
    /65% less likely to strike a shoal/,
  );
  assert.match(projectEffect("dredge"), /35% more stock.*24-crown lighterage/);
  assert.match(
    projectEffect("infrastructure", { infrastructure: 0 }),
    /produce 82% more goods/,
  );
  assert.match(projectEffect("infrastructure", {}), /produce 35% more goods/);
  assert.match(
    projectEffect("infrastructure", { infrastructure: 2 }),
    /produce 26% more goods/,
  );
  assert.match(
    projectEffect("infrastructure", { infrastructure: 3 }),
    /full capacity/,
  );
  assert.match(
    projectEffect("tradingPost", regional()),
    /Pays you 39 crowns a day.*36-unit warehouse/,
  );
  assert.match(projectEffect("shipyard"), /at 50% of the usual cost/);
  const options = portProjectOptions({
    state: {},
    portName: PORT,
    regional: regional(),
  });
  for (const option of options)
    assert.equal(option.effect, projectEffect(option.id, regional()));
});
