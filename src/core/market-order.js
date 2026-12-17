import { buyPrice, formatCrowns, sellPrice } from "./economy.js";
import { canTrade, tradeQuote } from "./jurisdictions.js";
import { cargoValueMultiplier } from "./cargo.js";

// The most units a single order may move, whatever the hold or market allows.
export const MAX_ORDER_UNITS = 70;

// Crowns a captain should keep back from a purchase for stores, repairs and
// wages before the next passage.
export const PURSE_RESERVE = 40;

// A caution for purchases (and repairs) that spend the operating reserve;
// null otherwise. With the crew's next wages it names the day they fall due
// and whether the purse left would cover them.
export function purseReserveWarning(
  direction,
  coinsBefore,
  coinsAfter,
  reserve = PURSE_RESERVE,
  wages = null,
) {
  if (direction !== "buy" || !Number.isFinite(coinsAfter)) return null;
  if (coinsAfter >= reserve || coinsAfter >= coinsBefore) return null;
  const amount = Number(wages?.amount);
  const day = Number(wages?.day);
  const due =
    amount > 0 && Number.isFinite(day)
      ? ` Wages of ${formatCrowns(amount)} fall due on Day ${day}${coinsAfter < amount ? " and it would not cover them" : ""}.`
      : "";
  return `Leaves only ${formatCrowns(coinsAfter)} for stores, repairs and wages.${due}`;
}

// How the market board heads its sell column. With cargo aboard it quotes
// that cargo, whose lots carry their own quality, provenance and port
// premiums, so it can stand above today's buying price without fresh stock
// being worth more than it costs.
export function sellQuoteLabel({ aboard = 0, sellPrice, buyPrice, premium }) {
  if (!(aboard > 0))
    return {
      label: "Sell",
      title: "What a standard unit would fetch here.",
    };
  const above = Number.isFinite(sellPrice) && sellPrice > buyPrice;
  const reasons = premium
    ? "its quality, provenance and this port's premium for it"
    : "its quality and provenance";
  return {
    label: "Sell yours",
    title: above
      ? `Average price your cargo aboard would fetch, raised above today's buying price by ${reasons}. Stock bought here today sells for less.`
      : `Average price your cargo aboard would fetch, by ${reasons}.`,
  };
}

// The largest quantity an order could move right now, purse, hold, stock,
// cargo aboard and law included; 0 when not even one unit can be traded.
export function marketOrderLimit(order) {
  if (!["buy", "sell"].includes(order.direction)) return 0;
  const cargo = order.lots.filter((lot) => lot.key === order.pricing.good.key);
  const ceiling = Math.min(
    MAX_ORDER_UNITS,
    order.direction === "buy"
      ? Math.min(
          order.holdMax - order.holdUsed,
          Math.floor(order.pricing.state.stock),
        )
      : cargo.length,
  );
  let limit = 0;
  for (let count = 1; count <= ceiling; count++) {
    if (!quoteMarketOrder({ ...order, quantity: count }).ok) break;
    limit = count;
  }
  return limit;
}

// Quote every unit against the stock left by the previous unit. Previewing an
// order never changes the economy, legal state, or cargo lots. An order that
// cannot go through as asked says why and names the range that can, so every
// quantity too large for the hold, the stock or the purse reads alike.
export function planMarketOrder(order) {
  if (!["buy", "sell"].includes(order.direction))
    return { ok: false, reason: "Choose buy or sell." };
  const { quantity } = order;
  const valid =
    Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_ORDER_UNITS;
  const asked = valid ? quoteMarketOrder(order) : null;
  if (asked && (asked.ok || quantity === 1)) return asked;
  const limit = marketOrderLimit(order);
  // When not even one unit can be traded, explain why.
  if (limit < 1) return asked ?? quoteMarketOrder({ ...order, quantity: 1 });
  const range = `Choose a quantity from 1 to ${limit}.`;
  if (asked && quantity <= limit) return asked;
  if (!Number.isInteger(quantity) || quantity <= limit)
    return { ok: false, reason: range };
  const why =
    limit >= MAX_ORDER_UNITS
      ? `One order moves at most ${MAX_ORDER_UNITS} units.`
      : quoteMarketOrder({ ...order, quantity: limit + 1 }).reason;
  return {
    ok: false,
    reason: `${why} ${range}`,
    ...(Number.isFinite(asked?.total) ? { total: asked.total } : {}),
  };
}

function quoteMarketOrder({
  direction,
  quantity,
  pricing,
  legal,
  status,
  lots,
  coins,
  holdUsed,
  holdMax,
}) {
  const buying = direction === "buy";
  const cargo = lots.filter((lot) => lot.key === pricing.good.key);
  if (!buying && cargo.length < quantity)
    return { ok: false, reason: "Not enough of this good aboard." };
  if (buying && holdUsed + quantity > holdMax)
    return { ok: false, reason: "Not enough room in the hold." };
  if (buying && pricing.state.stock < quantity)
    return { ok: false, reason: "Not enough stock in this market." };
  const state = { ...pricing.state };
  const prices = [];
  for (let index = 0; index < quantity; index++) {
    const access = canTrade({
      state: legal,
      portName: pricing.portName,
      good: pricing.good.key,
      status,
      day: pricing.day,
      units: buying ? cargo.length + index : cargo.length - index,
      direction,
    });
    if (!access.ok) return access;
    const options = { ...pricing, state };
    const base = tradeQuote(
      buying ? buyPrice(options) : sellPrice(options),
      status,
      direction,
    );
    prices.push(
      buying
        ? base
        : Math.max(
            1,
            Math.round(
              base *
                cargoValueMultiplier(
                  cargo[index],
                  pricing.portName,
                  pricing.good,
                ),
            ),
          ),
    );
    state.stock += buying ? -1 : 1;
  }
  const total = prices.reduce((sum, price) => sum + price, 0);
  if (buying && total > coins)
    return { ok: false, reason: `Need ${total - coins} more crowns.`, total };
  return {
    ok: true,
    total,
    prices,
    coinsAfter: coins + (buying ? -total : total),
    holdAfter: holdUsed + (buying ? quantity : -quantity),
    stockAfter: state.stock,
    soldLots: buying ? [] : cargo.slice(0, quantity),
  };
}
