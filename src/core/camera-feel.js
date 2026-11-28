import { clamp } from "./math.js";

// Camera follow and shake. Presentation only: none of this is saved, and the
// map projection, visibility, and input hit-testing all read the eased camera
// exactly as they read the old one, so the world's wrapping is unaffected.

export const FOLLOW_FREQUENCY = 4;
export const FOLLOW_MAX_LAG = 56;
export const FOLLOW_SNAP_DISTANCE = 480;
export const SHAKE_DECAY = 1.5;
export const SHAKE_MAX_OFFSET = 4.5;
export const SHAKE_MAX_ROTATION = 0.0045;

export function createCameraFollow(x = 0, y = 0) {
  return { x, y, vx: 0, vy: 0, lag: 0 };
}

// A critically damped spring eases in from rest and eases out on arrival. A
// moving target is trailed by a slight lag (2v/ω), capped so a fast hull never
// leaves the middle of the screen; teleports (loading, docking) snap.
export function updateCameraFollow(
  state,
  target,
  dt,
  {
    frequency = FOLLOW_FREQUENCY,
    maxLag = FOLLOW_MAX_LAG,
    snapDistance = FOLLOW_SNAP_DISTANCE,
    reducedMotion = false,
  } = {},
) {
  const step = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0;
  const offsetX = state.x - target.x;
  const offsetY = state.y - target.y;
  if (Math.hypot(offsetX, offsetY) > snapDistance)
    return createCameraFollow(target.x, target.y);
  if (reducedMotion) {
    // The original linear catch-up: no spring velocity to overshoot or sway.
    const mix = Math.min(1, step * 4.5);
    return {
      x: state.x - offsetX * mix,
      y: state.y - offsetY * mix,
      vx: 0,
      vy: 0,
      lag: Math.hypot(offsetX, offsetY) * (1 - mix),
    };
  }
  if (step === 0) return { ...state };
  const decay = Math.exp(-frequency * step);
  const next = {};
  for (const [axis, offset] of [
    ["x", offsetX],
    ["y", offsetY],
  ]) {
    const velocity = `v${axis}`;
    const impulse = state[velocity] + frequency * offset;
    next[axis] = target[axis] + (offset + impulse * step) * decay;
    next[velocity] = (state[velocity] - frequency * impulse * step) * decay;
  }
  // Cap only a growing lag: a camera already far off (after a short hop, or
  // a state without a recorded lag) eases home along the spring instead of
  // jumping to the cap.
  const lag = Math.hypot(next.x - target.x, next.y - target.y);
  const previousLag = Number.isFinite(state.lag)
    ? state.lag
    : Math.hypot(offsetX, offsetY);
  const limit = Math.max(maxLag, previousLag);
  if (lag > limit) {
    const keep = limit / lag;
    next.x = target.x + (next.x - target.x) * keep;
    next.y = target.y + (next.y - target.y) * keep;
  }
  next.lag = Math.min(lag, limit);
  return next;
}

export function createCameraShake() {
  return { trauma: 0 };
}

export function addShakeTrauma(shake, amount) {
  const add = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  return { ...shake, trauma: clamp(shake.trauma + add, 0, 1) };
}

export function updateCameraShake(shake, dt) {
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  return { ...shake, trauma: Math.max(0, shake.trauma - SHAKE_DECAY * step) };
}

// Squared trauma keeps small knocks very subtle and saves the full (still
// modest) offset for a broadside or a breaking sea. Smooth incommensurate
// sines stand in for noise so the shake never strobes.
export function cameraShakeOffset(
  shake,
  time,
  { enabled = true, reducedMotion = false } = {},
) {
  if (!enabled || reducedMotion || !(shake.trauma > 0))
    return { x: 0, y: 0, rotation: 0 };
  const power = shake.trauma * shake.trauma;
  const t = Number.isFinite(time) ? time : 0;
  const noise = (a, b, c) =>
    (Math.sin(t * a) +
      Math.sin(t * b + 1.3) * 0.6 +
      Math.sin(t * c + 2.1) * 0.3) /
    1.9;
  return {
    x: noise(37.1, 53.7, 71.3) * power * SHAKE_MAX_OFFSET,
    y: noise(41.9, 59.3, 83.1) * power * SHAKE_MAX_OFFSET,
    rotation: noise(29.3, 47.9, 61.7) * power * SHAKE_MAX_ROTATION,
  };
}

// The hull's long swell crests at the same period sampleShipMotion uses. In a
// heavy sea roughly every other crest breaks hard enough to jolt the view.
const CREST_FREQUENCY = 1.65;
export function stormCrestTrauma(
  previousTime,
  time,
  { roughness = 0, swell = 0 } = {},
) {
  if (!Number.isFinite(previousTime) || !Number.isFinite(time)) return 0;
  if (!(time > previousTime) || time - previousTime > 1) return 0;
  const sea = clamp((roughness - 0.6) / 0.4, 0, 1);
  if (sea <= 0) return 0;
  const crest = (t) => Math.floor((t * CREST_FREQUENCY) / (Math.PI * 2));
  const now = crest(time);
  if (now === crest(previousTime)) return 0;
  const hash = Math.sin(now * 91.17) * 43758.5453;
  if (hash - Math.floor(hash) < 0.45) return 0;
  return sea * 0.32 * (0.7 + clamp(swell, 0, 1) * 0.3);
}
