import { PORT_NAMES } from "../src/names.js";
import assert from "node:assert/strict";
import test from "node:test";

import {
  advanceEconomyState,
  formatCrowns,
  buyPrice,
  createEconomyState,
  demandResponse,
  economyCondition,
  MARKET_HALF_SPREAD,
  marketReferenceValue,
  sellPrice,
  supplyResponse,
  TRADE_PROFIT_SCALE,
} from "../src/core/economy.js";

const baseOptions = {
  state: { stock: 26, target: 26, production: 1, consumption: 1 },
  good: { key: "iron", base: 18 },
  bias: 1,
  day: 1,
  portName: PORT_NAMES.orvessaQuay,
};

test("createEconomyState builds bounded state for every port and good", () => {
  const result = createEconomyState(
    [{ name: "Port", bias: { iron: 1, silk: 0.5 } }],
    { iron: {}, silk: {}, grain: {} },
  );
  assert.deepEqual(Object.keys(result.Port), ["iron", "silk", "grain"]);
  assert.equal(result.Port.iron.target, 26);
  assert.ok(result.Port.silk.stock <= 52);
  assert.ok(result.Port.iron.production >= 0.2);
});

test("processed goods depend on chains instead of appearing as native production", () => {
  const result = createEconomyState(
    [{ name: "Port", bias: { ore: 0.8, iron: 1.2 } }],
    { ore: {}, iron: { processed: true, target: 30 } },
  );
  assert.ok(result.Port.ore.production > 0);
  assert.equal(result.Port.iron.production, 0);
  assert.equal(result.Port.iron.target, 30);
});

test("economyCondition classifies stock ratios at every band", () => {
  const condition = (stock) => economyCondition({ stock, target: 100 });
  assert.equal(condition(20), "Shortage");
  assert.equal(condition(50), "Tight");
  assert.equal(condition(100), "Stable");
  assert.equal(condition(120), "Surplus");
  assert.equal(condition(150), "Glut");
});

test("marketReferenceValue responds to scarcity and multipliers", () => {
  const normal = marketReferenceValue(baseOptions);
  const scarce = marketReferenceValue({ ...baseOptions, stock: 5 });
  const event = marketReferenceValue({ ...baseOptions, eventMultiplier: 1.5 });
  assert.ok(scarce > normal);
  assert.ok(Math.abs(event / normal - 1.5) < 1e-12);
});

test("quotes are scaled about base value so trade margins follow the profit factor", () => {
  assert.equal(TRADE_PROFIT_SCALE, 1);
  assert.equal(MARKET_HALF_SPREAD, 0.08);
  const base = 1000; // a large base keeps whole-crown rounding negligible
  const market = (stock) => ({
    ...baseOptions,
    good: { key: "silk", base },
    state: { ...baseOptions.state, stock },
  });
  const undampedBuy = (stock) =>
    marketReferenceValue({ ...market(stock), stock: stock - 0.5 }) *
    (1 + MARKET_HALF_SPREAD);
  const undampedSell = (stock) =>
    marketReferenceValue({ ...market(stock), stock: stock + 0.5 }) *
    (1 - MARKET_HALF_SPREAD);
  // Buy in a glutted market, sell where the good is scarce.
  for (const [glut, scarce] of [
    [52, 4],
    [40, 12],
    [30, 20],
  ]) {
    const oldMargin = undampedSell(scarce) - undampedBuy(glut);
    const newMargin = sellPrice(market(scarce)) - buyPrice(market(glut));
    assert.ok(
      Math.abs(newMargin - TRADE_PROFIT_SCALE * oldMargin) <= 2,
      `${newMargin} vs ${TRADE_PROFIT_SCALE * oldMargin}`,
    );
  }
});

test("buy and sell quotes enforce a loss on an immediate round trip", () => {
  assert.ok(buyPrice(baseOptions) > sellPrice(baseOptions));
});

test("advanceEconomyState applies modifiers and clamps stock", () => {
  const state = { stock: 10, production: 2, consumption: 1 };
  assert.equal(
    advanceEconomyState(state, { production: 1, consumption: 0.5 }).stock,
    11.5,
  );
  assert.equal(
    advanceEconomyState({ stock: 69, production: 5, consumption: 0 }).stock,
    70,
  );
  assert.equal(
    advanceEconomyState({ stock: 1, production: 0, consumption: 5 }).stock,
    0,
  );
});

test("formatCrowns uses the singular for exactly one crown", () => {
  assert.equal(formatCrowns(1), "1 crown");
  assert.equal(formatCrowns(-1), "-1 crown");
  assert.equal(formatCrowns(0), "0 crowns");
  assert.equal(formatCrowns(12), "12 crowns");
  assert.equal(formatCrowns(undefined), "0 crowns");
});

test("formatCrowns groups thousands", () => {
  assert.equal(formatCrowns(5460), "5,460 crowns");
  assert.equal(formatCrowns(-12000), "-12,000 crowns");
});

const market = (stock, production, consumption) => ({
  stock,
  target: 26,
  production,
  consumption,
});
const settle = (state, modifiers, watches = 1200) => {
  for (let watch = 0; watch < watches; watch++)
    advanceEconomyState(state, modifiers);
  return state.stock;
};

test("supply rises and demand falls as stock runs short of its target", () => {
  assert.equal(supplyResponse(market(26)), 1);
  assert.equal(demandResponse(market(26)), 1);
  assert.ok(supplyResponse(market(5)) > 1 && demandResponse(market(5)) < 1);
  assert.ok(supplyResponse(market(60)) < 1 && demandResponse(market(60)) > 1);
  assert.equal(demandResponse(market(0)), 0);
  assert.ok(Number.isFinite(supplyResponse(market(0))));
});

test("markets settle short or full by region and never run dry", () => {
  // The rates createEconomyState gives importing, ordinary, and exporting ports.
  const importer = settle(market(20, 0.33, 1.35));
  const ordinary = settle(market(20, 0.86, 0.96));
  const exporter = settle(market(20, 1.43, 0.55));
  assert.ok(importer > 26 * 0.2 && importer < 26 * 0.5, `${importer}`);
  assert.ok(ordinary > 26 * 0.7 && ordinary < 26, `${ordinary}`);
  // Its warehouses fill when no ship carries the surplus away.
  assert.equal(exporter, 70);
  // An emptied market climbs back to the same level.
  assert.ok(Math.abs(settle(market(0, 0.33, 1.35)) - importer) < 0.01);
});

test("goods a port cannot make still reach it in small coasting craft", () => {
  assert.ok(settle(market(0, 0, 1)) > 2);
  // Coasters call only while the good is scarce.
  assert.equal(advanceEconomyState(market(26, 0, 0)).stock, 26);
});

test("a cut-off harbor stays empty until its suppliers can reach it", () => {
  const state = market(3, 0.86, 0.96);
  assert.ok(settle(state, { cutOff: true }) < 26 * 0.3);
  assert.ok(settle(state) > 26 * 0.7);
});

test("poor resource health lowers a port's own yield", () => {
  const healthy = advanceEconomyState(market(26, 2, 1), { yield: 1 }).stock;
  const depleted = advanceEconomyState(market(26, 2, 1), { yield: 0.5 }).stock;
  assert.equal(healthy - depleted, 1);
});
