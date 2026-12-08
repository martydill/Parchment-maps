import { PORT_NAMES } from "../src/names.js";
import assert from "node:assert/strict";
import test from "node:test";

import {
  advanceEconomyState,
  formatCrowns,
  buyPrice,
  createEconomyState,
  economyCondition,
  MARKET_HALF_SPREAD,
  marketReferenceValue,
  sellPrice,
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
