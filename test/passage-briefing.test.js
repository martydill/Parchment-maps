import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateChange,
  passageVerdict,
  provisionOptions,
  routePlanChoices,
  routePlanTradeoffs,
  sharedPassageWarnings,
  storesGauge,
} from "../src/core/passage-briefing.js";
import {
  PROVISION_CAPACITY,
  PROVISION_PRICE,
  ROUTE_PLANS,
} from "../src/core/operations.js";

test("a balanced passage changes nothing, and unknown plans read as balanced", () => {
  assert.deepEqual(routePlanTradeoffs("balanced"), []);
  assert.deepEqual(routePlanTradeoffs("no-such-plan"), []);
});

test("plan tradeoffs mark each change from balanced as a cost or a benefit", () => {
  const fast = Object.fromEntries(
    routePlanTradeoffs("fast").map((effect) => [effect.key, effect]),
  );
  assert.equal(fast.days.change, -28);
  assert.equal(fast.days.outcome, "better");
  assert.equal(fast.days.text, "−28% days");
  assert.equal(fast.wear.change, 32);
  assert.equal(fast.wear.outcome, "worse");
  assert.equal(fast.wear.text, "+32% wear");
  assert.equal(fast.raiders.outcome, "worse");
  assert.equal(fast.morale.text, "+12% morale loss");
  assert.equal(fast.defense, undefined);

  const cautious = Object.fromEntries(
    routePlanTradeoffs("cautious").map((effect) => [effect.key, effect]),
  );
  assert.equal(cautious.wear.outcome, "better");
  assert.equal(cautious.stores.outcome, "worse");
  assert.equal(cautious.morale.outcome, "better");
});

test("rationing shows its flat morale cost, and the prize watch its marines", () => {
  const rationing = routePlanTradeoffs("rationing");
  const penalty = rationing.find((effect) => effect.key === "moralePenalty");
  assert.equal(penalty.text, "−4 morale each passage");
  assert.equal(penalty.outcome, "worse");
  assert.ok(
    rationing.some((e) => e.key === "stores" && e.outcome === "better"),
  );
  const battle = routePlanTradeoffs("battle");
  const defense = battle.find((effect) => effect.key === "defense");
  assert.equal(defense.outcome, "better");
  assert.equal(defense.text, "Marines stand to arms");
  assert.ok(battle.some((e) => e.key === "raiders" && e.change === -28));
});

test("plan choices list every plan in order and mark the selected one", () => {
  const choices = routePlanChoices("cautious");
  assert.deepEqual(
    choices.map((choice) => choice.id),
    Object.keys(ROUTE_PLANS),
  );
  assert.deepEqual(
    choices.filter((choice) => choice.selected).map((choice) => choice.id),
    ["cautious"],
  );
  assert.equal(choices[0].label, "Balanced passage");
  assert.ok(choices[0].description);
  // An unknown saved plan falls back to the balanced passage.
  assert.equal(routePlanChoices("lost").find((c) => c.selected).id, "balanced");
});

test("estimate changes compare days, stores and wear between plans", () => {
  const change = estimateChange(
    { days: 3, provisionsNeeded: 8, conditionRisk: 5 },
    { days: 2, provisionsNeeded: 8, conditionRisk: 7 },
  );
  assert.deepEqual(change.days, { from: 3, to: 2, changed: true });
  assert.equal(change.provisionsNeeded.changed, false);
  assert.equal(change.conditionRisk.to, 7);
  const empty = estimateChange(undefined, null);
  assert.deepEqual(empty.days, { from: 0, to: 0, changed: false });
});

test("the stores gauge places the passage need and any shortfall", () => {
  const gauge = storesGauge(12, 18);
  assert.equal(gauge.capacity, PROVISION_CAPACITY);
  assert.equal(gauge.shortfall, 6);
  assert.equal(gauge.surplus, 0);
  assert.equal(gauge.fillPercent, 40);
  assert.equal(gauge.needPercent, 60);
  assert.equal(gauge.overCapacity, false);

  const ample = storesGauge(20, 4.2);
  assert.equal(ample.needed, 5);
  assert.equal(ample.surplus, 15);
  assert.equal(ample.shortfall, 0);

  const beyond = storesGauge(40, 45);
  assert.equal(beyond.aboard, PROVISION_CAPACITY);
  assert.equal(beyond.needPercent, 100);
  assert.equal(beyond.overCapacity, true);

  const blank = storesGauge(undefined);
  assert.equal(blank.aboard, 0);
  assert.equal(blank.needed, 0);
  assert.equal(storesGauge(-3, -1).aboard, 0);
});

test("provision options size each order by room aboard and the purse", () => {
  const options = provisionOptions(14, 1000, 20);
  assert.deepEqual(options.step, {
    units: 5,
    cost: 5 * PROVISION_PRICE,
    ok: true,
    reason: "",
  });
  assert.equal(options.passage.units, 6);
  assert.equal(options.fill.units, 16);
  assert.equal(options.fill.cost, 16 * PROVISION_PRICE);

  // No shortfall offers no passage order.
  assert.equal(provisionOptions(14, 1000, 5).passage, null);

  const full = provisionOptions(PROVISION_CAPACITY, 1000);
  assert.equal(full.fill.ok, false);
  assert.equal(full.fill.reason, "Stores are full");
  assert.equal(full.step.reason, "Stores are full");

  const broke = provisionOptions(10, 2);
  assert.equal(broke.step.ok, false);
  assert.equal(broke.step.reason, "Not enough crowns");

  const short = provisionOptions(10, 7);
  assert.deepEqual(short.step, {
    units: 2,
    cost: 6,
    ok: true,
    reason: "Only 2 affordable",
  });
  assert.equal(
    provisionOptions(10, undefined).fill.reason,
    "Not enough crowns",
  );
  assert.equal(provisionOptions(10, -5).fill.units, 0);
});

test("a passage with no warnings is ready; otherwise its own warnings are counted", () => {
  assert.deepEqual(passageVerdict([]), {
    status: "ready",
    label: "Ready",
    warnings: [],
  });
  assert.equal(passageVerdict().status, "ready");
  assert.deepEqual(passageVerdict(["a"]), {
    status: "attention",
    label: "1 warning",
    warnings: ["a"],
  });
  assert.equal(passageVerdict(["a", "b"]).label, "2 warnings");
});

test("warnings shared by every passage are set apart from a route's own", () => {
  assert.deepEqual(sharedPassageWarnings(), []);
  assert.deepEqual(sharedPassageWarnings([["rest", "load"]]), ["rest", "load"]);
  const shared = sharedPassageWarnings([
    ["rest", "late"],
    ["rest"],
    ["rest", "load"],
  ]);
  assert.deepEqual(shared, ["rest"]);
  assert.deepEqual(passageVerdict(["rest"], shared), {
    status: "caution",
    label: "Ship & crew first",
    warnings: [],
  });
  const late = passageVerdict(["rest", "late"], shared);
  assert.equal(late.status, "attention");
  assert.deepEqual(late.warnings, ["late"]);
  assert.equal(late.label, "1 warning");
});
