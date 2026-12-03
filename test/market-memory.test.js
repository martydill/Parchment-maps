import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeMarketNotes,
  bestKnownSale,
  rememberedSellPrice,
} from "../src/core/market-memory.js";

test("market memory filters invalid saved ports, goods, days, and quotes", () => {
  assert.deepEqual(normalizeMarketNotes(null, ["A"], ["iron"]), {});
  const notes = normalizeMarketNotes(
    {
      A: { day: 2, prices: { iron: 20, grain: -1, bad: 9 } },
      B: { day: -1 },
      C: { day: Infinity },
      Secret: { day: 1 },
    },
    ["A", "B", "C"],
    ["iron", "grain"],
  );
  assert.deepEqual(notes, { A: { day: 2, prices: { iron: 20 } } });
  assert.deepEqual(normalizeMarketNotes({ A: { day: 1 } }, ["A"], ["iron"]), {
    A: { day: 1, prices: {} },
  });
});

test("remembered prices age out and only fresh purchased circulars supersede visits", () => {
  const notes = { A: { day: 2, prices: { iron: 20 } } };
  assert.equal(rememberedSellPrice(notes, [], "A", "iron", 2), 20);
  // Quotes age 2.5% per watch: two days is four watches.
  assert.equal(rememberedSellPrice(notes, [], "A", "iron", 4), 18);
  assert.equal(rememberedSellPrice(notes, [], "A", "iron", 5), 17);
  assert.equal(rememberedSellPrice(notes, [], "A", "iron", 6), null);
  assert.equal(rememberedSellPrice(notes, [], "A", "iron", 10), null);
  assert.equal(rememberedSellPrice(notes, [], "A", "iron", 1), null);
  assert.equal(rememberedSellPrice(notes, [], "Hidden", "iron", 2), null);
  assert.equal(
    rememberedSellPrice({ A: { prices: { iron: 0 } } }, [], "A", "iron", 1),
    null,
  );
  const report = {
    type: "market",
    sellPort: "A",
    goodKey: "iron",
    sellQuote: 30,
    boughtDay: 4,
    expiresDay: 7,
  };
  assert.equal(rememberedSellPrice(notes, [report], "A", "iron", 4), 30);
  for (const invalid of [
    { type: "forecast" },
    { sellPort: "B" },
    { goodKey: "grain" },
    { expiresDay: 3 },
    { boughtDay: 1 },
    { sellQuote: NaN },
  ])
    assert.equal(
      rememberedSellPrice(notes, [{ ...report, ...invalid }], "A", "iron", 4),
      18,
    );
});

test("bestKnownSale names the best price seen at another harbor", () => {
  const notes = {
    Home: { day: 10, prices: { iron: 40 } },
    A: { day: 9, prices: { iron: 20, grain: 5 } },
    B: { day: 2, prices: { iron: 35 } },
    C: { day: 8, prices: { iron: 20 } },
  };
  const reports = [
    {
      type: "market",
      goodKey: "iron",
      sellPort: "D",
      sellQuote: 26.4,
      boughtDay: 7,
      expiresDay: 12,
    },
    {
      type: "market",
      goodKey: "iron",
      sellPort: "E",
      sellQuote: 90,
      boughtDay: 7,
      expiresDay: 9,
    },
    {
      type: "rumor",
      goodKey: "iron",
      sellPort: "F",
      sellQuote: 90,
      boughtDay: 7,
      expiresDay: 12,
    },
    {
      type: "market",
      goodKey: "grain",
      sellPort: "G",
      sellQuote: 90,
      boughtDay: 7,
      expiresDay: 12,
    },
  ];
  // The current harbor is excluded, B is too old, and E's circular expired.
  assert.deepEqual(
    bestKnownSale(notes, reports, "iron", {
      exclude: "Home",
      day: 10,
      maxAgeDays: 5,
    }),
    { port: "D", price: 26, day: 7 },
  );
  assert.deepEqual(
    bestKnownSale(notes, [], "iron", { exclude: "Home", day: 10 }),
    { port: "B", price: 35, day: 2 },
  );
  // Equal prices prefer the fresher quote.
  assert.deepEqual(
    bestKnownSale(notes, [], "iron", { exclude: "B", day: 10, maxAgeDays: 5 })
      .port,
    "Home",
  );
  assert.deepEqual(
    bestKnownSale({ C: notes.C, A: notes.A }, [], "iron", { day: 10 }),
    { port: "A", price: 20, day: 9 },
  );
  assert.equal(bestKnownSale(notes, reports, "silk", { day: 10 }), null);
  assert.equal(bestKnownSale(undefined, undefined, "iron"), null);
  assert.equal(
    bestKnownSale(
      { A: null, B: { day: "x", prices: { iron: 9 } } },
      [null],
      "iron",
    ),
    null,
  );
});
