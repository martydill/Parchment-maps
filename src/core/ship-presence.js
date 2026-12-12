import { clamp, clamp01, smoothstep } from "./math.js";

// Presentation-only emphasis for the player's ship: the soft drop shadow it
// throws on the water, the warm candle halo over the chart, and the gentle
// camera breathing with speed. Nothing here is saved or affects sailing.

// The camera leans in on a drifting ship and draws back as it gathers way.
export const SPEED_ZOOM_REST = 1.06;
export const SPEED_ZOOM_FULL = 0.94;
// Seconds for the camera to cover ~63% of the way to a new speed's framing.
export const SPEED_ZOOM_EASE = 2.2;
// The shown factor moves in steps, so cached world layers repaint only while
// the framing actually changes, not on every small swing of the wind.
export const SPEED_ZOOM_STEP = 0.005;

export function speedZoomTarget(speed, maxSpeed) {
  const limit = Number.isFinite(maxSpeed) && maxSpeed > 0 ? maxSpeed : 1;
  const ratio = clamp01((Number(speed) || 0) / limit);
  // Cruising already reads as fast; the frame is fully drawn back by 70% way.
  const eased = smoothstep(0.05, 0.7, ratio);
  return SPEED_ZOOM_REST + (SPEED_ZOOM_FULL - SPEED_ZOOM_REST) * eased;
}

// Eases the camera's speed framing. `factor` is the smooth value and `shown`
// the stepped one the camera uses. Reduced motion keeps the framing still;
// `hold` (while berthed, when the harbor covers the chart) keeps it as it is.
export function updateSpeedZoom(
  previous,
  { speed = 0, maxSpeed = 1, dt = 0, reducedMotion = false, hold = false } = {},
) {
  if (reducedMotion) return { factor: 1, shown: 1 };
  if (
    hold &&
    Number.isFinite(previous?.factor) &&
    Number.isFinite(previous?.shown)
  )
    return previous;
  const target = speedZoomTarget(speed, maxSpeed);
  if (!previous || !Number.isFinite(previous.factor))
    return { factor: target, shown: quantize(target) };
  const step = clamp(Number(dt) || 0, 0, 0.25);
  const factor =
    target + (previous.factor - target) * Math.exp(-step / SPEED_ZOOM_EASE);
  const held = Number.isFinite(previous.shown) ? previous.shown : factor;
  // Hysteresis: hold the current step until the eased value is most of the
  // way to the next, so a factor hovering on a boundary cannot flicker.
  const shown =
    Math.abs(factor - held) >= SPEED_ZOOM_STEP * 0.75 ? quantize(factor) : held;
  return { factor, shown };
}

function quantize(value) {
  return Math.round(value / SPEED_ZOOM_STEP) * SPEED_ZOOM_STEP;
}

// A soft shadow pooled beneath the hull. Unlike the sun's cast shadow it
// never vanishes: overcast and night keep a faint, centred pool, so the hull
// always sits on the water rather than floating over the chart.
export function shipDropShadow(lighting = {}) {
  const sun = clamp01(lighting.shadow?.strength ?? 0);
  const reach = Math.min(1, lighting.shadow?.length ?? 0);
  const offset = 3 + 5 * sun * reach;
  return {
    x: (lighting.shadow?.x ?? 0) * offset,
    y: (lighting.shadow?.y ?? 0) * offset,
    alpha: 0.3 + sun * 0.14 - clamp01(lighting.night ?? 0) * 0.06,
    // Low sun stretches the pool along the shadow direction.
    stretch: 1 + sun * reach * 0.35,
  };
}

// A faint warm glow, like a candle held over the chart. It barely tints the
// parchment at noon and gathers strength at dusk and in the dark.
export function shipHalo(lighting = {}) {
  const night = clamp01(lighting.night ?? 0);
  const dusk = clamp01(lighting.dusk ?? 0);
  const storm = clamp01(lighting.storm ?? 0);
  const alpha = (0.08 + night * 0.24 + dusk * 0.08) * (1 - storm * 0.35);
  return {
    alpha,
    radius: 84 + night * 30,
    // Candlelight warms toward amber as the light fails.
    color: night > 0.5 ? [255, 196, 120] : [255, 218, 160],
  };
}
