import { clamp, mulberry32 } from "./math.js";

// Wide, overlapping reveal bands avoid a sudden change of map vocabulary.
export function labelZoomOpacity(zoom, tier) {
  const bands = {
    sea: [0.55, 0.76],
    region: [0.72, 1.02],
    port: [0.88, 1.2],
    detail: [1.15, 1.46],
  };
  const [start, end] = bands[tier];
  const t = clamp((zoom - start) / (end - start), 0, 1);
  return t * t * (3 - 2 * t);
}

// What cached lettering depends on, in steps below a visible change: each
// tier's zoom fade in 1/64 of its opacity, and the emboss (from inkRelief in
// paper-relief.js) in quarter screen pixels of offset, 1/32 of opacity and
// fours of each color channel. `scale` is screen pixels per world unit.
export function letteringKey(zoom, relief = null, scale = 1) {
  const fades = ["region", "sea"].map((tier) =>
    Math.round(labelZoomOpacity(zoom, tier) * 64),
  );
  if (!relief) return fades.join(":");
  const offset = (value) => Math.round(value * scale * 4);
  const ink = (color) =>
    (color.match(/[\d.]+/g) ?? [])
      .map((value, channel) =>
        Math.round(Number(value) * (channel < 3 ? 0.25 : 32)),
      )
      .join(",");
  return [
    ...fades,
    offset(relief.highlight.dx),
    offset(relief.highlight.dy),
    ink(relief.highlight.color),
    ink(relief.shadow.color),
  ].join(":");
}

// A shallow parabola with a horizontal midpoint tangent, rotated as one
// landform. The center stays fixed as tracking or font metrics change.
export function letteringPoint(path, t) {
  const u = (t - 0.5) * path.span;
  const v = path.bend * (4 * (t - 0.5) ** 2);
  const cos = Math.cos(path.angle);
  const sin = Math.sin(path.angle);
  return {
    x: path.x + u * cos - v * sin,
    y: path.y + u * sin + v * cos,
    angle: path.angle + Math.atan2(8 * path.bend * (t - 0.5), path.span),
  };
}

// Place glyph centers by distance along the curve, rather than uniform t:
// wide letters and narrow letters retain the same optical tracking.
export function layoutPathGlyphs(widths, path) {
  if (!widths.length || path.span <= 0) return [];
  const samples = [{ ...letteringPoint(path, 0), distance: 0 }];
  for (let index = 1; index <= 64; index++) {
    const point = letteringPoint(path, index / 64);
    const previous = samples[index - 1];
    samples.push({
      ...point,
      distance:
        previous.distance +
        Math.hypot(point.x - previous.x, point.y - previous.y),
    });
  }
  const length = samples[64].distance;
  const inkWidth = widths.reduce((sum, width) => sum + width, 0);
  if (inkWidth > length) return [];
  const tracking =
    widths.length > 1 ? (length - inkWidth) / (widths.length - 1) : 0;
  let cursor = widths.length === 1 ? (length - inkWidth) / 2 : 0;
  return widths.map((width) => {
    const distance = cursor + width / 2;
    cursor += width + tracking;
    let index = 1;
    while (index < 64 && samples[index].distance < distance) index++;
    const before = samples[index - 1].distance;
    const fraction = (distance - before) / (samples[index].distance - before);
    return letteringPoint(path, (index - 1 + fraction) / 64);
  });
}

// Follow the long axis of the actual island, while keeping lettering upright.
export function regionalLettering(poly, center) {
  let xx = 0,
    yy = 0,
    xy = 0;
  for (const [x, y] of poly) {
    xx += (x - center.x) ** 2;
    yy += (y - center.y) ** 2;
    xy += (x - center.x) * (y - center.y);
  }
  const angle = clamp(Math.atan2(2 * xy, xx - yy) / 2, -0.5, 0.5);
  const along = poly.map(
    ([x, y]) =>
      (x - center.x) * Math.cos(angle) + (y - center.y) * Math.sin(angle),
  );
  return {
    ...center,
    angle,
    span: clamp((Math.max(...along) - Math.min(...along)) * 0.58, 100, 620),
    bend: -8,
  };
}

// A quill holds ink for a handful of letters: each dip starts dark and the
// stroke thins toward the next dip. Seeded, so a name never flickers.
export function penInkDensity(count, seed = 1) {
  const random = mulberry32(seed >>> 0 || 1);
  const densities = [];
  let length = 0;
  let left = 0;
  for (let index = 0; index < count; index++) {
    if (left <= 0) {
      length = 4 + Math.floor(random() * 5);
      left = length;
    }
    const spent = (length - left) / length;
    const jitter = (random() - 0.5) * 0.08;
    densities.push(clamp(1 - 0.36 * spent + jitter, 0.55, 1));
    left--;
  }
  return densities;
}

const MINOR_WORDS = new Set(["of", "the", "and", "a", "an", "in", "on"]);

// Old charts letter water in a flowing italic hand with lower-case letters,
// keeping roman capitals for land. "THE SEA OF WHISPERS" → "The Sea of Whispers".
export function italicLettering(text) {
  return String(text)
    .toLowerCase()
    .split(" ")
    .map((word, index) =>
      word && (index === 0 || !MINOR_WORDS.has(word))
        ? word[0].toUpperCase() + word.slice(1)
        : word,
    )
    .join(" ");
}

// Pen swashes trailing off both ends of a lettering ribbon: each tucks in
// under the baseline, sweeps outward along the ribbon, and curls back up.
// Returned as cubic Bézier segments in world space.
export function swashFlourishes(path, size) {
  return [0, 1].map((end) => {
    const point = letteringPoint(path, end);
    const sign = end ? 1 : -1;
    const dx = Math.cos(point.angle) * sign;
    const dy = Math.sin(point.angle) * sign;
    // Screen-down normal of the ribbon (canvas y grows downward).
    const nx = -Math.sin(point.angle);
    const ny = Math.cos(point.angle);
    const at = (along, across) => ({
      x: point.x + dx * size * along + nx * size * across,
      y: point.y + dy * size * along + ny * size * across,
    });
    return {
      from: at(-0.15, 0.45),
      c1: at(1.5, 0.75),
      c2: at(2.4, -0.55),
      to: at(1.55, -0.2),
      tail: { c1: at(1.05, 0.05), c2: at(1.3, 0.4), to: at(1.75, 0.3) },
    };
  });
}
