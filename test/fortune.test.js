import assert from "node:assert/strict";
import test from "node:test";

import {
  createFactionWarState,
  FACTION_WARS,
} from "../src/core/faction-wars.js";
import {
  createFortuneState,
  FLEET_FORTUNE_SHARE,
  fleetPirateModifiers,
  FORTUNE_CEILING,
  FORTUNE_FLOOR,
  FORTUNE_TIERS,
  fortunePressure,
  fortuneStanding,
  fortuneTier,
  fortuneValue,
  GARRISON_DAILY_COST,
  HARBOR_WORK_UPKEEP,
  harborUpkeep,
  normalizeFortuneState,
  portAtWar,
  recordFortuneTier,
  resolveWarRaids,
  restoreTradingPost,
  rivalSchemeModifiers,
  setTradingPostGarrison,
  settleHarborUpkeep,
  TRADING_POST_RESTORE_COST,
  warSackChance,
  WAR_SACK_BASE_CHANCE,
  WAR_SACK_FRONT_CHANCE,
  warThreat,
} from "../src/core/fortune.js";
import { TRADING_POST_COST } from "../src/core/port-projects.js";

const WAR = FACTION_WARS.sythrenSuccession;
const [LEFT, RIGHT] = WAR.ports;

function warAt(phase = "active", front = 0) {
  const state = createFactionWarState();
  state.wars.sythrenSuccession.phase = phase;
  state.wars.sythrenSuccession.front = front;
  return state;
}

function post(extra = {}) {
  return { foundedDay: 1, earned: 0, sackedDay: 0, garrison: false, ...extra };
}

test("fortune state starts clean and normalizes damaged saves", () => {
  assert.deepEqual(createFortuneState(), { arrears: 0, tier: "modest" });
  for (const value of [null, undefined, 4, "x"])
    assert.deepEqual(normalizeFortuneState(value), createFortuneState());
  assert.deepEqual(normalizeFortuneState({ arrears: "41.7", tier: "envied" }), {
    arrears: 41,
    tier: "envied",
  });
  assert.deepEqual(normalizeFortuneState({ arrears: -5, tier: "emperor" }), {
    arrears: 0,
    tier: "modest",
  });
  assert.equal(normalizeFortuneState({ arrears: "lots" }).arrears, 0);
});

test("fortune counts crowns in hand and the fleet's resale value", () => {
  assert.equal(fortuneValue(), 0);
  assert.equal(fortuneValue({ coins: 1200.8 }), 1200);
  assert.equal(
    fortuneValue({
      coins: 1000,
      fleetShips: [{ hullCost: 5000 }, { hullCost: "bad" }, null],
    }),
    1000 + 5000 * FLEET_FORTUNE_SHARE,
  );
  assert.equal(fortuneValue({ coins: -50, fleetShips: "none" }), 0);
});

test("pressure rises from the floor to the ceiling and picks a tier", () => {
  assert.equal(fortunePressure(0), 0);
  assert.equal(fortunePressure(FORTUNE_FLOOR), 0);
  assert.equal(fortunePressure((FORTUNE_FLOOR + FORTUNE_CEILING) / 2), 0.5);
  assert.equal(fortunePressure(FORTUNE_CEILING), 1);
  assert.equal(fortunePressure(FORTUNE_CEILING * 5), 1);
  assert.equal(fortunePressure("junk"), 0);

  assert.equal(fortuneTier(0).id, "modest");
  assert.equal(fortuneTier(0.149).id, "modest");
  assert.equal(fortuneTier(0.15).id, "noted");
  assert.equal(fortuneTier(0.4).id, "prosperous");
  assert.equal(fortuneTier(0.7).id, "envied");
  assert.equal(fortuneTier(1).id, "legendary");
  assert.equal(fortuneTier(9).id, "legendary");
  assert.equal(fortuneTier("x").id, "modest");
  for (const tier of FORTUNE_TIERS) assert.ok(tier.effect.length > 10);

  const standing = fortuneStanding({
    coins: FORTUNE_CEILING,
    fleet: { ships: [{ hullCost: 1000 }] },
  });
  assert.equal(standing.value, FORTUNE_CEILING + 400);
  assert.equal(standing.pressure, 1);
  assert.equal(standing.tier.id, "legendary");
  assert.equal(fortuneStanding().tier.id, "modest");
});

test("a climb into a higher tier is announced once; a fall is only recorded", () => {
  const state = createFortuneState();
  assert.equal(recordFortuneTier(state, fortuneTier(0)), null);
  assert.equal(recordFortuneTier(state, fortuneTier(0.5)).id, "prosperous");
  assert.equal(state.tier, "prosperous");
  assert.equal(recordFortuneTier(state, fortuneTier(0.5)), null);
  assert.equal(recordFortuneTier(state, fortuneTier(0.2)), null);
  assert.equal(state.tier, "noted");
});

test("rivals and pirates read the pressure", () => {
  assert.deepEqual(rivalSchemeModifiers(), {
    thresholdBonus: 0,
    toleranceBonus: 0,
  });
  assert.deepEqual(rivalSchemeModifiers(1), {
    thresholdBonus: 30,
    toleranceBonus: 25,
  });
  assert.deepEqual(rivalSchemeModifiers("x"), rivalSchemeModifiers(0));
  assert.deepEqual(rivalSchemeModifiers(4), rivalSchemeModifiers(1));
  assert.deepEqual(fleetPirateModifiers(), {
    riskMultiplier: 1,
    attackBonus: 0,
  });
  assert.equal(fleetPirateModifiers(0.49).attackBonus, 0);
  assert.equal(fleetPirateModifiers(0.5).attackBonus, 1);
  assert.deepEqual(fleetPirateModifiers(1), {
    riskMultiplier: 2.5,
    attackBonus: 1,
  });
  assert.deepEqual(fleetPirateModifiers(null), fleetPirateModifiers(0));
});

test("harbor works charge daily upkeep, with garrisons only in wartime", () => {
  assert.deepEqual(harborUpkeep(undefined), { total: 0, items: [] });
  const projects = {
    [LEFT]: {
      lighthouse: true,
      dredged: true,
      raised: 2,
      tradingPost: post({ garrison: true }),
      shipyard: true,
    },
    Quiet: { lighthouse: false, raised: "x", tradingPost: null },
    Broken: null,
  };
  const works =
    HARBOR_WORK_UPKEEP.lighthouse +
    HARBOR_WORK_UPKEEP.dredged +
    2 * HARBOR_WORK_UPKEEP.raised +
    HARBOR_WORK_UPKEEP.tradingPost +
    HARBOR_WORK_UPKEEP.shipyard;
  assert.deepEqual(harborUpkeep(projects, warAt("brewing")), {
    total: works,
    items: [{ portName: LEFT, works, garrison: 0, amount: works }],
  });
  assert.equal(
    harborUpkeep(projects, warAt("active")).total,
    works + GARRISON_DAILY_COST,
  );
  projects[LEFT].tradingPost.sackedDay = 4;
  assert.equal(harborUpkeep(projects, warAt("active")).total, works);
});

test("unpaid upkeep becomes arrears and idles every work until cleared", () => {
  const state = createFortuneState();
  const projects = {
    A: { lighthouse: true, lapsed: false },
    B: { shipyard: true, lapsed: false },
    Broken: null,
  };
  const due = HARBOR_WORK_UPKEEP.lighthouse + HARBOR_WORK_UPKEEP.shipyard;

  const paid = settleHarborUpkeep(state, projects, 100, null);
  assert.deepEqual(paid, {
    coins: 100 - due,
    paid: due,
    upkeep: due,
    arrears: 0,
    lapsedNow: false,
    restoredNow: false,
  });

  const short = settleHarborUpkeep(state, projects, 5, null);
  assert.equal(short.coins, 0);
  assert.equal(short.arrears, due - 5);
  assert.equal(short.lapsedNow, true);
  assert.equal(projects.A.lapsed, true);
  assert.equal(projects.B.lapsed, true);

  const still = settleHarborUpkeep(state, projects, "none", null);
  assert.equal(still.arrears, 2 * due - 5);
  assert.equal(still.lapsedNow, false);

  const cleared = settleHarborUpkeep(state, projects, 1000, null);
  assert.equal(cleared.paid, 3 * due - 5);
  assert.equal(cleared.arrears, 0);
  assert.equal(cleared.restoredNow, true);
  assert.equal(projects.A.lapsed, false);
});

test("war threat follows the front toward each harbor", () => {
  assert.equal(portAtWar(warAt("brewing"), LEFT), false);
  assert.equal(portAtWar(warAt("active"), LEFT), true);
  assert.equal(portAtWar(warAt("active"), "Elsewhere"), false);
  // A positive front means the left harbor is winning: the right is pressed.
  assert.equal(warThreat(warAt("active", 0.5), LEFT), 0);
  assert.equal(warThreat(warAt("active", 0.5), RIGHT), 0.5);
  assert.equal(warThreat(warAt("active", -0.25), LEFT), 0.25);
  assert.equal(warThreat(warAt("settled", -1), LEFT), 0);

  assert.equal(warSackChance(warAt("settled"), LEFT), 0);
  assert.equal(warSackChance(warAt("active", 0), LEFT), WAR_SACK_BASE_CHANCE);
  assert.equal(
    warSackChance(warAt("active", 1), RIGHT),
    WAR_SACK_BASE_CHANCE + WAR_SACK_FRONT_CHANCE,
  );
  assert.equal(
    warSackChance(warAt("active", 0), LEFT, 1),
    WAR_SACK_BASE_CHANCE * 2,
  );
  assert.equal(
    warSackChance(warAt("active", 0), LEFT, "x"),
    WAR_SACK_BASE_CHANCE,
  );
});

test("war bands sack ungarrisoned posts and carry off stored cargo", () => {
  const raidDay = (pressure, projects, warehouses) => {
    for (let day = 1; day < 400; day++) {
      const events = resolveWarRaids({
        projectState: projects,
        warState: warAt("active", 0),
        warehouses,
        day,
        seed: "s",
        pressure,
      });
      if (events.some((event) => event.type === "sacked"))
        return { day, events };
    }
    return null;
  };
  const projects = { [LEFT]: { tradingPost: post() } };
  const warehouses = {
    [LEFT]: { lots: [{ id: 1 }, { id: 2 }, { id: 3 }] },
  };
  const sack = raidDay(0, projects, warehouses);
  assert.ok(sack);
  assert.deepEqual(sack.events, [
    { type: "sacked", portName: LEFT, cargoLost: 2 },
  ]);
  assert.equal(projects[LEFT].tradingPost.sackedDay, sack.day);
  assert.deepEqual(warehouses[LEFT].lots, [{ id: 3 }]);
  // A sacked post is not sacked again.
  assert.equal(raidDay(0, projects, warehouses), null);

  // Without a warehouse, nothing but the post is lost.
  const bare = { [LEFT]: { tradingPost: post() } };
  assert.equal(raidDay(0, bare, null).events[0].cargoLost, 0);
  const empty = { [LEFT]: { tradingPost: post() } };
  assert.equal(
    raidDay(0, empty, { [LEFT]: { lots: [] } }).events[0].cargoLost,
    0,
  );

  // A rich owner is sacked sooner, on this seed.
  const rich = raidDay(1, { [LEFT]: { tradingPost: post() } }, null);
  assert.ok(rich.day <= sack.day);

  // A garrison holds; peace and posts elsewhere are never touched.
  const held = { [LEFT]: { tradingPost: post({ garrison: true }) } };
  const events = resolveWarRaids({
    projectState: held,
    warState: warAt("active", 1),
    day: 3,
  });
  assert.deepEqual(events, [{ type: "held", portName: LEFT }]);
  assert.deepEqual(
    resolveWarRaids({
      projectState: {
        [LEFT]: { tradingPost: post() },
        Far: { tradingPost: post() },
        Plain: { lighthouse: true },
        Broken: null,
      },
      warState: warAt("settled", 1),
    }),
    [],
  );
  assert.deepEqual(resolveWarRaids({ projectState: undefined }), []);
});

test("garrisons can be hired and dismissed; sacked posts are rebuilt", () => {
  const projects = { [LEFT]: { tradingPost: post() }, Plain: {} };
  assert.equal(setTradingPostGarrison(projects, "Plain", true).ok, false);
  assert.equal(setTradingPostGarrison(undefined, LEFT, true).ok, false);
  assert.deepEqual(setTradingPostGarrison(projects, LEFT, true), {
    ok: true,
    garrison: true,
  });
  assert.equal(setTradingPostGarrison(projects, LEFT, 0).garrison, false);

  assert.equal(restoreTradingPost(projects, "Plain", 9999).ok, false);
  assert.match(restoreTradingPost(projects, LEFT, 9999).reason, /standing/);
  projects[LEFT].tradingPost.sackedDay = 6;
  assert.match(setTradingPostGarrison(projects, LEFT, true).reason, /Rebuild/);
  assert.equal(TRADING_POST_RESTORE_COST, Math.round(TRADING_POST_COST * 0.4));
  assert.deepEqual(restoreTradingPost(projects, LEFT, 10), {
    ok: false,
    reason: "Not enough crowns.",
    coins: 10,
    cost: TRADING_POST_RESTORE_COST,
  });
  assert.deepEqual(restoreTradingPost(projects, LEFT, 2000), {
    ok: true,
    cost: TRADING_POST_RESTORE_COST,
    coins: 2000 - TRADING_POST_RESTORE_COST,
  });
  assert.equal(projects[LEFT].tradingPost.sackedDay, 0);
});
