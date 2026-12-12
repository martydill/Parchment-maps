// Tilt-shift "miniature" look: a horizontal band of sharp focus through the
// ship, with blur growing toward the top and bottom of the screen and a
// gentle saturation and contrast lift. This module only works out the
// numbers; src/tilt-shift-rendering.js does the Canvas 2D drawing.

export const TILT_SHIFT_DEFAULTS = Object.freeze({
  strength: 1,
  // Half-height of the fully sharp band, as a fraction of the screen height.
  focus: 0.1,
  // How far beyond the band each blur layer takes to reach full opacity.
  nearRamp: 0.18,
  farStart: 0.16,
  farRamp: 0.3,
  // Blur radii in CSS pixels at strength 1.
  nearBlur: 2.2,
  farBlur: 6,
  saturation: 1.28,
  contrast: 1.07,
});

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

// Reads the `tiltshift` query parameter. Absent or "0"/"off" means disabled;
// a bare flag means full strength; a number from 0 to 2 scales the effect.
export function tiltShiftOptions(search) {
  const params = new URLSearchParams(search ?? "");
  if (!params.has("tiltshift")) return null;
  const raw = params.get("tiltshift").trim().toLowerCase();
  if (raw === "" || raw === "1" || raw === "on")
    return { ...TILT_SHIFT_DEFAULTS };
  if (raw === "0" || raw === "off") return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return { ...TILT_SHIFT_DEFAULTS, strength: clamp(value, 0, 2) };
}

// Gradient stops (offsets 0..1 down the screen, alpha 0..1) for one blur
// layer that is clear within `inner` of the focus line and fully opaque
// beyond `inner + ramp`, on both sides.
function bandStops(center, inner, ramp) {
  const points = [
    [center - inner - ramp, 1],
    [center - inner, 0],
    [center + inner, 0],
    [center + inner + ramp, 1],
  ];
  const stops = [];
  // Clip the ramps to the screen, interpolating the alpha at each edge so
  // a band near the top or bottom keeps its slope.
  const alphaAt = (offset) => {
    if (offset <= points[0][0]) return 1;
    if (offset >= points[3][0]) return 1;
    if (offset < points[1][0])
      return (points[1][0] - offset) / Math.max(ramp, 1e-6);
    if (offset > points[2][0])
      return (offset - points[2][0]) / Math.max(ramp, 1e-6);
    return 0;
  };
  stops.push([0, alphaAt(0)]);
  for (const [offset, alpha] of points)
    if (offset > 0 && offset < 1) stops.push([offset, alpha]);
  stops.push([1, alphaAt(1)]);
  return stops;
}

// Layout for one frame. `focusY` is the focus line in CSS pixels (normally
// the ship), `vh` the viewport height. Returns null when there is nothing to
// draw.
export function tiltShiftLayout(options, { focusY, vh }) {
  if (!options || !(vh > 0)) return null;
  const strength = clamp(options.strength ?? 1, 0, 2);
  if (strength <= 0) return null;
  const center = clamp(Number.isFinite(focusY) ? focusY / vh : 0.5, 0, 1);
  // Stronger settings also narrow the band, as a wider aperture would.
  const focus = options.focus / Math.max(0.5, strength);
  return {
    near: {
      blur: options.nearBlur * strength,
      stops: bandStops(center, focus, options.nearRamp),
    },
    far: {
      blur: options.farBlur * strength,
      stops: bandStops(center, focus + options.farStart, options.farRamp),
    },
    saturation: 1 + (options.saturation - 1) * Math.min(strength, 1.5),
    contrast: 1 + (options.contrast - 1) * Math.min(strength, 1.5),
  };
}
