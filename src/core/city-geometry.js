// Planar helpers for the city plan. Polygons are arrays of {x, y} vertices;
// a vertex may carry a `tag` naming what created the edge that leaves it
// (a neighboring Voronoi site index, or -1 for the outer bounds).

export function polygonArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function polygonCentroid(polygon) {
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    x += (a.x + b.x) * cross;
    y += (a.y + b.y) * cross;
  }
  if (Math.abs(area) < 1e-12) {
    const n = polygon.length || 1;
    return {
      x: polygon.reduce((sum, p) => sum + p.x, 0) / n,
      y: polygon.reduce((sum, p) => sum + p.y, 0) / n,
    };
  }
  return { x: x / (3 * area), y: y / (3 * area) };
}

// Sutherland–Hodgman clip keeping nx*x + ny*y <= c. Edges along the clip
// line take `tag`; surviving edges keep their own.
export function clipPolygon(polygon, nx, ny, c, tag = -1) {
  const result = [];
  const side = (p) => nx * p.x + ny * p.y - c;
  for (let i = 0; i < polygon.length; i++) {
    const current = polygon[i];
    const next = polygon[(i + 1) % polygon.length];
    const a = side(current);
    const b = side(next);
    const cross = () => {
      const t = a / (a - b);
      return {
        x: current.x + (next.x - current.x) * t,
        y: current.y + (next.y - current.y) * t,
      };
    };
    if (a <= 0) {
      result.push({ x: current.x, y: current.y, tag: current.tag });
      if (b > 0) result.push({ ...cross(), tag });
    } else if (b <= 0) {
      result.push({ ...cross(), tag: current.tag });
    }
  }
  return result;
}

// Voronoi cells by half-plane clipping. Each cell edge is tagged with the
// neighboring site that bounds it. Quadratic, which is ample for a town.
export function voronoiCells(sites, bounds) {
  return sites.map((site, index) => {
    let polygon = [
      { x: bounds.minX, y: bounds.minY, tag: -1 },
      { x: bounds.maxX, y: bounds.minY, tag: -1 },
      { x: bounds.maxX, y: bounds.maxY, tag: -1 },
      { x: bounds.minX, y: bounds.maxY, tag: -1 },
    ];
    const others = sites
      .map((other, j) => ({
        j,
        distance: Math.hypot(other.x - site.x, other.y - site.y),
      }))
      .filter(({ j }) => j !== index)
      .sort((a, b) => a.distance - b.distance);
    for (const { j, distance } of others) {
      const reach = Math.max(
        ...polygon.map((p) => Math.hypot(p.x - site.x, p.y - site.y)),
      );
      if (distance > reach * 2) break;
      const other = sites[j];
      const nx = other.x - site.x;
      const ny = other.y - site.y;
      const c = (nx * (other.x + site.x)) / 2 + (ny * (other.y + site.y)) / 2;
      polygon = clipPolygon(polygon, nx, ny, c, j);
      if (polygon.length < 3) break;
    }
    return { site, index, polygon };
  });
}

// Shrink a convex polygon, moving each edge inward by its own distance.
export function insetConvex(polygon, distanceFor) {
  const centroid = polygonCentroid(polygon);
  let result = polygon.map((p) => ({ ...p }));
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const distance = distanceFor(i, a, b);
    if (!(distance > 0)) continue;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 1e-9) continue;
    let nx = -(b.y - a.y) / length;
    let ny = (b.x - a.x) / length;
    // Point the normal outward, away from the centroid.
    if (nx * (centroid.x - a.x) + ny * (centroid.y - a.y) > 0) {
      nx = -nx;
      ny = -ny;
    }
    result = clipPolygon(result, nx, ny, nx * a.x + ny * a.y - distance, a.tag);
    if (result.length < 3) return [];
  }
  return result;
}

// Cut a convex polygon along the line through (px, py) whose normal is
// (nx, ny), leaving a gap of `gap` between the halves.
export function splitConvex(polygon, px, py, nx, ny, gap = 0) {
  const length = Math.hypot(nx, ny) || 1;
  const ux = nx / length;
  const uy = ny / length;
  const c = ux * px + uy * py;
  return [
    clipPolygon(polygon, ux, uy, c - gap / 2),
    clipPolygon(polygon, -ux, -uy, -c - gap / 2),
  ].filter((part) => part.length >= 3);
}

export function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

export function distanceToSegment(x, y, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared),
        );
  return Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
}

// Corner cutting for hand-drawn curves; open polylines keep their ends.
export function chaikin(points, iterations = 2, closed = false) {
  let result = points;
  for (let step = 0; step < iterations; step++) {
    if (result.length < 3) return result;
    const next = closed ? [] : [result[0]];
    const count = closed ? result.length : result.length - 1;
    for (let i = 0; i < count; i++) {
      const a = result[i];
      const b = result[(i + 1) % result.length];
      next.push(
        { x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 },
        { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 },
      );
    }
    if (!closed) next.push(result.at(-1));
    result = next;
  }
  return result;
}

// Shift an open polyline sideways along its local normals.
export function offsetPolyline(points, distance) {
  return points.map((point, i) => {
    const previous = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const length = Math.hypot(dx, dy) || 1;
    return {
      x: point.x - (dy / length) * distance,
      y: point.y + (dx / length) * distance,
    };
  });
}
