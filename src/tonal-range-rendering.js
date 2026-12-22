import { MAP_TILT_COS } from "./core/projection.js";
import { tonalBlend, tonalRange } from "./core/tonal-range.js";

// Share of full strength at each step from the ship outward.
const FALLOFF = [
  [0, 1],
  [0.3, 0.82],
  [0.65, 0.34],
  [1, 0],
];

// Deepens the ink and brightens the paper around the ship, easing out over the
// middle distance. Drawn in screen space above the haze and beneath the
// evening light, the ship and the weather.
export function drawTonalRange(c, { ship, zoom, lighting, width, height }) {
  const range = tonalRange(zoom, lighting);
  const { burn, dodge } = tonalBlend(range);
  c.save();
  c.translate(ship.x, ship.y);
  c.scale(1, MAP_TILT_COS);
  for (const [mode, color] of [
    ["color-burn", burn],
    ["color-dodge", dodge],
  ]) {
    const reach = c.createRadialGradient(0, 0, range.inner, 0, 0, range.outer);
    for (const [stop, share] of FALLOFF)
      reach.addColorStop(
        stop,
        `rgba(${color.join(",")},${range.strength * share})`,
      );
    c.globalCompositeOperation = mode;
    c.fillStyle = reach;
    c.fillRect(-ship.x, -ship.y / MAP_TILT_COS, width, height / MAP_TILT_COS);
  }
  c.restore();
}
