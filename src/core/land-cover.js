import { createPolygonContainment } from "./geometry.js";
import { lcgRandom } from "./math.js";
import { biomeTraits } from "./biomes.js";

// How each land-cover kind lays out its engraved marks. Grid kinds follow the
// patch's orientation like surveyed parcels; scattered kinds are jittered.
// `open` kinds keep clear of peaks and groves; canopy kinds may sit beneath.
export const LAND_COVER_LAYOUTS = Object.freeze({
  fields: { layout: "grid", du: 15, dv: 10, open: true },
  paddies: { layout: "grid", du: 12, dv: 9, open: true },
  vineyard: { layout: "grid", du: 6, dv: 9, open: true },
  orchard: { layout: "grid", du: 11, dv: 10, open: true },
  terraces: { layout: "rings", spacing: 9, open: true },
  meadow: { layout: "scatter", spacing: 12 },
  heath: { layout: "scatter", spacing: 8 },
  forest: { layout: "scatter", spacing: 9 },
  jungle: { layout: "scatter", spacing: 8 },
  taiga: { layout: "scatter", spacing: 8 },
  scrub: { layout: "scatter", spacing: 10 },
  grassland: { layout: "scatter", spacing: 10 },
  dunes: { layout: "scatter", spacing: 15 },
  saltpan: { layout: "scatter", spacing: 13, open: true },
  bog: { layout: "scatter", spacing: 14 },
  lava: { layout: "scatter", spacing: 12, open: true },
  ash: { layout: "scatter", spacing: 7 },
  snowfield: { layout: "scatter", spacing: 15 },
  lichen: { layout: "scatter", spacing: 9 },
});

export const MAX_LAND_COVER_PATCHES = 24;
export const MAX_LAND_COVER_MARKS = 180;
const PATCH_AREA = 15000;
const OUTLINE_POINTS = 14;

function polygonArea(poly) {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

// Buckets coastline edges on a grid, so "is the coast within this margin?"
// tests only the few edges near a point instead of the whole outline.
function createCoastIndex(poly, cell = 24) {
  const buckets = new Map();
  const key = (gx, gy) => gx * 100003 + gy;
  poly.forEach(([x1, y1], index) => {
    const [x2, y2] = poly[(index + 1) % poly.length];
    const edge = { x1, y1, dx: x2 - x1, dy: y2 - y1 };
    edge.lengthSquared = edge.dx * edge.dx + edge.dy * edge.dy || 1;
    for (
      let gx = Math.floor(Math.min(x1, x2) / cell);
      gx <= Math.floor(Math.max(x1, x2) / cell);
      gx++
    )
      for (
        let gy = Math.floor(Math.min(y1, y2) / cell);
        gy <= Math.floor(Math.max(y1, y2) / cell);
        gy++
      ) {
        const bucket = buckets.get(key(gx, gy));
        if (bucket) bucket.push(edge);
        else buckets.set(key(gx, gy), [edge]);
      }
  });
  return (x, y, margin) => {
    for (
      let gx = Math.floor((x - margin) / cell);
      gx <= Math.floor((x + margin) / cell);
      gx++
    )
      for (
        let gy = Math.floor((y - margin) / cell);
        gy <= Math.floor((y + margin) / cell);
        gy++
      ) {
        const bucket = buckets.get(key(gx, gy));
        if (!bucket) continue;
        for (const edge of bucket) {
          const t = Math.max(
            0,
            Math.min(
              1,
              ((x - edge.x1) * edge.dx + (y - edge.y1) * edge.dy) /
                edge.lengthSquared,
            ),
          );
          if (
            Math.hypot(edge.x1 + edge.dx * t - x, edge.y1 + edge.dy * t - y) <
            margin
          )
            return true;
        }
      }
    return false;
  };
}

function polylineSegments(lines) {
  return lines.flatMap((line) =>
    line.slice(1).map((b, i) => ({ a: line[i], b })),
  );
}

// Segments that pass within `radius` of a point, for cheap per-mark tests.
function segmentsNear(segments, point, radius) {
  return segments.filter(({ a, b }) => {
    const left = Math.min(a.x, b.x) - radius;
    const right = Math.max(a.x, b.x) + radius;
    const top = Math.min(a.y, b.y) - radius;
    const bottom = Math.max(a.y, b.y) + radius;
    return (
      point.x >= left && point.x <= right && point.y >= top && point.y <= bottom
    );
  });
}

function nearSegments(point, segments, margin) {
  return segments.some(({ a, b }) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((point.x - a.x) * dx + (point.y - a.y) * dy) /
          (dx * dx + dy * dy || 1),
      ),
    );
    return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t) < margin;
  });
}

function pickKind(cover, zone, random) {
  const weights = cover.map(([, weight, prefers]) => {
    if (!prefers || zone === "neutral") return weight;
    return weight * (prefers === zone ? 3 : 0.25);
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = random() * total;
  let index = 0;
  while (index < cover.length - 1 && roll >= weights[index])
    roll -= weights[index++];
  return cover[index][0];
}

function blobOutline(x, y, rx, ry, angle, random) {
  const phaseA = random() * Math.PI * 2;
  const phaseB = random() * Math.PI * 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return Array.from({ length: OUTLINE_POINTS }, (_, i) => {
    const theta = (i / OUTLINE_POINTS) * Math.PI * 2;
    const r =
      1 +
      Math.sin(theta * 3 + phaseA) * 0.16 +
      Math.sin(theta * 5 + phaseB) * 0.08 +
      (random() - 0.5) * 0.1;
    const u = Math.cos(theta) * rx * r;
    const v = Math.sin(theta) * ry * r;
    return { x: x + u * cos - v * sin, y: y + u * sin + v * cos };
  });
}

function layoutMarks(patch, spec, random, accept) {
  const { x, y, rx, ry, angle, outline } = patch;
  const ring = outline.map((point) => [point.x, point.y]);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const toWorld = (u, v) => ({
    x: x + u * cos - v * sin,
    y: y + u * sin + v * cos,
  });
  // Coarsen spacing on broad patches so every patch stays within budget.
  const area = Math.PI * rx * ry * 1.1;
  const marks = [];
  const inRing = createPolygonContainment(ring);
  const keep = (mark) => {
    if (marks.length >= MAX_LAND_COVER_MARKS) return;
    if (!inRing(mark.x, mark.y)) return;
    if (!accept(mark)) return;
    marks.push(mark);
  };
  if (spec.layout === "rings") {
    // Contours follow the patch's own irregular outline, stepping inward.
    const steps = Math.max(2, Math.floor(Math.min(rx, ry) / spec.spacing));
    const budget = MAX_LAND_COVER_MARKS / steps;
    for (let k = 1; k <= steps; k++) {
      const f = (k - 0.35) / steps;
      const contour = outline.map((point) => ({
        x: x + (point.x - x) * f,
        y: y + (point.y - y) * f,
      }));
      const edges = contour.map((a, i) => {
        const b = contour[(i + 1) % contour.length];
        return { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) };
      });
      const perimeter = edges.reduce((sum, edge) => sum + edge.length, 0);
      const count = Math.max(
        4,
        Math.min(budget, Math.floor(perimeter / (spec.spacing * 1.4))),
      );
      const step = perimeter / count;
      let along = random() * step;
      for (const { a, b, length } of edges) {
        while (along < length) {
          const t = along / length;
          keep({
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            s: Math.min(spec.spacing * 1.2, step * 0.85),
            a: Math.atan2(b.y - a.y, b.x - a.x),
            t: random(),
          });
          along += step;
        }
        along -= length;
      }
    }
    return marks;
  }
  if (spec.layout === "grid") {
    const scale = Math.max(
      1,
      Math.sqrt(area / (spec.du * spec.dv) / MAX_LAND_COVER_MARKS),
    );
    const du = spec.du * scale;
    const dv = spec.dv * scale;
    for (let v = -ry * 1.2 + dv / 2; v < ry * 1.2; v += dv) {
      // Alternate rows shift a little, as parcels do along old lanes.
      const shift = (random() - 0.5) * du * 0.6;
      for (let u = -rx * 1.2 + du / 2; u < rx * 1.2; u += du) {
        keep({
          ...toWorld(u + shift, v),
          s: du,
          h: dv,
          a: angle,
          t: random(),
        });
      }
    }
    return marks;
  }
  const spacing = Math.max(
    spec.spacing,
    Math.sqrt(area / MAX_LAND_COVER_MARKS),
  );
  for (let v = -ry * 1.2; v < ry * 1.2; v += spacing * 0.87) {
    for (let u = -rx * 1.2; u < rx * 1.2; u += spacing) {
      const t = random();
      keep({
        ...toWorld(
          u + (random() - 0.5) * spacing * 0.8,
          v + (random() - 0.5) * spacing * 0.8,
        ),
        s: spacing * (0.55 + t * 0.4),
        a: (random() - 0.5) * 0.6,
        t,
      });
    }
  }
  return marks;
}

// Regional land cover: farmland, heaths, bogs, dunes, lava fields and the like,
// planned in the island's unwrapped coordinates. Patches add variety inside a
// biome; their marks stay inland, off rivers and out of harbor clearings.
export function planLandCover(
  poly,
  seed,
  biome = "temperate",
  { clear = () => true, peaks = [], groves = [], waterways = [] } = {},
) {
  if (poly.length < 3) return [];
  const area = polygonArea(poly);
  if (area < 2500) return [];
  const rivers = polylineSegments(waterways);
  const coastWithin = createCoastIndex(poly);
  const onLand = createPolygonContainment(poly);
  const isInland = (point, margin) =>
    onLand(point.x, point.y) &&
    !coastWithin(point.x, point.y, margin) &&
    clear(point, margin);
  const random = lcgRandom(seed);
  const { cover } = biomeTraits(biome);
  const xs = poly.map(([x]) => x);
  const ys = poly.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const count = Math.max(
    1,
    Math.min(MAX_LAND_COVER_PATCHES, Math.floor(area / PATCH_AREA)),
  );
  const maxRadius = Math.max(14, Math.min(110, Math.min(width, height) * 0.42));
  const patches = [];
  for (let index = 0; index < count; index++) {
    const rx = Math.min(maxRadius, 50 + random() * 60);
    const ry = rx * (0.55 + random() * 0.3);
    let center = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      const point = { x: left + random() * width, y: top + random() * height };
      if (!isInland(point, Math.min(18, ry * 0.5))) continue;
      if (
        patches.some(
          (patch) =>
            Math.hypot(point.x - patch.x, point.y - patch.y) <
            (rx + patch.rx) * 0.62,
        )
      )
        continue;
      center = point;
      break;
    }
    if (!center) continue;
    const nearPeak = peaks.some(
      (peak) => Math.hypot(center.x - peak.x, center.y - peak.y) < 130,
    );
    const lowland =
      coastWithin(center.x, center.y, 60) || nearSegments(center, rivers, 40);
    const zone = nearPeak ? "upland" : lowland ? "lowland" : "neutral";
    const kind = pickKind(cover, zone, random);
    const spec = LAND_COVER_LAYOUTS[kind];
    const angle = (random() - 0.5) * Math.PI;
    const patch = {
      kind,
      x: center.x,
      y: center.y,
      rx,
      ry,
      angle,
      outline: blobOutline(center.x, center.y, rx, ry, angle, random),
    };
    // A patch wholly inside its coast-distance disk needs no per-mark coast
    // test; only river segments that can reach the patch are tested.
    const extent = Math.max(rx, ry) * 1.35;
    const reachMax = Math.max(spec.du ?? 0, spec.spacing ?? 0) * 2;
    const coastClear = !coastWithin(center.x, center.y, extent + reachMax + 3);
    const nearbyRivers = segmentsNear(rivers, center, extent + reachMax + 5);
    patch.marks = layoutMarks(patch, spec, random, (mark) => {
      const reach = (mark.s ?? 6) * 0.5;
      const margin = Math.max(3, reach);
      if (coastClear ? !clear(mark, margin) : !isInland(mark, margin))
        return false;
      if (nearSegments(mark, nearbyRivers, 5 + reach)) return false;
      if (!spec.open) return true;
      return (
        peaks.every(
          (peak) =>
            Math.hypot(mark.x - peak.x, mark.y - peak.y) >
            peak.size * 1.4 + reach,
        ) &&
        groves.every(
          (grove) =>
            Math.hypot(mark.x - grove.x, mark.y - grove.y) >
            grove.radius * 0.85 + reach,
        )
      );
    });
    if (patch.marks.length) patches.push(patch);
  }
  return patches;
}
