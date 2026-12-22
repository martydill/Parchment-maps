// How far the chart's tones are stretched around the ship. The chart is
// painted in midtones, so nothing on it is truly dark or bright; near the ship
// its darkest ink is taken down and its palest paper up, and the stretch eases
// off with distance so far waters keep their faded look.

import { clamp01 } from "./math.js";
import { lightingHierarchy, sceneLighting } from "./lighting.js";

// Channel values (0–1) that become pure black and pure white at full strength.
// Red keeps more of its depth so that deep water stays teal and ink stays warm;
// paper reaches cream before it reaches white.
const INK = [0.17, 0.155, 0.125];
const PAPER = [0.9, 0.87, 0.84];

// The stretch for a scene: its strength at the ship, the ink and paper points,
// and the screen radii between which it fades out. Night and storm set their
// own deep tones, so they take less of it.
export function tonalRange(zoom = 1, lighting = sceneLighting()) {
  const { sharpRadius, washRadius } = lightingHierarchy(zoom, lighting);
  const strength =
    (1 - clamp01(lighting.night) * 0.55) * (1 - clamp01(lighting.storm) * 0.6);
  return {
    strength,
    ink: INK,
    paper: PAPER,
    inner: sharpRadius,
    outer: washRadius * 1.15,
  };
}

// The two flat blend colors that apply a range: `burn` (color-burn) takes the
// ink point to black, then `dodge` (color-dodge) takes the paper point to
// white. Together they are a levels adjustment with no copy of the picture.
export function tonalBlend({ ink, paper }) {
  const byte = (value) => Math.round(clamp01(value) * 255);
  return {
    burn: ink.map((point) => byte(1 - point)),
    dodge: paper.map((point, i) => byte(1 - (point - ink[i]) / (1 - ink[i]))),
  };
}
