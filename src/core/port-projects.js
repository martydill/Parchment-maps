import { clamp, wrappedDelta } from "./math.js";
import { infrastructureCapacity } from "./regional.js";
import { dailyAmount } from "./voyage-time.js";

// Port-scale works a wealthy captain can fund. Each one changes the chart or
// a harbor's economy rather than a ship statistic: a relit or newly raised
// beacon burns on the night map and guides ships past nearby shoals, dredging
// deepens a market, raised infrastructure grows a port's workshops, a trading
// post pays a factor's share and sends its prices home, and a shipyard is the
// only place a merchant galleon can be laid down.

export const PORT_PROJECTS = Object.freeze({
  lighthouse: Object.freeze({
    id: "lighthouse",
    name: "Harbor lighthouse",
  }),
  dredge: Object.freeze({
    id: "dredge",
    name: "Dredge the harbor",
  }),
  infrastructure: Object.freeze({
    id: "infrastructure",
    name: "Raise the port",
  }),
  tradingPost: Object.freeze({
    id: "tradingPost",
    name: "Found a trading post",
  }),
  shipyard: Object.freeze({
    id: "shipyard",
    name: "Build a shipyard",
  }),
});

export const LIGHTHOUSE_RELIGHT_COST = 1400;
export const LIGHTHOUSE_RAISE_COST = 2600;
export const DREDGE_COST = 2200;
export const TRADING_POST_COST = 2400;
export const SHIPYARD_COST = 3600;
const SHIPYARD_MIN_INFRASTRUCTURE = 2;
const INFRASTRUCTURE_STEP_COST = 1500;
const MAX_INFRASTRUCTURE = 3;

// Dredging multiplies a harbor's market stock, target, and flows by this.
export const DREDGE_MARKET_DEPTH = 1.35;
// Shoal danger within this distance of a captain-funded beacon is reduced.
export const LIGHTHOUSE_GUARD_RADIUS = 420;
export const LIGHTHOUSE_SHOAL_EXPOSURE = 0.35;
// Lighters carry a deep-draft hull's cargo ashore at a shallow harbor.
export const LIGHTERAGE_FEE = 24;
export const TRADING_POST_WAREHOUSE_CAPACITY = 36;
export const SHIPYARD_REPAIR_SCALE = 0.5;
// Daily market demand a working shipyard adds for its materials.
export const SHIPYARD_DEMAND = Object.freeze({
  timber: 0.7,
  iron: 0.4,
  fittings: 0.3,
});

const DARK_BEACONS = new Set(["guttering", "dark"]);

function emptyProjects() {
  return {
    lighthouse: false,
    dredged: false,
    tradingPost: null,
    shipyard: false,
    raised: 0,
    lapsed: false,
  };
}

export function createPortProjectState() {
  return {};
}

function wholeNumber(value, minimum = 0) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) ? Math.max(minimum, number) : minimum;
}

export function normalizePortProjectState(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const state = {};
  for (const [portName, saved] of Object.entries(value)) {
    if (!saved || typeof saved !== "object") continue;
    const entry = emptyProjects();
    entry.lighthouse = saved.lighthouse === true;
    entry.dredged = saved.dredged === true;
    entry.shipyard = saved.shipyard === true;
    entry.raised = wholeNumber(saved.raised);
    entry.lapsed = saved.lapsed === true;
    if (saved.tradingPost && typeof saved.tradingPost === "object")
      entry.tradingPost = {
        foundedDay: wholeNumber(saved.tradingPost.foundedDay, 1),
        earned: wholeNumber(saved.tradingPost.earned),
        sackedDay: wholeNumber(saved.tradingPost.sackedDay),
        garrison: saved.tradingPost.garrison === true,
      };
    state[portName] = entry;
  }
  return state;
}

export function portProjectsAt(state, portName) {
  return state?.[portName] ?? emptyProjects();
}

function projectRecord(state, portName) {
  state[portName] ??= emptyProjects();
  return state[portName];
}

export function infrastructureStepCost(level) {
  return INFRASTRUCTURE_STEP_COST * (clamp(Math.floor(level), 0, 2) + 1);
}

// What the lighthouse project would be here, if anything: relighting a dark
// or guttering beacon, or raising a light where a harbor has none.
function lighthouseOption(projects, hasBeacon, beaconCondition) {
  if (projects.lighthouse)
    return { done: true, action: hasBeacon ? "relit" : "raised" };
  if (!hasBeacon)
    return {
      action: "raise",
      title: "Raise a lighthouse",
      cost: LIGHTHOUSE_RAISE_COST,
    };
  if (DARK_BEACONS.has(beaconCondition))
    return {
      action: "relight",
      title: "Relight the lighthouse",
      cost: LIGHTHOUSE_RELIGHT_COST,
    };
  return {
    action: "relight",
    title: "Relight the lighthouse",
    cost: LIGHTHOUSE_RELIGHT_COST,
    blocked: "The harbor's beacon is already burning.",
  };
}

// What a work does here, in plain numbers.
export function projectEffect(projectId, regional) {
  if (projectId === "lighthouse")
    return `Ships near this harbor are ${Math.round((1 - LIGHTHOUSE_SHOAL_EXPOSURE) * 100)}% less likely to strike a shoal, and the light burns on your night chart.`;
  if (projectId === "dredge")
    return `Every market here holds ${Math.round((DREDGE_MARKET_DEPTH - 1) * 100)}% more stock, so large trades move prices less. Deep-draft hulls no longer pay the ${LIGHTERAGE_FEE}-crown lighterage fee.`;
  if (projectId === "infrastructure") {
    const level = clamp(Math.floor(regional?.infrastructure ?? 1), 0, 3);
    if (level >= MAX_INFRASTRUCTURE)
      return "Workshops here already run at full capacity.";
    const gain = Math.round(
      (infrastructureCapacity(level + 1) / infrastructureCapacity(level) - 1) *
        100,
    );
    return `Workshops here produce ${gain}% more goods. Harbor dues rise by 3 crowns.`;
  }
  if (projectId === "tradingPost")
    return `Pays you ${tradingPostIncome(regional)} crowns a day, gives you a free ${TRADING_POST_WAREHOUSE_CAPACITY}-unit warehouse here, and sends this market's prices to your ledger daily.`;
  return `Repairs your ships here at ${Math.round(SHIPYARD_REPAIR_SCALE * 100)}% of the usual cost, and lets you buy merchant galleons here.`;
}

// Lists every project at a port with its cost and whether it can be funded
// now. `blocked` explains a project that cannot be started yet.
export function portProjectOptions({
  state,
  portName,
  regional,
  hasBeacon = false,
  beaconCondition = "lit",
  coins = 0,
}) {
  const projects = portProjectsAt(state, portName);
  const level = clamp(Math.floor(regional?.infrastructure ?? 1), 0, 3);
  const light = lighthouseOption(projects, hasBeacon, beaconCondition);
  const options = [
    {
      ...PORT_PROJECTS.lighthouse,
      title: light.title ?? "Harbor lighthouse",
      cost: light.cost ?? 0,
      done: Boolean(light.done),
      blocked: light.blocked ?? null,
      status: light.done
        ? light.action === "relit"
          ? "Relit at your expense"
          : "Raised at your expense"
        : null,
    },
    {
      ...PORT_PROJECTS.dredge,
      title: PORT_PROJECTS.dredge.name,
      cost: DREDGE_COST,
      done: projects.dredged,
      blocked: null,
      status: projects.dredged ? "Dredged channel" : null,
    },
    {
      ...PORT_PROJECTS.infrastructure,
      title:
        level >= MAX_INFRASTRUCTURE
          ? PORT_PROJECTS.infrastructure.name
          : `${PORT_PROJECTS.infrastructure.name} to level ${level + 1}`,
      cost: level >= MAX_INFRASTRUCTURE ? 0 : infrastructureStepCost(level),
      done: level >= MAX_INFRASTRUCTURE,
      blocked: null,
      status:
        level >= MAX_INFRASTRUCTURE
          ? "Fully developed"
          : projects.raised
            ? `Raised ${projects.raised} level${projects.raised === 1 ? "" : "s"} at your expense`
            : null,
    },
    {
      ...PORT_PROJECTS.tradingPost,
      title: PORT_PROJECTS.tradingPost.name,
      cost: TRADING_POST_COST,
      done: Boolean(projects.tradingPost),
      blocked: null,
      status: projects.tradingPost?.sackedDay
        ? `Sacked on day ${projects.tradingPost.sackedDay} · pays nothing until restored`
        : projects.tradingPost
          ? `Founded day ${projects.tradingPost.foundedDay} · ${projects.tradingPost.earned} crowns earned · ${tradingPostIncome(regional)} a day`
          : null,
    },
    {
      ...PORT_PROJECTS.shipyard,
      title: PORT_PROJECTS.shipyard.name,
      cost: SHIPYARD_COST,
      done: projects.shipyard,
      blocked:
        level < SHIPYARD_MIN_INFRASTRUCTURE
          ? "Needs Industrial infrastructure (level 2) first."
          : null,
      status: projects.shipyard ? "Your slipways are working" : null,
    },
  ];
  for (const option of options) {
    option.effect = projectEffect(option.id, regional);
    option.affordable = coins >= option.cost;
    option.available = !option.done && !option.blocked && option.affordable;
  }
  return options;
}

// Funds one project. Mutates the project state, the port's regional state,
// its market (dredging), and the warehouse ledger (trading post).
export function undertakePortProject({
  state,
  portName,
  projectId,
  coins,
  regional,
  hasBeacon = false,
  beaconCondition = "lit",
  market = null,
  warehouses = null,
  day = 1,
}) {
  const option = portProjectOptions({
    state,
    portName,
    regional,
    hasBeacon,
    beaconCondition,
    coins,
  }).find((entry) => entry.id === projectId);
  if (!option) return { ok: false, reason: "Unknown harbor project.", coins };
  if (option.done)
    return { ok: false, reason: "That work is already complete.", coins };
  if (option.blocked) return { ok: false, reason: option.blocked, coins };
  if (!option.affordable)
    return {
      ok: false,
      reason: "Not enough crowns.",
      coins,
      cost: option.cost,
    };
  const projects = projectRecord(state, portName);
  if (projectId === "lighthouse") projects.lighthouse = true;
  else if (projectId === "dredge") {
    projects.dredged = true;
    if (market) deepenMarket(market);
  } else if (projectId === "infrastructure") {
    regional.infrastructure = clamp(
      Math.floor(regional.infrastructure) + 1,
      0,
      MAX_INFRASTRUCTURE,
    );
    projects.raised += 1;
  } else if (projectId === "tradingPost") {
    projects.tradingPost = {
      foundedDay: wholeNumber(day, 1),
      earned: 0,
      sackedDay: 0,
      garrison: false,
    };
    if (warehouses) grantPostWarehouse(warehouses, portName);
  } else projects.shipyard = true;
  return {
    ok: true,
    cost: option.cost,
    coins: coins - option.cost,
    project: option,
    projects,
  };
}

export function deepenMarket(market, depth = DREDGE_MARKET_DEPTH) {
  for (const state of Object.values(market)) {
    state.target = Math.round(state.target * depth);
    state.stock = clamp(state.stock * depth, 0, 70);
    state.production *= depth;
    state.consumption *= depth;
  }
  return market;
}

function grantPostWarehouse(warehouses, portName) {
  const existing = warehouses[portName];
  warehouses[portName] = {
    leased: true,
    capacity: Math.max(
      TRADING_POST_WAREHOUSE_CAPACITY,
      existing?.capacity ?? 0,
    ),
    lots: Array.isArray(existing?.lots) ? existing.lots : [],
  };
  return warehouses[portName];
}

// A factor's daily share grows with the port's development and population,
// and halves while the streets are in unrest.
export function tradingPostIncome(regional) {
  if (!regional) return 0;
  const base =
    6 +
    clamp(Math.floor(regional.infrastructure), 0, 3) * 4 +
    Math.floor((regional.population || 0) / 20000);
  // The base was set for two-watch days; pay one of today's longer days.
  return dailyAmount(regional.unrest >= 45 ? Math.floor(base / 2) : base);
}

// Pays every standing trading post one day's share; a sacked post pays
// nothing. Returns the total and each post.
export function collectTradingPostIncome(state, regionalEconomy) {
  const payouts = [];
  for (const [portName, projects] of Object.entries(state || {})) {
    if (!projects?.tradingPost || projects.tradingPost.sackedDay) continue;
    const amount = tradingPostIncome(regionalEconomy?.[portName]);
    projects.tradingPost.earned += amount;
    payouts.push({ portName, amount });
  }
  return {
    total: payouts.reduce((sum, payout) => sum + payout.amount, 0),
    payouts,
  };
}

export function tradingPostPorts(state) {
  return Object.entries(state || {})
    .filter(([, projects]) => projects?.tradingPost)
    .map(([portName]) => portName);
}

// Works whose upkeep is in arrears stand idle: the slipways stop and the
// funded beacon is left to whatever state the harbor's own keepers manage.
export function shipyardAt(state, portName) {
  const projects = portProjectsAt(state, portName);
  return projects.shipyard && !projects.lapsed;
}

export function shipyardDemand(state, portName) {
  return shipyardAt(state, portName) ? SHIPYARD_DEMAND : null;
}

export function repairCostScale(state, portName) {
  return shipyardAt(state, portName) ? SHIPYARD_REPAIR_SCALE : 1;
}

// A captain-funded light always burns renewed, whatever a crisis left behind.
export function projectBeacon(state, portName, hasBeacon, aftermath) {
  const projects = portProjectsAt(state, portName);
  if (projects.lighthouse && !projects.lapsed)
    return { lit: true, lighthouse: "renewed" };
  return {
    lit: hasBeacon,
    lighthouse: aftermath?.lighthouse ?? "lit",
  };
}

// Shoal exposure near a captain-funded beacon, scaled down by its pilots.
export function guardedShoalExposure(
  position,
  exposure,
  litPositions,
  worldWidth,
  radius = LIGHTHOUSE_GUARD_RADIUS,
) {
  const guarded = (litPositions || []).some(
    (light) =>
      Math.hypot(
        wrappedDelta(light.x, position.x, worldWidth),
        light.y - position.y,
      ) <= radius,
  );
  return guarded ? exposure * LIGHTHOUSE_SHOAL_EXPOSURE : exposure;
}

export function lighterageFee(shipClass, projects, regional) {
  if (!shipClass?.deepDraft) return 0;
  if (projects?.dredged) return 0;
  if ((regional?.infrastructure ?? 0) >= MAX_INFRASTRUCTURE) return 0;
  return LIGHTERAGE_FEE;
}

export function harborWorks(state, portName) {
  const projects = portProjectsAt(state, portName);
  return {
    lighthouse: projects.lighthouse,
    dredged: projects.dredged,
    tradingPost: Boolean(projects.tradingPost),
    shipyard: projects.shipyard,
  };
}
