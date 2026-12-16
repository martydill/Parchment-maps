import { createPolygonContainment, pointInPolygon } from "./geometry.js";
import { lcgRandom } from "./math.js";
import { LAND_NAMES } from "../names.js";
import { sculptedRidgeLayers } from "./terrain-detail.js";
import { planRiverDetails } from "./rivers.js";
import { biomeTraits, isBiome } from "./biomes.js";
import { planLandCover } from "./land-cover.js";

const regionalBiomes = new Map([
  ...[
    LAND_NAMES.thrymmSpires,
    LAND_NAMES.rimevault,
    LAND_NAMES.drazhmark,
    LAND_NAMES.stormvaneCrown,
  ].map((name) => [name, "alpine"]),
  ...[LAND_NAMES.veyrAshreach, LAND_NAMES.sivvynIsle].map((name) => [
    name,
    "volcanic",
  ]),
  ...[
    LAND_NAMES.verdantate,
    LAND_NAMES.eoslynKeys,
    LAND_NAMES.vesprynKeys,
    LAND_NAMES.lazulynAtolls,
    LAND_NAMES.kavrelChain,
  ].map((name) => [name, "tropical"]),
  [LAND_NAMES.lunemire, "marsh"],
  [LAND_NAMES.orynthSteppe, "arid"],
  // Old-growth forests: the silk woods of Elderwythe and wooded Orra Vey.
  ...[LAND_NAMES.elderwythe, LAND_NAMES.orraVey].map((name) => [
    name,
    "woodland",
  ]),
  // Vineyards, citrus terraces and olive groves of the warm wine coasts.
  ...[
    LAND_NAMES.mirravelIsles,
    LAND_NAMES.kavrensward,
    LAND_NAMES.sythrenCoast,
  ].map((name) => [name, "mediterranean"]),
  // Haze-bound heath and peat behind the Thornvayle pilots' harbors.
  [LAND_NAMES.thornvayle, "moorland"],
  // Spruce forests of the far eastern march.
  [LAND_NAMES.aurelmarch, "boreal"],
  // Grassland and ironwood savanna of the warm southern march.
  ...[LAND_NAMES.solvyrMarch, LAND_NAMES.mirdIsle].map((name) => [
    name,
    "savanna",
  ]),
  // The whalers' barren southern coast.
  [LAND_NAMES.ossuwhale, "tundra"],
]);

// Accepts a land (whose own `biome` wins) or a land's name.
export function terrainBiome(land) {
  if (land && typeof land === "object")
    return isBiome(land.biome) ? land.biome : terrainBiome(land.name);
  return regionalBiomes.get(land) || "temperate";
}

function polygonArea(poly) {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

function closestCoast(poly, point) {
  let closest = null;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy || 1;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((point.x - a[0]) * dx + (point.y - a[1]) * dy) / lengthSquared,
      ),
    );
    const x = a[0] + dx * t;
    const y = a[1] + dy * t;
    const distance = Math.hypot(x - point.x, y - point.y);
    if (distance < best) {
      best = distance;
      closest = { x, y };
    }
  }
  return { point: closest, distance: best };
}

// Answers whether some coastline edge lies closer than `radius` to a point,
// with the same per-edge distance as closestCoast. Terrain planning asks this
// for thousands of candidate marks per island, so edges are bucketed into
// horizontal bands once and a query only measures the edges whose bounds,
// widened by the radius, reach the point. The slack of one unit keeps float
// rounding from skipping an edge that the full scan would have counted.
function createCoastProximity(poly, bandHeight = 32) {
  const edges = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return {
      a,
      b,
      left: Math.min(a[0], b[0]),
      right: Math.max(a[0], b[0]),
      top: Math.min(a[1], b[1]),
      bottom: Math.max(a[1], b[1]),
    };
  });
  const top = Math.min(...edges.map((edge) => edge.top));
  const bottom = Math.max(...edges.map((edge) => edge.bottom));
  const bandCount = Math.max(1, Math.floor((bottom - top) / bandHeight) + 1);
  const bands = Array.from({ length: bandCount }, () => []);
  const bandOf = (y) =>
    Math.min(bandCount - 1, Math.max(0, Math.floor((y - top) / bandHeight)));
  for (const edge of edges) {
    for (let band = bandOf(edge.top); band <= bandOf(edge.bottom); band++)
      bands[band].push(edge);
  }
  return (point, radius) => {
    const reach = radius + 1;
    const first = Math.floor((point.y - reach - top) / bandHeight);
    const last = Math.floor((point.y + reach - top) / bandHeight);
    for (
      let band = Math.max(0, first);
      band <= Math.min(bandCount - 1, last);
      band++
    ) {
      for (const edge of bands[band]) {
        if (
          point.x < edge.left - reach ||
          point.x > edge.right + reach ||
          point.y < edge.top - reach ||
          point.y > edge.bottom + reach
        )
          continue;
        const { a, b } = edge;
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const lengthSquared = dx * dx + dy * dy || 1;
        const t = Math.max(
          0,
          Math.min(
            1,
            ((point.x - a[0]) * dx + (point.y - a[1]) * dy) / lengthSquared,
          ),
        );
        const x = a[0] + dx * t;
        const y = a[1] + dy * t;
        if (Math.hypot(x - point.x, y - point.y) < radius) return true;
      }
    }
    return false;
  };
}

export function planLandTerrain(poly, seed, mountainous = false) {
  const empty = {
    ranges: [],
    hills: [],
    rivers: [],
    tributaries: [],
    plains: [],
  };
  if (poly.length < 3) return empty;
  const random = lcgRandom(seed);
  const xs = poly.map((point) => point[0]);
  const ys = poly.map((point) => point[1]);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const area = polygonArea(poly);
  const contains = createPolygonContainment(poly);
  const coastWithin = createCoastProximity(poly);
  const sample = (margin) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const x = left + random() * width;
      const y = top + random() * height;
      if (!contains(x, y)) continue;
      if (coastWithin({ x, y }, margin)) continue;
      return { x, y };
    }
    return null;
  };

  const ranges = [];
  const ridgeAngle = random() * Math.PI;
  const rangeCount = mountainous
    ? area > 110000
      ? 2
      : 1
    : area > 240000
      ? 1
      : 0;
  for (let i = 0; i < rangeCount; i++) {
    const center = sample(35);
    if (!center) continue;
    const angle = ridgeAngle + (random() - 0.5) * 0.55;
    const span = Math.min(260, Math.max(65, Math.min(width, height) * 0.5));
    const peaks = [];
    for (let step = -3; step <= 3; step++) {
      const along =
        (step / 3) * span * 0.5 +
        (random() - 0.5) * span * 0.02 * Math.abs(step);
      const across =
        Math.sin(step * 0.85) * span * 0.13 +
        (random() - 0.5) * 7 * Math.abs(step);
      const x = center.x + Math.cos(angle) * along - Math.sin(angle) * across;
      const y = center.y + Math.sin(angle) * along + Math.cos(angle) * across;
      if (pointInPolygon(x, y, poly)) {
        const size = Math.min(
          17 + random() * 19,
          closestCoast(poly, { x, y }).distance * 0.65,
        );
        if (size >= 10) peaks.push({ x, y, size });
      }
    }
    ranges.push({ center, angle, span, peaks });
  }

  const hills = [];
  const hillCount = Math.min(
    20,
    Math.floor(area / (mountainous ? 18000 : 12500)),
  );
  for (let i = 0; i < hillCount; i++) {
    const point = sample(18);
    if (point) hills.push({ ...point, size: 18 + random() * 22 });
  }

  const rivers = [];
  const tributaries = [];
  const riverCount = area > 45000 ? (area > 210000 ? 2 : 1) : 0;
  for (let i = 0; i < riverCount; i++) {
    const source = ranges[i]?.center || sample(45);
    if (!source) continue;
    const coast = closestCoast(poly, source);
    if (coast.distance < 45) continue;
    const dx = coast.point.x - source.x;
    const dy = coast.point.y - source.y;
    const length = Math.hypot(dx, dy);
    const bend =
      (random() < 0.5 ? -1 : 1) *
      Math.min(45, length * (0.18 + random() * 0.1));
    const points = [source];
    // The disk bounded by the nearest coastline is entirely inland. These
    // control points stay in that disk, including their smoothed river curve.
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      const meander = Math.sin(t * Math.PI * 2) * bend;
      points.push({
        x: source.x + dx * t - (dy / length) * meander,
        y: source.y + dy * t + (dx / length) * meander,
      });
    }
    rivers.push([...points, coast.point]);
    for (const [branch, side] of [
      [2, 1],
      [3, -1],
    ]) {
      // Midpoints are exact endpoints on the rendered quadratic curve.
      const join = {
        x: (points[branch].x + points[branch + 1].x) / 2,
        y: (points[branch].y + points[branch + 1].y) / 2,
      };
      const controls = [
        [0.06, 0.42],
        [0.18, 0.28],
        [0.3, 0.33],
      ];
      tributaries.push([
        ...controls.map(([along, across]) => ({
          x: source.x + dx * along - dy * across * side,
          y: source.y + dy * along + dx * across * side,
        })),
        join,
      ]);
    }
  }

  const plains = [];
  const plainCount = Math.min(90, Math.floor(area / 5000));
  for (let i = 0; i < plainCount; i++) {
    const point = sample(12);
    if (!point) continue;
    if (
      ranges.some(
        (range) =>
          Math.hypot(point.x - range.center.x, point.y - range.center.y) < 75,
      )
    )
      continue;
    plains.push({ ...point, angle: (random() - 0.5) * 0.35 });
  }

  return { ranges, hills, rivers, tributaries, plains };
}

// Artwork is planned in an island's unwrapped coordinate system. Translating
// the island and its clearings translates every mark without changing its art.
export function planTerrainIllustration(
  poly,
  seed,
  { mountainous = false, biome = "temperate", clearings = [] } = {},
) {
  const terrain = planLandTerrain(poly, seed, mountainous);
  const riverDetails = planRiverDetails(
    poly,
    terrain.rivers,
    terrain.tributaries,
    clearings,
  );
  const result = {
    ...terrain,
    riverDetails,
    biome,
    ridges: [],
    groves: [],
    cover: [],
  };
  if (poly.length < 3 || polygonArea(poly) < 300) return result;
  const random = lcgRandom(seed + 7919);
  const clear = (point, radius) =>
    riverDetails.settlements.every(
      (house) =>
        Math.hypot(point.x - house.x, point.y - house.y) >
        radius + house.size * 2,
    ) &&
    clearings.every(
      (zone) =>
        ((point.x - zone.x) / (zone.rx + radius)) ** 2 +
          ((point.y - zone.y) / (zone.ry + radius)) ** 2 >
        1,
    );
  const contains = createPolygonContainment(poly);
  const coastWithin = createCoastProximity(poly);
  const inland = (point, radius) =>
    contains(point.x, point.y) &&
    !coastWithin(point, radius) &&
    clear(point, radius);

  // Preserve the geographic relief, but leave cartographic lettering and
  // harbor approaches free of tall silhouettes and ridge hatching.
  result.ranges = terrain.ranges.map((range) => ({
    ...range,
    peaks: range.peaks.filter((peak) => clear(peak, peak.size * 1.2)),
  }));
  result.hills = terrain.hills.filter((hill) => inland(hill, hill.size * 1.2));
  result.plains = terrain.plains.filter((plain) => inland(plain, 16));
  for (const range of result.ranges) {
    for (let i = 1; i < range.peaks.length; i++) {
      const a = range.peaks[i - 1],
        b = range.peaks[i];
      const width = Math.min(a.size, b.size) * 0.55;
      const steps = Math.max(
        2,
        Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6),
      );
      const spine = Array.from({ length: steps + 1 }, (_, j) => ({
        x: a.x + ((b.x - a.x) * j) / steps,
        y: a.y + ((b.y - a.y) * j) / steps,
      }));
      if (spine.every((point) => inland(point, width))) {
        const ridge = { a, b, width };
        ridge.layers = sculptedRidgeLayers(ridge).filter((layer) => {
          const points = [...layer.spine, ...layer.foot];
          return points.every((a, index) => {
            const b = points[(index + 1) % points.length];
            const steps = Math.max(
              1,
              Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4),
            );
            for (let step = 0; step <= steps; step++) {
              const t = step / steps;
              if (
                !inland(
                  { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
                  3,
                )
              )
                return false;
            }
            return true;
          });
        });
        result.ridges.push(ridge);
      }
    }
  }

  const traits = biomeTraits(biome);
  const xs = poly.map(([x]) => x),
    ys = poly.map(([, y]) => y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const width = Math.max(...xs) - left,
    height = Math.max(...ys) - top;
  const peaks = result.ranges.flatMap((range) => range.peaks);
  const trees = [];
  const waterways = [...terrain.rivers, ...terrain.tributaries];
  const byRiver = (point, margin) =>
    waterways.some((river) =>
      river.slice(1).some((b, i) => {
        const a = river[i],
          dx = b.x - a.x,
          dy = b.y - a.y;
        const t = Math.max(
          0,
          Math.min(
            1,
            ((point.x - a.x) * dx + (point.y - a.y) * dy) /
              (dx * dx + dy * dy || 1),
          ),
        );
        return (
          Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t) < margin
        );
      }),
    );
  // Dry, ash-covered and treeless regions get dunes, scree and lichen instead
  // of tree symbols; forested biomes plant more and larger groves.
  const count = Math.min(
    traits.groveCap ?? 9,
    Math.floor((polygonArea(poly) * traits.groves) / 18000),
  );
  const groveTrees = traits.groveTrees ?? 28;
  const spacing = traits.treeSpacing ?? 0.55;
  for (let groveIndex = 0; groveIndex < count; groveIndex++) {
    const radius = 26 + random() * 35;
    let center = null;
    for (let attempt = 0; attempt < 50; attempt++) {
      const point = { x: left + random() * width, y: top + random() * height };
      if (
        !inland(point, 20) ||
        result.groves.some(
          (grove) =>
            Math.hypot(point.x - grove.x, point.y - grove.y) <
            radius + grove.radius * 0.6,
        )
      )
        continue;
      center = point;
      break;
    }
    if (!center) continue;
    const grove = { ...center, radius, trees: [] };
    for (
      let attempt = 0;
      attempt < 100 && grove.trees.length < groveTrees;
      attempt++
    ) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * radius;
      const size = 7 + random() * 7;
      const point = {
        x: center.x + Math.cos(angle) * distance,
        y: center.y + Math.sin(angle) * distance * 0.7,
      };
      if (
        !inland(point, size * 1.5) ||
        byRiver(point, size + 5) ||
        peaks.some(
          (peak) =>
            Math.hypot(point.x - peak.x, point.y - peak.y) <
            peak.size * 1.6 + size,
        ) ||
        trees.some(
          (tree) =>
            Math.hypot(point.x - tree.x, point.y - tree.y) <
            (tree.size + size) * spacing,
        )
      )
        continue;
      const tree = { ...point, size, variant: random() };
      grove.trees.push(tree);
      trees.push(tree);
    }
    if (grove.trees.length) result.groves.push(grove);
  }
  result.cover = planLandCover(poly, seed + 15013, biome, {
    clear,
    peaks: [...peaks, ...result.hills],
    groves: result.groves,
    waterways,
  });
  return result;
}

// Every peak and tree of an illustrated terrain, tagged by kind and ordered
// back to front so nearer silhouettes are drawn over farther ones.
export function terrainSilhouettes(terrain) {
  return [
    ...terrain.ranges.flatMap((range) =>
      range.peaks.map((peak) => ({ ...peak, kind: "peak" })),
    ),
    ...terrain.groves.flatMap((grove) =>
      grove.trees.map((tree) => ({ ...tree, kind: "tree" })),
    ),
  ].sort((a, b) => a.y - b.y);
}
