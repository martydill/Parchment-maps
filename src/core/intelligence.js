import { watchesToDays } from "./voyage-time.js";

export function upcomingEvents(events, day, days = watchesToDays(9)) {
  return events
    .filter(
      (event) =>
        !event.started && event.startDay > day && event.startDay <= day + days,
    )
    .sort((left, right) => left.startDay - right.startDay);
}

// Each port is quoted once per good, not once per pair of ports: a quote reads
// the port's events, wars, crises, and laws, and harbor screens ask often.
export function bestTradeOpportunity(goodKeys, ports, buyPrice, sellPrice) {
  let best = null;
  for (const key of goodKeys) {
    const buyQuotes = ports.map((port) => buyPrice(port, key));
    const sellQuotes = ports.map((port) => sellPrice(port, key));
    for (const [from, buy] of ports.entries()) {
      for (const [to, sell] of ports.entries()) {
        if (buy === sell) continue;
        const margin = sellQuotes[to] - buyQuotes[from];
        if (!best || margin > best.margin) {
          best = { key, buy: buy.name, sell: sell.name, margin };
        }
      }
    }
  }
  return best;
}

export function intelEffectText(report) {
  if (report.type === "forecast") {
    return `${report.affectedPort} has been marked on your chart, and the confidential forecast now appears in that town’s political record.`;
  }
  if (report.type === "market") {
    return `The recommended ${report.buyPort} → ${report.sellPort} trade is saved in your ledger. Both ports have been marked on your chart. Prices remain dynamic and can change as stock moves.`;
  }
  if (report.type === "shipping") {
    return `The named merchant vessel is now visible on your chart through Day ${report.expiresDay}, even when it is beyond normal sight range.`;
  }
  return "The report has been saved in your captain’s ledger.";
}

export function intelActionLabel(report) {
  if (report.type === "forecast") return `Inspect ${report.affectedPort}`;
  if (report.type === "market") return `Inspect ${report.sellPort}`;
  if (report.type === "shipping") return "Inspect tracked vessel";
  return "Open ledger";
}
