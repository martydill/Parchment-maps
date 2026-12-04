import { wrappedDelta } from "./math.js";
import { findCoursePath, segmentClear } from "./navfield.js";
import { unwrapPath } from "./routes.js";

// Reuse the route between nearby frames, but only attach the moving ship when
// its new first leg is still clear. Both map views consume this same planner.
// `fallbackField` is consulted only when `field` yields no course: a planner
// that avoids shoals can still fall back to a land-only route when shallows
// close the only passage or surround the ship.
//
// Shoals only slow a careful ship, so a shoal-free course is not worth any
// price: when it runs more than SHOAL_DETOUR_LIMIT times the land-only course
// (and by a real distance), the land-only course is used instead. A ship that
// is already inside a shoal patch near its harbor is then not sent back the
// way it came to go around it.
export const SHOAL_DETOUR_LIMIT = 1.5;
export const SHOAL_DETOUR_CELLS = 8;

export function coursePathLength(points, width = Infinity) {
  let length = 0;
  for (let index = 1; index < (points?.length ?? 0); index++) {
    const [ax, ay] = points[index - 1];
    const [bx, by] = points[index];
    const dx = Number.isFinite(width) ? wrappedDelta(bx, ax, width) : bx - ax;
    length += Math.hypot(dx, by - ay);
  }
  return length;
}

export function createCoursePlanner(field, fallbackField = null) {
  let cached = null;
  const planPoints = (origin, destination) => {
    const points = findCoursePath(field, origin, destination);
    if (!fallbackField) return { points, field };
    const direct = findCoursePath(fallbackField, origin, destination);
    if (!points.length) return { points: direct, field: fallbackField };
    const detour = coursePathLength(points, field.width);
    const shortest = coursePathLength(direct, fallbackField.width);
    if (
      direct.length &&
      detour > shortest * SHOAL_DETOUR_LIMIT &&
      detour - shortest > field.cellSize * SHOAL_DETOUR_CELLS
    )
      return { points: direct, field: fallbackField };
    return { points, field };
  };
  return (origin, destination) => {
    const reusable =
      cached &&
      cached.destination.x === destination.x &&
      cached.destination.y === destination.y &&
      Math.hypot(
        wrappedDelta(origin.x, cached.origin.x, field.width),
        origin.y - cached.origin.y,
      ) <
        field.cellSize * 4;
    if (
      reusable &&
      origin.x === cached.origin.x &&
      origin.y === cached.origin.y
    ) {
      return unwrapPath(cached.points, origin.x, field.width);
    }
    const next = reusable && cached.points[1];
    if (next && segmentClear(cached.field, origin.x, origin.y, ...next)) {
      return unwrapPath(
        [[origin.x, origin.y], ...cached.points.slice(1)],
        origin.x,
        field.width,
      );
    }
    if (!reusable || next) {
      cached = {
        origin: { x: origin.x, y: origin.y },
        destination: { x: destination.x, y: destination.y },
        ...planPoints(origin, destination),
      };
    }
    return unwrapPath(cached.points, origin.x, field.width);
  };
}

export function createNavigationState() {
  return { destination: null };
}

export function normalizeNavigationState(value, portNames = []) {
  const destination =
    value && typeof value.destination === "string" ? value.destination : null;
  return {
    destination: portNames.includes(destination) ? destination : null,
  };
}

export function plotCourse(state, destination, portNames = []) {
  if (!portNames.includes(destination)) return false;
  state.destination = destination;
  return true;
}

export function clearCourse(state) {
  state.destination = null;
}

export function courseBearing(origin, destination, worldWidth) {
  const dx = wrappedDelta(destination.x, origin.x, worldWidth);
  const dy = destination.y - origin.y;
  return {
    angle: Math.atan2(dy, dx),
    distance: Math.hypot(dx, dy),
    destinationX: origin.x + dx,
  };
}

// Convert a screen-space heading (0 = east, clockwise with y pointing down)
// into a nautical compass bearing in whole degrees (0 = north, 90 = east).
export function compassBearingDegrees(angle) {
  const degrees = Math.round((angle * 180) / Math.PI + 90);
  return ((degrees % 360) + 360) % 360;
}

export function compassDirection(angle) {
  const directions = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];
  const normalized = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return directions[
    Math.round((normalized / (Math.PI * 2)) * directions.length) %
      directions.length
  ];
}

// Pick the harbor the ship is lying off. A port already in range stays
// selected until the ship leaves a wider release radius, so a ship idling
// at the boundary does not flicker between docking and other actions.
export function selectNearPort(
  ports,
  position,
  { radius, releaseRadius = radius, previous = null, distance },
) {
  let nearest = null;
  let best = radius;
  for (const port of ports) {
    const d = distance(position, port);
    if (d < best) {
      best = d;
      nearest = port;
    }
  }
  if (nearest) return nearest;
  if (previous && distance(position, previous) < releaseRadius) return previous;
  return null;
}

// Distance a voyage must cover before an idle ship moors on arrival, so a
// ship that has only just cast off is not re-anchored in its own harbor.
export const MIN_MOORING_VOYAGE_DISTANCE = 35;

// Should an idle ship drop anchor off a harbor? Only at the end of a real
// passage, with no helm input and almost no way on, so wind and current
// cannot carry it back out of docking range.
export function shouldMoorOffPort({
  nearPort,
  anchored,
  steering,
  speed,
  voyageDistance = Infinity,
}) {
  return (
    Boolean(nearPort) &&
    !anchored &&
    !steering &&
    speed < 12 &&
    voyageDistance > MIN_MOORING_VOYAGE_DISTANCE
  );
}

// Steering guidance along a planned route: the heading to the next waypoint
// (not the straight line to the destination, which may cross land) and the
// distance still to sail along the route.
export function routeGuidance(points, worldWidth) {
  if (!Array.isArray(points) || points.length < 2) return null;
  let distance = 0;
  for (let index = 1; index < points.length; index++) {
    const [ax, ay] = points[index - 1];
    const [bx, by] = points[index];
    distance += Math.hypot(wrappedDelta(bx, ax, worldWidth), by - ay);
  }
  const [ox, oy] = points[0];
  const [nx, ny] = points[1];
  return {
    angle: Math.atan2(ny - oy, wrappedDelta(nx, ox, worldWidth)),
    distance,
    waypointsRemaining: points.length - 1,
  };
}
