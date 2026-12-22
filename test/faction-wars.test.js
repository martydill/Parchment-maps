import assert from "node:assert/strict";
import test from "node:test";

import {
  advanceFactionWars,
  buildTerritoryGrid,
  createFactionWarState,
  FACTION_WARS,
  normalizeFactionWarState,
  WAR_BREWING_DAYS,
  WAR_REACH,
  warClaims,
  warEconomyModifiers,
  warFrontPoint,
  warFronts,
  warLeader,
  warsAtPort,
  warSettlementInfluence,
  warSupport,
} from "../src/core/faction-wars.js";
import { PORT_NAMES } from "../src/names.js";

const sythren = FACTION_WARS.sythrenSuccession;
const portsByName = {
  [PORT_NAMES.heliovar]: { name: PORT_NAMES.heliovar, x: 100, y: 100 },
  [PORT_NAMES.pearlveinBay]: { name: PORT_NAMES.pearlveinBay, x: 600, y: 100 },
};

test("wars brew, fight and settle on the campaign calendar", () => {
  let result = advanceFactionWars(
    createFactionWarState(),
    sythren.startDay - WAR_BREWING_DAYS - 1,
  );
  assert.equal(result.state.wars.sythrenSuccession.phase, "dormant");
  result = advanceFactionWars(
    result.state,
    sythren.startDay - WAR_BREWING_DAYS,
  );
  assert.equal(result.state.wars.sythrenSuccession.phase, "brewing");
  assert.deepEqual(
    result.transitions.map(({ id, phase }) => [id, phase]),
    [["sythrenSuccession", "brewing"]],
  );
  result = advanceFactionWars(result.state, sythren.startDay);
  assert.equal(result.state.wars.sythrenSuccession.phase, "active");
  result = advanceFactionWars(
    result.state,
    sythren.startDay + sythren.days - 1,
  );
  const arc = result.state.wars.sythrenSuccession;
  assert.equal(arc.phase, "settled");
  const settled = result.transitions.find(
    (entry) => entry.id === "sythrenSuccession" && entry.phase === "settled",
  );
  assert.equal(settled.victor, arc.victor);
  assert.equal(arc.victor, warLeader(sythren, arc.front));
  const frozen = arc.front;
  result = advanceFactionWars(result.state, 400);
  assert.equal(result.state.wars.sythrenSuccession.front, frozen);
  assert.ok(
    Object.values(result.state.wars).every((war) => war.phase === "settled"),
  );
  assert.equal(advanceFactionWars(result.state, 10).state.day, 400);
});

test("war progress is deterministic per seed and tilted by standing", () => {
  const end = sythren.startDay + sythren.days;
  const run = (options) =>
    advanceFactionWars(createFactionWarState(), end, options).state.wars
      .sythrenSuccession.front;
  assert.equal(run({ seed: "a" }), run({ seed: "a" }));
  const allied = run({ seed: "a", standings: { "Temple of Noon": 100 } });
  const opposed = run({ seed: "a", standings: { "Pearl Houses": 100 } });
  assert.ok(allied > run({ seed: "a" }));
  assert.ok(opposed < run({ seed: "a" }));
  assert.equal(warSupport(sythren, { "Temple of Noon": 500 }), 1);
  assert.equal(warSupport(sythren), 0);
});

test("stepping day by day matches a single catch-up and reports fronts", () => {
  let stepped = createFactionWarState();
  const transitions = [];
  for (let day = 1; day <= 120; day++) {
    const result = advanceFactionWars(stepped, day, { seed: "s" });
    stepped = result.state;
    transitions.push(...result.transitions);
  }
  const caught = advanceFactionWars(createFactionWarState(), 120, {
    seed: "s",
  });
  assert.deepEqual(stepped, caught.state);
  assert.deepEqual(transitions, caught.transitions);
  for (const front of transitions.filter((entry) => entry.phase === "front"))
    assert.ok(FACTION_WARS[front.id].ports.includes(front.leader));
});

test("normalization repairs damaged and missing save data", () => {
  assert.deepEqual(normalizeFactionWarState(null), createFactionWarState());
  const normalized = normalizeFactionWarState({
    day: "-4",
    wars: {
      sythrenSuccession: {
        phase: "settled",
        front: 7,
        victor: PORT_NAMES.heliovar,
        reported: 99,
      },
      steppeBanners: { phase: "conquered", front: "x", victor: "Nowhere" },
      solvyrMarch: { phase: "active", victor: PORT_NAMES.crimsonharrow },
      verdantMandate: "broken",
      unknownWar: { phase: "active" },
    },
  });
  assert.equal(normalized.day, 0);
  assert.deepEqual(normalized.wars.sythrenSuccession, {
    id: "sythrenSuccession",
    phase: "settled",
    front: 1,
    victor: PORT_NAMES.heliovar,
    reported: 3,
  });
  assert.equal(normalized.wars.steppeBanners.phase, "dormant");
  assert.equal(normalized.wars.steppeBanners.front, 0);
  assert.equal(normalized.wars.solvyrMarch.victor, null);
  assert.equal(normalized.wars.verdantMandate.phase, "dormant");
  assert.equal(normalized.wars.unknownWar, undefined);
  assert.equal(normalizeFactionWarState({ day: "abc" }).day, 0);
});

test("claims and front points move the border along the port line", () => {
  const state = createFactionWarState();
  assert.deepEqual(warClaims(state, portsByName, 2000), {});
  state.wars.sythrenSuccession.phase = "active";
  state.wars.sythrenSuccession.front = 1;
  const claims = warClaims(state, portsByName, 2000);
  assert.equal(claims[PORT_NAMES.heliovar], WAR_REACH * 500);
  assert.equal(claims[PORT_NAMES.pearlveinBay], -WAR_REACH * 500);
  const point = warFrontPoint(sythren, 1, portsByName, 2000);
  assert.equal(point.x, 100 + 500 * (0.5 + WAR_REACH));
  assert.equal(warFrontPoint(sythren, 0, portsByName, 2000).x, 350);
  assert.equal(warFrontPoint(sythren, 0, {}, 2000), null);
  const fronts = warFronts(state, portsByName, 2000);
  assert.equal(fronts.length, 1);
  assert.equal(fronts[0].leader, PORT_NAMES.heliovar);
  assert.equal(warFronts(state, {}, 2000).length, 0);
});

test("front points follow the shorter way around the wrapped world", () => {
  const wrapped = {
    [PORT_NAMES.heliovar]: { x: 950, y: 0 },
    [PORT_NAMES.pearlveinBay]: { x: 50, y: 0 },
  };
  const point = warFrontPoint(sythren, 0, wrapped, 1000);
  assert.equal(point.x, 0);
  assert.equal(warFrontPoint(sythren, 0, wrapped, 0).x, 500);
});

test("war drives up materials of war and a lost war levies an indemnity", () => {
  const state = createFactionWarState();
  assert.equal(
    warEconomyModifiers(state, PORT_NAMES.heliovar, "iron").price,
    1,
  );
  state.wars.sythrenSuccession.phase = "active";
  assert.ok(warEconomyModifiers(state, PORT_NAMES.heliovar, "iron").price > 1);
  assert.equal(
    warEconomyModifiers(state, PORT_NAMES.heliovar, "silk").price,
    1,
  );
  assert.equal(warsAtPort(state, PORT_NAMES.pearlveinBay).length, 1);
  assert.equal(warsAtPort(state, PORT_NAMES.orvessaQuay).length, 0);
  // Damaged saves read as no war.
  for (const damaged of [null, {}, { wars: { sythrenSuccession: 5 } }])
    assert.deepEqual(warsAtPort(damaged, PORT_NAMES.pearlveinBay), []);
  state.wars.sythrenSuccession.phase = "settled";
  state.wars.sythrenSuccession.victor = PORT_NAMES.heliovar;
  assert.equal(
    warEconomyModifiers(state, PORT_NAMES.pearlveinBay, "silk").price,
    1.05,
  );
  assert.equal(
    warEconomyModifiers(state, PORT_NAMES.heliovar, "silk").price,
    1,
  );
});

test("victors install their faction in the defeated harbor", () => {
  assert.deepEqual(warSettlementInfluence(sythren, PORT_NAMES.pearlveinBay), {
    port: PORT_NAMES.heliovar,
    faction: "Pearl Houses",
    amount: 12,
  });
  assert.equal(warSettlementInfluence(sythren, null), null);
  assert.equal(warSettlementInfluence(sythren, "Elsewhere"), null);
  assert.equal(warLeader(sythren, 0.1), null);
  assert.equal(warLeader(sythren, -0.5), PORT_NAMES.pearlveinBay);
});

test("territory grid splits a shared landmass by weighted claims", () => {
  const lands = [
    {
      name: "Coast",
      poly: [
        [0, 0],
        [400, 0],
        [400, 100],
        [0, 100],
      ],
    },
    {
      name: "Empty",
      poly: [
        [500, 0],
        [600, 0],
        [600, 100],
        [500, 100],
      ],
    },
    { name: "Broken", poly: [[0, 0]] },
  ];
  const ports = [
    { name: "West", land: "Coast", x: 0, y: 50 },
    { name: "East", land: "Coast", x: 400, y: 50 },
    { name: "Broken port", land: "Broken", x: 0, y: 0 },
  ];
  const owners = (claims) => {
    const grid = buildTerritoryGrid({
      lands,
      ports,
      claims,
      width: 800,
      height: 200,
      cell: 50,
    });
    assert.equal(grid.cols, 16);
    assert.equal(grid.rows, 4);
    return Array.from(grid.owners.slice(0, 16));
  };
  const even = owners({});
  assert.deepEqual(even.slice(0, 8), [0, 0, 0, 0, 1, 1, 1, 1]);
  assert.deepEqual(even.slice(8), [-1, -1, -1, -1, -1, -1, -1, -1]);
  const pushed = owners({ West: 100, East: -100 });
  assert.deepEqual(pushed.slice(0, 8), [0, 0, 0, 0, 0, 0, 1, 1]);
  const tiny = buildTerritoryGrid({
    lands: [],
    ports: [],
    width: 0,
    height: 0,
  });
  assert.equal(tiny.owners.length, 1);
});
