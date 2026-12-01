// Per-frame parameters for the optional WebGL compositor: bloom, paper grain,
// colour grading by time of day, and sea-surface shimmer. Pure numbers from
// the scene lighting so the grade can be tested without a GPU; the shader
// module only uploads what this returns.

function clamp01(value) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function mix3(a, b, t) {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

// Neutral daylight leaves the Canvas 2D frame untouched; the other grades are
// deliberately gentle because the 2D renderer already darkens and tints.
const NEUTRAL_GAIN = [1, 1, 1];
const GOLDEN_GAIN = [1.05, 1.0, 0.9];
const NIGHT_GAIN = [0.93, 0.98, 1.07];
const NEUTRAL_LIFT = [0, 0, 0];
const GOLDEN_LIFT = [0.014, 0.007, -0.006];
const NIGHT_LIFT = [-0.006, 0.002, 0.016];

export const NEUTRAL_GRADE = Object.freeze({
  gain: NEUTRAL_GAIN,
  lift: NEUTRAL_LIFT,
  saturation: 1,
  contrast: 1,
  bloomThreshold: 1,
  bloomStrength: 0,
  grain: 0,
  shimmer: 0,
});

// `lighting` is the sceneLighting() result. `flash` (0..1) is the current
// lightning flash so strikes bloom through the cloud deck. `shimmer` is the
// displacement amplitude in CSS pixels; reduced motion holds the sea still.
export function compositorGrade(
  lighting,
  { flash = 0, reducedMotion = false } = {},
) {
  if (!lighting || typeof lighting !== "object") return NEUTRAL_GRADE;
  const night = clamp01(lighting.night);
  const daylight = clamp01(lighting.daylight);
  const dusk = clamp01(lighting.dusk);
  const storm = clamp01(lighting.storm);
  const strike = clamp01(flash);
  // Golden hour outranks night through the twilight overlap, so sunsets stay
  // warm until the sun is well down before the blue settles in.
  const cool = night * (1 - dusk);
  let gain = mix3(NEUTRAL_GAIN, GOLDEN_GAIN, dusk);
  gain = mix3(gain, NIGHT_GAIN, cool);
  let lift = mix3(NEUTRAL_LIFT, GOLDEN_LIFT, dusk);
  lift = mix3(lift, NIGHT_LIFT, cool);
  // Storms drain colour and lightning briefly bleaches the grade toward white.
  gain = mix3(gain, [1.06, 1.08, 1.14], strike * 0.6);
  const saturation = mix(
    1 + dusk * 0.06,
    0.86,
    Math.max(cool * 0.6, storm * 0.6),
  );
  const contrast = 1 + dusk * 0.03 + storm * 0.05;
  // Bright parchment must never bloom by day; at night lanterns and harbour
  // lights are the brightest thing on the chart and clear a lower threshold.
  const bloomThreshold = mix(0.95, 0.5, night) - strike * 0.12;
  const bloomStrength = Math.min(
    1.6,
    0.14 + night * 0.76 + dusk * 0.18 + strike * 0.9,
  );
  const grain = 0.045 + night * 0.02 + storm * 0.01;
  const shimmer = reducedMotion
    ? 0
    : (0.45 + daylight * 0.85 + dusk * 0.2) * (1 - storm * 0.6);
  return {
    gain,
    lift,
    saturation,
    contrast,
    bloomThreshold,
    bloomStrength,
    grain,
    shimmer,
  };
}
