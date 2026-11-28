import { clamp, normalizeAngle } from "./math.js";

// Idle animation for the chart's hand-drawn ornaments: sea monsters and
// sketched ships that bob in the open sea, compass needles that swing, settle,
// and tremble, and a wind-god cartouche puffing along the current wind.
// Presentation only; deterministic in its inputs so tests can pin it down.

const NORTH = -Math.PI / 2;

// Wind roses inked on the sheet, as fractions of the world. The static map
// layer draws each card; the ornament layer draws its live needle.
export const COMPASS_ROSES = Object.freeze([
  Object.freeze({ u: 0.36, v: 0.1, radius: 84 }),
  Object.freeze({ u: 0.72, v: 0.13, radius: 70 }),
  Object.freeze({ u: 0.94, v: 0.88, radius: 66 }),
]);

// Ornament ships sketched into otherwise empty water, as fractions of the
// world sheet. The caller drops any that land on a coast for its seed.
export const MARGIN_VESSELS = Object.freeze([
  Object.freeze({ u: 0.205, v: 0.86, scale: 0.9, heading: 0.3 }),
  Object.freeze({ u: 0.515, v: 0.07, scale: 0.75, heading: Math.PI - 0.2 }),
  Object.freeze({ u: 0.66, v: 0.93, scale: 0.85, heading: -0.25 }),
  Object.freeze({ u: 0.845, v: 0.44, scale: 0.7, heading: Math.PI + 0.35 }),
  Object.freeze({ u: 0.035, v: 0.5, scale: 0.8, heading: 0.1 }),
]);

// A slow two-tone bob: a long swell plus a lazier drift, with the tilt
// trailing the lift so the figure rocks over each crest rather than sliding.
export function ornamentBob(time, seed = 0, { reducedMotion = false } = {}) {
  if (reducedMotion || !Number.isFinite(time))
    return { lift: 0, tilt: 0, ripple: 0 };
  const phase = seed * 2.399963;
  const ripple = (time * 0.32 + seed * 0.618) % 1;
  return {
    lift:
      Math.sin(time * 0.95 + phase) * 2.6 +
      Math.sin(time * 0.37 + phase * 1.7) * 1.1,
    tilt: Math.sin(time * 0.95 + phase - 0.7) * 0.055,
    ripple: ripple < 0 ? ripple + 1 : ripple,
  };
}

// Needle physics: a lightly damped pivot that swings past north and settles.
const NEEDLE_FREQUENCY = 5.2;
const NEEDLE_DAMPING = 0.24;
const NEEDLE_STEP = 1 / 120;

export function createCompassNeedle(seed = 0) {
  // First sight: the card is still swinging from wherever it was stowed.
  const offset = Math.sin(seed * 12.9898) * 1.1;
  return {
    angle: NORTH + (Math.abs(offset) < 0.35 ? 0.6 : offset),
    velocity: 0,
  };
}

// Magnetic north wanders by a hair over minutes.
export function needleTarget(time, seed = 0) {
  const t = Number.isFinite(time) ? time : 0;
  return NORTH + Math.sin(t * 0.07 + seed) * 0.035;
}

export function updateCompassNeedle(
  needle,
  { dt = 0, time = 0, seed = 0, kick = 0, reducedMotion = false } = {},
) {
  const target = needleTarget(time, seed);
  if (reducedMotion) return { angle: target, velocity: 0 };
  let angle = needle.angle;
  let velocity = needle.velocity + (Number.isFinite(kick) ? kick : 0);
  let remaining = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0;
  // Fixed sub-steps keep the swing independent of the display's frame rate.
  while (remaining > 1e-9) {
    const step = Math.min(NEEDLE_STEP, remaining);
    const offset = normalizeAngle(angle - target);
    const acceleration =
      -NEEDLE_FREQUENCY * NEEDLE_FREQUENCY * offset -
      2 * NEEDLE_DAMPING * NEEDLE_FREQUENCY * velocity;
    velocity += acceleration * step;
    angle += velocity * step;
    remaining -= step;
  }
  return { angle: target + normalizeAngle(angle - target), velocity };
}

// The drawn angle adds a fine tremble from the ship's working hull: never
// more than a degree, a touch livelier while the needle is still moving.
export function compassNeedleAngle(
  needle,
  time,
  { seed = 0, reducedMotion = false } = {},
) {
  if (reducedMotion || !Number.isFinite(time)) return needle.angle;
  const lively = 1 + clamp(Math.abs(needle.velocity), 0, 2);
  const jitter =
    (Math.sin(time * 23.1 + seed * 3.1) * 0.6 +
      Math.sin(time * 37.7 + seed * 5.3) * 0.4) *
    0.007 *
    lively;
  return needle.angle + jitter;
}

// Seat the wind god on the viewport margin the wind comes from, facing the
// way it blows. `tilt` foreshortens north-south travel like the map does.
export function windGodPlacement(
  windAngle,
  { width, height, inset = {}, tilt = 1 } = {},
) {
  const left = inset.left ?? 0;
  const right = width - (inset.right ?? 0);
  const top = inset.top ?? 0;
  const bottom = height - (inset.bottom ?? 0);
  const cx = (left + right) / 2;
  const cy = (top + bottom) / 2;
  const angle = Number.isFinite(windAngle) ? windAngle : 0;
  let dx = Math.cos(angle);
  let dy = Math.sin(angle) * tilt;
  const length = Math.hypot(dx, dy) || 1;
  dx /= length;
  dy /= length;
  // March from the centre against the wind until the inset box is reached.
  const reachX =
    Math.abs(dx) > 1e-9 ? (right - left) / 2 / Math.abs(dx) : Infinity;
  const reachY =
    Math.abs(dy) > 1e-9 ? (bottom - top) / 2 / Math.abs(dy) : Infinity;
  const reach = Math.max(0, Math.min(reachX, reachY));
  return {
    x: cx - dx * reach,
    y: cy - dy * reach,
    facing: Math.atan2(dy, dx),
  };
}

// The god's breathing: cheeks swell, then empty into a stream of puffs. A
// stronger wind blows longer and harder; calm air barely stirs the clouds.
const BREATH_PERIOD = 3.4;
export function windGodBreath(
  time,
  windStrength = 0,
  { reducedMotion = false, puffs = 5 } = {},
) {
  const strength = clamp(
    (Number.isFinite(windStrength) ? windStrength : 0) / 0.22,
    0,
    1,
  );
  if (reducedMotion || !Number.isFinite(time)) {
    // A still engraving: cheeks full, breath drawn as a fixed plume.
    return {
      inflate: 0.6,
      strength,
      puffs: Array.from({ length: puffs }, (_, index) => {
        const travel = (index + 0.5) / puffs;
        return {
          travel,
          distance: travel * (0.55 + strength * 0.45),
          size: 0.35 + travel * 0.65,
          alpha: (1 - travel) * (0.35 + strength * 0.5),
          sway: 0,
        };
      }),
    };
  }
  const cycle = (((time / BREATH_PERIOD) % 1) + 1) % 1;
  // Inhale over the first 40%, blow for the rest.
  const inflate =
    cycle < 0.4
      ? Math.sin((cycle / 0.4) * (Math.PI / 2))
      : Math.cos(((cycle - 0.4) / 0.6) * (Math.PI / 2));
  const list = [];
  for (let index = 0; index < puffs; index++) {
    const travel = (((time / BREATH_PERIOD + index / puffs) % 1) + 1) % 1;
    list.push({
      travel,
      distance: travel * (0.55 + strength * 0.45),
      size: 0.35 + travel * 0.65,
      alpha:
        Math.min(1, travel * 6) *
        (1 - travel) ** 1.4 *
        (0.25 + strength * 0.75),
      sway: Math.sin(time * 1.7 + index * 2.1) * travel,
    });
  }
  return { inflate, strength, puffs: list };
}
