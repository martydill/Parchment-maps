import assert from "node:assert/strict";
import test from "node:test";
import {
  planMarketOrder,
  purseReserveWarning,
  marketOrderLimit,
  MAX_ORDER_UNITS,
  PURSE_RESERVE,
  sellQuoteLabel,
} from "../src/core/market-order.js";
import { buyPrice, sellPrice } from "../src/core/economy.js";
import { createLegalState, tradeQuote } from "../src/core/jurisdictions.js";
import { cargoValueMultiplier, createCargoLot } from "../src/core/cargo.js";

function order(overrides = {}) {
  return {
    direction: "buy",
    quantity: 3,
    pricing: {
      state: { stock: 12, target: 26 },
      good: { key: "silk", base: 34 },
      bias: 1,
      day: 1,
      portName: "Test Port",
    },
    legal: createLegalState(),
    status: "legal",
    lots: [],
    coins: 1000,
    holdUsed: 0,
    holdMax: 18,
    ...overrides,
  };
}

test("bulk buying quotes marginal stock without mutating input", () => {
  const input = order();
  const before = structuredClone(input);
  const result = planMarketOrder(input);
  const expected = [12, 11, 10].map((stock) =>
    buyPrice({ ...input.pricing, state: { ...input.pricing.state, stock } }),
  );
  assert.deepEqual(result.prices, expected);
  assert.equal(
    result.total,
    expected.reduce((sum, price) => sum + price, 0),
  );
  assert.equal(result.coinsAfter, 1000 - result.total);
  assert.equal(result.holdAfter, 3);
  assert.equal(result.stockAfter, 9);
  assert.deepEqual(result.soldLots, []);
  assert.deepEqual(input, before);
});

test("selling values each FIFO cargo lot and changes stock for each unit", () => {
  const input = order({
    direction: "sell",
    quantity: 2,
    holdUsed: 4,
    status: "taxed",
  });
  input.lots = [0, 1].map((sequence) =>
    createCargoLot({
      key: "silk",
      cost: 20,
      origin: "Source",
      day: 1,
      sequence,
      good: input.pricing.good,
    }),
  );
  input.lots[1].quality = "fine";
  const unrelated = createCargoLot({
    key: "grain",
    cost: 2,
    origin: "Source",
    day: 1,
    sequence: 2,
    good: { base: 9 },
  });
  input.lots.unshift(unrelated);
  const before = structuredClone(input);
  const result = planMarketOrder(input);
  const expected = input.lots.slice(1).map((lot, index) =>
    Math.max(
      1,
      Math.round(
        tradeQuote(
          sellPrice({
            ...input.pricing,
            state: { ...input.pricing.state, stock: 12 + index },
          }),
          "taxed",
          "sell",
        ) * cargoValueMultiplier(lot, "Test Port", input.pricing.good),
      ),
    ),
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.prices, expected);
  assert.deepEqual(result.soldLots, input.lots.slice(1));
  assert.equal(result.coinsAfter, 1000 + result.total);
  assert.equal(result.holdAfter, 2);
  assert.equal(result.stockAfter, 14);
  assert.deepEqual(input, before);
});

test("rejects invalid directions and quantities", () => {
  assert.equal(planMarketOrder(order({ direction: "transfer" })).ok, false);
  for (const quantity of [0, -1, 1.5, NaN, 71])
    assert.equal(planMarketOrder(order({ quantity })).ok, false);
});

test("rejects unavailable cargo, stock, hold space and unaffordable orders", () => {
  assert.match(planMarketOrder(order({ direction: "sell" })).reason, /aboard/);
  assert.match(planMarketOrder(order({ holdUsed: 17 })).reason, /hold/);
  assert.match(planMarketOrder(order({ quantity: 13 })).reason, /stock/);
  const result = planMarketOrder(order({ coins: 0 }));
  assert.equal(result.ok, false);
  assert.match(result.reason, /crowns/);
  assert.ok(result.total > 0);
  assert.equal(planMarketOrder(order({ coins: result.total })).ok, true);
});

test("respects bans, permits, prohibitions and per-unit rations", () => {
  for (const status of ["prohibited", "licensed"])
    assert.equal(planMarketOrder(order({ status })).ok, false);
  const legal = createLegalState();
  legal.portBans["Test Port"] = 1;
  assert.equal(planMarketOrder(order({ legal })).ok, false);
  legal.portBans = {};
  legal.permits["Test Port:silk"] = 30;
  assert.equal(planMarketOrder(order({ legal, status: "licensed" })).ok, true);
  assert.equal(
    planMarketOrder(order({ status: "rationed", quantity: 2 })).ok,
    true,
  );
  assert.equal(
    planMarketOrder(order({ status: "rationed", quantity: 3 })).ok,
    false,
  );
  // Rations limit buying, never selling down cargo already aboard — even
  // when the hold carries far more than the ration.
  const rationedLots = Array.from({ length: 8 }, (_, index) => ({
    id: `silk-${index}`,
    key: "silk",
    cost: 30,
  }));
  for (const quantity of [1, 8]) {
    const sale = planMarketOrder(
      order({
        direction: "sell",
        status: "rationed",
        quantity,
        lots: rationedLots,
        holdUsed: 8,
      }),
    );
    assert.equal(sale.ok, true);
    assert.equal(sale.prices.length, quantity);
  }
  assert.match(
    planMarketOrder(
      order({
        status: "rationed",
        quantity: 1,
        lots: rationedLots,
        holdUsed: 8,
      }),
    ).reason,
    /ration/,
  );
  assert.equal(
    planMarketOrder(order({ quantity: 12, holdMax: 12 })).stockAfter,
    0,
  );
  assert.equal(
    planMarketOrder(
      order({
        quantity: 70,
        holdMax: 70,
        coins: 10000,
        pricing: { ...order().pricing, state: { stock: 70, target: 26 } },
      }),
    ).ok,
    true,
  );
});

test("invalid quantities name the largest order that can go through", () => {
  // Stock 12 limits a buy before the 18-unit hold does.
  assert.equal(
    planMarketOrder(order({ quantity: 0 })).reason,
    "Choose a quantity from 1 to 12.",
  );
  assert.equal(
    planMarketOrder(order({ quantity: 71, holdUsed: 10 })).reason,
    "Not enough room in the hold. Choose a quantity from 1 to 8.",
  );
  const lots = [0, 1].map((sequence) =>
    createCargoLot({ sequence, key: "silk", cost: 30, origin: "Elsewhere" }),
  );
  assert.equal(
    planMarketOrder(order({ direction: "sell", quantity: 2.5, lots })).reason,
    "Choose a quantity from 1 to 2.",
  );
  assert.equal(
    planMarketOrder(order({ direction: "sell", quantity: 3, lots })).reason,
    "Not enough of this good aboard. Choose a quantity from 1 to 2.",
  );
});

test("invalid quantities name the largest order the purse can afford", () => {
  const price = order().pricing;
  const first = buyPrice(price);
  const second = buyPrice({ ...price, state: { stock: 11, target: 26 } });
  const third = buyPrice({ ...price, state: { stock: 10, target: 26 } });
  // Enough for two units but not a third.
  const coins = first + second + third - 1;
  assert.equal(
    planMarketOrder(order({ quantity: 999, coins })).reason,
    "Need 1 more crowns. Choose a quantity from 1 to 2.",
  );
  assert.match(
    planMarketOrder(order({ quantity: 999, coins: 1 })).reason,
    /crowns|afford|purse/i,
  );
});

test("too large an order reads alike whether in range or not", () => {
  // 18 free hold with plenty of stock: 25 and 999 both name the hold.
  const roomy = { ...order().pricing, state: { stock: 60, target: 26 } };
  const expected =
    "Not enough room in the hold. Choose a quantity from 1 to 18.";
  for (const quantity of [25, 999])
    assert.equal(
      planMarketOrder(order({ quantity, pricing: roomy })).reason,
      expected,
    );
  // The binding limit is named even when an earlier check also fails.
  assert.equal(
    planMarketOrder(order({ quantity: 25 })).reason,
    "Not enough stock in this market. Choose a quantity from 1 to 12.",
  );
  // An unaffordable order keeps its total.
  assert.ok(planMarketOrder(order({ quantity: 12, coins: 100 })).total > 100);
});

test("an order capped only by the per-order maximum says so", () => {
  const plenty = {
    ...order().pricing,
    state: { stock: 500, target: 26 },
  };
  assert.equal(
    planMarketOrder(
      order({ quantity: 80, holdMax: 200, coins: 1e9, pricing: plenty }),
    ).reason,
    `One order moves at most ${MAX_ORDER_UNITS} units. Choose a quantity from 1 to ${MAX_ORDER_UNITS}.`,
  );
  assert.equal(marketOrderLimit(order({ direction: "transfer" })), 0);
  assert.equal(marketOrderLimit(order()), 12);
});

test("invalid quantities explain why no order is possible", () => {
  assert.match(
    planMarketOrder(order({ quantity: 0, holdUsed: 18 })).reason,
    /hold/,
  );
  assert.match(
    planMarketOrder(
      order({
        quantity: NaN,
        pricing: { ...order().pricing, state: { stock: 0.5, target: 26 } },
      }),
    ).reason,
    /stock/,
  );
  assert.match(
    planMarketOrder(order({ direction: "sell", quantity: -3 })).reason,
    /aboard/,
  );
});

test("purchases that spend the operating reserve carry a caution", () => {
  assert.equal(PURSE_RESERVE, 40);
  assert.match(purseReserveWarning("buy", 105, 13), /Leaves only 13 crowns/);
  assert.equal(purseReserveWarning("buy", 105, 40), null);
  assert.equal(purseReserveWarning("sell", 10, 20), null);
  assert.equal(purseReserveWarning("buy", 30, 30), null);
  assert.equal(purseReserveWarning("buy", 30, undefined), null);
  assert.match(purseReserveWarning("buy", 200, 90, 100), /90 crowns/);
  assert.equal(
    purseReserveWarning("buy", 97, 1, 40, { amount: 36, day: 8 }),
    "Leaves only 1 crowns for stores, repairs and wages. Wages of 36 crowns fall due on Day 8 and it would not cover them.",
  );
  assert.match(
    purseReserveWarning("buy", 97, 38, 40, { amount: 36, day: 8 }),
    /fall due on Day 8\.$/,
  );
  assert.doesNotMatch(
    purseReserveWarning("buy", 97, 38, 40, { amount: 0, day: 8 }),
    /Wages of/,
  );
});

test("the sell column names cargo aboard and explains a quote above buying", () => {
  assert.deepEqual(sellQuoteLabel({ aboard: 0, sellPrice: 10, buyPrice: 12 }), {
    label: "Sell",
    title: "What a standard unit would fetch here.",
  });
  assert.equal(sellQuoteLabel({}).label, "Sell");
  const below = sellQuoteLabel({ aboard: 3, sellPrice: 10, buyPrice: 12 });
  assert.equal(below.label, "Sell yours");
  assert.doesNotMatch(below.title, /above today's buying price|premium/);
  const above = sellQuoteLabel({
    aboard: 3,
    sellPrice: 116,
    buyPrice: 115,
    premium: true,
  });
  assert.equal(above.label, "Sell yours");
  assert.match(above.title, /above today's buying price/);
  assert.match(above.title, /this port's premium/);
  assert.match(above.title, /Stock bought here today sells for less/);
  assert.doesNotMatch(
    sellQuoteLabel({ aboard: 1, sellPrice: 20, buyPrice: 12 }).title,
    /premium/,
  );
  // An unpriced quote is never described as beating the buying price.
  assert.doesNotMatch(
    sellQuoteLabel({ aboard: 1, sellPrice: null, buyPrice: 12 }).title,
    /above/,
  );
});

test("no lot sells back to the market it came from for more than it cost", () => {
  for (const premiumPorts of [[], ["Test Port"]]) {
    const pricing = { ...order().pricing, good: { ...order().pricing.good } };
    pricing.good.premiumPorts = premiumPorts;
    const bought = planMarketOrder(order({ quantity: 1, pricing }));
    assert.equal(bought.ok, true);
    for (const [quality, grade, legalStatus] of [
      ["masterwork", "renowned", "legal"],
      ["fine", "notable", "embargoed"],
      ["common", "ordinary", "legal"],
    ]) {
      const lot = createCargoLot({
        key: "silk",
        cost: bought.total,
        origin: "Test Port",
        day: 1,
        good: pricing.good,
      });
      Object.assign(lot, {
        quality,
        provenance: { ...lot.provenance, grade },
        legalStatus,
      });
      const sold = planMarketOrder(
        order({
          direction: "sell",
          quantity: 1,
          holdUsed: 1,
          lots: [lot],
          pricing: { ...pricing, state: { ...pricing.state, stock: 11 } },
        }),
      );
      assert.equal(sold.ok, true);
      assert.ok(
        sold.total < bought.total,
        `${quality} lot sold for ${sold.total}, bought for ${bought.total}`,
      );
      // Carried to another market, the same lot earns its bonuses.
      const elsewhere = planMarketOrder(
        order({
          direction: "sell",
          quantity: 1,
          holdUsed: 1,
          lots: [{ ...lot, origin: "Elsewhere" }],
          pricing: { ...pricing, state: { ...pricing.state, stock: 11 } },
        }),
      );
      assert.ok(elsewhere.total >= sold.total);
    }
  }
});
