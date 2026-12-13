// How the weather layer is lit and where its fog sits. Clouds and fog are
// painted over the night wash, so they must carry the time of day themselves:
// a daylight-white fog bank at midnight lifts the whole scene toward grey.
// Fog also clears around the vessel (the sight circle) and gathers along
// coasts rather than veiling the chart evenly. Pure numbers and geometry, so
// the renderer only draws what these return.

import { clamp01, smoothstep } from "./math.js";

const DAY_FOG = [224, 228, 232];
const DUSK_FOG = [238, 216, 188];
const NIGHT_FOG = [66, 80, 104];
// Tint and light are quantized so cached stamps retint a bounded number of
// times as the day turns, not on every frame.
const LIGHT_STEPS = 16;

function step(value) {
  return Math.round(clamp01(value) * LIGHT_STEPS) / LIGHT_STEPS;
}

function mixColor(a, b, t) {
  return a.map((value, index) => value + (b[index] - value) * t);
}

// `lighting` is the sceneLighting() result.
export function weatherLight(lighting) {
  const source = lighting && typeof lighting === "object" ? lighting : {};
  const dusk = step(Number(source.dusk) || 0);
  // Golden hour outranks night through the twilight overlap, as in the grade.
  const cool = step((Number(source.night) || 0) * (1 - dusk));
  const moon = step(Number.isFinite(source.moon) ? source.moon : 0.5);
  let fog = mixColor(DAY_FOG, DUSK_FOG, dusk * 0.7);
  fog = mixColor(fog, NIGHT_FOG, cool);
  return {
    key: `${dusk}:${cool}:${moon}`,
    fog: fog.map(Math.round),
    // Moonlit fog stays visible but thinner, so lanterns and coasts read.
    fogAlpha: 1 - cool * (0.42 - moon * 0.12),
    // Cloud brightness scale and tint: slate blue under the moon, warm at dusk.
    cloudValue: 1 - cool * (0.66 - moon * 0.14),
    cloudTint: [
      dusk * 12 - cool * 8,
      dusk * 4 - cool * 2,
      cool * 16 - dusk * 10,
    ],
    // Cloud shadows need a sun to cast them.
    shadow: 1 - cool,
  };
}

// The edge fog as a ring around the ship's screen position. `sightRadius` is
// the visibility radius in CSS pixels. In thin air the ring sits at the screen
// edges as a faint atmospheric falloff; as fog thickens it closes in toward
// the sight circle, though never tighter than a third of the short side, so
// the vessel always has clear water around it. Without a sight radius the
// ring keeps the screen-edge proportions.
export function fogClearing({ fog = 0, sightRadius, width = 0, height = 0 }) {
  const amount = clamp01(Number(fog) || 0);
  const short = Math.min(width, height);
  const far = Math.max(1, Math.max(width, height) * 0.6);
  let outer = far;
  if (Number.isFinite(sightRadius) && sightRadius > 0) {
    const near = Math.min(far, Math.max(sightRadius * 1.35, short * 0.3));
    outer = far + (near - far) * amount;
  }
  return {
    inner: outer * 0.4,
    outer,
    edgeAlpha: 0.06 + amount * 0.4,
    washAlpha: amount * 0.02,
  };
}

// Banks thin out near the vessel so the immediate water stays legible.
export function fogBankThinning(distance, sightRadius) {
  if (!Number.isFinite(sightRadius) || sightRadius <= 0) return 1;
  const d = Math.max(0, Number(distance) || 0);
  return 0.2 + 0.8 * smoothstep(sightRadius * 0.3, sightRadius * 0.95, d);
}

function signedArea(poly) {
  let area = 0;
  for (let index = 0; index < poly.length; index++) {
    const [x1, y1] = poly[index];
    const [x2, y2] = poly[(index + 1) % poly.length];
    area += x1 * y2 - x2 * y1;
  }
  return area / 2;
}

function hash(index, salt) {
  let t = Math.imul((index | 0) + Math.imul(salt | 0, 2654435761), 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Fog sites strung along each coastline, pushed `offset` world units out to
// sea along the edge normal. Sites are evenly spaced by perimeter, so long
// coasts gather more fog than islets. Each site carries a radius, a drift
// phase, and a density for the renderer.
export function coastalFogSites(
  polys,
  { spacing = 150, offset = 36, radius = 120 } = {},
) {
  const sites = [];
  if (!Array.isArray(polys) || !(spacing > 0)) return sites;
  for (const poly of polys) {
    if (!Array.isArray(poly) || poly.length < 3) continue;
    const area = signedArea(poly);
    if (!area) continue;
    // (dy, -dx) points outward when the shoelace area is positive, whichever
    // way the y axis runs; flip it for rings wound the other way.
    const outward = area > 0 ? 1 : -1;
    let carry = spacing / 2;
    for (let index = 0; index < poly.length; index++) {
      const [x1, y1] = poly[index];
      const [x2, y2] = poly[(index + 1) % poly.length];
      const length = Math.hypot(x2 - x1, y2 - y1);
      if (!length) continue;
      const nx = ((y2 - y1) / length) * outward;
      const ny = (-(x2 - x1) / length) * outward;
      while (carry <= length) {
        const t = carry / length;
        const id = sites.length;
        sites.push({
          x: x1 + (x2 - x1) * t + nx * offset,
          y: y1 + (y2 - y1) * t + ny * offset,
          radius: radius * (0.75 + hash(id, 1) * 0.5),
          phase: hash(id, 2) * Math.PI * 2,
          density: 0.55 + hash(id, 3) * 0.45,
        });
        carry += spacing;
      }
      carry -= length;
    }
  }
  return sites;
}
