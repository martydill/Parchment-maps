// The shape of a lightning strike: a jagged main channel from the cloud to the
// water with branches that fork off and die out. Pure geometry from a seed, so
// a strike keeps its shape for every frame it is on screen.

import { clamp01, lcgRandom } from "./math.js";

// The brightest a strike may wash the whole view. The light around the bolt
// carries the drama; a full-screen flash hides the ship and is hard on
// photosensitive eyes.
export const MAX_SKY_FLASH = 0.12;

// `level` is the strike's fading brightness and `lightning` how electric the
// weather is, both 0..1.
export function skyFlashAlpha(level, lightning = 1) {
  return clamp01(level) * MAX_SKY_FLASH * (0.5 + clamp01(lightning) * 0.5);
}

function channel(random, start, end, segments, sway) {
  const dx = end.x - start.x,
    dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const points = [start];
  let drift = 0;
  for (let step = 1; step < segments; step++) {
    const t = step / segments;
    // Wander like a random walk that is reined in as it nears its end.
    drift = drift * 0.72 + (random() - 0.5) * sway;
    const offset = drift * Math.min(1, (1 - t) * 3);
    const along = t + ((random() - 0.5) * 0.5) / segments;
    points.push({
      x: start.x + dx * along - (dy / length) * offset,
      y: start.y + dy * along + (dx / length) * offset,
    });
  }
  points.push(end);
  return points;
}

// Each channel holds its points and the shares of full width it starts and
// ends with. The first is the main one: it stays bold to the water, while
// each fork leaves it thinner than it is there and dies to a point.
export function planLightningBolt({
  x,
  width,
  height,
  seed = 1,
  segments = 9,
  branches = 4,
}) {
  const random = lcgRandom(seed);
  const steps = Math.max(1, Math.floor(segments));
  const start = { x, y: -height * 0.03 };
  const end = {
    x: x + (random() - 0.5) * width * 0.24,
    y: height * (0.46 + random() * 0.3),
  };
  const reach = end.y - start.y;
  const main = channel(random, start, end, steps, reach * 0.2);
  const channels = [{ points: main, width: 1, tip: 0.45 }];
  for (let branch = 0; branch < branches && steps > 2; branch++) {
    const fork = 1 + Math.floor(((branch + random()) / branches) * (steps - 2));
    const from = main[fork];
    const side = random() < 0.5 ? -1 : 1;
    const length = reach * (0.14 + random() * 0.2);
    const angle = Math.PI / 2 - side * (0.45 + random() * 0.6);
    channels.push({
      points: channel(
        random,
        from,
        {
          x: from.x + Math.cos(angle) * length,
          y: from.y + Math.sin(angle) * length,
        },
        Math.max(2, Math.round(steps * 0.45)),
        length * 0.3,
      ),
      width: (1 - (fork / steps) * 0.55) * (0.4 + random() * 0.16),
      tip: 0.04,
    });
  }
  return { start, end, channels };
}

// A channel as one closed outline that narrows from `width` at its root to
// `tip` at its end, the way a loaded pen lifts from the paper.
export function taperedOutline(points, width, tip = 0) {
  if (points.length < 2) return [];
  const left = [],
    right = [];
  points.forEach((point, i) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const half = (width + (tip - width) * (i / (points.length - 1))) / 2;
    const nx = (-(b.y - a.y) / length) * half,
      ny = ((b.x - a.x) / length) * half;
    left.push({ x: point.x + nx, y: point.y + ny });
    right.push({ x: point.x - nx, y: point.y - ny });
  });
  return [...left, ...right.reverse()];
}
