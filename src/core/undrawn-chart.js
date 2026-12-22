// The parts of the chart nobody has sailed yet: a bare sheet with a surveyor's
// pencil guess at the coasts. Pure geometry and numbers; the canvas work is in
// undrawn-chart-rendering.js.

import { clamp01, lcgRandom, smoothstep } from "./math.js";
import { shorelineEdge } from "./shoreline.js";

// How long paint takes to soak most of the way into newly charted paper.
const SOAK_MS = 900;

// The share of the way the painted area moves toward the charted area after
// `elapsed` milliseconds. Frame rate does not change how fast paint soaks in.
export function soakStep(elapsed) {
  if (!(elapsed > 0)) return 0;
  return 1 - Math.exp(-elapsed / SOAK_MS);
}

// Bare parchment and pencil lead for the light of the hour. The scene's own
// night wash still goes over them, so they only dim part of the way.
export function undrawnColors(daylight = 1) {
  const sun = clamp01(daylight);
  const between = (night, day) =>
    night.map((value, i) => Math.round(value + (day[i] - value) * sun));
  return {
    paper: between([128, 125, 108], [231, 215, 176]),
    pencil: between([48, 46, 44], [86, 76, 66]),
  };
}

// A hand never repeats a line exactly: each stroke wanders off the true coast
// by a slow drift of up to `sway` units.
function wander(points, random, sway) {
  let dx = 0,
    dy = 0;
  return points.map(([x, y]) => {
    dx = dx * 0.86 + (random() - 0.5) * sway * 0.55;
    dy = dy * 0.86 + (random() - 0.5) * sway * 0.55;
    return [x + dx, y + dy];
  });
}

// Plans the pencil sketch of one coast from its planned shoreline segments:
// `outline`, long strokes that each overrun the next; `echo`, a fainter broken
// line offshore; and `shade`, short slanted strokes on the side away from the
// light. Every stroke is a list of [x, y] points.
export function planPencilCoast(segments, seed = 1) {
  const random = lcgRandom(seed);
  const outline = [],
    echo = [],
    shade = [];
  const count = segments.length;
  if (!count) return { outline, echo, shade };
  for (let start = 0; start < count; ) {
    const length = 5 + Math.floor(random() * 7);
    const stroke = [];
    // One segment of overlap with the next stroke closes every join.
    for (let step = 0; step <= length; step++)
      stroke.push(...shorelineEdge(segments[(start + step) % count]));
    outline.push(wander(stroke, random, 2.4));
    start += length;
  }
  for (let start = 0; start < count; ) {
    const length = Math.min(count - start, 2 + Math.floor(random() * 5));
    const reach = 7 + random() * 3;
    if (random() < 0.72) {
      const stroke = [];
      for (let step = 0; step < length; step++) {
        const { a, b, nx, ny } = segments[start + step];
        if (!step) stroke.push([a.x + nx * reach, a.y + ny * reach]);
        stroke.push([b.x + nx * reach, b.y + ny * reach]);
      }
      echo.push(wander(stroke, random, 1.6));
    }
    start += length;
  }
  for (const { a, b, nx, ny } of segments) {
    // Light falls from the upper left, as it does on the painted chart.
    const away = smoothstep(0.15, 0.85, nx * 0.45 + ny * 0.9);
    const run = Math.hypot(b.x - a.x, b.y - a.y);
    const strokes = Math.round((run / 4.5) * away);
    for (let index = 0; index < strokes; index++) {
      const t = (index + random()) / strokes;
      const reach = (6 + random() * 7) * (0.5 + away * 0.5);
      const x = a.x + (b.x - a.x) * t + nx * 1.5,
        y = a.y + (b.y - a.y) * t + ny * 1.5;
      shade.push([
        [x, y],
        [x - reach * 0.55, y + reach * 0.85],
      ]);
    }
  }
  return { outline, echo, shade };
}

// Tileable paper noise, 0–1, in a `size` × `size` grid: how strongly each spot
// of the sheet resists paint. Broad patches carry finer grain within them.
export function paperTooth(size, seed = 7) {
  const field = new Float32Array(size * size);
  let total = 0;
  for (const [cells, weight] of [
    [6, 1],
    [13, 0.75],
    [31, 0.5],
    [Math.min(size, 71), 0.3],
  ]) {
    const random = lcgRandom(seed + cells * 101);
    const lattice = Float32Array.from({ length: cells * cells }, random);
    const at = (x, y) => lattice[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < size; y++) {
      const v = (y / size) * cells,
        row = Math.floor(v),
        fy = smoothstep(0, 1, v - row);
      for (let x = 0; x < size; x++) {
        const u = (x / size) * cells,
          column = Math.floor(u),
          fx = smoothstep(0, 1, u - column);
        const top =
          at(column, row) + (at(column + 1, row) - at(column, row)) * fx;
        const bottom =
          at(column, row + 1) +
          (at(column + 1, row + 1) - at(column, row + 1)) * fx;
        field[y * size + x] += (top + (bottom - top) * fy) * weight;
      }
    }
    total += weight;
  }
  // Averaged layers crowd the middle; spread them back over the full range.
  return field.map((value) => smoothstep(0.24, 0.76, value / total));
}

// Where a sheet painted for the camera `from`, reaching `padding` CSS pixels
// past every screen edge, belongs on screen for the camera `to`. `covers` is
// false when it would leave part of the screen bare.
export function placeSheet(from, to, { width, height, padding, tilt = 1 }) {
  const stretch = to.zoom / from.zoom;
  const placed = {
    x: width / 2 + (from.x - to.x) * to.zoom - (width / 2 + padding) * stretch,
    y:
      height / 2 +
      (from.y - to.y) * to.zoom * tilt -
      (height / 2 + padding) * stretch,
    width: (width + padding * 2) * stretch,
    height: (height + padding * 2) * stretch,
  };
  placed.covers =
    placed.x <= 0 &&
    placed.y <= 0 &&
    placed.x + placed.width >= width &&
    placed.y + placed.height >= height;
  return placed;
}
