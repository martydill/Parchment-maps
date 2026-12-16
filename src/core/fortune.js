import { FACTION_WARS, warsAtPort } from "./faction-wars.js";
import { clamp, hashString } from "./math.js";
import { dailyAmount } from "./voyage-time.js";
import { TRADING_POST_COST, portProjectsAt } from "./port-projects.js";

// A large fortune draws trouble. The captain's fortune (crowns in hand plus
// what their fleet would fetch) sets a pressure from 0 to 1 that makes rival
// houses scheme more often and sends stronger pirates after fleet routes.
// Harbor works cost upkeep, and trading posts in war ports can be sacked
// unless a garrison is paid to hold them. These give late-game crowns work
// to do besides counting toward a reserve.

// Below this fortune nobody much notices the captain; at the ceiling the
// whole archipelago does.
export const FORTUNE_FLOOR = 2500;
export const FORTUNE_CEILING = 20000;
// Fleet vessels count at the share of their hull price a sale would return.
export const FLEET_FORTUNE_SHARE = 0.4;

export const FORTUNE_TIERS = Object.freeze([
  Object.freeze({
    id: "modest",
    name: "Modest",
    minimum: 0,
    effect: "Few beyond your own crew take much notice of your purse.",
  }),
  Object.freeze({
    id: "noted",
    name: "Noted",
    minimum: 0.15,
    effect:
      "Rival houses have begun to watch your trade, and raiders ask after your fleet.",
  }),
  Object.freeze({
    id: "prosperous",
    name: "Prosperous",
    minimum: 0.4,
    effect:
      "Rival houses scheme against you more often, and pirates hunt your fleet routes.",
  }),
  Object.freeze({
    id: "envied",
    name: "Envied",
    minimum: 0.7,
    effect:
      "Even friendly houses resent you. Stronger raiders shadow your fleet, and war bands look hungrily at your trading posts.",
  }),
  Object.freeze({
    id: "legendary",
    name: "Legendary",
    minimum: 1,
    effect:
      "Every rival, raider, and war band in the archipelago knows the weight of your purse.",
  }),
]);

// Daily upkeep for each captain-funded work: keepers and oil for a light,
// maintenance dredging, quay repairs per raised level, a factor's household,
// and the shipwrights who keep the slipways ready. The rates were set for
// two-watch days and scale to today's longer day.
export const HARBOR_WORK_UPKEEP = Object.freeze({
  lighthouse: dailyAmount(8),
  dredged: dailyAmount(6),
  raised: dailyAmount(5),
  tradingPost: dailyAmount(4),
  shipyard: dailyAmount(14),
});

// Hiring soldiers to hold a trading post costs this much a day while a war
// is being fought over its harbor.
export const GARRISON_DAILY_COST = dailyAmount(18);
// Rebuilding a sacked post costs this share of founding a new one.
const TRADING_POST_RESTORE_SHARE = 0.4;
export const TRADING_POST_RESTORE_COST = Math.round(
  TRADING_POST_COST * TRADING_POST_RESTORE_SHARE,
);
// Daily chance that an active war sacks an ungarrisoned post: a base risk,
// more where the front is pushing toward its harbor, more again for a
// famously rich owner.
export const WAR_SACK_BASE_CHANCE = 0.04;
export const WAR_SACK_FRONT_CHANCE = 0.12;
const WAR_SACK_FORTUNE_SCALE = 1;
// The share of stored cargo a sack carries off from the post's warehouse.
const WAR_SACK_CARGO_SHARE = 0.5;

// Rival schemes: the roll threshold and the relationship a house must reach
// before it stops scheming both rise with pressure.
const RIVAL_SCHEME_PRESSURE = 30;
const RIVAL_TOLERANCE_PRESSURE = 25;
// Fleet pirates: exposure grows with pressure, and past the threshold the
// raiders who come are one rank stronger.
const FLEET_PIRATE_PRESSURE = 1.5;
const FLEET_PIRATE_STRONG_PRESSURE = 0.5;

export function createFortuneState() {
  return { arrears: 0, tier: "modest" };
}

export function normalizeFortuneState(value) {
  const fresh = createFortuneState();
  if (!value || typeof value !== "object") return fresh;
  const arrears = Math.floor(Number(value.arrears));
  fresh.arrears = Number.isFinite(arrears) ? Math.max(0, arrears) : 0;
  if (FORTUNE_TIERS.some((tier) => tier.id === value.tier))
    fresh.tier = value.tier;
  return fresh;
}

function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

// Crowns in hand plus the resale value of the fleet.
export function fortuneValue({ coins = 0, fleetShips = [] } = {}) {
  const fleet = (Array.isArray(fleetShips) ? fleetShips : []).reduce(
    (sum, ship) => sum + money(ship?.hullCost) * FLEET_FORTUNE_SHARE,
    0,
  );
  return Math.floor(money(coins) + fleet);
}

export function fortunePressure(value) {
  return clamp(
    (money(value) - FORTUNE_FLOOR) / (FORTUNE_CEILING - FORTUNE_FLOOR),
    0,
    1,
  );
}

export function fortuneTier(pressure) {
  const value = clamp(Number(pressure) || 0, 0, 1);
  let chosen = FORTUNE_TIERS[0];
  for (const tier of FORTUNE_TIERS) if (value >= tier.minimum) chosen = tier;
  return chosen;
}

// The captain's fortune, its pressure and tier, for a game state.
export function fortuneStanding(game = {}) {
  const value = fortuneValue({
    coins: game.coins,
    fleetShips: game.fleet?.ships,
  });
  const pressure = fortunePressure(value);
  return { value, pressure, tier: fortuneTier(pressure) };
}

// Notes a tier change so the game can announce it. Returns the new tier
// when the fortune has climbed into a higher tier than last recorded.
export function recordFortuneTier(state, tier) {
  const order = (id) => FORTUNE_TIERS.findIndex((entry) => entry.id === id);
  const previous = order(state.tier);
  state.tier = tier.id;
  return order(tier.id) > previous ? tier : null;
}

export function rivalSchemeModifiers(pressure = 0) {
  const value = clamp(Number(pressure) || 0, 0, 1);
  return {
    thresholdBonus: Math.round(value * RIVAL_SCHEME_PRESSURE),
    toleranceBonus: Math.round(value * RIVAL_TOLERANCE_PRESSURE),
  };
}

export function fleetPirateModifiers(pressure = 0) {
  const value = clamp(Number(pressure) || 0, 0, 1);
  return {
    riskMultiplier: 1 + value * FLEET_PIRATE_PRESSURE,
    attackBonus: value >= FLEET_PIRATE_STRONG_PRESSURE ? 1 : 0,
  };
}

// Whether a war is being fought over this harbor today.
export function portAtWar(warState, portName) {
  return warsAtPort(warState, portName).some((arc) => arc.phase === "active");
}

// The daily upkeep each port's works cost, with any garrison fees.
export function harborUpkeep(projectState, warState = null) {
  const items = [];
  for (const [portName, projects] of Object.entries(projectState || {})) {
    if (!projects || typeof projects !== "object") continue;
    let works =
      (projects.lighthouse ? HARBOR_WORK_UPKEEP.lighthouse : 0) +
      (projects.dredged ? HARBOR_WORK_UPKEEP.dredged : 0) +
      Math.max(0, Math.floor(Number(projects.raised) || 0)) *
        HARBOR_WORK_UPKEEP.raised +
      (projects.tradingPost ? HARBOR_WORK_UPKEEP.tradingPost : 0) +
      (projects.shipyard ? HARBOR_WORK_UPKEEP.shipyard : 0);
    const garrison =
      projects.tradingPost?.garrison &&
      !projects.tradingPost.sackedDay &&
      portAtWar(warState, portName)
        ? GARRISON_DAILY_COST
        : 0;
    if (works + garrison > 0)
      items.push({ portName, works, garrison, amount: works + garrison });
  }
  return {
    total: items.reduce((sum, item) => sum + item.amount, 0),
    items,
  };
}

function setLapsed(projectState, lapsed) {
  for (const projects of Object.values(projectState || {}))
    if (projects && typeof projects === "object") projects.lapsed = lapsed;
}

// Charges one day's upkeep together with any arrears. What the purse cannot
// cover is carried as arrears, and funded lighthouses and shipyards stand
// idle until they are cleared (trading posts keep paying, and dredged
// channels stay deep). Returns the new purse and what changed.
export function settleHarborUpkeep(state, projectState, coins, warState) {
  const upkeep = harborUpkeep(projectState, warState);
  const before = state.arrears;
  const due = upkeep.total + before;
  const purse = money(coins);
  const paid = Math.min(purse, due);
  state.arrears = Math.ceil(due - paid);
  const lapsed = state.arrears > 0;
  setLapsed(projectState, lapsed);
  return {
    coins: purse - paid,
    paid,
    upkeep: upkeep.total,
    arrears: state.arrears,
    lapsedNow: lapsed && before === 0,
    restoredNow: !lapsed && before > 0,
  };
}

function sackRoll(seed, portName, day) {
  return hashString(`${seed}:${portName}:${day}:sack`) / 4294967296;
}

// How hard the war presses toward this harbor, from 0 to 1: a front pushed
// against the port's own side makes raiding parties likelier.
export function warThreat(warState, portName) {
  let threat = 0;
  for (const arc of warsAtPort(warState, portName)) {
    if (arc.phase !== "active") continue;
    const side = FACTION_WARS[arc.id].ports.indexOf(portName) === 0 ? -1 : 1;
    threat = Math.max(threat, clamp(arc.front * side, 0, 1));
  }
  return threat;
}

export function warSackChance(warState, portName, pressure = 0) {
  if (!portAtWar(warState, portName)) return 0;
  const base =
    WAR_SACK_BASE_CHANCE +
    warThreat(warState, portName) * WAR_SACK_FRONT_CHANCE;
  return clamp(
    base * (1 + clamp(Number(pressure) || 0, 0, 1) * WAR_SACK_FORTUNE_SCALE),
    0,
    1,
  );
}

// One day of war around the captain's trading posts. An ungarrisoned post in
// a harbor under attack may be sacked: it stops paying and loses part of the
// cargo stored in its warehouse until the captain rebuilds it.
export function resolveWarRaids({
  projectState,
  warState,
  warehouses = null,
  day = 0,
  seed = "",
  pressure = 0,
}) {
  const events = [];
  for (const [portName, projects] of Object.entries(projectState || {})) {
    const post = projects?.tradingPost;
    if (!post || post.sackedDay) continue;
    const chance = warSackChance(warState, portName, pressure);
    if (chance <= 0) continue;
    if (post.garrison) {
      events.push({ type: "held", portName });
      continue;
    }
    if (sackRoll(seed, portName, day) >= chance) continue;
    post.sackedDay = Math.max(1, Math.floor(Number(day) || 0));
    const warehouse = warehouses?.[portName];
    let cargoLost = 0;
    if (warehouse && Array.isArray(warehouse.lots) && warehouse.lots.length) {
      cargoLost = Math.ceil(warehouse.lots.length * WAR_SACK_CARGO_SHARE);
      warehouse.lots = warehouse.lots.slice(cargoLost);
    }
    events.push({ type: "sacked", portName, cargoLost });
  }
  return events;
}

export function setTradingPostGarrison(projectState, portName, garrison) {
  const post = projectState?.[portName]?.tradingPost;
  if (!post) return { ok: false, reason: "You have no trading post here." };
  if (post.sackedDay)
    return { ok: false, reason: "Rebuild the sacked post first." };
  post.garrison = Boolean(garrison);
  return { ok: true, garrison: post.garrison };
}

export function restoreTradingPost(projectState, portName, coins) {
  const post = portProjectsAt(projectState, portName).tradingPost;
  if (!post)
    return { ok: false, reason: "You have no trading post here.", coins };
  if (!post.sackedDay)
    return { ok: false, reason: "This trading post is standing.", coins };
  if (money(coins) < TRADING_POST_RESTORE_COST)
    return {
      ok: false,
      reason: "Not enough crowns.",
      coins,
      cost: TRADING_POST_RESTORE_COST,
    };
  post.sackedDay = 0;
  return {
    ok: true,
    cost: TRADING_POST_RESTORE_COST,
    coins: coins - TRADING_POST_RESTORE_COST,
  };
}
