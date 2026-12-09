export function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index++
  ) {
    const [x1, y1] = polygon[index];
    const [x2, y2] = polygon[previous];
    const intersects =
      y1 > y !== y2 > y &&
      x < ((x2 - x1) * (y - y1)) / (y2 - y1 + 0.00001) + x1;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function pointInWrappedPolygon(x, y, polygon, worldWidth) {
  if (!worldWidth) return pointInPolygon(x, y, polygon);
  const wrappedX = ((x % worldWidth) + worldWidth) % worldWidth;
  return [-worldWidth, 0, worldWidth].some((offset) =>
    pointInPolygon(wrappedX + offset, y, polygon),
  );
}

// Whether a point lies on any land polygon, checking every wrapped copy.
export function isLandPoint(x, y, lands, worldWidth) {
  return lands.some((land) =>
    pointInWrappedPolygon(x, y, land.poly, worldWidth),
  );
}

// Answers the same question as pointInPolygon for many points against one
// static polygon. Edges are bucketed into horizontal bands once, so a query
// only visits edges that can cross its row instead of the whole coastline.
// The crossing test is the same expression, so results match exactly.
export function createPolygonContainment(polygon, bandHeight = 16) {
  const ys = polygon.map(([, y]) => y);
  const top = Math.min(...ys),
    bottom = Math.max(...ys);
  const bandCount = Math.max(1, Math.floor((bottom - top) / bandHeight) + 1);
  const bands = Array.from({ length: bandCount }, () => []);
  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index++
  ) {
    const [x1, y1] = polygon[index];
    const [x2, y2] = polygon[previous];
    if (y1 === y2) continue;
    const first = Math.floor((Math.min(y1, y2) - top) / bandHeight);
    const last = Math.floor((Math.max(y1, y2) - top) / bandHeight);
    const edge = [x1, y1, x2, y2];
    for (let band = first; band <= last; band++) bands[band].push(edge);
  }
  return (x, y) => {
    // No edge straddles a row outside [top, bottom), and NaN fails here too.
    if (!(y >= top && y < bottom)) return false;
    let inside = false;
    for (const [x1, y1, x2, y2] of bands[Math.floor((y - top) / bandHeight)]) {
      if (
        y1 > y !== y2 > y &&
        x < ((x2 - x1) * (y - y1)) / (y2 - y1 + 0.00001) + x1
      )
        inside = !inside;
    }
    return inside;
  };
}

// Bounds reject distant islands before an exact coastline test. Build once for
// static map geometry; the returned query keeps the same wrapping semantics.
export function createWrappedPolygonLookup(polygons, worldWidth) {
  const entries = polygons.map((poly) => {
    const xs = poly.map(([x]) => x),
      ys = poly.map(([, y]) => y);
    return {
      contains: createPolygonContainment(poly),
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    };
  });
  const offsets = worldWidth ? [-worldWidth, 0, worldWidth] : [0];
  return (x, y) => {
    const wx = worldWidth ? ((x % worldWidth) + worldWidth) % worldWidth : x;
    return entries.some(({ contains, left, right, top, bottom }) => {
      if (y < top || y > bottom) return false;
      return offsets.some((offset) => {
        const px = wx + offset;
        return px >= left && px <= right && contains(px, y);
      });
    });
  };
}

function cross(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

// Intersect the finite ray with both axis slabs before testing polygon edges.
// Bounds are inclusive so a grazing ray or an origin on the coast is retained.
export function rayIntersectsBounds(px, py, dx, dy, bounds, maxDistance) {
  let near = 0;
  let far = maxDistance;
  if (dx === 0) {
    if (px < bounds.left || px > bounds.right) return false;
  } else {
    const a = (bounds.left - px) / dx;
    const b = (bounds.right - px) / dx;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  if (dy === 0) {
    if (py < bounds.top || py > bounds.bottom) return false;
  } else {
    const a = (bounds.top - py) / dy;
    const b = (bounds.bottom - py) / dy;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far;
}

// A connected rectangle is strictly inside a polygon when its center is inside
// and no polygon edge enters it. Boundary contact is deliberately rejected.
export function polygonContainsBounds(polygon, bounds) {
  if (
    !pointInPolygon(
      (bounds.left + bounds.right) / 2,
      (bounds.top + bounds.bottom) / 2,
      polygon,
    )
  )
    return false;
  for (let index = 0; index < polygon.length; index++) {
    const [ax, ay] = polygon[index];
    const [bx, by] = polygon[(index + 1) % polygon.length];
    if (rayIntersectsBounds(ax, ay, bx - ax, by - ay, bounds, 1)) return false;
  }
  return true;
}

// Answers polygonContainsBounds for many small rectangles against one static
// polygon. Edges are bucketed once into a coarse grid of square cells, so a
// query only tests the edges whose own bounds share a cell with it. The
// center and edge tests are the same expressions, so results match exactly.
export function createPolygonBoundsContainment(polygon, cellSize = 64) {
  if (!polygon.length) return () => false;
  const contains = createPolygonContainment(polygon);
  const xs = polygon.map(([x]) => x);
  const ys = polygon.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const columns = Math.floor((Math.max(...xs) - left) / cellSize) + 1;
  const rows = Math.floor((Math.max(...ys) - top) / cellSize) + 1;
  const cells = Array.from({ length: columns * rows }, () => []);
  const column = (x) =>
    Math.min(columns - 1, Math.max(0, Math.floor((x - left) / cellSize)));
  const row = (y) =>
    Math.min(rows - 1, Math.max(0, Math.floor((y - top) / cellSize)));
  for (let index = 0; index < polygon.length; index++) {
    const [ax, ay] = polygon[index];
    const [bx, by] = polygon[(index + 1) % polygon.length];
    const edge = [ax, ay, bx - ax, by - ay];
    for (let r = row(Math.min(ay, by)); r <= row(Math.max(ay, by)); r++)
      for (let c = column(Math.min(ax, bx)); c <= column(Math.max(ax, bx)); c++)
        cells[r * columns + c].push(edge);
  }
  return (bounds) => {
    if (
      !contains(
        (bounds.left + bounds.right) / 2,
        (bounds.top + bounds.bottom) / 2,
      )
    )
      return false;
    // An edge that touches the rectangle has a point inside it, and that
    // point's cell lies in both the edge's and the rectangle's cell ranges.
    const lastColumn = column(bounds.right);
    const lastRow = row(bounds.bottom);
    for (let r = row(bounds.top); r <= lastRow; r++)
      for (let c = column(bounds.left); c <= lastColumn; c++)
        for (const [ax, ay, dx, dy] of cells[r * columns + c])
          if (rayIntersectsBounds(ax, ay, dx, dy, bounds, 1)) return false;
    return true;
  };
}

export function raySegmentDistance(
  px,
  py,
  dx,
  dy,
  ax,
  ay,
  bx,
  by,
  maxDistance,
) {
  const sx = bx - ax;
  const sy = by - ay;
  const denominator = cross(dx, dy, sx, sy);
  if (Math.abs(denominator) < 1e-8) return null;

  const qx = ax - px;
  const qy = ay - py;
  const rayDistance = cross(qx, qy, sx, sy) / denominator;
  const segmentProgress = cross(qx, qy, dx, dy) / denominator;
  return rayDistance >= 0 &&
    rayDistance <= maxDistance &&
    segmentProgress >= 0 &&
    segmentProgress <= 1
    ? rayDistance
    : null;
}

export function polygonCentroid(polygon) {
  return {
    x: polygon.reduce((total, point) => total + point[0], 0) / polygon.length,
    y: polygon.reduce((total, point) => total + point[1], 0) / polygon.length,
  };
}

export function expandPolygon(polygon, amount) {
  const centroid = polygonCentroid(polygon);
  return polygon.map(([x, y]) => {
    const dx = x - centroid.x;
    const dy = y - centroid.y;
    const distance = Math.hypot(dx, dy) || 1;
    return [x + (dx / distance) * amount, y + (dy / distance) * amount];
  });
}

// The area a stroke of the given width and canvas lineCap covers along one
// segment, as a convex polygon: a rectangle for "butt", lengthened by half
// the width at each end for "square", and with half-discs of `arcSteps`
// sides for "round". Every outline winds the same way relative to its
// segment's direction, so overlapping outlines filled together with the
// nonzero rule join as overlapping strokes do. A segment too short to have a
// direction covers nothing.
export function segmentBand(a, b, width, cap = "butt", arcSteps = 8) {
  const [ax, ay] = a,
    [bx, by] = b;
  const length = Math.hypot(bx - ax, by - ay);
  if (!(length > 0) || !(width > 0)) return [];
  const half = width / 2;
  const dx = (bx - ax) / length,
    dy = (by - ay) / length;
  const nx = -dy * half,
    ny = dx * half;
  if (cap === "round") {
    // Half-discs swept from one side of each end round to the other.
    const outline = [];
    for (const [x, y, sign] of [
      [bx, by, 1],
      [ax, ay, -1],
    ])
      for (let step = 0; step <= arcSteps; step++) {
        const angle = (step / arcSteps) * Math.PI;
        const along = Math.sin(angle) * half * sign,
          across = Math.cos(angle) * sign;
        outline.push([
          x + dx * along + nx * across,
          y + dy * along + ny * across,
        ]);
      }
    return outline;
  }
  const extend = cap === "square" ? half : 0;
  const ex = dx * extend,
    ey = dy * extend;
  return [
    [ax - ex + nx, ay - ey + ny],
    [bx + ex + nx, by + ey + ny],
    [bx + ex - nx, by + ey - ny],
    [ax - ex - nx, ay - ey - ny],
  ];
}

// The "on" stretches of a canvas dash pattern along a line of the given
// length, as [start, end] distances, restarted at the line's start as canvas
// restarts it on every subpath. An odd pattern repeats once to make it even,
// as in canvas; a pattern with no positive length, or a negative or
// non-finite entry, dashes nothing.
export function dashIntervals(length, pattern) {
  const dashes = pattern.length % 2 ? [...pattern, ...pattern] : pattern;
  const period = dashes.reduce((sum, value) => sum + value, 0);
  if (
    !(length > 0) ||
    !(period > 0) ||
    !dashes.every((value) => value >= 0 && Number.isFinite(value))
  )
    return [];
  const intervals = [];
  let distance = 0;
  for (let index = 0; distance < length; index = (index + 1) % dashes.length) {
    const end = Math.min(length, distance + dashes[index]);
    if (index % 2 === 0 && end > distance) intervals.push([distance, end]);
    distance = end;
  }
  return intervals;
}

// The area that stroking each segment covers inside a convex polygon, as
// convex polygons to fill together with the nonzero rule: what a stroke of
// the segments with this width, lineCap, and dash pattern leaves inside a
// clip to the polygon. Stretches of a line far enough inside every edge are
// kept whole without clipping. Returns null when the polygon is not convex.
export function clipStrokeToConvexPolygon(segments, options, convex) {
  return (
    clipStrokesToConvexPolygon(
      [{ ...options, lines: segments }],
      convex,
    )?.[0] ?? null
  );
}

const starts = [];
const slopes = [];

// clipStrokeToConvexPolygon for several strokes inside one polygon, each
// `{ lines, width, cap, dash, arcSteps }`: their polygons in the same order,
// or null when the polygon is not convex. The polygon's winding and edges are
// worked out once for all of them. A dash or line piece is clipped only
// against the edges it comes within a stroke's reach of: the edges it stays
// clear of would leave it as it is, so the result is the same as clipping it
// against every edge, and a piece wholly beyond one edge is dropped unclipped.
export function clipStrokesToConvexPolygon(strokes, convex) {
  const winding = convexWinding(convex);
  if (!winding) return null;
  const edges = [];
  for (let index = 0; index < convex.length; index++) {
    const [ax, ay] = convex[index];
    const [bx, by] = convex[(index + 1) % convex.length];
    const length = Math.hypot(bx - ax, by - ay);
    if (length > 0) edges.push([ax, ay, bx - ax, by - ay, length]);
  }
  // Each edge's inward distance at the segment's start (`starts`, shared
  // between calls), and its change per unit along the segment.
  const near = [];
  return strokes.map(
    ({ lines, width, cap = "butt", dash = [], arcSteps = 8 }) => {
      // How far a stroke's outline reaches from the points of its segment.
      const reach = (width / 2) * (cap === "square" ? Math.SQRT2 : 1) * 1.0001;
      const polygons = [];
      for (const [a, b] of lines) {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(length > 0)) continue;
        // The stretch [low, high] of the line whose points are all at least
        // `reach` inside every edge: an outline along it needs no clipping.
        let low = 0,
          high = length;
        for (const [index, [ax, ay, ex, ey, edgeLength]] of edges.entries()) {
          const start =
            (winding * cross(ex, ey, a[0] - ax, a[1] - ay)) / edgeLength;
          const end =
            (winding * cross(ex, ey, b[0] - ax, b[1] - ay)) / edgeLength;
          const slope = (end - start) / length;
          starts[index] = start;
          slopes[index] = slope;
          if (slope === 0) {
            if (start < reach) high = -1;
          } else {
            const crossing = (reach - start) / slope;
            if (slope > 0) low = Math.max(low, crossing);
            else high = Math.min(high, crossing);
          }
        }
        const at = (distance) => [
          a[0] + ((b[0] - a[0]) * distance) / length,
          a[1] + ((b[1] - a[1]) * distance) / length,
        ];
        const pieces = dash.length
          ? dashIntervals(length, dash)
          : [[0, length]];
        pieces: for (const [from, to] of pieces) {
          if (from >= low && to <= high) {
            const outline = segmentBand(at(from), at(to), width, cap, arcSteps);
            if (outline.length) polygons.push(outline);
            continue;
          }
          // A distance is linear along the line, so its ends bound it.
          near.length = 0;
          for (let index = 0; index < edges.length; index++) {
            const first = starts[index] + slopes[index] * from;
            const last = starts[index] + slopes[index] * to;
            if (Math.max(first, last) <= -reach) continue pieces;
            if (Math.min(first, last) < reach) near.push(edges[index]);
          }
          const outline = segmentBand(at(from), at(to), width, cap, arcSteps);
          if (!outline.length) continue;
          const inside = clipToEdges(outline, near, winding);
          if (inside.length) polygons.push(inside);
        }
      }
      return polygons;
    },
  );
}

// Sutherland-Hodgman clipping of a polygon against the given edges
// ([x, y, dx, dy] each) of a convex polygon wound `winding`, point for point
// as clipToConvexPolygon clips it against those edges; [] when what is left
// has no area.
function clipToEdges(subject, edges, winding) {
  let output = subject;
  for (let index = 0; index < edges.length && output.length; index++) {
    const [ax, ay, ex, ey] = edges[index];
    const input = output;
    const sides = input.map(
      ([x, y]) => winding * cross(ex, ey, x - ax, y - ay),
    );
    output = [];
    for (let point = 0; point < input.length; point++) {
      const next = (point + 1) % input.length;
      const p = input[point],
        q = input[next];
      const sp = sides[point],
        sq = sides[next];
      if (sp >= 0) output.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        output.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  return hasArea(output) ? output : [];
}

// Whether a polygon has three or more points and encloses some area.
function hasArea(polygon) {
  if (polygon.length < 3) return false;
  let area = 0;
  for (let index = 0; index < polygon.length; index++) {
    const [ax, ay] = polygon[index];
    const [bx, by] = polygon[(index + 1) % polygon.length];
    area += ax * by - bx * ay;
  }
  return area !== 0;
}

// +1 or -1 for a convex polygon wound counterclockwise or clockwise (in
// y-down screen terms, the sign of its cross products), 0 for one that is not
// convex, not simple, or has no area. Repeated points are allowed.
export function convexWinding(polygon) {
  let sign = 0;
  let turning = 0;
  const points = polygon.filter(([x, y], index) => {
    const [px, py] = polygon[(index + polygon.length - 1) % polygon.length];
    return x !== px || y !== py;
  });
  if (points.length < 3) return 0;
  for (let index = 0; index < points.length; index++) {
    const [ax, ay] = points[index];
    const [bx, by] = points[(index + 1) % points.length];
    const [cx, cy] = points[(index + 2) % points.length];
    const turn = cross(bx - ax, by - ay, cx - bx, cy - by);
    if (!Number.isFinite(turn)) return 0;
    if (turn) {
      if (sign && Math.sign(turn) !== sign) return 0;
      sign = Math.sign(turn);
    }
    turning += Math.atan2(turn, (bx - ax) * (cx - bx) + (by - ay) * (cy - by));
  }
  // A star turns the same way at every corner but circles more than once.
  return sign && Math.abs(Math.abs(turning) - Math.PI * 2) < 1e-6 ? sign : 0;
}

// The part of a polygon inside a convex polygon of either winding, by
// clipping it against each edge in turn (Sutherland-Hodgman). Returns null
// when the clip polygon is not convex, and [] when nothing is inside.
export function clipToConvexPolygon(
  subject,
  convex,
  winding = convexWinding(convex),
) {
  if (!winding) return null;
  let output = subject;
  for (let index = 0; index < convex.length && output.length; index++) {
    const [ax, ay] = convex[index];
    const [bx, by] = convex[(index + 1) % convex.length];
    if (ax === bx && ay === by) continue;
    const side = ([x, y]) => winding * cross(bx - ax, by - ay, x - ax, y - ay);
    const input = output;
    output = [];
    for (let point = 0; point < input.length; point++) {
      const p = input[point];
      const q = input[(point + 1) % input.length];
      const sp = side(p),
        sq = side(q);
      if (sp >= 0) output.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        output.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  // What only touches the polygon's edge has no area to fill.
  return hasArea(output) ? output : [];
}
