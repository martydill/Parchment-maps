import { harborDevelopment, harborProfile } from "./harbors.js";
import {
  chaikin,
  clipPolygon,
  distanceToSegment,
  insetConvex,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
  splitConvex,
  voronoiCells,
} from "./city-geometry.js";

// A town plan as drawn on a parchment chart: the city seen from directly
// above, its wards grown from a Voronoi patchwork, burgage plots cut from
// each ward, walls along the patchwork's rim, and roads, fields, woods, and
// a harbor around it. Units are fractions of the plate's height; north is up
// and the sea lies to the south. Everything is deterministic per port.

export const CITY_DESTINATIONS = Object.freeze([
  "market",
  "guild",
  "tavern",
  "council",
  "workshops",
  "waterfront",
]);

const TAU = Math.PI * 2;
const clamp = (value, min = 0, max = 1) =>
  Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));

export function hashCityName(name = "") {
  let hash = 0x811c9dc5;
  for (const letter of String(name)) {
    hash ^= letter.codePointAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

// Mulberry32: small, fast, and stable across engines.
export function cityRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TRAITS = {
  quays: { warehouses: true },
  citadel: { citadel: true },
  lighthouse: { lighthouse: true },
  foundry: { workshops: 4 },
  terraces: { hills: 0.6, pale: true },
  windmills: { windmills: 5 },
  canals: { river: true, warehouses: true },
  fishing: { walls: false, scale: 0.7 },
  marsh: { walls: false, river: true, marsh: true, scale: 0.8 },
  tropical: { walls: false, palms: true, pale: true },
  monastery: { abbey: true, scale: 0.85 },
};

const BASE_TRAITS = {
  walls: true,
  scale: 1,
  workshops: 2,
  windmills: 0,
  hills: 0.25,
  river: false,
  citadel: false,
  lighthouse: false,
  abbey: false,
  palms: false,
  marsh: false,
  pale: false,
  warehouses: false,
};

export function cityTraits(kind) {
  return { ...BASE_TRAITS, ...TRAITS[kind] };
}

// Charted ports keep their established harbor archetype; others follow the
// same resource-based fallback as the illustrated harbor plates.
export function inferCityKind(port = {}) {
  const known = harborProfile(port.name)?.kind;
  if (known) return known;
  const resources = (port.resources ?? []).join(" ").toLowerCase();
  if (/iron|coal|ore|mine/.test(resources)) return "foundry";
  if (/timber|grain|field/.test(resources)) return "windmills";
  if (/pearl|fish|glass/.test(resources)) return "lighthouse";
  return "quays";
}

const PROSPERITY = {
  poor: 0.1,
  uneven: 0.3,
  modest: 0.35,
  steady: 0.5,
  high: 0.7,
  booming: 0.8,
  "very high": 1,
};

export function prosperityLevel(label) {
  return PROSPERITY[String(label ?? "").toLowerCase()] ?? 0.5;
}

// Population maps logarithmically: a fishing town and a capital differ by an
// order of magnitude, not by a factor of ten in drawn area.
export function citySize(population) {
  if (!Number.isFinite(population) || population <= 0) return 0.5;
  return clamp(
    (Math.log(population) - Math.log(10000)) /
      (Math.log(140000) - Math.log(10000)),
  );
}

export function coastY(coast, x) {
  return (
    coast.base +
    coast.amp * Math.sin(x * coast.frequency + coast.phase) +
    coast.amp * 0.6 * Math.sin(x * coast.frequency * 2.3 + coast.phase * 1.7) -
    coast.bayDepth * Math.exp(-(((x - coast.bayX) / coast.bayWidth) ** 2))
  );
}

const vertexKey = (p) => `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)}`;
const edgeKey = (a, b) => {
  const ka = vertexKey(a);
  const kb = vertexKey(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
};

function shortestPath(graph, starts, targets, cost) {
  const distance = new Map(starts.map((start) => [start, 0]));
  const previous = new Map();
  const open = new Set(starts);
  const done = new Set();
  while (open.size) {
    let current = null;
    for (const key of open)
      if (current === null || distance.get(key) < distance.get(current))
        current = key;
    open.delete(current);
    done.add(current);
    if (targets.has(current)) {
      const path = [current];
      while (previous.has(path[0])) path.unshift(previous.get(path[0]));
      return path;
    }
    for (const link of graph.get(current) ?? []) {
      if (done.has(link.to)) continue;
      const step = cost(link);
      if (!Number.isFinite(step)) continue;
      const total = distance.get(current) + step;
      if (!(distance.get(link.to) <= total)) {
        distance.set(link.to, total);
        previous.set(link.to, current);
        open.add(link.to);
      }
    }
  }
  return null;
}

function subdivide(polygon, minArea, alleys, rng) {
  const lots = [];
  const stack = [polygon];
  while (stack.length) {
    const lot = stack.pop();
    const area = polygonArea(lot);
    if (area < minArea * (0.7 + rng() * 0.8)) {
      if (area > minArea * 0.2) lots.push(lot);
      continue;
    }
    let longest = 0;
    let length = 0;
    for (let i = 0; i < lot.length; i++) {
      const a = lot[i];
      const b = lot[(i + 1) % lot.length];
      const edge = Math.hypot(b.x - a.x, b.y - a.y);
      if (edge > length) {
        length = edge;
        longest = i;
      }
    }
    const a = lot[longest];
    const b = lot[(longest + 1) % lot.length];
    const t = 0.38 + rng() * 0.24;
    const parts = splitConvex(
      lot,
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t,
      b.x - a.x,
      b.y - a.y,
      rng() < alleys ? 0.0034 : 0.0009,
    );
    if (parts.length < 2) lots.push(lot);
    else stack.push(...parts);
  }
  return lots;
}

function clipToConvex(polygon, convex) {
  const centroid = polygonCentroid(convex);
  let result = polygon;
  for (let i = 0; i < convex.length && result.length >= 3; i++) {
    const a = convex[i];
    const b = convex[(i + 1) % convex.length];
    let nx = -(b.y - a.y);
    let ny = b.x - a.x;
    if (nx * (centroid.x - a.x) + ny * (centroid.y - a.y) > 0) {
      nx = -nx;
      ny = -ny;
    }
    result = clipPolygon(result, nx, ny, nx * a.x + ny * a.y);
  }
  return result;
}

const rectangle = (x, y, halfX, halfY) => [
  { x: x - halfX, y: y - halfY },
  { x: x + halfX, y: y - halfY },
  { x: x + halfX, y: y + halfY },
  { x: x - halfX, y: y + halfY },
];

function scatter(polygon, spacing, rng, keep = () => true) {
  const xs = polygon.map((p) => p.x);
  const ys = polygon.map((p) => p.y);
  const points = [];
  for (let y = Math.min(...ys); y < Math.max(...ys); y += spacing * 0.87)
    for (let x = Math.min(...xs); x < Math.max(...xs); x += spacing) {
      const px = x + (rng() - 0.5) * spacing * 0.7;
      const py = y + (rng() - 0.5) * spacing * 0.7;
      if (pointInPolygon(px, py, polygon) && keep(px, py))
        points.push({ x: px, y: py });
    }
  return points;
}

function edgeDistance(x, y, polygon) {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++)
    best = Math.min(
      best,
      distanceToSegment(x, y, polygon[i], polygon[(i + 1) % polygon.length]),
    );
  return best;
}

function buildPatchwork(plan, rng) {
  const { center, radius, bounds } = plan;
  const sites = [];
  const count = Math.round(22 + 40 * plan.size);
  for (let i = 0; i < count; i++) {
    const r =
      radius * 1.06 * Math.sqrt((i + 0.5) / count) * (0.9 + rng() * 0.2);
    const angle = i * 2.39996323 + rng() * 0.5;
    sites.push({
      x: center.x + Math.cos(angle) * r,
      y: center.y + Math.sin(angle) * r,
    });
  }
  for (let attempt = 0; attempt < 4000; attempt++) {
    const p = {
      x: bounds.minX + rng() * (bounds.maxX - bounds.minX),
      y: bounds.minY + rng() * (bounds.maxY - bounds.minY),
    };
    const distance = Math.hypot(p.x - center.x, p.y - center.y);
    if (distance < radius * 1.1) continue;
    const spacing = 0.06 + 0.07 * Math.max(0, distance - radius);
    if (sites.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < spacing)) continue;
    sites.push(p);
  }
  const phase = [rng() * TAU, rng() * TAU];
  const reach = (p) => {
    const angle = Math.atan2(p.y - center.y, p.x - center.x);
    return (
      radius *
      (1 +
        0.08 * Math.sin(3 * angle + phase[0]) +
        0.05 * Math.sin(5 * angle + phase[1]))
    );
  };
  const cells = voronoiCells(sites, bounds).map((cell) => {
    const centroid = polygonCentroid(cell.polygon);
    const sea = centroid.y > coastY(plan.coast, centroid.x);
    return {
      index: cell.index,
      polygon: cell.polygon,
      centroid,
      area: polygonArea(cell.polygon),
      sea,
      city:
        !sea &&
        Math.hypot(centroid.x - center.x, centroid.y - center.y) <
          reach(centroid),
      neighbors: new Set(
        cell.polygon.map((p) => p.tag).filter((tag) => tag >= 0),
      ),
      type: null,
    };
  });
  const edges = new Map();
  const graph = new Map();
  const vertices = new Map();
  for (const cell of cells)
    cell.polygon.forEach((a, i) => {
      const b = cell.polygon[(i + 1) % cell.polygon.length];
      const key = edgeKey(a, b);
      if (!edges.has(key)) {
        const edge = {
          key,
          a,
          b,
          cells: [],
          length: Math.hypot(b.x - a.x, b.y - a.y),
          noise: rng(),
        };
        edges.set(key, edge);
        for (const [from, to] of [
          [a, b],
          [b, a],
        ]) {
          const fromKey = vertexKey(from);
          vertices.set(fromKey, from);
          if (!graph.has(fromKey)) graph.set(fromKey, []);
          graph.get(fromKey).push({ to: vertexKey(to), edge });
        }
      }
      edges.get(key).cells.push(cell);
    });
  plan.cells = cells;
  plan.edges = edges;
  plan.graph = graph;
  plan.vertices = vertices;
}

const edgeCells = (edge) => edge.cells;
const isCoast = (edge) =>
  edge.cells.length === 2 && edge.cells[0].sea !== edge.cells[1].sea;
const isInterior = (edge) =>
  edge.cells.length === 2 && edge.cells.every((cell) => cell.city);
const isRim = (edge) =>
  edge.cells.length === 2 &&
  edge.cells.some((cell) => cell.city) &&
  edge.cells.some((cell) => !cell.city && !cell.sea);
const isCountry = (edge) =>
  edgeCells(edge).every((cell) => !cell.city && !cell.sea);

function nearestCell(cells, x, y, accept = () => true) {
  let best = null;
  for (const cell of cells) {
    if (!accept(cell)) continue;
    const distance = Math.hypot(cell.centroid.x - x, cell.centroid.y - y);
    if (!best || distance < best.distance) best = { cell, distance };
  }
  return best?.cell ?? null;
}

function assignWards(plan) {
  const { cells, center, radius, side, traits, coast } = plan;
  const city = cells.filter((cell) => cell.city);
  for (const cell of city)
    if ([...cell.neighbors].some((n) => cells[n].sea)) cell.type = "harbor";
  const free = (cell) => cell.city && !cell.type;
  const take = (type, x, y, accept = free) => {
    const cell = nearestCell(city, x, y, accept);
    if (cell) cell.type = type;
    return cell;
  };
  const market =
    take("market", center.x, center.y + radius * 0.15) ??
    take("market", center.x, center.y, (cell) => cell.city);
  const besideMarket = (cell) => free(cell) && market.neighbors.has(cell.index);
  if (!take("council", center.x + side * 0.02, center.y - radius, besideMarket))
    take("council", center.x, center.y - radius * 0.3);
  if (!take("guild", center.x - side * radius, center.y, besideMarket))
    take("guild", center.x - side * radius * 0.3, center.y);
  take("church", center.x - side * radius * 0.45, center.y - radius * 0.25);
  const rim = (cell) =>
    free(cell) &&
    [...cell.neighbors].some((n) => !cells[n].city && !cells[n].sea);
  if (traits.citadel || plan.development.fortifications)
    take("castle", center.x + side * radius * 0.35, center.y - radius, rim);
  for (let i = 0; i < traits.workshops; i++)
    take(
      "workshops",
      center.x + side * radius * 0.8,
      center.y + radius * (0.25 - i * 0.2),
    );
  if (plan.prosperity >= 0.6)
    take(
      "park",
      center.x + side * radius * 0.1,
      center.y - radius * 0.55,
      (cell) => free(cell) && !rim(cell),
    );
  const tavern =
    nearestCell(
      city,
      coast.bayX - side * 0.08,
      coastY(coast, coast.bayX) - 0.07,
      free,
    ) ??
    nearestCell(
      city,
      coast.bayX,
      coastY(coast, coast.bayX),
      (cell) => cell.type === "harbor",
    );
  if (tavern) tavern.tavern = true;
  for (const cell of city) cell.type ??= "houses";
}

function walkPath(plan, path) {
  const points = path.map((key) => plan.vertices.get(key));
  const edges = [];
  for (let i = 0; i < path.length - 1; i++)
    edges.push(
      plan.graph.get(path[i]).find((link) => link.to === path[i + 1]).edge,
    );
  return { points, edges };
}

function buildNetwork(plan, rng) {
  const { cells, center, radius, bounds, coast, side, graph, vertices } = plan;
  const onBounds = (p) =>
    Math.abs(p.x - bounds.minX) < 1e-6 ||
    Math.abs(p.x - bounds.maxX) < 1e-6 ||
    Math.abs(p.y - bounds.minY) < 1e-6 ||
    Math.abs(p.y - bounds.maxY) < 1e-6;
  const nearestVertex = (x, y, accept) => {
    let best = null;
    for (const [key, p] of vertices) {
      if (!accept(key, p)) continue;
      const distance = Math.hypot(p.x - x, p.y - y);
      if (!best || distance < best.distance) best = { key, distance };
    }
    return best?.key ?? null;
  };
  const links = (key) => graph.get(key) ?? [];

  if (plan.traits.river) {
    const source = nearestVertex(
      center.x + side * 0.12,
      bounds.minY,
      (key, p) => onBounds(p) && p.y < center.y,
    );
    const coastal = new Set(
      [...vertices.keys()].filter(
        (key) =>
          links(key).some((link) => isCoast(link.edge)) &&
          links(key).some(
            (link) =>
              link.edge.cells.length === 2 &&
              link.edge.cells.every((cell) => !cell.sea),
          ),
      ),
    );
    const mouthX = coast.bayX + side * coast.bayWidth * 1.4;
    const mouth = nearestVertex(mouthX, coastY(coast, mouthX), (key) =>
      coastal.has(key),
    );
    const path =
      source &&
      mouth &&
      shortestPath(graph, [source], new Set([mouth]), (link) =>
        link.edge.cells.some((cell) => cell.sea) || link.edge.cells.length < 2
          ? Infinity
          : link.edge.length * (0.6 + link.edge.noise * 0.8),
      );
    if (path) {
      const river = walkPath(plan, path);
      for (const edge of river.edges) edge.river = true;
      plan.rivers.push(river.points);
    }
  }

  const rimVertices = [...vertices.keys()].filter(
    (key) =>
      links(key).some((link) => isRim(link.edge)) &&
      links(key).some((link) => isInterior(link.edge)),
  );
  const gates = [];
  for (const target of [-Math.PI / 2, -Math.PI + 0.3, -0.3]) {
    let best = null;
    for (const key of rimVertices) {
      const p = vertices.get(key);
      const angle = Math.atan2(p.y - center.y, p.x - center.x);
      const difference = Math.abs(
        Math.atan2(Math.sin(angle - target), Math.cos(angle - target)),
      );
      const crowded = gates.some(
        (gate) => Math.hypot(gate.x - p.x, gate.y - p.y) < radius * 0.5,
      );
      if (!crowded && (!best || difference < best.difference))
        best = { key, difference };
    }
    if (best)
      gates.push({
        key: best.key,
        ...vertices.get(best.key),
        direction: target,
      });
  }
  plan.gates = gates;

  const market = cells.find((cell) => cell.type === "market");
  const marketVertices = new Set(market.polygon.map(vertexKey));
  // Streets and roads may follow a riverbank for a stretch to reach a
  // crossing; at a three-way junction a river otherwise blocks them.
  const riverToll = (edge) => (edge.river ? 6 : 1);
  const streetCost = (link) =>
    isInterior(link.edge)
      ? link.edge.length * (0.8 + link.edge.noise * 0.5) * riverToll(link.edge)
      : Infinity;
  const harborVertices = new Set(
    [...vertices.keys()].filter((key) => {
      const p = vertices.get(key);
      return (
        Math.abs(p.x - coast.bayX) < coast.bayWidth * 1.5 &&
        links(key).some(
          (link) =>
            isCoast(link.edge) && link.edge.cells.some((cell) => cell.city),
        )
      );
    }),
  );
  const paths = [];
  for (const gate of gates)
    paths.push(shortestPath(graph, [gate.key], marketVertices, streetCost));
  if (harborVertices.size)
    paths.push(
      shortestPath(graph, [...harborVertices], marketVertices, streetCost),
    );
  for (const path of paths) {
    if (!path) continue;
    const street = walkPath(plan, path);
    for (const edge of street.edges) edge.main = true;
    plan.streets.push(street.points);
  }

  const exits = [
    [center.x + (rng() - 0.5) * 0.3, bounds.minY],
    [bounds.minX, center.y - 0.1],
    [bounds.maxX, center.y - 0.1],
  ];
  gates.forEach((gate, i) => {
    const [x, y] = exits[i];
    const target = nearestVertex(
      x,
      y,
      (key, p) => onBounds(p) && p.y < coastY(coast, p.x) - 0.05,
    );
    const path =
      target &&
      shortestPath(graph, [gate.key], new Set([target]), (link) =>
        link.edge.cells.length < 2
          ? Infinity
          : isCountry(link.edge)
            ? link.edge.length *
              (0.7 + link.edge.noise * 0.6) *
              riverToll(link.edge)
            : isRim(link.edge)
              ? link.edge.length * 4 * riverToll(link.edge)
              : Infinity,
      );
    if (!path) return;
    const road = walkPath(plan, path);
    for (const edge of road.edges) edge.road = true;
    plan.roads.push(road.points);
  });

  if (plan.rivers.length) {
    const riverKeys = new Set(plan.rivers[0].map(vertexKey));
    const crossings = new Set();
    for (const line of [...plan.roads, ...plan.streets])
      for (const point of line) {
        const key = vertexKey(point);
        if (
          riverKeys.has(key) &&
          !crossings.has(key) &&
          !plan.bridges.some(
            (bridge) =>
              Math.hypot(bridge.x - point.x, bridge.y - point.y) < 0.04,
          )
        ) {
          crossings.add(key);
          const index = plan.rivers[0].findIndex((p) => vertexKey(p) === key);
          const a = plan.rivers[0][Math.max(0, index - 1)];
          const b =
            plan.rivers[0][Math.min(plan.rivers[0].length - 1, index + 1)];
          plan.bridges.push({
            x: point.x,
            y: point.y,
            angle: Math.atan2(b.y - a.y, b.x - a.x),
          });
        }
      }
  }
}

function insetFor(plan, cell) {
  return (i, a, b) => {
    const edge = plan.edges.get(edgeKey(a, b));
    if (!edge || edge.cells.length < 2) return 0;
    if (edge.river) return 0.012;
    const coast = isCoast(edge);
    if (cell.city) {
      if (coast) return 0.011;
      if (edge.main) return 0.0068;
      if (isRim(edge)) return plan.walled ? 0.01 : 0.004;
      return 0.0028;
    }
    if (edge.road) return 0.0058;
    if (coast) return 0.004;
    return 0.0012;
  };
}

function addLots(plan, lots, kind, rng) {
  for (const polygon of lots)
    plan.buildings.push({ polygon, kind, tone: rng() });
}

function buildWard(plan, cell, rng) {
  const ward = insetConvex(cell.polygon, insetFor(plan, cell));
  if (ward.length < 3) return;
  cell.ward = ward;
  const centroid = polygonCentroid(ward);
  const fromCenter =
    Math.hypot(centroid.x - plan.center.x, centroid.y - plan.center.y) /
    plan.radius;
  switch (cell.type) {
    case "market": {
      plan.plazas.push({ polygon: ward, kind: "market" });
      plan.wells.push(centroid);
      for (const point of scatter(
        ward,
        0.0095,
        rng,
        (x, y) =>
          Math.hypot(x - centroid.x, y - centroid.y) > 0.012 &&
          edgeDistance(x, y, ward) > 0.005,
      ))
        if (rng() < 0.45)
          plan.stalls.push(rectangle(point.x, point.y, 0.0022, 0.0018));
      plan.anchors.market = centroid;
      return;
    }
    case "council": {
      const civic = insetConvex(ward, () => 0.005);
      if (civic.length < 3) return;
      const court = insetConvex(civic, () => 0.011);
      plan.buildings.push({
        polygon: civic,
        kind: "civic",
        tone: 0.2,
        court: court.length >= 3 ? court : null,
      });
      const north = civic.reduce((best, p) => (p.y < best.y ? p : best));
      plan.towers.push({ x: north.x, y: north.y, r: 0.0065, kind: "civic" });
      plan.flags.push({ x: north.x, y: north.y });
      plan.anchors.council = polygonCentroid(civic);
      return;
    }
    case "guild": {
      let longest = 0;
      ward.forEach((a, i) => {
        const b = ward[(i + 1) % ward.length];
        const c = ward[(longest + 1) % ward.length];
        if (
          Math.hypot(b.x - a.x, b.y - a.y) >
          Math.hypot(c.x - ward[longest].x, c.y - ward[longest].y)
        )
          longest = i;
      });
      const a = ward[longest];
      const b = ward[(longest + 1) % ward.length];
      const parts = splitConvex(
        ward,
        centroid.x,
        centroid.y,
        b.x - a.x,
        b.y - a.y,
        0.004,
      ).sort((p, q) => polygonArea(q) - polygonArea(p));
      const hall = insetConvex(parts[0], () => 0.003);
      if (hall.length >= 3) {
        plan.buildings.push({ polygon: hall, kind: "hall", tone: 0.3 });
        plan.anchors.guild = polygonCentroid(hall);
      }
      if (parts[1])
        addLots(plan, subdivide(parts[1], 1.3e-4, 0.1, rng), "house", rng);
      return;
    }
    case "church": {
      plan.plazas.push({ polygon: ward, kind: "churchyard" });
      const s = clamp(Math.sqrt(polygonArea(ward)) / 0.075, 0.55, 1.15);
      const { x, y } = centroid;
      const parts = [
        rectangle(x, y, 0.024 * s, 0.0068 * s),
        rectangle(x + 0.007 * s, y, 0.0058 * s, 0.017 * s),
        rectangle(x - 0.025 * s, y, 0.0062 * s, 0.0062 * s),
      ].map((part) => clipToConvex(part, ward));
      for (const part of parts)
        if (part.length >= 3)
          plan.buildings.push({ polygon: part, kind: "church", tone: 0.1 });
      plan.apses.push({ x: x + 0.024 * s, y, r: 0.0068 * s });
      for (const point of scatter(
        ward,
        0.007,
        rng,
        (px, py) =>
          Math.abs(py - y) > 0.012 * s || Math.abs(px - x) > 0.032 * s,
      ))
        if (rng() < 0.4) plan.graves.push(point);
      return;
    }
    case "castle": {
      const bailey = insetConvex(ward, () => 0.003);
      if (bailey.length < 3) return;
      plan.innerWalls.push(bailey);
      for (const p of bailey)
        plan.towers.push({ x: p.x, y: p.y, r: 0.0058, kind: "castle" });
      plan.plazas.push({ polygon: bailey, kind: "bailey" });
      const keep = clipToConvex(
        rectangle(centroid.x, centroid.y, 0.011, 0.011),
        bailey,
      );
      if (keep.length >= 3)
        plan.buildings.push({ polygon: keep, kind: "keep", tone: 0.1 });
      plan.flags.push({ x: centroid.x, y: centroid.y - 0.011 });
      return;
    }
    case "park": {
      plan.plazas.push({ polygon: ward, kind: "garden" });
      for (const point of scatter(
        ward,
        0.011,
        rng,
        (x, y) => edgeDistance(x, y, ward) > 0.004,
      ))
        plan.trees.push({
          ...point,
          r: 0.0042 + rng() * 0.0015,
          palm: plan.traits.palms,
        });
      return;
    }
    case "workshops": {
      const lots = subdivide(ward, 3.2e-4, 0.4, rng);
      for (const lot of lots) {
        if (rng() < 0.3) {
          const middle = polygonCentroid(lot);
          plan.yards.push(lot);
          plan.kilns.push({ ...middle, r: 0.0035 });
        } else
          plan.buildings.push({ polygon: lot, kind: "workshop", tone: rng() });
      }
      plan.anchors.workshops ??= centroid;
      return;
    }
    default: {
      const harbor = cell.type === "harbor";
      const minArea =
        harbor && (plan.traits.warehouses || plan.development.warehouses)
          ? 2.6e-4
          : 1e-4 + 1.1e-4 * clamp(fromCenter);
      const lots = subdivide(ward, minArea, harbor ? 0.3 : 0.12, rng);
      const kept = [];
      for (const lot of lots) {
        const middle = polygonCentroid(lot);
        if (
          !harbor &&
          edgeDistance(middle.x, middle.y, ward) > 0.017 &&
          rng() < 0.65
        ) {
          if (rng() < 0.5)
            plan.trees.push({ ...middle, r: 0.0038, palm: plan.traits.palms });
          continue;
        }
        kept.push(lot);
      }
      addLots(
        plan,
        kept,
        harbor && minArea > 2e-4 ? "warehouse" : "house",
        rng,
      );
      if (cell.tavern && kept.length) {
        // The tavern is the lot nearest the water.
        const lot = kept.reduce((best, item) =>
          polygonCentroid(item).y > polygonCentroid(best).y ? item : best,
        );
        plan.anchors.tavern = polygonCentroid(lot);
        plan.signs.push(plan.anchors.tavern);
      }
    }
  }
}

function buildCountryWard(plan, cell, rng) {
  const ward = insetConvex(cell.polygon, insetFor(plan, cell));
  if (ward.length < 3) return;
  cell.ward = ward;
  const centroid = polygonCentroid(ward);
  const roadEdges = cell.polygon
    .map((a, i) =>
      plan.edges.get(edgeKey(a, cell.polygon[(i + 1) % cell.polygon.length])),
    )
    .filter((edge) => edge?.road);
  if (cell.type === "suburb") {
    plan.meadows.push({ polygon: ward, kind: "garden" });
    const lots = subdivide(ward, 1.8e-4, 0.2, rng).filter((lot) => {
      const middle = polygonCentroid(lot);
      return roadEdges.some(
        (edge) => distanceToSegment(middle.x, middle.y, edge.a, edge.b) < 0.022,
      );
    });
    addLots(plan, lots, "house", rng);
    for (const point of scatter(ward, 0.016, rng))
      if (rng() < 0.2)
        plan.trees.push({ ...point, r: 0.004, palm: plan.traits.palms });
    return;
  }
  if (cell.type === "abbey") {
    plan.innerWalls.push(ward);
    plan.meadows.push({ polygon: ward, kind: "garden" });
    const { x, y } = centroid;
    for (const part of [
      rectangle(x, y - 0.008, 0.02, 0.0058),
      rectangle(x + 0.006, y - 0.008, 0.005, 0.014),
      rectangle(x - 0.002, y + 0.011, 0.012, 0.009),
    ]) {
      const clipped = clipToConvex(part, ward);
      if (clipped.length >= 3)
        plan.buildings.push({
          polygon: clipped,
          kind: "church",
          tone: 0.1,
          court: null,
        });
    }
    plan.apses.push({ x: x + 0.02, y: y - 0.008, r: 0.0058 });
    for (const point of scatter(
      ward,
      0.012,
      rng,
      (px, py) => Math.abs(py - y) > 0.024,
    ))
      plan.trees.push({ ...point, r: 0.0042, palm: false, orchard: true });
    return;
  }
  if (cell.type === "woods") {
    plan.woods.push(ward);
    const distance = Math.hypot(
      centroid.x - plan.center.x,
      centroid.y - plan.center.y,
    );
    for (const point of scatter(ward, 0.0105 * (1 + distance * 0.8), rng))
      plan.trees.push({
        ...point,
        r: 0.005 + rng() * 0.0025,
        palm: plan.traits.palms,
      });
    return;
  }
  if (cell.type === "hills") {
    plan.meadows.push({ polygon: ward, kind: "rough" });
    const count = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < count; i++)
      plan.hills.push({
        x: centroid.x + (rng() - 0.5) * 0.05,
        y: centroid.y + (rng() - 0.5) * 0.03,
        w: 0.03 + rng() * 0.025,
      });
    return;
  }
  if (cell.type === "meadow" || cell.type === "marsh") {
    plan.meadows.push({ polygon: ward, kind: cell.type });
    return;
  }
  // Open-field strips run along the parcel's longest side, like ploughed
  // furlongs; each strip is tinted and furrowed on its own.
  let longest = 0;
  ward.forEach((a, i) => {
    const b = ward[(i + 1) % ward.length];
    const c = ward[longest];
    const d = ward[(longest + 1) % ward.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) > Math.hypot(d.x - c.x, d.y - c.y))
      longest = i;
  });
  const a = ward[longest];
  const b = ward[(longest + 1) % ward.length];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const nx = -(b.y - a.y) / length;
  const ny = (b.x - a.x) / length;
  const projections = ward.map((p) => nx * p.x + ny * p.y);
  const top = Math.max(...projections);
  let start = Math.min(...projections);
  while (start < top - 0.004) {
    const end = Math.min(top, start + 0.012 + rng() * 0.014);
    const strip = clipPolygon(
      clipPolygon(ward, nx, ny, end - 0.0006),
      -nx,
      -ny,
      -(start + 0.0006),
    );
    if (strip.length >= 3)
      plan.fields.push({
        polygon: strip,
        angle: Math.atan2(b.y - a.y, b.x - a.x),
        tone: Math.floor(rng() * 4),
        furrows: rng() < 0.65,
      });
    start = end;
  }
}

function buildWalls(plan) {
  if (!plan.walled) return;
  const gateKeys = new Set(plan.gates.map((gate) => gate.key));
  const corners = new Map();
  for (const edge of plan.edges.values()) {
    if (!isRim(edge)) continue;
    plan.walls.push({ a: edge.a, b: edge.b });
    for (const p of [edge.a, edge.b]) corners.set(vertexKey(p), p);
  }
  for (const [key, p] of corners) {
    if (gateKeys.has(key)) continue;
    if (
      plan.towers.some(
        (tower) => Math.hypot(tower.x - p.x, tower.y - p.y) < 0.018,
      )
    )
      continue;
    plan.towers.push({ x: p.x, y: p.y, r: 0.0052, kind: "wall" });
  }
}

function buildHarbor(plan, rng) {
  const { coast } = plan;
  const coastEdges = [...plan.edges.values()].filter(isCoast);
  // Chain the land–sea edges into one shoreline running west to east.
  const adjacency = new Map();
  for (const edge of coastEdges)
    for (const [from, to] of [
      [edge.a, edge.b],
      [edge.b, edge.a],
    ]) {
      const key = vertexKey(from);
      if (!adjacency.has(key)) adjacency.set(key, []);
      adjacency.get(key).push(to);
    }
  const ends = [...adjacency.entries()].filter(([, next]) => next.length === 1);
  const startKey = (ends.length ? ends : [...adjacency.entries()]).reduce(
    (best, entry) =>
      plan.vertices.get(entry[0]).x < plan.vertices.get(best[0]).x
        ? entry
        : best,
  )[0];
  const chain = [plan.vertices.get(startKey)];
  const seen = new Set([startKey]);
  for (;;) {
    const next = (adjacency.get(vertexKey(chain.at(-1))) ?? []).find(
      (p) => !seen.has(vertexKey(p)),
    );
    if (!next) break;
    seen.add(vertexKey(next));
    chain.push(next);
  }
  if (chain[0].x > chain.at(-1).x) chain.reverse();
  plan.coastline = chaikin(chain, 3);

  for (const edge of coastEdges) {
    const land = edge.cells.find((cell) => !cell.sea);
    const sea = edge.cells.find((cell) => cell.sea);
    if (!land.city) continue;
    const mx = (edge.a.x + edge.b.x) / 2;
    const my = (edge.a.y + edge.b.y) / 2;
    if (Math.abs(mx - coast.bayX) > coast.bayWidth * 1.7 || edge.length < 0.02)
      continue;
    let nx = -(edge.b.y - edge.a.y) / edge.length;
    let ny = (edge.b.x - edge.a.x) / edge.length;
    if (nx * (sea.centroid.x - mx) + ny * (sea.centroid.y - my) < 0) {
      nx = -nx;
      ny = -ny;
    }
    const length = 0.022 + rng() * 0.022;
    const half = 0.0034;
    const pier = [
      { x: mx - ny * half - nx * 0.006, y: my + nx * half - ny * 0.006 },
      { x: mx + ny * half - nx * 0.006, y: my - nx * half - ny * 0.006 },
      { x: mx + ny * half + nx * length, y: my - nx * half + ny * length },
      { x: mx - ny * half + nx * length, y: my + nx * half + ny * length },
    ];
    plan.piers.push({
      polygon: pier,
      end: { x: mx + nx * length, y: my + ny * length },
      middle: { x: mx + nx * length * 0.6, y: my + ny * length * 0.6 },
    });
    if (rng() < 0.65)
      plan.ships.push({
        x: mx + nx * length * 0.55 + ny * 0.011,
        y: my + ny * length * 0.55 - nx * 0.011,
        size: 0.75,
        masts: 1 + Math.floor(rng() * 2),
        facing: rng() < 0.5 ? -1 : 1,
      });
  }
  const pier = plan.piers.reduce(
    (best, item) =>
      !best ||
      Math.abs(item.middle.x - coast.bayX) <
        Math.abs(best.middle.x - coast.bayX)
        ? item
        : best,
    null,
  );
  plan.anchors.waterfront = pier
    ? pier.middle
    : { x: coast.bayX, y: coastY(coast, coast.bayX) - 0.004 };
  if (plan.traits.lighthouse) {
    const far = plan.piers.reduce(
      (best, item) =>
        !best ||
        Math.abs(item.end.x - coast.bayX) > Math.abs(best.end.x - coast.bayX)
          ? item
          : best,
      null,
    );
    plan.lighthouse = far
      ? far.end
      : {
          x: coast.bayX + coast.bayWidth,
          y: coastY(coast, coast.bayX + coast.bayWidth),
        };
  }
  const anchored = 2 + plan.development.boats + Math.round(plan.size * 3);
  for (let i = 0, tries = 0; i < anchored && tries < 200; tries++) {
    const inBay = i % 2 === 0;
    const x = inBay
      ? coast.bayX + (rng() - 0.5) * coast.bayWidth * 2.2
      : plan.center.x + (rng() - 0.5) * 1.2;
    const y =
      coastY(coast, x) + (inBay ? 0.03 + rng() * 0.05 : 0.1 + rng() * 0.25);
    if (plan.ships.some((ship) => Math.hypot(ship.x - x, ship.y - y) < 0.05))
      continue;
    plan.ships.push({
      x,
      y,
      size: inBay ? 0.9 : 1.1 + rng() * 0.3,
      masts: 1 + Math.floor(rng() * 3),
      facing: rng() < 0.5 ? -1 : 1,
    });
    i++;
  }
}

function assignCountryside(plan, rng) {
  const { cells, center, radius, traits, side } = plan;
  const country = cells.filter((cell) => !cell.city && !cell.sea);
  for (const cell of country) {
    const distance = Math.hypot(
      cell.centroid.x - center.x,
      cell.centroid.y - center.y,
    );
    const roadside = cell.polygon.some(
      (a, i) =>
        plan.edges.get(edgeKey(a, cell.polygon[(i + 1) % cell.polygon.length]))
          ?.road,
    );
    if (roadside && distance < radius * 1.6) cell.type = "suburb";
  }
  if (traits.abbey) {
    const abbey = nearestCell(
      country,
      center.x + side * radius * 1.55,
      center.y - radius * 0.55,
      (cell) => !cell.type,
    );
    if (abbey) abbey.type = "abbey";
  }
  for (const cell of country) {
    if (cell.type) continue;
    const distance = Math.hypot(
      cell.centroid.x - center.x,
      cell.centroid.y - center.y,
    );
    const roll = rng();
    const upland = cell.centroid.y < center.y - radius - 0.1;
    if (upland && roll < traits.hills * Math.min(1, distance))
      cell.type = "hills";
    else if (roll < 0.62) cell.type = "fields";
    else if (roll < 0.8) cell.type = "woods";
    else cell.type = traits.marsh ? "marsh" : "meadow";
  }
  const fields = country
    .filter((cell) => cell.type === "fields")
    .sort(
      (a, b) =>
        Math.hypot(a.centroid.x - center.x, a.centroid.y - center.y) -
        Math.hypot(b.centroid.x - center.x, b.centroid.y - center.y),
    );
  for (const cell of fields.slice(0, traits.windmills))
    plan.windmills.push({ ...cell.centroid, phase: rng() });
}

export function generateCityPlan(port = {}, options = {}) {
  const name = String(port.name ?? "Unnamed harbor");
  const seed = hashCityName(name);
  const rng = cityRandom(seed);
  const kind = options.kind ?? inferCityKind(port);
  const traits = cityTraits(kind);
  const development = harborDevelopment(options.evolution);
  const prosperity = prosperityLevel(port.prosperity);
  const size = citySize(port.population) * traits.scale;
  const radius = 0.14 + 0.15 * size;
  const coast = {
    base: 0.8,
    amp: 0.014,
    frequency: 7 + rng() * 5,
    phase: rng() * TAU,
    bayX: 0.5 + (rng() - 0.5) * 0.1,
    bayDepth: 0.045 + size * 0.04,
    bayWidth: 0.09 + size * 0.04,
  };
  const plan = {
    name,
    seed,
    kind,
    traits,
    development,
    prosperity,
    size,
    radius,
    coast,
    center: { x: 0.5, y: coastY(coast, 0.5) - radius * 0.78 },
    bounds: { minX: -0.9, minY: -0.35, maxX: 1.9, maxY: 1.45 },
    side: rng() < 0.5 ? -1 : 1,
    walled: traits.walls || development.fortifications,
    buildings: [],
    plazas: [],
    stalls: [],
    wells: [],
    graves: [],
    apses: [],
    kilns: [],
    yards: [],
    towers: [],
    flags: [],
    signs: [],
    walls: [],
    innerWalls: [],
    gates: [],
    streets: [],
    roads: [],
    rivers: [],
    bridges: [],
    fields: [],
    woods: [],
    meadows: [],
    hills: [],
    trees: [],
    windmills: [],
    piers: [],
    ships: [],
    coastline: [],
    lighthouse: null,
    anchors: {},
  };
  buildPatchwork(plan, rng);
  assignWards(plan);
  buildNetwork(plan, rng);
  assignCountryside(plan, rng);
  for (const cell of plan.cells) {
    if (cell.sea) continue;
    if (cell.city) buildWard(plan, cell, rng);
    else buildCountryWard(plan, cell, rng);
  }
  buildWalls(plan);
  buildHarbor(plan, rng);
  // Small towns may lack a ward for every quarter; fall back to the market
  // so every destination still has a place on the plate.
  const fallback = plan.anchors.market ?? plan.center;
  for (const id of CITY_DESTINATIONS) plan.anchors[id] ??= fallback;
  // The patchwork's lookup tables are only needed while building.
  plan.cityCells = plan.cells
    .filter((cell) => cell.city)
    .map((cell) => cell.polygon);
  delete plan.cells;
  delete plan.edges;
  delete plan.graph;
  delete plan.vertices;
  return plan;
}

// Fit the town and its harbor to a plate of the given size in pixels.
export function cityPlateTransform(plan, width, height) {
  const span = plan.radius * 2;
  const scale = Math.min(
    height / (span + 0.32),
    width / (span + 0.4),
    height * 1.5,
  );
  return {
    scale,
    offsetX: width / 2 - plan.center.x * scale,
    offsetY: height / 2 - (plan.center.y + plan.radius * 0.22) * scale,
  };
}

export function cityToScreen(transform, x, y) {
  return {
    x: transform.offsetX + x * transform.scale,
    y: transform.offsetY + y * transform.scale,
  };
}

const overlapArea = (a, b) =>
  Math.max(
    0,
    Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left),
  ) *
  Math.max(
    0,
    Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top),
  );

// The point on a box's edge nearest to an anchor, where its leader attaches.
export function leaderAttachment(box, x, y) {
  return {
    x: Math.max(box.left, Math.min(box.left + box.width, x)),
    y: Math.max(box.top, Math.min(box.top + box.height, y)),
  };
}

function segmentsCross(a, b, c, d) {
  const turn = (p, q, r) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

// Greedy label placement as on an engraved chart: each name is set close to
// its landmark, clear of other names, landmarks, and reserved corners, with
// a short leader that crosses no earlier leader.
export function layoutCityLabels(
  anchors,
  {
    width,
    height,
    sizes = {},
    reserved = [],
    avoid = [],
    margin = 10,
    step = 8,
  } = {},
) {
  const placed = [];
  const leaders = [];
  const result = {};
  const order = [...anchors].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const anchor of order) {
    const size = sizes[anchor.id] ?? { width: 150, height: 44 };
    let best = null;
    const maxLeft = Math.max(margin, width - margin - size.width);
    const maxTop = Math.max(margin, height - margin - size.height);
    for (let left = margin; left <= maxLeft; left += step)
      for (let top = margin; top <= maxTop; top += step) {
        const box = { left, top, width: size.width, height: size.height };
        const end = leaderAttachment(box, anchor.x, anchor.y);
        const length = Math.hypot(end.x - anchor.x, end.y - anchor.y);
        let score = length < 12 ? 400 : length;
        for (const other of [...placed, ...reserved])
          score += overlapArea(box, other) * 4;
        for (const zone of avoid) score += overlapArea(box, zone) * 0.012;
        for (const other of anchors)
          score +=
            overlapArea(box, {
              left: other.x - 12,
              top: other.y - 12,
              width: 24,
              height: 24,
            }) * 8;
        for (const leader of leaders)
          if (segmentsCross(anchor, end, leader.from, leader.to)) score += 600;
        if (!best || score < best.score) best = { score, box, end };
      }
    placed.push(best.box);
    leaders.push({ from: anchor, to: best.end });
    result[anchor.id] = {
      left: Math.round(best.box.left),
      top: Math.round(best.box.top),
      anchor: { x: anchor.x, y: anchor.y },
      end: best.end,
    };
  }
  return result;
}
