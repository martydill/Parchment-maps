import { clamp } from "./math.js";

// Square yards brace up to this far from square; fore-and-aft booms and
// lateen yards swing out up to this far from the keel.
export const SQUARE_BRACE_LIMIT = 0.85;
export const FORE_AFT_SWING_LIMIT = 0.7;
// Near the turn where both braces show the canvas about as well, keep the
// current side rather than swinging the yards across and back.
const BRACE_HYSTERESIS = 0.12;

// The miniature's painter turns each sail about its mast so its face, not
// its edge, meets the eye. `normalAngle` is the sail plane's normal in ship
// space (pi/2 for square sails across the beam, 0 for sails along the keel);
// the result rotates the plane within +-limit to show the most canvas.
export function sailFacingBrace(heading, normalAngle, limit, previous) {
  const visible = (brace) => Math.abs(Math.sin(normalAngle + brace + heading));
  const raw = Math.PI / 2 - normalAngle - heading;
  const wrapped =
    ((((raw + Math.PI / 2) % Math.PI) + Math.PI) % Math.PI) - Math.PI / 2;
  const best = clamp(wrapped, -limit, limit);
  if (
    Number.isFinite(previous) &&
    previous * best < 0 &&
    visible(best) - visible(Math.sign(previous) * limit) < BRACE_HYSTERESIS
  )
    return Math.sign(previous) * limit;
  return best;
}

// An exact critically damped spring in ship space. Presentation state only:
// neither frame rate, map wrapping, nor saving a voyage changes the response.
// The yards' brace and the booms' swing ease through the same spring.
export function updateSailResponse(
  previous,
  {
    time = 0,
    angle = 0,
    windAngle = 0,
    windStrength = 0,
    reducedMotion = false,
  } = {},
) {
  const pressure = 0.25 + clamp(windStrength / 0.22, 0, 1) * 1.75;
  const relative = windAngle - angle;
  const heading = angle + Math.PI / 2;
  const target = {
    x: Math.sin(relative) * pressure,
    y: -Math.cos(relative) * pressure,
    brace: sailFacingBrace(
      heading,
      Math.PI / 2,
      SQUARE_BRACE_LIMIT,
      previous?.braceTarget,
    ),
    swing: sailFacingBrace(
      heading,
      0,
      FORE_AFT_SWING_LIMIT,
      previous?.swingTarget,
    ),
  };
  const targets = { braceTarget: target.brace, swingTarget: target.swing };
  const dt = previous ? time - previous.time : 0;
  if (!previous || reducedMotion || dt < 0 || dt > 1)
    return {
      ...target,
      vx: 0,
      vy: 0,
      vbrace: 0,
      vswing: 0,
      ...targets,
      time,
    };
  if (dt === 0) return previous;
  const result = { time, ...targets };
  const frequency = 4.8;
  const decay = Math.exp(-frequency * dt);
  for (const axis of ["x", "y", "brace", "swing"]) {
    const velocity = `v${axis}`;
    const offset = (previous[axis] ?? target[axis]) - target[axis];
    const impulse = (previous[velocity] ?? 0) + frequency * offset;
    result[axis] = target[axis] + (offset + impulse * dt) * decay;
    result[velocity] =
      ((previous[velocity] ?? 0) - frequency * impulse * dt) * decay;
  }
  return result;
}

// Each fan shares its radial boundaries. Corners and the head stay attached;
// pressure rounds the belly and small traveling folds reach the loose foot.
export function sampleSailPoint(
  a,
  b,
  center,
  u,
  v,
  {
    x,
    y,
    time = 0,
    seed = 0,
    panel = 0,
    freeEdge = false,
    reducedMotion = false,
  },
) {
  const point = a.map(
    (value, axis) => value + (b[axis] - value) * u + (center[axis] - value) * v,
  );
  const pressure = Math.hypot(x, y);
  const bow = Math.sin((v * Math.PI) / 2);
  const edge = v < 1 ? Math.sin((Math.PI * u) / (1 - v)) * (1 - v) : 0;
  const foot = freeEdge ? edge : 0;
  const phase =
    time * 5.2 -
    point[2] * 0.43 +
    point[0] * 0.29 +
    seed * 2.399963 +
    panel * 1.7;
  const ripple = reducedMotion
    ? 0
    : Math.sin(phase) * Math.sin(Math.PI * v) * pressure * 0.1;
  const flutter = reducedMotion
    ? 0
    : Math.sin(phase + 0.8) * foot * pressure * 0.12;
  return [
    point[0] + x * (bow * 1.35 + foot * 0.35) - y * ripple,
    point[1] + y * (bow * 1.35 + foot * 0.35) + x * ripple + flutter,
    point[2] - foot * (0.45 + pressure * 0.45) + flutter * 0.65,
  ];
}
