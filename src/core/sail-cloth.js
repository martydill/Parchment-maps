import { clamp } from "./math.js";
import { LIGHT_DIRECTION } from "./lighting.js";

// An exact critically damped spring in ship space. Presentation state only:
// neither frame rate, map wrapping, nor saving a voyage changes the response.
export function updateSailResponse(
  previous,
  {
    time = 0,
    angle = 0,
    windAngle = 0,
    windStrength = 0,
    // 1 when the sails shake empty head to wind; 0 when they draw.
    luff = 0,
    // 0..1 as a hard-pressed rig stretches its canvas taut.
    strain = 0,
    reducedMotion = false,
  } = {},
) {
  const shaking = clamp(Number(luff) || 0, 0, 1);
  const taut = clamp(Number(strain) || 0, 0, 1);
  const pressure =
    (0.25 + clamp(windStrength / 0.22, 0, 1) * 1.75) *
    (1 - shaking * 0.8) *
    (1 + taut * 0.3);
  const relative = windAngle - angle;
  const target = {
    x: Math.sin(relative) * pressure,
    y: -Math.cos(relative) * pressure,
  };
  const dt = previous ? time - previous.time : 0;
  if (!previous || reducedMotion || dt < 0 || dt > 1)
    return { ...target, vx: 0, vy: 0, time, luff: shaking, strain: taut };
  if (dt === 0) return previous;
  const result = { time, luff: shaking, strain: taut };
  const frequency = 4.8;
  const decay = Math.exp(-frequency * dt);
  for (const axis of ["x", "y"]) {
    const velocity = `v${axis}`;
    const offset = previous[axis] - target[axis];
    const impulse = previous[velocity] + frequency * offset;
    result[axis] = target[axis] + (offset + impulse * dt) * decay;
    result[velocity] = (previous[velocity] - frequency * impulse * dt) * decay;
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
    luff = 0,
    strain = 0,
    reducedMotion = false,
  },
) {
  const point = [
    a[0] + (b[0] - a[0]) * u + (center[0] - a[0]) * v,
    a[1] + (b[1] - a[1]) * u + (center[1] - a[1]) * v,
    a[2] + (b[2] - a[2]) * u + (center[2] - a[2]) * v,
  ];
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
  // A taut, hard-driven sail smooths its ripples; a luffing one shivers
  // all over in fast folds that run up from the foot.
  const ripple = reducedMotion
    ? 0
    : Math.sin(phase) *
      Math.sin(Math.PI * v) *
      pressure *
      0.1 *
      (1 - strain * 0.6);
  const flutter = reducedMotion
    ? 0
    : Math.sin(phase + 0.8) * foot * pressure * 0.12;
  // Corners, head and the shared fan boundaries stay attached (both
  // weights vanish there), so the shaking cloth never tears free.
  const shiver =
    reducedMotion || !luff
      ? 0
      : luff *
        Math.sin(time * 17 - point[2] * 1.1 + seed * 2.4 + panel * 2.1) *
        (Math.sin(Math.PI * v) * 0.8 + foot * 0.6) *
        0.42;
  const belly = 1.35 * (1 + strain * 0.25);
  return [
    point[0] + x * (bow * belly + foot * 0.35) - y * ripple + shiver,
    point[1] + y * (bow * belly + foot * 0.35) + x * ripple + flutter,
    point[2] - foot * (0.45 + pressure * 0.45) + flutter * 0.65 + shiver * 0.4,
  ];
}

// Two-sided cloth responds to the normal facing the viewer. Sun behind that
// side scatters warmly through the weave; storms and night mute transmission.
export function sailBacklight(normal, facing, lighting) {
  const side = facing < 0 ? -1 : 1;
  const incidence =
    side *
    (normal[0] * LIGHT_DIRECTION.x +
      normal[1] * LIGHT_DIRECTION.y +
      normal[2] * LIGHT_DIRECTION.z);
  const transmission =
    clamp(-incidence, 0, 1) * lighting.daylight * (1 - lighting.storm * 0.85);
  return { transmission, opacity: 0.965 - transmission * 0.14 };
}

// Project a spar's shadow onto the receiving cloth plane along the shared
// sunlight direction. Parallel rays and cloth on the sunward side receive none.
// Points and normals are [x, y, z].
export function sailShadowSegment(vertices, normal, a, b) {
  const lx = LIGHT_DIRECTION.x,
    ly = LIGHT_DIRECTION.y,
    lz = LIGHT_DIRECTION.z;
  const denominator = 0 + normal[0] * lx + normal[1] * ly + normal[2] * lz;
  if (Math.abs(denominator) < 0.08) return null;
  const origin = vertices[0];
  // How far each end stands off the cloth along the light.
  const offset = (point) =>
    (0 +
      normal[0] * (point[0] - origin[0]) +
      normal[1] * (point[1] - origin[1]) +
      normal[2] * (point[2] - origin[2])) /
    denominator;
  const cast = (point, distance) => {
    const drop = Math.max(0, distance);
    return [point[0] - lx * drop, point[1] - ly * drop, point[2] - lz * drop];
  };
  const startDistance = offset(a);
  const endDistance = offset(b);
  if (startDistance <= 0 && endDistance <= 0) return null;
  // Clip the segment at the receiver before Canvas clips to its triangle.
  if (startDistance < 0 || endDistance < 0) {
    const t = startDistance / (startDistance - endDistance);
    const crossing = [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    return startDistance < 0
      ? [crossing, cast(b, endDistance)]
      : [cast(a, startDistance), crossing];
  }
  return [cast(a, startDistance), cast(b, endDistance)];
}
