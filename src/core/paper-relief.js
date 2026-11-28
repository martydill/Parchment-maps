// The chart is a physical sheet: its fibers, fold creases, raised ink, and
// gold leaf all answer the same sun (or moon) that lights the world. Pure
// math only — the canvas work lives in src/paper-relief-rendering.js.

const TAU = Math.PI * 2;

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function normalize3(x, y, z) {
  const length = Math.hypot(x, y, z);
  return length > 0 ? { x: x / length, y: y / length, z: z / length } : null;
}

function seeded(initialSeed) {
  let t = (initialSeed >>> 0) + 0x9e3779b9;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export const PAPER_TILE_SIZE = 128;

// The tile's world footprint divides the world width exactly, so the fiber
// pattern stays continuous when the camera wraps across the meridian.
export function paperTileWorldSize(worldWidth, target = 96) {
  if (!Number.isFinite(worldWidth) || worldWidth <= 0) return target;
  const safeTarget = Number.isFinite(target) && target > 0 ? target : 96;
  const tiles = Math.max(1, Math.round(worldWidth / safeTarget));
  return worldWidth / tiles;
}

// A tileable height field: a few octaves of wrapped value noise for the
// pulp's cockle, plus long laid fibers running roughly along the sheet.
export function paperHeightField(size = PAPER_TILE_SIZE, seed = 1) {
  const n = Math.max(4, Math.floor(finiteOr(size, PAPER_TILE_SIZE)));
  const rng = seeded(finiteOr(seed, 1));
  const heights = new Float32Array(n * n);
  for (const [cells, weight] of [
    [8, 0.18],
    [16, 0.3],
    [32, 0.32],
    [64, 0.2],
  ]) {
    const grid = Float32Array.from({ length: cells * cells }, rng);
    const step = n / cells;
    for (let y = 0; y < n; y++) {
      const gy = y / step;
      const y0 = Math.floor(gy) % cells;
      const y1 = (y0 + 1) % cells;
      const ty = gy - Math.floor(gy);
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) {
        const gx = x / step;
        const x0 = Math.floor(gx) % cells;
        const x1 = (x0 + 1) % cells;
        const tx = gx - Math.floor(gx);
        const sx = tx * tx * (3 - 2 * tx);
        const top =
          grid[y0 * cells + x0] * (1 - sx) + grid[y0 * cells + x1] * sx;
        const bottom =
          grid[y1 * cells + x0] * (1 - sx) + grid[y1 * cells + x1] * sx;
        heights[y * n + x] += (top * (1 - sy) + bottom * sy) * weight;
      }
    }
  }
  // Laid fibers: short raised strands, wrapped at the tile edges.
  const fibers = Math.round(n * 0.6);
  for (let index = 0; index < fibers; index++) {
    const angle = (rng() - 0.5) * 0.7 + (rng() < 0.3 ? Math.PI / 2 : 0);
    const length = n * (0.06 + rng() * 0.16);
    const lift = 0.05 + rng() * 0.08;
    let x = rng() * n;
    let y = rng() * n;
    for (let s = 0; s < length; s++) {
      const ix = ((Math.floor(x) % n) + n) % n;
      const iy = ((Math.floor(y) % n) + n) % n;
      heights[iy * n + ix] += lift;
      x += Math.cos(angle);
      y += Math.sin(angle);
    }
  }
  let min = Infinity;
  let max = -Infinity;
  for (const value of heights) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  const span = max - min || 1;
  for (let index = 0; index < heights.length; index++)
    heights[index] = (heights[index] - min) / span;
  return heights;
}

// The light the sheet receives. By day it is the sun; at night a dim, cool
// moon keeps the fibers faintly visible. Grazing light reveals relief.
export function paperLight(lighting = {}) {
  const daylight = clamp01(finiteOr(lighting.daylight, 1));
  const night = clamp01(finiteOr(lighting.night, 1 - daylight));
  const storm = clamp01(finiteOr(lighting.storm, 0));
  const moon = clamp01(finiteOr(lighting.moon, 0.5));
  const sun = lighting.sunDirection ?? { x: -0.55, y: -0.45, z: 0.7 };
  const direction = normalize3(
    finiteOr(sun.x, -0.55),
    finiteOr(sun.y, -0.45),
    Math.max(0.12, finiteOr(sun.z, 0.7)),
  ) ?? { x: 0, y: 0, z: 1 };
  const sunPart = daylight * (1 - storm * 0.75);
  const moonPart = night * moon * 0.28 * (1 - storm * 0.6);
  const intensity = clamp01(sunPart + moonPart);
  const dusk = clamp01(finiteOr(lighting.dusk, 0));
  const warmth = clamp01(dusk * (1 - storm));
  const moonlit = sunPart + moonPart > 0 ? moonPart / (sunPart + moonPart) : 0;
  return {
    direction,
    intensity,
    grazing: clamp01(1 - direction.z),
    warmth,
    moonlit,
    highlight: [
      Math.round(255 - moonlit * 55),
      Math.round(246 - warmth * 34 - moonlit * 30),
      Math.round(222 - warmth * 92 + moonlit * 22),
    ],
    shadow: [
      Math.round(62 - moonlit * 30),
      Math.round(38 - moonlit * 8),
      Math.round(18 + moonlit * 34),
    ],
  };
}

// The baked tile only changes when the light crosses a bucket boundary, so
// the day/night cycle re-shades it a few times a second at most.
export function paperLightKey(light, buckets = 24) {
  const count = Math.max(4, Math.floor(finiteOr(buckets, 24)));
  const azimuth = Math.atan2(light.direction.y, light.direction.x);
  const a = ((Math.round((azimuth / TAU) * count) % count) + count) % count;
  const e = Math.round(light.grazing * 8);
  const i = Math.round(light.intensity * 10);
  const w = Math.round(light.warmth * 4);
  const m = Math.round(light.moonlit * 4);
  return `${a}:${e}:${i}:${w}:${m}`;
}

// Shades the height field as a translucent overlay: lit slopes add warm
// highlight, slopes turned away add umber shadow, flat paper adds nothing.
export function shadePaperTile(heights, size, light, { relief = 1 } = {}) {
  const n = Math.floor(size);
  const pixels = new Uint8ClampedArray(n * n * 4);
  const strength = clamp01(finiteOr(relief, 1));
  if (!heights || heights.length < n * n || !(strength > 0)) return pixels;
  const { direction: l } = light;
  const bump = 1.4 + light.grazing * 1.8;
  const gain = light.intensity * strength * (0.3 + light.grazing * 0.42);
  const [hr, hg, hb] = light.highlight;
  const [sr, sg, sb] = light.shadow;
  for (let y = 0; y < n; y++) {
    const up = ((y - 1 + n) % n) * n;
    const down = ((y + 1) % n) * n;
    for (let x = 0; x < n; x++) {
      const left = (x - 1 + n) % n;
      const right = (x + 1) % n;
      const dx = (heights[y * n + right] - heights[y * n + left]) * bump;
      const dy = (heights[down + x] - heights[up + x]) * bump;
      const normal = normalize3(-dx, -dy, 1);
      const delta = normal.x * l.x + normal.y * l.y + normal.z * l.z - l.z;
      const alpha = Math.min(0.1, Math.abs(delta) * gain);
      const offset = (y * n + x) * 4;
      if (delta >= 0) {
        pixels[offset] = hr;
        pixels[offset + 1] = hg;
        pixels[offset + 2] = hb;
      } else {
        pixels[offset] = sr;
        pixels[offset + 1] = sg;
        pixels[offset + 2] = sb;
      }
      pixels[offset + 3] = Math.round(alpha * 255);
    }
  }
  return pixels;
}

// The deep storage fold shared by the baked sheet and the live relief.
export function primaryFold(width, height) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    return null;
  return {
    kind: "cubic",
    depth: 1,
    points: [
      [width * 0.49, 0],
      [width * 0.5, height * 0.1],
      [width * 0.47, height * 0.2375],
      [width * 0.5, height],
    ],
  };
}

function bezierPoint(points, t) {
  const u = 1 - t;
  if (points.length === 3) {
    const [a, b, c] = points;
    return [
      u * u * a[0] + 2 * u * t * b[0] + t * t * c[0],
      u * u * a[1] + 2 * u * t * b[1] + t * t * c[1],
    ];
  }
  const [a, b, c, d] = points;
  return [
    u * u * u * a[0] +
      3 * u * u * t * b[0] +
      3 * u * t * t * c[0] +
      t * t * t * d[0],
    u * u * u * a[1] +
      3 * u * u * t * b[1] +
      3 * u * t * t * c[1] +
      t * t * t * d[1],
  ];
}

// A valley fold tilts the two faces toward each other: the face whose slope
// turns to the light brightens, the other darkens. Each sampled segment
// carries its own perpendicular so curved creases shade correctly.
export function foldRelief(fold, light, steps = 18) {
  if (!fold?.points || ![3, 4].includes(fold.points.length)) return [];
  const count = Math.max(2, Math.floor(finiteOr(steps, 18)));
  const tilt = 0.55 * clamp01(finiteOr(fold.depth, 1));
  const l = light.direction;
  const gain = light.intensity * (0.5 + light.grazing * 1.2);
  const segments = [];
  let previous = bezierPoint(fold.points, 0);
  for (let index = 1; index <= count; index++) {
    const point = bezierPoint(fold.points, index / count);
    const tx = point[0] - previous[0];
    const ty = point[1] - previous[1];
    const length = Math.hypot(tx, ty);
    if (length > 0) {
      // Perpendicular pointing to the segment's right-hand side.
      const px = -ty / length;
      const py = tx / length;
      // The right face slopes down toward the crease: its normal leans -p.
      const right = normalize3(-px * tilt, -py * tilt, 1);
      const left = normalize3(px * tilt, py * tilt, 1);
      const shade = (normal) =>
        (normal.x * l.x + normal.y * l.y + normal.z * l.z - l.z) * gain;
      segments.push({
        x0: previous[0],
        y0: previous[1],
        x1: point[0],
        y1: point[1],
        nx: px,
        ny: py,
        right: shade(right),
        left: shade(left),
      });
    }
    previous = point;
  }
  return segments;
}

// Lettering and rose ink stand slightly proud of the sheet. Offsets are in
// world units so the emboss stays one to two screen pixels at any zoom.
export function inkRelief(light, zoom = 1) {
  const scale = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  if (!(light.intensity > 0.04)) return null;
  const horizontal = Math.hypot(light.direction.x, light.direction.y) || 1;
  const pixels = 0.7 + light.grazing * 1.1;
  const distance = pixels / scale;
  const ux = light.direction.x / horizontal;
  const uy = light.direction.y / horizontal;
  const [hr, hg, hb] = light.highlight;
  const [sr, sg, sb] = light.shadow;
  const highlight = clamp01(light.intensity * (0.35 + light.grazing * 0.4));
  const shadow = clamp01(light.intensity * (0.28 + light.grazing * 0.45));
  return {
    highlight: {
      dx: ux * distance,
      dy: uy * distance,
      color: `rgba(${hr},${hg},${hb},${highlight.toFixed(3)})`,
    },
    shadow: {
      dx: -ux * distance,
      dy: -uy * distance,
      color: `rgba(${sr},${sg},${sb},${shadow.toFixed(3)})`,
    },
  };
}

function halfVector(light, point, eye) {
  const view = normalize3(eye.x - point.x, eye.y - point.y, eye.z);
  if (!view) return null;
  const l = light.direction;
  return normalize3(l.x + view.x, l.y + view.y, l.z + view.z);
}

// A domed gilt boss (a compass hub) shows its glint where the surface
// normal meets the half vector between light and eye.
export function domeGlint(center, radius, light, eye, shininess = 24) {
  const h = halfVector(light, center, eye);
  if (!h || !(radius > 0) || !(light.intensity > 0)) return null;
  const spread = Math.hypot(h.x, h.y);
  const reach = Math.min(0.82, spread);
  const scale = spread > 0 ? reach / spread : 0;
  const facing = Math.pow(clamp01(Math.sqrt(1 - reach * reach)), 0.5);
  return {
    x: center.x + h.x * scale * radius,
    y: center.y + h.y * scale * radius,
    intensity: clamp01(
      light.intensity *
        facing *
        (0.55 + light.warmth * 0.45) *
        (1 - light.moonlit * 0.6),
    ),
    radius: radius * Math.max(0.18, 1.6 / Math.sqrt(Math.max(1, shininess))),
  };
}

// Flat, crinkled gold leaf mirrors the light at one point on the sheet; the
// crinkle spreads that mirror spot into a soft sheen that drifts with the
// camera and the hour.
export function leafMirrorPoint(light, eye) {
  const l = light.direction;
  if (!(l.z > 0) || !(eye.z > 0)) return null;
  return {
    x: eye.x + (eye.z * l.x) / l.z,
    y: eye.y + (eye.z * l.y) / l.z,
  };
}

export function leafSheen(point, mirror, light, spread) {
  if (!mirror || !(spread > 0)) return 0;
  const distance = Math.hypot(point.x - mirror.x, point.y - mirror.y);
  return clamp01(
    light.intensity *
      Math.exp(-(distance * distance) / (spread * spread)) *
      (1 - light.moonlit * 0.6),
  );
}

// Nearest point on an axis-aligned rectangle's outline, for placing a sheen
// along a gilt border.
export function nearestOnRectOutline(point, rect) {
  const x = Math.max(rect.x, Math.min(rect.x + rect.width, point.x));
  const y = Math.max(rect.y, Math.min(rect.y + rect.height, point.y));
  const inside =
    point.x > rect.x &&
    point.x < rect.x + rect.width &&
    point.y > rect.y &&
    point.y < rect.y + rect.height;
  if (!inside) return { x, y };
  const distances = [
    { x: rect.x, y: point.y, d: point.x - rect.x },
    { x: rect.x + rect.width, y: point.y, d: rect.x + rect.width - point.x },
    { x: point.x, y: rect.y, d: point.y - rect.y },
    { x: point.x, y: rect.y + rect.height, d: rect.y + rect.height - point.y },
  ];
  distances.sort((a, b) => a.d - b.d);
  return { x: distances[0].x, y: distances[0].y };
}
