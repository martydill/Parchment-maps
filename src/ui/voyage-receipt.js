import { dayCount } from "../core/voyage-time.js";
import { formatCrowns } from "../core/economy.js";
import {
  INCOME_ENTRIES,
  VOYAGE_ENTRIES,
  voyageProfit,
} from "../core/voyage-ledger.js";

// A signed total, with a true minus sign to match the line items.
function signedCrowns(value) {
  return `${value >= 0 ? "+" : "−"}${formatCrowns(Math.abs(value))}`;
}

const node = (tag, text, className) => {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
};
export function renderVoyageLedger(root, ledger) {
  root.replaceChildren();
  if (!ledger.history.length) {
    root.append(
      node("p", "Complete a passage to see its receipt here.", "empty-note"),
    );
    return;
  }
  for (const [index, receipt] of ledger.history.entries()) {
    const details = document.createElement("details");
    details.className = "voyage-receipt";
    details.open = index === 0;
    const profit = Math.round(voyageProfit(receipt));
    details.append(
      node(
        "summary",
        `${receipt.origin} → ${receipt.destination} · ${signedCrowns(profit)}`,
      ),
    );
    details.append(
      node(
        "p",
        `Departed Day ${receipt.departedDay} · Arrived Day ${receipt.arrivedDay}`,
      ),
    );
    const table = document.createElement("dl");
    for (const [key, label] of Object.entries(VOYAGE_ENTRIES)) {
      if (!receipt.entries[key]) continue;
      const income = INCOME_ENTRIES.includes(key);
      table.append(
        node("dt", label),
        node(
          "dd",
          `${income ? "+" : "−"}${Math.round(receipt.entries[key]).toLocaleString("en-US")}`,
        ),
      );
    }
    table.append(
      node("dt", "Realized profit"),
      node("dd", `${signedCrowns(profit)}`),
    );
    details.append(table);
    root.append(details);
  }
}

export function renderMarketNotes(root, notes, goods, day) {
  root.replaceChildren();
  // Freshest quotes first: those are the ones worth sailing on.
  const recent = Object.entries(notes).sort((a, b) => b[1].day - a[1].day);
  for (const [port, entry] of recent) {
    const details = document.createElement("details");
    details.className = "voyage-receipt";
    const age = Math.max(0, day - entry.day);
    details.append(
      node(
        "summary",
        `${port} · Day ${entry.day}${age > 7 ? " · Stale" : age ? ` · ${dayCount(age)} old` : " · Today"}`,
      ),
    );
    const table = document.createElement("dl");
    for (const [key, price] of Object.entries(entry.prices))
      table.append(
        node("dt", goods[key].name),
        node("dd", formatCrowns(price)),
      );
    details.append(table);
    root.append(details);
  }
  if (!root.children.length)
    root.append(
      node("p", "Dock at a harbor to record its sell prices.", "empty-note"),
    );
}
