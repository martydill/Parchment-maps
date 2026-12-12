// Pigment arithmetic for the watercolour-miniature vessels. Every ship is
// painted the way the chart's islands and sea washes are: thinned colour laid
// over the paper, with pigment pooling darker at each wash's drying edge.

export const WATERCOLOUR_PAPER = Object.freeze([236, 226, 200]);
export const WATERCOLOUR_SEPIA = Object.freeze([72, 52, 34]);

function channelsOf(color) {
  if (Array.isArray(color) && color.length >= 3) return color.slice(0, 3);
  if (typeof color !== "string") return null;
  if (/^#[0-9a-f]{6}$/i.test(color))
    return [1, 3, 5].map((offset) =>
      Number.parseInt(color.slice(offset, offset + 2), 16),
    );
  const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
  return match ? match.slice(1, 4).map(Number) : null;
}

// A livery pigment thinned with water: a fifth of its saturation gone, then
// let down toward the paper by `thin` (0 keeps the colour, 1 is bare paper).
// Colours that cannot be read fall back to the paper itself.
export function watercolourPigment(color, thin = 0.25) {
  const channels = channelsOf(color);
  if (!channels) return [...WATERCOLOUR_PAPER];
  const amount = Math.max(0, Math.min(1, Number(thin) || 0));
  const grey = channels[0] * 0.3 + channels[1] * 0.59 + channels[2] * 0.11;
  return channels.map((value, axis) => {
    const muted = value + (grey - value) * 0.2;
    return Math.round(muted + (WATERCOLOUR_PAPER[axis] - muted) * amount);
  });
}

// The deeper tone of the same pigment where it pools or lies in shade.
export function deepenPigment(channels, amount = 0.72) {
  const k = Math.max(0, Math.min(1, amount));
  return channels.map((value) => Math.round(value * k));
}

export function pigmentStyle(channels, alpha = 1) {
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${channels.map((value) => Math.round(value)).join(",")},${Number(a.toFixed(3))})`;
}

// Andrew's monotone chain. The hull wash covers both the waterline and the
// rail, so the painted side is the hull of their projected outlines.
export function convexHull(points) {
  const sorted = points
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
    .toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = (list) => {
    const out = [];
    for (const point of list) {
      while (out.length >= 2 && cross(out.at(-2), out.at(-1), point) <= 0)
        out.pop();
      out.push(point);
    }
    return out;
  };
  const lower = chain(sorted);
  const upper = chain(sorted.toReversed());
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

// The side of a painted shape that lies in its own shade, as a unit vector
// in map space. Shade falls the way shadows do; overhead or absent sun leaves
// the classic lower-right shade of a printed plate.
export function shadeDirection(lighting) {
  const x = Number(lighting?.shadow?.x) || 0;
  const y = Number(lighting?.shadow?.y) || 0;
  const length = Math.hypot(x, y);
  if (!(length > 0.05)) return [0.6, 0.8];
  return [x / length, y / length];
}

// How strongly the shade glaze reads: soft by day, near nothing at night
// when the whole plate is already dim, and flattened under storm cloud.
export function shadeGlazeAlpha(lighting) {
  const daylight = Math.max(0, Math.min(1, lighting?.daylight ?? 1));
  const storm = Math.max(0, Math.min(1, lighting?.storm ?? 0));
  return Number((0.1 + daylight * 0.26 * (1 - storm * 0.6)).toFixed(3));
}

// Any readable colour as [r, g, b], or null.
export function pigmentChannels(color) {
  return channelsOf(color);
}

export function pigmentHex(channels) {
  return (
    "#" +
    channels
      .slice(0, 3)
      .map((value) =>
        Math.max(0, Math.min(255, Math.round(value)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
