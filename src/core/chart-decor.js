// Deterministic generators for the hand-inked chart furniture baked into the
// world map layer: the portolan rhumb web, Catalan wind roses, and the
// physical wear of a surviving
// parchment (foxing, tidelines, wax drips, fold creases, tattered edges).
// Everything here is pure math so the canvas work in rendering.js stays thin.

import { mulberry32 } from "./math.js";

const TAU = Math.PI * 2;

// The classical Mediterranean winds, clockwise from north, as inked around
// the great compass roses of Catalan charts.
export const WIND_ROSE_NAMES = Object.freeze([
  { label: "TRAMONTANA", angle: -Math.PI / 2 },
  { label: "GRECO", angle: -Math.PI / 4 },
  { label: "LEVANTE", angle: 0 },
  { label: "SCIROCCO", angle: Math.PI / 4 },
  { label: "OSTRO", angle: Math.PI / 2 },
  { label: "LIBECCIO", angle: (3 * Math.PI) / 4 },
  { label: "PONENTE", angle: Math.PI },
  { label: "MAESTRO", angle: (-3 * Math.PI) / 4 },
]);

// Rhumb lines alternate between two inks on period charts — vermillion on the
// principal bearings, viridian between them (Benincasa's convention).
export function rhumbInk(index) {
  return index % 2 === 0
    ? { color: "146,44,34", major: true }
    : { color: "44,98,66", major: false };
}

export function rhumbRayAngles(points = 16) {
  if (!Number.isInteger(points) || points < 4 || points > 64) return [];
  return Array.from(
    { length: points },
    (_, index) => -Math.PI / 2 + (index * TAU) / points,
  );
}

function wrappedSeparation(x1, x2, width) {
  const direct = Math.abs(x1 - x2);
  return Math.hypot(Math.min(direct, width - direct), 0);
}

// Choose hidden rhumb centers on open water. The visible compass roses are
// passed in as anchors; period charts scatter additional "blind" centers so
// the bearing lattice covers the whole sea.
export function createRhumbWeb(
  {
    width,
    height,
    margin = 120,
    anchors = [],
    count = 9,
    minRadius = 1900,
    maxRadius = 3000,
    minSeparation = 560,
  },
  isSea,
  seed,
) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    margin * 2 >= height
  )
    return [];
  const rng = mulberry32(seed);
  const centers = anchors.map(([x, y]) => ({
    x,
    y,
    major: true,
    radius: maxRadius,
  }));
  let guard = 0;
  while (centers.length < anchors.length + count && guard++ < 500) {
    const x = rng() * width;
    const y = margin + rng() * (height - margin * 2);
    if (!isSea(x, y)) continue;
    const separated = centers.every(
      (center) =>
        wrappedSeparation(x, center.x, width) >= minSeparation * 0.6 ||
        Math.abs(y - center.y) >= minSeparation * 0.35,
    );
    if (!separated) continue;
    centers.push({
      x,
      y,
      major: false,
      radius: minRadius + rng() * (maxRadius - minRadius),
    });
  }
  return centers;
}

// Torn, deckled north and south sheet edges. Points sweep the edge left to
// right; rare deep "bites" suggest where the skin failed outright.
export function tatteredEdge(seed, { maxDepth = 16, biteDepth = 26 } = {}) {
  const rng = mulberry32(seed);
  const points = [{ u: 0, depth: maxDepth * 0.55 }];
  let u = 0.008;
  while (u < 0.99) {
    points.push({ u, depth: 2 + rng() * maxDepth * 0.5 });
    if (rng() < 0.08) {
      const bite = biteDepth * (0.55 + rng() * 0.45);
      points.push({ u: u + 0.004, depth: bite * 0.5 });
      points.push({ u: u + 0.01, depth: bite });
      points.push({ u: u + 0.02, depth: Math.min(maxDepth, bite * 0.4) });
      u += 0.02;
    }
    u += 0.004 + rng() * 0.012;
  }
  points.push({ u: 1, depth: maxDepth * 0.55 });
  return points;
}

export function edgeDepthAt(points, u) {
  if (!points.length) return 0;
  const clamped = Math.max(0, Math.min(1, u));
  let previous = points[0];
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    if (point.u >= clamped) {
      const span = point.u - previous.u;
      const t = span > 0 ? (clamped - previous.u) / span : 1;
      return previous.depth + (point.depth - previous.depth) * t;
    }
    previous = point;
  }
  return previous.depth;
}

// Foxing: rusty fungal speckle clusters that bloom on old skin, densest in
// the damp margins.
export function foxingClusters(seed, anchors) {
  const rng = mulberry32(seed);
  return anchors.map(({ x, y, spread }) => {
    const speckles = [];
    const count = 7 + Math.floor(rng() * 12);
    for (let index = 0; index < count; index += 1) {
      const angle = rng() * TAU;
      const distance = Math.abs(rng() + rng() - 1) * spread;
      speckles.push({
        dx: Math.cos(angle) * distance,
        dy: Math.sin(angle) * distance * 0.8,
        r: 0.6 + rng() * 2.6,
        alpha: 0.05 + rng() * 0.16,
      });
    }
    return { x, y, speckles };
  });
}

// Water damage leaves tide-stain rings: wobbly concentric contours with a
// darker rim where the moisture repeatedly dried.
export function tidelines({ width, height }, seed, count) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    return [];
  const rng = mulberry32(seed);
  return Array.from({ length: count }, () => {
    const base = 60 + rng() * 150;
    return {
      x: width * (0.12 + rng() * 0.76),
      y: height * (0.12 + rng() * 0.76),
      rings: [base, base * (1.3 + rng() * 0.3), base * (1.7 + rng() * 0.5)],
      lobes: 7 + Math.floor(rng() * 5),
      wobble: 0.06 + rng() * 0.09,
      rotation: rng() * TAU,
    };
  });
}

export function tidelineRingPoints(
  centerX,
  centerY,
  radius,
  lobes,
  wobble,
  rotation,
) {
  const offsets = tidelineRingOffsets(radius, lobes, wobble, rotation);
  return Array.from({ length: offsets.length / 2 }, (_, index) => [
    centerX + offsets[index * 2],
    centerY + offsets[index * 2 + 1],
  ]);
}

// tidelineRingPoints about the origin, as x, y pairs. Each point is its
// centre plus these offsets, so a ring that keeps its shape is placed at a
// new centre without working its trigonometry out again.
export function tidelineRingOffsets(radius, lobes, wobble, rotation) {
  if (radius <= 0 || lobes < 3) return new Float64Array(0);
  const steps = Math.max(24, lobes * 8);
  // As many points as Array.from({ length: steps + 1 }) would make.
  const count = Math.floor(steps + 1) || 0;
  const offsets = new Float64Array(count * 2);
  for (let index = 0; index < count; index++) {
    const angle = rotation + (index / steps) * TAU;
    const r =
      radius *
      (1 +
        wobble * Math.sin(angle * lobes) +
        wobble * 0.5 * Math.cos(angle * (lobes + 3)));
    offsets[index * 2] = Math.cos(angle) * r;
    offsets[index * 2 + 1] = Math.sin(angle) * r;
  }
  return offsets;
}

// Candle wax fell on the chart at some point in its life.
export function waxDrops({ width, height }, seed, count) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    return [];
  const rng = mulberry32(seed);
  return Array.from({ length: count }, () => ({
    x: width * (0.08 + rng() * 0.84),
    y: height * (0.08 + rng() * 0.84),
    r: 5 + rng() * 11,
    alpha: 0.1 + rng() * 0.08,
  }));
}

// A rolled chart carries one vertical fold from storage plus a soft diagonal
// crease where it was once half-opened on a cabin table.
export function foldCreases(width, height, seed) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    return [];
  const rng = mulberry32(seed);
  return [
    {
      x0: width * (0.31 + rng() * 0.08),
      y0: 0,
      cx: width * (0.35 + rng() * 0.06),
      cy: height * (0.4 + rng() * 0.2),
      x1: width * (0.29 + rng() * 0.08),
      y1: height,
    },
    {
      x0: width * (0.66 + rng() * 0.1),
      y0: height * (0.1 + rng() * 0.2),
      cx: width * (0.5 + rng() * 0.2),
      cy: height * (0.55 + rng() * 0.1),
      x1: width * (0.72 + rng() * 0.12),
      y1: height,
    },
  ];
}

// Occasional islands receive a wash of hand-mixed pigment, the way late
// chartmakers tinted Crete green and Cyprus red.
const ISLAND_PIGMENTS = [
  "rgba(126,88,60,.12)",
  "rgba(104,116,80,.12)",
  "rgba(128,78,66,.11)",
  "rgba(94,104,122,.10)",
];

export function islandTint(name, index) {
  if (!name || index % 3 !== 0) return null;
  let hash = index * 31;
  for (const character of String(name))
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return ISLAND_PIGMENTS[hash % ISLAND_PIGMENTS.length];
}

// The chartmaker's signature line beneath the title.
export function cartoucheInscription(homePort, seed = 7) {
  const rng = mulberry32(seed);
  const phrases = [
    `set down at ${homePort} for the Guild of the Open Sea`,
    `drawn at ${homePort} and corrected from many voyages`,
    `composed at ${homePort}, pilot of the encircling world`,
  ];
  return phrases[Math.floor(rng() * phrases.length) % phrases.length];
}

// Placement of the gilded chart furniture, as fractions of the sheet, shared
// by the baked map layer and the live gold-leaf glints drawn over it.
export const COMPASS_ROSES = Object.freeze([
  Object.freeze({ u: 0.36, v: 0.1, radius: 84 }),
  Object.freeze({ u: 0.72, v: 0.13, radius: 70 }),
  Object.freeze({ u: 0.94, v: 0.88, radius: 66 }),
]);
export const COMPASS_HUB_RATIO = 0.09;
// The title cartouche's inner gilt rule, relative to its centre.
export const TITLE_CARTOUCHE = Object.freeze({
  u: 0.08,
  v: 0.08,
  gilt: Object.freeze({ x: -149, y: -46, width: 298, height: 100, radius: 15 }),
});

// Font size at which a line of cartouche lettering fits inside the gilt rule.
// `measure(size)` returns the line's width at that font size; widths scale
// linearly with size, so one measurement at the preferred size is enough.
// The result never grows past `size` nor shrinks below `minSize`.
export function fitLetteringSize(measure, size, maxWidth, minSize = size / 2) {
  const width = measure(size);
  if (!(width > maxWidth) || !(maxWidth > 0)) return size;
  return Math.max(minSize, Math.floor((size * maxWidth * 10) / width) / 10);
}

// Seeded worlds can raise land under the preferred northwestern corner, so
// the cartouche moves to the nearest candidate spot along the chart's top and
// bottom margins whose whole frame (−155…155 × −52…60 around its centre) lies
// on open water. With no such spot it keeps the preferred corner.
export function placeTitleCartouche(isOpenWater, width, height) {
  const preferred = {
    x: width * TITLE_CARTOUCHE.u,
    y: height * TITLE_CARTOUCHE.v,
  };
  const candidates = [];
  for (const v of [TITLE_CARTOUCHE.v, 0.14, 1 - TITLE_CARTOUCHE.v, 0.86])
    for (let u = TITLE_CARTOUCHE.u; u < 1; u += 0.06)
      candidates.push({ x: width * u, y: height * v });
  candidates.sort(
    (a, b) =>
      Math.hypot(a.x - preferred.x, a.y - preferred.y) -
      Math.hypot(b.x - preferred.x, b.y - preferred.y),
  );
  const clear = ({ x, y }) => {
    for (let i = 0; i <= 6; i++)
      for (let j = 0; j <= 3; j++)
        if (!isOpenWater(x - 155 + (310 * i) / 6, y - 52 + (112 * j) / 3))
          return false;
    return true;
  };
  return candidates.find(clear) || preferred;
}
