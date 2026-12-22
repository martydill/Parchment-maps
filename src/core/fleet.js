import { clamp } from "./math.js";
import { shipDamageVisuals } from "./ship-damage.js";
import {
  PREVIOUS_SHIP_PRICE_MULTIPLIER,
  SHIP_CLASSES,
  SHIP_PRICE_MULTIPLIER,
  calculateShipStats,
  createShipUpgradeState,
  normalizeShipUpgradeState,
  shipClassBuildable,
} from "./upgrades.js";
import {
  applyComponentDamage,
  componentEfficiency,
  createOperationsState,
  normalizeOperationsState,
  processWages,
  repairOperations,
  resolveHostileEncounter,
} from "./operations.js";
import { crewWeeklyWage, WAGE_PERIOD_DAYS } from "./crew.js";
import { fleetPirateModifiers } from "./fortune.js";
import { SPECIALIST_ROSTER, specialistPower } from "./specialists.js";
import {
  orientRoute,
  pathLength,
  pointAlongPath,
  removePathLoops,
} from "./routes.js";
import { buyPrice, sellPrice, economyCondition } from "./economy.js";
import { createCargoLot } from "./cargo.js";
import { generateFleetShipName, RESERVED_SHIP_NAMES } from "../names.js";

// Tunables (deterministic; covered by tests). More are added in later phases.
export const FLEET_COMMISSION_FITTING_FEE = 50;
export const FLEET_DECOMMISSION_REFUND_FRACTION = 0.4;
const FLEET_CAPTAIN_SPEED_POWER = 0.12;
const FLEET_CAPTAIN_REWARD_POWER = 0.08;
export const FLEET_BASE_SPEED = 22;
const FLEET_REFERENCE_SPEED = 175;
const FLEET_MAX_BUY = 12;
const FLEET_BUY_RESERVE = 5;
export const FLEET_MIN_BUY = 2;
const FLEET_BIG_DELIVERY = 60;
const FLEET_ROUTE_SUGGEST_LIMIT = 6;
const FLEET_TRIANGLE_SUGGEST_LIMIT = 4;
const FLEET_STORM_CHANCE = 0.18;
const FLEET_PIRATE_RISK = 0.5;
const FLEET_REPAIR_CONDITION = 45;
// A day in the yard mends a fleet vessel.
const FLEET_REPAIR_DAYS = 1;
export const FLEET_REPAIR_COST_PER_POINT = 2;
const FLEET_LAYUP_WAGE_MULTIPLIER = 0.5;
export const FLEET_PROVISION_COST = 3;
const FLEET_PIRATE_CARGO_LOSS_FRACTION = 0.5;
const FLEET_SIGNIFICANT_DAMAGE = 4;
// The starting cutter is free to the captain, but a second hull of the class
// is not: the fleet pays this for one.
export const FLEET_STARTER_HULL_COST = 420;
// Fleet buying never takes the captain's purse below this, so automated trade
// cannot drain the crowns the captain is trading with.
export const FLEET_PURSE_RESERVE = 100;
// A lane this much longer than the charted passage between its ports is
// replaced by the passage.
const FLEET_LANE_DETOUR_LIMIT = 1.3;
export const FLEET_PALETTE = Object.freeze([
  "#7a9e7e",
  "#6f8aa6",
  "#b08968",
  "#9b6a7d",
  "#6a8c8a",
]);

// "awaitingStores": in harbor between legs, waiting for the purse to cover
// provisions before sailing on.
const FLEET_STATUSES = new Set([
  "sailing",
  "laidUp",
  "repairing",
  "awaitingStores",
]);

export function createFleetState() {
  return { ships: [], templates: [], captainAssignments: {}, nextId: 1 };
}

export function normalizeFleetState(value) {
  const fresh = createFleetState();
  if (!value || typeof value !== "object") return fresh;

  const ships = Array.isArray(value.ships) ? value.ships : [];
  fresh.ships = ships.map(normalizeFleetShip).filter(Boolean);

  const maxShipId = Math.max(
    0,
    ...fresh.ships.map((ship) => parseShipIdNumber(ship.id)),
  );
  fresh.nextId = Math.max(
    1,
    Math.floor(Number(value.nextId) || 0),
    maxShipId + 1,
  );

  fresh.captainAssignments = normalizeCaptainAssignments(
    value.captainAssignments,
    fresh.ships,
  );
  fresh.templates = Array.isArray(value.templates) ? value.templates : [];
  return fresh;
}

export function normalizeFleetShip(raw) {
  if (!raw || typeof raw !== "object") return null;
  const classId = SHIP_CLASSES[raw.classId] ? raw.classId : "cutter";
  const shipUpgrades = normalizeShipUpgradeState(raw.shipUpgrades);
  shipUpgrades.activeClass = classId;
  if (!shipUpgrades.ownedClasses.includes(classId))
    shipUpgrades.ownedClasses.push(classId);

  const operations = normalizeOperationsState(raw.operations);
  const stats = calculateShipStats(shipUpgrades);
  const route = normalizeFleetRoute(raw.route);

  return {
    id: normalizeShipId(raw.id),
    name: typeof raw.name === "string" && raw.name ? raw.name : "Fleet vessel",
    classId,
    shipUpgrades,
    operations,
    cargoLots: Array.isArray(raw.cargoLots) ? raw.cargoLots : [],
    holdMax: Math.max(1, Math.floor(stats.holdMax)),
    captain: typeof raw.captain === "string" ? raw.captain : null,
    route,
    distance: Math.max(0, Number(raw.distance) || 0),
    x: Number(raw.x) || 0,
    y: Number(raw.y) || 0,
    angle: Number(raw.angle) || 0,
    speed: Math.max(0, Number(raw.speed) || 0),
    origin: route
      ? route.legs[route.legIndex].a
      : typeof raw.origin === "string"
        ? raw.origin
        : null,
    destination: route
      ? route.legs[route.legIndex].b
      : typeof raw.destination === "string"
        ? raw.destination
        : null,
    cargoKey: typeof raw.cargoKey === "string" ? raw.cargoKey : null,
    cargoUnits: Math.max(0, Math.floor(Number(raw.cargoUnits) || 0)),
    legCount: Math.max(0, Math.floor(Number(raw.legCount) || 0)),
    color:
      typeof raw.color === "string" && raw.color ? raw.color : FLEET_PALETTE[0],
    totalRevenue: Math.max(0, Math.floor(Number(raw.totalRevenue) || 0)),
    totalCosts: Math.max(0, Math.floor(Number(raw.totalCosts) || 0)),
    deliveries: Math.max(0, Math.floor(Number(raw.deliveries) || 0)),
    lastEventDay: Math.max(0, Math.floor(Number(raw.lastEventDay) || 0)),
    homePort: typeof raw.homePort === "string" ? raw.homePort : null,
    // A vessel in the yard stays there until her repair is done, with or
    // without a route to return to.
    status:
      route || raw.status === "repairing"
        ? normalizeStatus(raw.status)
        : "laidUp",
    repairDaysLeft: Math.max(0, Math.floor(Number(raw.repairDaysLeft) || 0)),
    hullCost: normalizeHullCost(raw.hullCost, classId),
  };
}

// The hull price paid when a vessel was commissioned. Vessels from saves made
// before ship prices rose carry no record and were bought at the earlier scale,
// so they are valued at that price rather than refunded at today's.
export function previousHullCost(classId) {
  const shipClass = SHIP_CLASSES[classId] ?? SHIP_CLASSES.cutter;
  return Math.round(
    (shipClass.cost / SHIP_PRICE_MULTIPLIER) * PREVIOUS_SHIP_PRICE_MULTIPLIER,
  );
}

function normalizeHullCost(value, classId) {
  const cost = Number(value);
  return Number.isFinite(cost) && cost >= 0
    ? Math.floor(cost)
    : previousHullCost(classId);
}

export function normalizeStatus(value) {
  return FLEET_STATUSES.has(value) ? value : "laidUp";
}

// A route is the source of truth for a sailing vessel, so it must survive a
// save/reload. Legs already carry absolute (unwrap-aware) coordinates that are
// stable for a given map, so we preserve them when well-formed and drop the
// route (laying the vessel up) only when the structure is corrupt.
function normalizeFleetRoute(raw) {
  if (!raw || typeof raw !== "object") return null;
  const ports = Array.isArray(raw.ports)
    ? raw.ports.filter((port) => typeof port === "string" && port)
    : [];
  if (ports.length < 2) return null;
  const legs = Array.isArray(raw.legs) ? raw.legs : [];
  if (legs.length < ports.length) return null;
  const cleanLegs = [];
  for (const leg of legs) {
    const cleaned = normalizeFleetLeg(leg);
    if (!cleaned) return null;
    cleanLegs.push(cleaned);
  }
  const legIndex = clamp(
    Math.floor(Number(raw.legIndex) || 0),
    0,
    cleanLegs.length - 1,
  );
  const approach = raw.approach ? normalizeFleetLeg(raw.approach) : null;
  return {
    ports,
    legs: cleanLegs,
    legIndex,
    ...(approach ? { approach } : {}),
  };
}

function normalizeFleetLeg(raw) {
  if (!raw || typeof raw !== "object") return null;
  const a = typeof raw.a === "string" ? raw.a : null;
  const b = typeof raw.b === "string" ? raw.b : null;
  if (!a || !b) return null;
  if (!Array.isArray(raw.points) || raw.points.length === 0) return null;
  const points = [];
  for (const point of raw.points) {
    if (!Array.isArray(point) || point.length < 2) return null;
    const x = Number(point[0]);
    const y = Number(point[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    points.push([x, y]);
  }
  const routeLength = Number(raw.routeLength);
  return {
    a,
    b,
    points,
    routeLength:
      Number.isFinite(routeLength) && routeLength > 0
        ? routeLength
        : pathLength(points),
  };
}

export function parseShipIdNumber(id) {
  const match = /^F(\d+)$/.exec(String(id || ""));
  return match ? Number(match[1]) : 0;
}

function normalizeShipId(rawId) {
  const fallback = `F${Math.max(1, parseShipIdNumber(rawId))}`;
  return typeof rawId === "string" && rawId ? rawId : fallback;
}

function normalizeCaptainAssignments(value, ships) {
  const result = {};
  if (!value || typeof value !== "object") return result;
  const shipIds = new Set(ships.map((ship) => ship.id));
  for (const [specialistId, shipId] of Object.entries(value)) {
    if (shipIds.has(shipId)) result[specialistId] = shipId;
  }
  return result;
}

function ensureFleetState(game) {
  const current = game?.fleet;
  if (
    !current ||
    typeof current !== "object" ||
    !Array.isArray(current.ships) ||
    typeof current.nextId !== "number"
  ) {
    game.fleet = normalizeFleetState(current);
  }
  return game.fleet;
}

function buildFleetShip({ id, classId, name, color, hullCost }) {
  const shipClass = SHIP_CLASSES[classId];
  const shipUpgrades = createShipUpgradeState();
  shipUpgrades.activeClass = shipClass.id;
  if (!shipUpgrades.ownedClasses.includes(shipClass.id))
    shipUpgrades.ownedClasses.push(shipClass.id);

  const stats = calculateShipStats(shipUpgrades);
  return {
    id,
    name,
    classId: shipClass.id,
    shipUpgrades,
    operations: createOperationsState(),
    cargoLots: [],
    holdMax: Math.max(1, Math.floor(stats.holdMax)),
    captain: null,
    route: null,
    distance: 0,
    x: 0,
    y: 0,
    angle: 0,
    speed: 0,
    origin: null,
    destination: null,
    cargoKey: null,
    cargoUnits: 0,
    legCount: 0,
    color,
    hullCost,
    totalRevenue: 0,
    totalCosts: 0,
    deliveries: 0,
    lastEventDay: 0,
    homePort: null,
    status: "laidUp",
    repairDaysLeft: 0,
  };
}

// What a fleet hull of this class costs, before the fitting fee.
export function fleetHullCost(shipClass) {
  const cost = Number(shipClass?.cost) || 0;
  return cost > 0 ? cost : FLEET_STARTER_HULL_COST;
}

export function commissionFleetShip(game, classId, name, options = {}) {
  const shipClass = SHIP_CLASSES[classId];
  if (!shipClass) return { ok: false, reason: "Unknown ship class." };
  if (!shipClassBuildable(shipClass, options))
    return {
      ok: false,
      reason: "Only a shipyard you founded can lay down this hull.",
    };

  const state = ensureFleetState(game);
  const hullCost = fleetHullCost(shipClass);
  const cost = hullCost + FLEET_COMMISSION_FITTING_FEE;
  if (Number(game.coins) < cost)
    return { ok: false, reason: "Not enough crowns." };

  game.coins -= cost;
  const id = `F${state.nextId}`;
  state.nextId += 1;
  const color = FLEET_PALETTE[state.ships.length % FLEET_PALETTE.length];
  // Each vessel gets a distinct registry name rather than its bare hull class,
  // avoiding names already sailing under a rival or the player's own flagship.
  const seed = Number.isFinite(options.seed)
    ? Math.trunc(options.seed)
    : Math.floor(Math.random() * 1_000_000);
  const shipName =
    name ||
    generateFleetShipName(seed, [
      ...RESERVED_SHIP_NAMES,
      ...state.ships.map((vessel) => vessel.name),
    ]);
  const ship = buildFleetShip({
    id,
    classId: shipClass.id,
    name: shipName,
    color,
    hullCost,
  });
  // She is launched where she was commissioned, and sails her first route
  // from there.
  if (typeof options.homePort === "string" && options.homePort) {
    ship.homePort = options.homePort;
    ship.origin = options.homePort;
  }
  // A vessel commissioned mid-game must not be back-charged wages for the weeks
  // before it was launched: align its first wage day to one wage period on.
  const today = Math.max(0, Math.floor(Number(game.day) || 0));
  ship.operations.wagesDueDay = today + WAGE_PERIOD_DAYS;
  state.ships.push(ship);
  return { ok: true, ship, cost };
}

// What decommissioning a vessel pays back: a share of the price she was
// bought at, so the ledger can quote it before the captain confirms.
export function fleetDecommissionRefund(ship) {
  const hullCost = Number.isFinite(ship?.hullCost)
    ? ship.hullCost
    : previousHullCost(ship?.classId);
  return Math.round(hullCost * FLEET_DECOMMISSION_REFUND_FRACTION);
}

export function decommissionFleetShip(game, shipId) {
  const state = ensureFleetState(game);
  const index = state.ships.findIndex((ship) => ship.id === shipId);
  if (index === -1) return { ok: false, reason: "No such fleet vessel." };

  const ship = state.ships[index];
  const refund = fleetDecommissionRefund(ship);
  game.coins += refund;
  state.ships.splice(index, 1);

  for (const [specialistId, assignedShipId] of Object.entries(
    state.captainAssignments,
  )) {
    if (assignedShipId === shipId)
      delete state.captainAssignments[specialistId];
  }

  return { ok: true, refund };
}

export function assignCaptain(game, shipId, specialistId) {
  const state = ensureFleetState(game);
  const ship = state.ships.find((entry) => entry.id === shipId);
  if (!ship) return { ok: false, reason: "No such fleet vessel." };
  if (
    specialistId !== null &&
    !SPECIALIST_ROSTER.some((officer) => officer.id === specialistId)
  )
    return { ok: false, reason: "Unknown officer." };

  for (const [officerId, assignedShipId] of Object.entries(
    state.captainAssignments,
  )) {
    if (assignedShipId === shipId) delete state.captainAssignments[officerId];
  }

  if (specialistId === null) {
    ship.captain = null;
    return { ok: true };
  }

  const previousShipId = state.captainAssignments[specialistId];
  if (previousShipId && previousShipId !== shipId) {
    const previous = state.ships.find((entry) => entry.id === previousShipId);
    if (previous) previous.captain = null;
  }
  state.captainAssignments[specialistId] = shipId;
  ship.captain = specialistId;
  return { ok: true };
}

export function fleetShipStats(ship, specialistState) {
  const base = calculateShipStats(ship?.shipUpgrades);
  const captain = ship?.captain;
  const isNavigator = captain === "navigator";
  const power =
    isNavigator && specialistState
      ? specialistPower(specialistState, captain)
      : 0;
  return { ...base, speedMultiplier: 1 + power * FLEET_CAPTAIN_SPEED_POWER };
}

// --- Route model (multi-stop, closed-loop, wrapping-world safe) -----------------

export function assignRoute(game, shipId, routeSpec, ctx) {
  const state = ensureFleetState(game);
  const ship = state.ships.find((entry) => entry.id === shipId);
  if (!ship) return { ok: false, reason: "No such fleet vessel." };

  const resolved = resolveRoutePorts(routeSpec, state, ctx);
  if (!resolved.ok) return resolved;
  const unknown = resolved.ports.find(
    (port) => ctx?.isKnownPort && !ctx.isKnownPort(port),
  );
  if (unknown)
    return { ok: false, reason: `${unknown} is not on your chart yet.` };
  if (new Set(resolved.ports).size < 2)
    return { ok: false, reason: "Choose two different ports." };

  // A vessel in harbor starts her loop from the harbor she lies in, rather
  // than appearing at the route's first port.
  const berth =
    ship.status === "laidUp" || ship.status === "awaitingStores" || !ship.route
      ? ship.origin || ship.homePort
      : null;
  let ports = resolved.ports;
  if (berth && ports.includes(berth)) {
    const start = ports.indexOf(berth);
    ports = [...ports.slice(start), ...ports.slice(0, start)];
  }

  const built = buildRouteLegs(ports, ctx);
  if (!built.ok) return built;
  // Elsewhere, she first sails empty-handed from her berth to join it.
  if (berth && !ports.includes(berth)) {
    // Off the merchant lanes, she follows the charted passage instead.
    const approach =
      buildLeg(berth, ports[0], ctx) ?? buildPassageLeg(berth, ports[0], ctx);
    if (!approach)
      return {
        ok: false,
        reason: `No known sea lane from ${berth}, where ${ship.name} lies, to ${ports[0]}.`,
      };
    built.route.approach = approach;
  }

  ship.route = built.route;
  // A vessel under repair takes up her new route once the yard releases her.
  if (ship.status !== "repairing") ship.status = "sailing";
  ship.distance = 0;
  ship.legCount = 0;
  ship.homePort = ports[0];
  const firstLeg = currentFleetLeg(built.route);
  ship.origin = firstLeg.a;
  ship.destination = firstLeg.b;
  const start = pointAlongPath(firstLeg.points, 0);
  ship.x = start.x;
  ship.y = start.y;
  ship.angle = start.angle;
  return { ok: true, route: built.route };
}

// The leg a vessel is sailing: her approach to a new route, then its loop.
export function currentFleetLeg(route) {
  return route?.approach ?? route?.legs?.[route.legIndex] ?? null;
}

// What laying a vessel up now would return for the cargo aboard: it is sold
// back into the market of the harbor she lies at (her leg's origin).
export function fleetLayUpSale(ship, ctx) {
  const units = Math.max(0, Math.floor(Number(ship?.cargoUnits) || 0));
  const port = ship?.origin || ship?.homePort || null;
  if (!units || !ship.cargoKey || !port || !ctx?.pricingOptions)
    return { units: 0, proceeds: 0, port, key: ship?.cargoKey ?? null };
  const pricing = ctx.pricingOptions(port, ship.cargoKey);
  const proceeds = pricing
    ? Math.max(0, Math.round(units * sellPrice(pricing)))
    : 0;
  return { units, proceeds, port, key: ship.cargoKey };
}

export function clearFleetRoute(game, shipId, ctx = null) {
  const state = ensureFleetState(game);
  const ship = state.ships.find((entry) => entry.id === shipId);
  if (!ship) return { ok: false, reason: "No such fleet vessel." };
  // She puts back into the harbor of her current leg, and its market buys
  // the cargo she carries instead of it vanishing from the books.
  const sale = fleetLayUpSale(ship, ctx);
  if (sale.units > 0) {
    game.coins = (Number(game.coins) || 0) + sale.proceeds;
    ship.totalRevenue += sale.proceeds;
    const market = ctx.economyState?.(sale.port, sale.key);
    if (market) market.stock = clamp(market.stock + sale.units, 0, 70);
  }
  const berth = ship.origin || ship.homePort;
  ship.route = null;
  if (ship.status !== "repairing") ship.status = "laidUp";
  ship.distance = 0;
  ship.origin = berth;
  ship.homePort = berth;
  ship.destination = null;
  ship.cargoKey = null;
  ship.cargoUnits = 0;
  ship.cargoLots = [];
  return { ok: true, sale };
}

export function suggestRouteTemplates(ctx) {
  // Only lanes between harbors the captain has charted are offered.
  const known = (port) => !ctx?.isKnownPort || ctx.isKnownPort(port);
  const routes = (Array.isArray(ctx?.routes) ? ctx.routes : []).filter(
    (route) => known(route.a) && known(route.b),
  );
  const triangles = findTriangles(routes)
    .slice(0, FLEET_TRIANGLE_SUGGEST_LIMIT)
    .map((ports, index) => ({
      id: `tpl-triangle-${index}`,
      name: `Triangle · ${ports.join(" → ")}`,
      ports,
    }));
  const shuttles = [...routes]
    .sort((left, right) => compareLaneLabel(left, right))
    .slice(0, FLEET_ROUTE_SUGGEST_LIMIT)
    .map((route, index) => ({
      id: `tpl-shuttle-${index}`,
      name: `Shuttle · ${route.a} ↔ ${route.b}`,
      ports: [route.a, route.b],
    }));
  return [...triangles, ...shuttles];
}

function resolveRoutePorts(routeSpec, state, ctx) {
  if (typeof routeSpec === "string") {
    const saved = Array.isArray(state?.templates) ? state.templates : [];
    const template =
      saved.find((entry) => entry.id === routeSpec) ||
      suggestRouteTemplates(ctx).find((entry) => entry.id === routeSpec);
    if (!template) return { ok: false, reason: "Unknown route template." };
    return { ok: true, ports: [...template.ports] };
  }
  if (Array.isArray(routeSpec)) return { ok: true, ports: [...routeSpec] };
  if (routeSpec && Array.isArray(routeSpec.ports))
    return { ok: true, ports: [...routeSpec.ports] };
  return { ok: false, reason: "Provide a template id or a list of ports." };
}

function buildRouteLegs(ports, ctx) {
  if (!Array.isArray(ports) || ports.length < 2)
    return { ok: false, reason: "A route needs at least two ports." };

  const legs = [];
  for (let index = 0; index < ports.length; index += 1) {
    const origin = ports[index];
    const destination = ports[(index + 1) % ports.length];
    if (origin === destination)
      return {
        ok: false,
        reason: "Consecutive stops must be different ports.",
      };
    // Between charted harbors with no merchant lane, she follows the charted
    // passage, as the captain's own ship would.
    const leg =
      buildLeg(origin, destination, ctx) ??
      buildPassageLeg(origin, destination, ctx);
    if (!leg)
      return {
        ok: false,
        reason: `No known sea lane between ${origin} and ${destination}.`,
      };
    legs.push(leg);
  }

  return { ok: true, route: { ports: [...ports], legs, legIndex: 0 } };
}

// One leg along the known lane, sailed once (a lane that runs out and back
// over the same waypoints is cut short), or along the charted passage when
// the lane is a long detour from it.
function buildLeg(origin, destination, ctx) {
  const lane = findRouteBetween(ctx?.routes, origin, destination);
  if (!lane) return null;
  let points = removePathLoops(
    orientRoute(
      lane,
      origin,
      destination,
      ctx?.portX ? ctx.portX(origin) : undefined,
      ctx?.worldWidth,
    ),
  );
  const passage = ctx?.planPassage?.(origin, destination);
  if (
    Array.isArray(passage) &&
    passage.length >= 2 &&
    pathLength(points) > pathLength(passage) * FLEET_LANE_DETOUR_LIMIT
  )
    points = passage;
  return {
    a: origin,
    b: destination,
    points,
    routeLength: pathLength(points),
  };
}

function buildPassageLeg(origin, destination, ctx) {
  const points = ctx?.planPassage?.(origin, destination);
  if (!Array.isArray(points) || points.length < 2) return null;
  return {
    a: origin,
    b: destination,
    points,
    routeLength: pathLength(points),
  };
}

function findRouteBetween(routes, a, b) {
  if (!Array.isArray(routes)) return null;
  return (
    routes.find(
      (route) =>
        (route.a === a && route.b === b) || (route.a === b && route.b === a),
    ) || null
  );
}

function findTriangles(routes) {
  const adjacency = new Map();
  for (const route of routes) {
    if (!route || route.a === route.b) continue;
    for (const [a, b] of [
      [route.a, route.b],
      [route.b, route.a],
    ]) {
      if (!adjacency.has(a)) adjacency.set(a, new Set());
      adjacency.get(a).add(b);
    }
  }
  const nodes = [...adjacency.keys()].sort();
  const triangles = [];
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      for (let k = j + 1; k < nodes.length; k += 1) {
        const [a, b, c] = [nodes[i], nodes[j], nodes[k]];
        if (
          adjacency.get(a).has(b) &&
          adjacency.get(b).has(c) &&
          adjacency.get(a).has(c)
        )
          triangles.push([a, b, c]);
      }
    }
  }
  return triangles;
}

function compareLaneLabel(left, right) {
  return String(`${left.a}|${left.b}`).localeCompare(
    String(`${right.a}|${right.b}`),
  );
}

// --- Movement, arrival trading, and render shapes ------------------------------

export function fleetMovementSpeed(ship, ctx) {
  const stats = fleetShipStats(ship, ctx?.specialistState);
  const classRatio =
    Math.max(0.4, Number(stats.maxSpeed) || FLEET_REFERENCE_SPEED) /
    FLEET_REFERENCE_SPEED;
  const efficiency = componentEfficiency(ship?.operations?.condition);
  return FLEET_BASE_SPEED * classRatio * stats.speedMultiplier * efficiency;
}

export function updateFleetShip(ship, dt, ctx) {
  if (!ship || ship.status !== "sailing" || !ship.route)
    return { arrived: false };
  const leg = currentFleetLeg(ship.route);
  if (!leg) return { arrived: false };

  const speed = fleetMovementSpeed(ship, ctx);
  ship.speed = speed;
  ship.distance += speed * dt;
  const arrived = ship.distance >= leg.routeLength;
  const position = pointAlongPath(
    leg.points,
    Math.min(ship.distance, leg.routeLength),
  );
  ship.x = position.x;
  ship.y = position.y;
  ship.angle = position.angle;
  return { arrived, leg };
}

export function loadDepartureCargo(game, ship, ctx) {
  if (!ship || !ship.route || ship.status !== "sailing")
    return { ok: false, reason: "Vessel is not under way." };

  const cargoKey = chooseFleetCargo(ship.origin, ship.destination, ctx);
  const originState = ctx.economyState(ship.origin, cargoKey);
  const available = Math.max(
    0,
    Math.floor(originState.stock - FLEET_BUY_RESERVE),
  );
  const room = Math.max(0, ship.holdMax - ship.cargoLots.length);
  let units = Math.min(available, room, FLEET_MAX_BUY);

  ship.cargoKey = cargoKey;
  if (units < FLEET_MIN_BUY) {
    ship.cargoUnits = 0;
    return { ok: true, cargoKey, units: 0, cost: 0 };
  }

  const price = buyPrice(ctx.pricingOptions(ship.origin, cargoKey));
  // Buy only what the purse can pay for, above the reserve kept for the
  // captain's own trade.
  const budget = Math.max(0, (Number(game.coins) || 0) - FLEET_PURSE_RESERVE);
  const affordable = price > 0 ? Math.floor(budget / price) : units;
  if (Math.min(units, affordable) < FLEET_MIN_BUY) {
    ship.cargoUnits = 0;
    ship.cargoLots = [];
    return {
      ok: true,
      cargoKey,
      units: 0,
      cost: 0,
      reason: units >= FLEET_MIN_BUY ? "purse" : "stock",
    };
  }
  units = Math.min(units, affordable);
  const cost = units * price;
  const good = ctx.good(cargoKey);
  game.coins = (Number(game.coins) || 0) - cost;
  originState.stock = clamp(originState.stock - units, 0, 70);
  ship.cargoLots = Array.from({ length: units }, (_value, index) =>
    createCargoLot({
      key: cargoKey,
      cost: price,
      origin: ship.origin,
      day: ctx.day,
      sequence: index,
      good,
    }),
  );
  ship.cargoUnits = units;
  ship.totalCosts += cost;
  return { ok: true, cargoKey, units, cost, port: ship.origin };
}

export function resolveFleetArrival(game, ship, ctx) {
  const events = [];
  if (!ship || !ship.route) return events;

  if (ship.cargoUnits > 0 && ship.cargoKey) {
    const cargoKey = ship.cargoKey;
    const soldUnits = ship.cargoUnits;
    const destState = ctx.economyState(ship.destination, cargoKey);
    const rewardMultiplier = captainRewardMultiplier(game, ship);
    const proceeds = Math.max(
      0,
      Math.round(
        soldUnits *
          sellPrice(ctx.pricingOptions(ship.destination, cargoKey)) *
          rewardMultiplier,
      ),
    );
    destState.stock = clamp(destState.stock + soldUnits, 0, 70);
    game.coins = (Number(game.coins) || 0) + proceeds;
    ship.totalRevenue += proceeds;
    ship.cargoLots = [];
    ship.cargoUnits = 0;
    ship.deliveries += 1;
    bumpFleetLegacy(game, { revenue: proceeds, deliveries: 1 });
    if (ctx.recordCompetition)
      ctx.recordCompetition(ship.destination, cargoKey, ctx.day);

    const condition = economyCondition(destState);
    events.push({
      type: "delivery",
      ship,
      port: ship.destination,
      key: cargoKey,
      units: soldUnits,
      proceeds,
      condition,
      significant: condition === "Shortage" || proceeds >= FLEET_BIG_DELIVERY,
    });
  }

  advanceRouteLeg(ship, ctx);
  departFleetShip(game, ship, ctx, events);
  return events;
}

// Provisions for a vessel's next passage (a light running cost). Floor (not
// round) so a purser captain's reduction is not eaten entirely by rounding at
// this small base cost.
export function fleetProvisionCost(game, ship) {
  return Math.floor(
    FLEET_PROVISION_COST * captainProvisionMultiplier(game, ship),
  );
}

// Stores, cargo and the peril of the passage for a vessel leaving harbor. A
// purse that cannot pay for her stores keeps her in harbor until it can.
function departFleetShip(game, ship, ctx, events) {
  const provisionCost = fleetProvisionCost(game, ship);
  if (provisionCost > (Number(game.coins) || 0)) {
    if (ship.status !== "awaitingStores")
      events.push({
        type: "stores",
        ship,
        port: ship.origin,
        cost: provisionCost,
        significant: true,
      });
    ship.status = "awaitingStores";
    return;
  }
  if (provisionCost > 0) {
    game.coins = (Number(game.coins) || 0) - provisionCost;
    ship.totalCosts += provisionCost;
  }
  ship.status = "sailing";
  const loaded = loadDepartureCargo(game, ship, ctx);
  if (loaded.units > 0)
    events.push({
      type: "load",
      ship,
      port: ship.origin,
      key: loaded.cargoKey,
      units: loaded.units,
      cost: loaded.cost,
      significant: false,
    });
  // The peril of the next passage: storm and pirate encounters.
  resolveFleetHazard(game, ship, ctx, events);
}

// A vessel waiting in harbor for her stores sails once the purse can pay.
export function resumeFleetShip(game, ship, ctx) {
  const events = [];
  if (ship?.status !== "awaitingStores" || !ship.route) return events;
  departFleetShip(game, ship, ctx, events);
  return events;
}

// --- Costs, risk, and per-day upkeep ------------------------------------------

export function fleetRoll(seed) {
  const value = Math.sin(Number(seed || 0) * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

export function fleetOutcomeSeed(ship, ctx) {
  return (
    parseShipIdNumber(ship?.id) * 97 +
    (ship?.legCount || 0) * 1000 +
    Number(ctx?.day || 0)
  );
}

export function captainVoyageModifiers(game, ship) {
  const captain = ship?.captain;
  if (!captain)
    return {
      damageMultiplier: 1,
      provisionMultiplier: 1,
      moraleLossMultiplier: 1,
      combatBonus: 0,
    };
  const power = specialistPower(game?.specialists, captain);
  return {
    damageMultiplier: captain === "boatswain" ? 1 - power * 0.18 : 1,
    provisionMultiplier: captain === "purser" ? 1 - power * 0.1 : 1,
    moraleLossMultiplier: captain === "surgeon" ? 1 - power * 0.2 : 1,
    combatBonus: captain === "gunner" ? power * 0.7 : 0,
  };
}

function captainProvisionMultiplier(game, ship) {
  return captainVoyageModifiers(game, ship).provisionMultiplier;
}

export function resolveFleetHazard(game, ship, ctx, events = []) {
  if (ctx?.hazardsEnabled === false) return events;
  if (!ship || ship.status === "repairing") return events;

  const modifiers = captainVoyageModifiers(game, ship);
  const stats = fleetShipStats(ship, ctx?.specialistState);
  const seed = fleetOutcomeSeed(ship, ctx);

  const stormExposure =
    FLEET_STORM_CHANCE / Math.max(0.5, Number(stats.stormResistance) || 1);
  if (fleetRoll(seed) < stormExposure) {
    const baseDamage = 2 + Math.floor(fleetRoll(seed + 1) * 5);
    const damage = Math.max(
      0,
      Math.round(baseDamage * modifiers.damageMultiplier),
    );
    const damaged = applyComponentDamage(ship.operations, {
      hull: damage,
      rigging: Math.floor(damage * 0.7),
    });
    ship.operations = damaged.operations;
    events.push({
      type: "storm",
      ship,
      damage,
      significant: damage >= FLEET_SIGNIFICANT_DAMAGE,
    });
    if (ship.operations.condition < FLEET_REPAIR_CONDITION) {
      ship.status = "repairing";
      ship.repairDaysLeft = FLEET_REPAIR_DAYS;
      ship.distance = 0;
    }
    return events;
  }

  const defense = (Number(stats.defense) || 0) + modifiers.combatBonus;
  // Pirates hunt the routes of a famously rich house, and send stronger ships.
  const pirates = fleetPirateModifiers(ctx?.fortunePressure);
  const encounter = resolveHostileEncounter({
    distance: 600,
    risk: FLEET_PIRATE_RISK * pirates.riskMultiplier,
    defense,
    seed: seed + 2,
    attackBonus: pirates.attackBonus,
  });
  if (!encounter.encountered) return events;

  const damaged = applyComponentDamage(
    ship.operations,
    encounter.componentDamage,
  );
  ship.operations = damaged.operations;
  if (encounter.repelled) {
    const progress = game.legacyProgress || (game.legacyProgress = {});
    progress.piratesRepelled = Math.floor(
      (Number(progress.piratesRepelled) || 0) + 1,
    );
    events.push({ type: "pirate", ship, repelled: true, significant: true });
  } else {
    const lostCargo = Math.ceil(
      ship.cargoUnits * FLEET_PIRATE_CARGO_LOSS_FRACTION,
    );
    ship.cargoUnits = Math.max(0, ship.cargoUnits - lostCargo);
    ship.cargoLots = ship.cargoLots.slice(0, ship.cargoUnits);
    game.coins = Math.max(0, (Number(game.coins) || 0) - encounter.coinsLost);
    ship.operations.morale = clamp(
      ship.operations.morale +
        encounter.moraleChange * modifiers.moraleLossMultiplier,
      0,
      100,
    );
    events.push({
      type: "pirate",
      ship,
      repelled: false,
      coinsLost: encounter.coinsLost,
      cargoLost: lostCargo,
      significant: true,
    });
  }
  return events;
}

export function runFleetDay(game) {
  const fleet = game?.fleet;
  if (!fleet || !Array.isArray(fleet.ships) || fleet.ships.length === 0) return;
  for (const ship of fleet.ships) {
    if (ship.status === "repairing") {
      ship.repairDaysLeft = Math.max(0, ship.repairDaysLeft - 1);
      if (ship.repairDaysLeft === 0) {
        const damage = Math.max(0, 100 - ship.operations.condition);
        const cost = Math.round(damage * FLEET_REPAIR_COST_PER_POINT);
        // The yard is paid before she leaves it; until the purse can, she
        // waits in repair.
        if (cost > (Number(game.coins) || 0)) continue;
        game.coins = (Number(game.coins) || 0) - cost;
        const repaired = repairOperations(ship.operations, 10 ** 9);
        ship.operations = repaired.operations;
        // Fresh canvas over the mended planking; the crew nailed it on while
        // hove to, so the patches show the moment the vessel sails again.
        if (damage > 0) ship.operations.patchedDay = game.day;
        ship.status = ship.route ? "sailing" : "laidUp";
      }
      continue;
    }

    const baseWage = crewWeeklyWage(ship.operations.crew);
    const wage =
      ship.status === "sailing"
        ? baseWage
        : Math.max(1, Math.round(baseWage * FLEET_LAYUP_WAGE_MULTIPLIER));
    const wages = processWages(ship.operations, game.day, game.coins, wage);
    ship.operations = wages.operations;
    game.coins = wages.coins;
  }
}

function advanceRouteLeg(ship, ctx) {
  const route = ship.route;
  // The approach ends at the route's first port; the loop starts there.
  if (route.approach) {
    delete route.approach;
    route.legIndex = 0;
  } else route.legIndex = (route.legIndex + 1) % route.legs.length;
  // Legs are saved with the vessel, so take the lane as it runs now: older
  // saves hold lanes that ended far from their harbors.
  const saved = route.legs[route.legIndex];
  const leg = buildLeg(saved.a, saved.b, ctx) ?? saved;
  route.legs[route.legIndex] = leg;
  ship.origin = leg.a;
  ship.destination = leg.b;
  ship.distance = 0;
  ship.legCount += 1;
}

function chooseFleetCargo(origin, destination, ctx) {
  let best = null;
  let bestScore = -Infinity;
  const keys = ctx.goodsKeys();
  for (const key of keys) {
    const source = ctx.economyState(origin, key);
    const dest = ctx.economyState(destination, key);
    const score = source.stock / source.target - dest.stock / dest.target;
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  }
  return best || keys[0] || "spice";
}

function captainRewardMultiplier(game, ship) {
  if (ship?.captain !== "factor") return 1;
  return (
    1 +
    specialistPower(game?.specialists, "factor") * FLEET_CAPTAIN_REWARD_POWER
  );
}

function bumpFleetLegacy(game, { revenue = 0, deliveries = 0 }) {
  const progress = game.legacyProgress || (game.legacyProgress = {});
  progress.fleetRevenue = Math.floor(
    (Number(progress.fleetRevenue) || 0) + revenue,
  );
  progress.fleetDeliveries = Math.floor(
    (Number(progress.fleetDeliveries) || 0) + deliveries,
  );
}

export function fleetRenderObject(ship, day = 0) {
  if (!ship) return null;
  return {
    x: Number(ship.x) || 0,
    y: Number(ship.y) || 0,
    angle: Number(ship.angle) || 0,
    vesselClass: ship.classId,
    idNum: parseShipIdNumber(ship.id),
    color: ship.color,
    name: ship.name,
    damage: shipDamageVisuals(ship.operations, {
      seed: parseShipIdNumber(ship.id),
      day,
    }),
    // Persistent identity for presentation-only state (smoke trails, patch
    // spawn animation); the vessel object survives across frames.
    damageKey: ship,
  };
}
