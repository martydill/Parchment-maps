import { buyPrice, sellPrice } from "./economy.js";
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
      ? ` Wages of ${amount} crowns fall due on Day ${day}${coinsAfter < amount ? " and it would not cover them" : ""}.`
      : "";
  return `Leaves only ${coinsAfter} crowns for stores, repairs and wages.${due}`;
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

// Quote every unit against the stock left by the previous unit. Previewing an
// order never changes the economy, legal state, or cargo lots.
export function planMarketOrder({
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
  if (!["buy", "sell"].includes(direction))
    return { ok: false, reason: "Choose buy or sell." };
  const buying = direction === "buy";
  const cargo = lots.filter((lot) => lot.key === pricing.good.key);
  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > MAX_ORDER_UNITS
  ) {
    // Name the largest order that could actually go through, purse and law
    // included; when none can, fall through to the check below that explains
    // why.
    const ceiling = Math.min(
      MAX_ORDER_UNITS,
      buying
        ? Math.min(holdMax - holdUsed, Math.floor(pricing.state.stock))
        : cargo.length,
    );
    const order = {
      direction,
      pricing,
      legal,
      status,
      lots,
      coins,
      holdUsed,
      holdMax,
    };
    let limit = 0;
    for (let count = 1; count <= ceiling; count++) {
      if (!planMarketOrder({ ...order, quantity: count }).ok) break;
      limit = count;
    }
    if (limit >= 1)
      return { ok: false, reason: `Choose a quantity from 1 to ${limit}.` };
    // Explain why not even one unit can be traded.
    quantity = 1;
  }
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
