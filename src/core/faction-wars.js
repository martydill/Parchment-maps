import { PORT_NAMES } from "../names.js";
import { watchesToDays, WATCHES_PER_DAY } from "./voyage-time.js";
import { clamp, wrappedDistance } from "./math.js";
import { pointInWrappedPolygon } from "./geometry.js";

// Border wars between the two harbors that share a landmass. Each war is a
// tug of war along the line between its ports: `front` runs from -1 (the
// second port has driven deep into the first port's hinterland) to 1 (the
// first port has pushed the border almost to the second port's walls).
export const FACTION_WARS = Object.freeze({
  sythrenSuccession: war({
    title: "The Sythren Succession",
    ports: [PORT_NAMES.heliovar, PORT_NAMES.pearlveinBay],
    factions: ["Temple of Noon", "Pearl Houses"],
    // Brews a few days after the opening grace period, not on its last day.
    startDay: 20,
    days: 28,
    bias: 0.012,
    cause:
      "The Temple of Noon claims the pearl terraces of the Sythren Coast as sacred ground. The Pearl Houses have raised levies to hold them.",
  }),
  steppeBanners: war({
    title: "The War of Banners",
    ports: [PORT_NAMES.starrynFall, PORT_NAMES.meridQasryn],
    factions: ["Five Banners", "Meridian Court"],
    startDay: 26,
    days: 30,
    bias: -0.01,
    cause:
      "Steppe riders refuse the Meridian Court’s new caravan tolls. The Five Banners ride west to burn the toll forts.",
  }),
  thornvayleSchism: war({
    title: "The Thornvayle Schism",
    ports: [PORT_NAMES.veyrgloam, PORT_NAMES.cindervaleStrand],
    factions: ["Beacon Lords", "Forge Speaker"],
    startDay: 40,
    days: 26,
    bias: 0.006,
    cause:
      "The Compact has split over who keeps the passage lights. Beacon wardens and forge crews are seizing each other’s hill roads.",
  }),
  solvyrMarch: war({
    title: "The Solvyr March War",
    ports: [PORT_NAMES.crimsonharrow, PORT_NAMES.pearlspirel],
    factions: ["Banner Senate", "Pearl Throne"],
    startDay: 55,
    days: 32,
    bias: 0.009,
    cause:
      "The Crimson Republic has declared the March’s salt roads free of royal tithe. The Pearl Throne answers with an army.",
  }),
  verdantMandate: war({
    title: "The Mandate Rebellion",
    ports: [PORT_NAMES.verdigate, PORT_NAMES.cloudhollow],
    factions: ["Imperial Prefecture", "Cloud Governor"],
    startDay: 70,
    days: 30,
    bias: -0.011,
    cause:
      "The Cloud Governor has stopped sending tea tribute to the Imperial Prefecture. Both have closed the mountain passes.",
  }),
});

export const WAR_BREWING_DAYS = watchesToDays(4);
// A settled border may slide at most this fraction of the distance between
// the two ports, so neither harbor is ever swallowed by its neighbor.
export const WAR_REACH = 0.4;
const STALEMATE = 0.15;
const DAILY_NOISE = 0.09 * Math.sqrt(WATCHES_PER_DAY);
const SUPPORT_RATE = 0.025 * WATCHES_PER_DAY;
const VICTOR_INFLUENCE = 12;

// Wars were written for one-watch days. On the six-watch calendar each war
// runs a sixth as many days, so its daily drift grows six-fold (and its noise
// by the square root, keeping the spread of outcomes).
function war(data) {
  return Object.freeze({
    ...data,
    startDay: watchesToDays(data.startDay),
    days: watchesToDays(data.days),
    bias: data.bias * WATCHES_PER_DAY,
    ports: Object.freeze([...data.ports]),
    factions: Object.freeze([...data.factions]),
  });
}

const createWar = (id) => ({
  id,
  phase: "dormant",
  front: 0,
  victor: null,
  reported: 0,
});

export function createFactionWarState() {
  return {
    day: 0,
    wars: Object.fromEntries(
      Object.keys(FACTION_WARS).map((id) => [id, createWar(id)]),
    ),
  };
}

export function normalizeFactionWarState(value) {
  const normalized = createFactionWarState();
  if (!value || typeof value !== "object") return normalized;
  normalized.day = Number.isFinite(Number(value.day))
    ? Math.max(0, Math.floor(Number(value.day)))
    : 0;
  for (const id of Object.keys(normalized.wars))
    normalized.wars[id] = normalizeWar(id, value.wars?.[id]);
  return normalized;
}

function normalizeWar(id, saved) {
  const fresh = createWar(id);
  if (!saved || typeof saved !== "object") return fresh;
  if (["dormant", "brewing", "active", "settled"].includes(saved.phase))
    fresh.phase = saved.phase;
  fresh.front = Number.isFinite(Number(saved.front))
    ? clamp(Number(saved.front), -1, 1)
    : 0;
  fresh.victor =
    fresh.phase === "settled" && FACTION_WARS[id].ports.includes(saved.victor)
      ? saved.victor
      : null;
  fresh.reported = clamp(Math.floor(Number(saved.reported) || 0), 0, 3);
  return fresh;
}

function roll(seed, id, day) {
  let value = 2166136261;
  for (const character of `${seed}:${id}:${day}`) {
    value ^= character.charCodeAt(0);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0) / 4294967296;
}

// The captain's standing tilts a war: favored factions win more ground.
export function warSupport(template, standings = {}) {
  const [left, right] = template.factions;
  return clamp(
    (Number(standings[left] || 0) - Number(standings[right] || 0)) / 100,
    -1,
    1,
  );
}

export function warLeader(template, front) {
  if (front > STALEMATE) return template.ports[0];
  if (front < -STALEMATE) return template.ports[1];
  return null;
}

export function advanceFactionWars(
  state,
  day,
  { standings = {}, seed = "" } = {},
) {
  const normalized = normalizeFactionWarState(state);
  const target = Math.floor(Number(day) || 0);
  const transitions = [];
  for (let current = normalized.day + 1; current <= target; current++) {
    for (const [id, arc] of Object.entries(normalized.wars)) {
      const template = FACTION_WARS[id];
      const endDay = template.startDay + template.days - 1;
      if (
        arc.phase === "dormant" &&
        current >= template.startDay - WAR_BREWING_DAYS
      ) {
        arc.phase = "brewing";
        transitions.push({ id, phase: "brewing", day: current });
      }
      if (arc.phase === "brewing" && current >= template.startDay) {
        arc.phase = "active";
        transitions.push({ id, phase: "active", day: current });
      }
      if (arc.phase !== "active") continue;
      arc.front = clamp(
        arc.front +
          template.bias +
          (roll(seed, id, current) - 0.5) * DAILY_NOISE +
          warSupport(template, standings) * SUPPORT_RATE,
        -1,
        1,
      );
      const stage = Math.min(3, Math.floor(Math.abs(arc.front) * 3));
      if (stage > arc.reported) {
        arc.reported = stage;
        transitions.push({
          id,
          phase: "front",
          day: current,
          leader: arc.front > 0 ? template.ports[0] : template.ports[1],
          front: arc.front,
        });
      }
      if (current >= endDay) {
        arc.phase = "settled";
        arc.victor = warLeader(template, arc.front);
        transitions.push({
          id,
          phase: "settled",
          day: current,
          victor: arc.victor,
          front: arc.front,
        });
      }
    }
  }
  normalized.day = Math.max(normalized.day, target);
  return { state: normalized, transitions };
}

function portPairDistance(template, portsByName, worldWidth) {
  const [a, b] = template.ports.map((name) => portsByName[name]);
  if (!a || !b) return null;
  return { a, b, distance: wrappedDistance(a.x, a.y, b.x, b.y, worldWidth) };
}

// Additive claim radii for a weighted (power-diagram) partition of the land:
// a point belongs to the port minimizing distance minus claim.
export function warClaims(state, portsByName, worldWidth) {
  const normalized = normalizeFactionWarState(state);
  const claims = {};
  for (const [id, arc] of Object.entries(normalized.wars)) {
    if (arc.phase !== "active" && arc.phase !== "settled") continue;
    const template = FACTION_WARS[id];
    const pair = portPairDistance(template, portsByName, worldWidth);
    if (!pair) continue;
    const claim = arc.front * WAR_REACH * pair.distance;
    const [left, right] = template.ports;
    claims[left] = (claims[left] || 0) + claim;
    claims[right] = (claims[right] || 0) - claim;
  }
  return claims;
}

// Where the contested border crosses the line between the two ports.
export function warFrontPoint(template, front, portsByName, worldWidth) {
  const pair = portPairDistance(template, portsByName, worldWidth);
  if (!pair) return null;
  const { a, b } = pair;
  const t = clamp(0.5 + clamp(front, -1, 1) * WAR_REACH, 0, 1);
  let dx = b.x - a.x;
  if (worldWidth) dx -= Math.round(dx / worldWidth) * worldWidth;
  const x = a.x + dx * t;
  return {
    x: worldWidth ? ((x % worldWidth) + worldWidth) % worldWidth : x,
    y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(b.y - a.y, dx),
  };
}

export function warFronts(state, portsByName, worldWidth) {
  const normalized = normalizeFactionWarState(state);
  return Object.values(normalized.wars)
    .filter((arc) => arc.phase === "active" || arc.phase === "settled")
    .map((arc) => {
      const template = FACTION_WARS[arc.id];
      return {
        ...arc,
        template,
        leader: warLeader(template, arc.front),
        point: warFrontPoint(template, arc.front, portsByName, worldWidth),
      };
    })
    .filter((entry) => entry.point);
}

// Every market quote asks this, so only the wars that name the port are
// normalized.
export function warsAtPort(state, portName) {
  const wars = [];
  for (const [id, template] of Object.entries(FACTION_WARS)) {
    if (!template.ports.includes(portName)) continue;
    const war = normalizeWar(id, state?.wars?.[id]);
    if (war.phase !== "dormant") wars.push({ ...war, template });
  }
  return wars;
}

const WAR_GOODS = Object.freeze({
  iron: 1.22,
  timber: 1.15,
  provisions: 1.18,
  grain: 1.1,
  medicine: 1.2,
});

// Fighting drives up the price of the materials of war in both harbors;
// a port that lost its war pays a lasting premium on everything it imports.
export function warEconomyModifiers(state, portName, good) {
  let price = 1;
  for (const arc of warsAtPort(state, portName)) {
    if (arc.phase === "active") price *= WAR_GOODS[good] ?? 1;
    if (arc.phase === "settled" && arc.victor && arc.victor !== portName)
      price *= 1.05;
  }
  return { price };
}

export function warSettlementInfluence(template, victor) {
  if (!victor) return null;
  const index = template.ports.indexOf(victor);
  if (index < 0) return null;
  return {
    port: template.ports[1 - index],
    faction: template.factions[index],
    amount: VICTOR_INFLUENCE,
  };
}

// Partition land into port territories on a coarse grid for chart rendering.
// Cells on a landmass without a port, or at sea, are -1.
export function buildTerritoryGrid({
  lands,
  ports,
  claims = {},
  width,
  height,
  cell = 24,
}) {
  const cols = Math.max(1, Math.ceil(width / cell));
  const rows = Math.max(1, Math.ceil(height / cell));
  const owners = new Int16Array(cols * rows).fill(-1);
  const landPorts = lands.map((land) =>
    ports
      .map((port, index) => ({ port, index }))
      .filter(({ port }) => port.land === land.name),
  );
  const bounds = lands.map((land) => {
    const ys = (land.poly || []).map(([, y]) => y);
    return { top: Math.min(...ys), bottom: Math.max(...ys) };
  });
  for (let row = 0; row < rows; row++) {
    const y = (row + 0.5) * cell;
    for (let col = 0; col < cols; col++) {
      const x = (col + 0.5) * cell;
      for (let index = 0; index < lands.length; index++) {
        const land = lands[index];
        if (!landPorts[index].length || !land.poly || land.poly.length < 3)
          continue;
        if (y < bounds[index].top || y > bounds[index].bottom) continue;
        if (!pointInWrappedPolygon(x, y, land.poly, width)) continue;
        let best = -1;
        let bestScore = Infinity;
        for (const { port, index: portIndex } of landPorts[index]) {
          const score =
            wrappedDistance(x, y, port.x, port.y, width) -
            (claims[port.name] || 0);
          if (score < bestScore) {
            bestScore = score;
            best = portIndex;
          }
        }
        owners[row * cols + col] = best;
        break;
      }
    }
  }
  return { cols, rows, cell, owners };
}
