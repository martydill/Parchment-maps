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
const DEFAULT_MARKET_TARGET = 26;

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

// How far a market answers its own prices: supply and demand move with the
// ratio of stock to target raised to this power. Scarce goods draw growers,
// makers and traders while households make do with less; a glut does the
// reverse. Stock settles where the two meet, so importing ports stay short and
// exporting ones full, which is what trade lives on, but neither runs out.
// A higher power evens out prices between ports and thins the trader's margin.
const PRICE_RESPONSE = 0.35;
// Supply answers no harder than it does at this share of the target.
const SCARCEST_RATIO = 0.05;
// Small coasting craft bring in whatever a port is running out of, made goods
// it cannot make for itself included: up to this many units a watch to empty
// shelves, tapering to none at this share of the good's target.
const COASTING_UNITS = 1;
const COASTING_FLOOR = 0.45;
// A harbor its usual suppliers cannot reach makes this share of its normal
// supply, however high the price.
const CUT_OFF_SUPPLY = 0.5;

function stockRatio(state) {
  return state.target ? Math.max(0, state.stock) / state.target : 1;
}

export function supplyResponse(state) {
  return Math.max(SCARCEST_RATIO, stockRatio(state)) ** -PRICE_RESPONSE;
}

export function demandResponse(state) {
  return stockRatio(state) ** PRICE_RESPONSE;
}

function coastingTrade(state) {
  return COASTING_UNITS * Math.max(0, 1 - stockRatio(state) / COASTING_FLOOR);
}

// Moves a market on by one watch. `yield` scales what the port itself grows
// or digs (its resource health). Event and crisis modifiers are flat amounts
// that prices do not soften, so a shock still empties shelves while it lasts.
// `cutOff` marks a harbor its usual suppliers cannot reach.
export function advanceEconomyState(state, modifiers = {}) {
  const supply = modifiers.cutOff ? CUT_OFF_SUPPLY : supplyResponse(state);
  state.stock = clamp(
    state.stock +
      state.production * (modifiers.yield ?? 1) * supply +
      (modifiers.cutOff ? 0 : coastingTrade(state)) +
      (modifiers.production || 0) -
      state.consumption * demandResponse(state) -
      (modifiers.consumption || 0),
    0,
    70,
  );
  return state;
}
