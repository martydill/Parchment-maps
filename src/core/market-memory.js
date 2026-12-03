import { WATCHES_PER_DAY } from "./voyage-time.js";

export function normalizeMarketNotes(value, portNames, goodKeys) {
  const notes = {};
  for (const port of portNames) {
    const entry = value?.[port];
    if (!entry || !Number.isFinite(entry.day) || entry.day < 1) continue;
    const prices = {};
    for (const key of goodKeys) {
      const price = entry.prices?.[key];
      if (Number.isFinite(price) && price > 0) prices[key] = price;
    }
    notes[port] = { day: entry.day, prices };
  }
  return notes;
}

// A remembered price is an estimate, never a fresh peek at a remote market.
export function rememberedSellPrice(notes, reports, port, key, day) {
  const entry = notes[port];
  let quote = entry?.prices?.[key];
  let observedDay = entry?.day ?? 0;
  for (const report of reports) {
    if (
      report.type === "market" &&
      report.sellPort === port &&
      report.goodKey === key &&
      report.expiresDay >= day &&
      report.boughtDay >= observedDay &&
      Number.isFinite(report.sellQuote)
    ) {
      quote = report.sellQuote;
      observedDay = report.boughtDay;
    }
  }
  // Quotes age per watch, as they were tuned to: a week-old (fourteen-watch)
  // quote is too stale to trust.
  const age = (day - observedDay) * WATCHES_PER_DAY;
  if (!Number.isFinite(quote) || quote <= 0 || age < 0 || age > 7) return null;
  return quote * (1 - age * 0.025);
}

// The best sale price the captain has seen for a good at another harbor:
// prices noted on a visit or bought in a market circular. Used as a hint on
// the exchange, so it reports the quote and the day it was seen rather than
// an aged estimate. Quotes older than `maxAgeDays` are left out.
export function bestKnownSale(
  notes,
  reports,
  key,
  { exclude = null, day = 1, maxAgeDays = 14 } = {},
) {
  const quotes = [];
  for (const [port, entry] of Object.entries(notes || {}))
    quotes.push({ port, price: entry?.prices?.[key], day: entry?.day });
  for (const report of reports || [])
    if (
      report?.type === "market" &&
      report.goodKey === key &&
      report.expiresDay >= day
    )
      quotes.push({
        port: report.sellPort,
        price: report.sellQuote,
        day: report.boughtDay,
      });
  let best = null;
  for (const quote of quotes) {
    if (quote.port === exclude) continue;
    if (!Number.isFinite(quote.price) || quote.price <= 0) continue;
    if (!Number.isFinite(quote.day) || day - quote.day > maxAgeDays) continue;
    if (
      !best ||
      quote.price > best.price ||
      (quote.price === best.price && quote.day > best.day)
    )
      best = {
        port: quote.port,
        price: Math.round(quote.price),
        day: quote.day,
      };
  }
  return best;
}
