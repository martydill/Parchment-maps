import { WATCHES_PER_DAY } from "./voyage-time.js";
import { clamp } from "./math.js";

// "1 crown", "12 crowns": an amount of money for display.
export function formatCrowns(amount) {
  const value = Number(amount) || 0;
  return `${value.toLocaleString("en-US")} ${Math.abs(value) === 1 ? "crown" : "crowns"}`;
}

// Each quote sits this share above (buy) or below (sell) the market's value,
// so an immediate round trip in one harbor loses about twice this share.
export const MARKET_HALF_SPREAD = 0.08;
// Trade profit is the gap between a sell quote in one market and a buy quote
// in another. Quotes are scaled about the good's base value by this factor,
// which scales every such gap — and the loss on an immediate round trip — by
// exactly the same factor. With the narrower spread above, buying where a
// good is plentiful and selling where it is scarce pays about three quarters
// more than it did with a 0.7 factor and 0.12 spread, while a round trip in
// one harbor still loses about the same.
export const TRADE_PROFIT_SCALE = 1;

function dampedQuote(value, base) {
  return base + (value - base) * TRADE_PROFIT_SCALE;
}
export const DEFAULT_MARKET_TARGET = 26;

export function economyCondition(state) {
  const ratio = state.stock / state.target;
  if (ratio < 0.38) return "Shortage";
  if (ratio < 0.72) return "Tight";
  if (ratio > 1.45) return "Glut";
  if (ratio > 1.16) return "Surplus";
  return "Stable";
}

export function createEconomyState(ports, goods) {
  const economy = {};
  for (const port of ports) {
    economy[port.name] = {};
    for (const key of Object.keys(goods)) {
      const bias = port.bias[key] || 1;
      const target = goods[key].target || DEFAULT_MARKET_TARGET;
      const processed = goods[key].processed === true;
      economy[port.name][key] = {
        stock: clamp(Math.round(target * (1.45 / bias)), 7, 52),
        target,
        production: processed ? 0 : clamp((1.18 - bias) * 2.2 + 0.55, 0.2, 2.7),
        consumption: clamp((bias - 0.72) * 1.6 + 0.45, 0.35, 2.5),
      };
    }
  }
  return economy;
}

export function marketReferenceValue({
  state,
  good,
  bias,
  day,
  portName,
  stock = state.stock,
  eventMultiplier = 1,
  lawMultiplier = 1,
}) {
  const scarcity = clamp(
    Math.pow(state.target / Math.max(2, stock), 0.52),
    0.62,
    2.05,
  );
  const dayWave =
    1 +
    Math.sin(
      day * 0.47 * WATCHES_PER_DAY + good.key.charCodeAt(0) + portName.length,
    ) *
      0.025;
  return (
    good.base * bias * scarcity * eventMultiplier * lawMultiplier * dayWave
  );
}

export function buyPrice(options) {
  const marginalStock = Math.max(0.5, options.state.stock - 0.5);
  return Math.max(
    4,
    Math.ceil(
      dampedQuote(
        marketReferenceValue({ ...options, stock: marginalStock }) *
          (1 + MARKET_HALF_SPREAD),
        options.good.base,
      ),
    ),
  );
}

export function sellPrice(options) {
  const marginalStock = options.state.stock + 0.5;
  return Math.max(
    1,
    Math.floor(
      dampedQuote(
        marketReferenceValue({ ...options, stock: marginalStock }) *
          (1 - MARKET_HALF_SPREAD),
        options.good.base,
      ),
    ),
  );
}

export function advanceEconomyState(state, modifiers = {}) {
  state.stock = clamp(
    state.stock +
      state.production +
      (modifiers.production || 0) -
      state.consumption -
      (modifiers.consumption || 0),
    0,
    70,
  );
  return state;
}
