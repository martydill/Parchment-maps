import { clamp, nearestWrapped, wrappedDistance } from "./math.js";

// Long-lived ink trails: after the white foam of a wake has faded, the
// vessel's track lingers on the chart as two pen strokes that drift apart
// and pale, the way a cartographer would sketch a Kelvin wake. Presentation
// state only; it is never saved and never influences the simulation.
export const INK_WAKE_LIFETIME = 40000;
const SAMPLE_INTERVAL = 320;
const MIN_STEP = 5;
const MAX_POINTS = 160;
const BREAK_DISTANCE = 140;

export function createInkWakeSystem(
  worldWidth,
  { lifetime = INK_WAKE_LIFETIME, maxPoints = MAX_POINTS } = {},
) {
  const trails = new Map();
  return {
    trails,
    lifetime,
    clear() {
      trails.clear();
    },
    update(vessels, time) {
      const seen = new Set();
      for (const vessel of vessels) {
        const { id, x, y, angle = 0, stern = 15 } = vessel;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        seen.add(id);
        let trail = trails.get(id);
        if (!trail) {
          trail = { id, points: [], interrupted: true };
          trails.set(id, trail);
        }
        if (vessel.active === false || vessel.anchored) {
          trail.interrupted = true;
          continue;
        }
        const point = {
          x: x - Math.cos(angle) * stern,
          y: y - Math.sin(angle) * stern,
          angle,
        };
        const previous = trail.points[0];
        const distance = previous
          ? wrappedDistance(
              point.x,
              point.y,
              previous.x,
              previous.y,
              worldWidth,
            )
          : 0;
        if (
          previous &&
          !trail.interrupted &&
          (time - previous.time < SAMPLE_INTERVAL || distance < MIN_STEP)
        )
          continue;
        point.time = time;
        point.strength = clamp(
          (vessel.speed ?? 30) / (vessel.maxSpeed ?? 55),
          0.2,
          1,
        );
        point.breakBefore =
          trail.interrupted ||
          !previous ||
          distance > BREAK_DISTANCE ||
          time - previous.time > SAMPLE_INTERVAL * 6;
        trail.points.unshift(point);
        trail.interrupted = false;
      }
      for (const [id, trail] of trails) {
        while (
          trail.points.length &&
          (time - trail.points.at(-1).time >= lifetime ||
            trail.points.length > maxPoints)
        )
          trail.points.pop();
        if (!seen.has(id)) trail.interrupted = true;
        if (!trail.points.length) trails.delete(id);
      }
    },
  };
}

// How one ink sample looks at a given moment. The arms open quickly at first
// and then ever more slowly, like a real wake diffusing into the swell.
export function sampleInkWake(
  point,
  time,
  { lifetime = INK_WAKE_LIFETIME, reducedMotion = false } = {},
) {
  const age = clamp((time - point.time) / lifetime, 0, 1);
  const spreadAge = reducedMotion ? 0.18 : age;
  const strength = clamp(point.strength ?? 1, 0, 1);
  return {
    age,
    spread: 2.5 + Math.sqrt(spreadAge) * (12 + strength * 30),
    alpha: clamp((time - point.time) / 600, 0, 1) * (1 - age) ** 1.5 * 0.55,
    width: 0.7 + (1 - age) * 0.6,
  };
}

// Small seeded hand tremor so the pen line never reads as a vector stroke.
export function inkTremor(seed, side) {
  const value = Math.sin(seed * 12.9898 + side * 78.233) * 43758.5453;
  return (value - Math.floor(value) - 0.5) * 2;
}

// Build the two diverging arms and a faint keel track for one trail, in a
// locally unwrapped frame anchored near `referenceX` (usually the camera).
export function inkWakeStrokes(
  points,
  time,
  worldWidth,
  referenceX,
  options = {},
) {
  const strokes = [];
  if (!points || points.length < 2) return strokes;
  let anchor = nearestWrapped(points[0].x, referenceX, worldWidth);
  let previous = null;
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    const x =
      index === 0 ? anchor : nearestWrapped(point.x, anchor, worldWidth);
    anchor = x;
    const look = sampleInkWake(point, time, options);
    const normalX = -Math.sin(point.angle ?? 0);
    const normalY = Math.cos(point.angle ?? 0);
    const seed = (point.time ?? 0) * 0.001;
    const tremor = 0.6 + look.age * 1.8;
    const current = {
      x,
      y: point.y,
      look,
      left: {
        x: x + normalX * (look.spread + inkTremor(seed, 1) * tremor),
        y: point.y + normalY * (look.spread + inkTremor(seed, 1) * tremor),
      },
      right: {
        x: x - normalX * (look.spread + inkTremor(seed, 2) * tremor),
        y: point.y - normalY * (look.spread + inkTremor(seed, 2) * tremor),
      },
    };
    // Points are newest first, and a break flag cuts a point's link to the
    // older sample laid before it, so check the newer neighbour's flag.
    if (previous && !previous.breakBefore) {
      const alpha = Math.min(previous.look.alpha, look.alpha);
      if (alpha > 0.01) {
        const width = (previous.look.width + look.width) / 2;
        strokes.push(
          {
            kind: "arm",
            from: previous.left,
            to: current.left,
            alpha,
            width,
          },
          {
            kind: "arm",
            from: previous.right,
            to: current.right,
            alpha,
            width,
          },
        );
        // The keel track is a dotted pen line that fades well before the arms.
        if (index % 2 === 0 && look.age < 0.5)
          strokes.push({
            kind: "track",
            from: { x: previous.x, y: previous.y },
            to: { x, y: point.y },
            alpha: alpha * (1 - look.age * 2) * 0.7,
            width: width * 0.8,
          });
      }
    }
    previous = { ...current, breakBefore: point.breakBefore };
  }
  return strokes;
}
