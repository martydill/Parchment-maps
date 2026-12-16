import { createWrappedPolygonLookup } from "./geometry.js";

const TAU = Math.PI * 2;
const FOOTPRINTS = [
  { radius: 36, scale: 0.44 },
  { radius: 29, scale: 0.36 },
  { radius: 22, scale: 0.28 },
];

// `onLand` answers whether a point lies on the island, in any wrapped copy.
function discFits(x, y, radius, onLand) {
  if (!onLand(x, y)) return false;
  for (const distance of [radius * 0.55, radius]) {
    for (let sample = 0; sample < 12; sample++) {
      const angle = (sample / 12) * TAU;
      if (
        !onLand(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance)
      )
        return false;
    }
  }
  return true;
}

function coastlineHeading(x, y, polygon, worldWidth) {
  let nearest = null;
  for (let index = 0; index < polygon.length; index++) {
    const [ax, ay] = polygon[index];
    const [bx, by] = polygon[(index + 1) % polygon.length];
    const segmentX = bx - ax;
    const segmentY = by - ay;
    const segmentLengthSquared = segmentX ** 2 + segmentY ** 2;
    const wrap = Math.round((x - (ax + bx) / 2) / worldWidth);
    for (const offset of [wrap - 1, wrap, wrap + 1]) {
      const wrappedAx = ax + offset * worldWidth;
      const projection = Math.max(
        0,
        Math.min(
          1,
          ((x - wrappedAx) * segmentX + (y - ay) * segmentY) /
            (segmentLengthSquared || 1),
        ),
      );
      const dx = wrappedAx + projection * segmentX - x;
      const dy = ay + projection * segmentY - y;
      const distanceSquared = dx ** 2 + dy ** 2;
      if (!nearest || distanceSquared < nearest.distanceSquared)
        nearest = { dx, dy, distanceSquared };
    }
  }
  return Math.atan2(-nearest.dx, nearest.dy);
}

export function planPortIllustration(port, lands, worldWidth) {
  if (!Number.isFinite(port?.x) || !Number.isFinite(port?.y) || worldWidth <= 0)
    return null;
  const land = lands.find(
    (entry) => entry.name === port.land && entry.poly?.length >= 3,
  );
  if (!land) return null;
  const centroidX =
    land.poly.reduce((sum, vertex) => sum + vertex[0], 0) / land.poly.length;
  const centroidY =
    land.poly.reduce((sum, vertex) => sum + vertex[1], 0) / land.poly.length;
  const inlandX =
    centroidX +
    Math.round((port.x - centroidX) / worldWidth) * worldWidth -
    port.x;
  const inlandY = centroidY - port.y;
  const inlandLength = Math.hypot(inlandX, inlandY) || 1;
  // Thousands of candidate discs are tested against the one coastline, so
  // its edges are indexed once rather than walked in full for every sample.
  const onLand = createWrappedPolygonLookup([land.poly], worldWidth);

  for (const { radius, scale } of FOOTPRINTS) {
    for (let distance = 0; distance <= 240; distance += 10) {
      let best = null;
      for (let direction = 0; direction < 24; direction++) {
        const angle = (direction / 24) * TAU;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const x = port.x + dx * distance;
        const y = port.y + dy * distance;
        if (!discFits(x, y, radius, onLand)) continue;
        const alignment = (dx * inlandX + dy * inlandY) / inlandLength;
        if (!best || alignment > best.alignment)
          best = { x, y, scale, distance, alignment };
      }
      if (best) {
        return {
          x: best.x,
          y: best.y,
          scale: best.scale,
          distance: best.distance,
          heading: coastlineHeading(best.x, best.y, land.poly, worldWidth),
        };
      }
    }
  }
  return null;
}

// The bounding box `{ x, y, width, height }` of pixels whose alpha exceeds
// `threshold` in ImageData-like `{ width, height, data }`; null when none do.
export function opaqueBounds(image, threshold = 24) {
  const { width, height, data } = image;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= threshold) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  if (right < 0) return null;
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

// Which heading an atlas plate draws a town at, from candidates
// `{ heading, bounds }` with the chart's own heading first. The chart's
// heading stays unless that leaves the town standing on end (taller than
// wide) and another reads clearly wider.
const PLATE_UPRIGHT_ASPECT = 0.95;
export function choosePlateHeading(candidates = []) {
  const aspect = (candidate) =>
    candidate.bounds.width / Math.max(1, candidate.bounds.height);
  const [chart] = candidates;
  if (!chart) return null;
  if (aspect(chart) >= PLATE_UPRIGHT_ASPECT) return chart;
  const widest = candidates.reduce((best, candidate) =>
    aspect(candidate) > aspect(best) ? candidate : best,
  );
  return aspect(widest) > aspect(chart) * 1.2 ? widest : chart;
}
