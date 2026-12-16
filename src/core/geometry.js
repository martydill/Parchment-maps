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
  // Laying the band out can replace a buffer too small for it.
  const count = band(a[0], a[1], b[0], b[1], width, cap, arcSteps);
  return pairs(outline, count);
}

// The sines and cosines of a half-disc's steps, worked out once per step
// count: stroke clipping sweeps thousands of round caps a frame.
const arcTables = new Map();

function arcTable(arcSteps) {
  let table = arcTables.get(arcSteps);
  if (table) return table;
  table = { sines: [], cosines: [] };
  for (let step = 0; step <= arcSteps; step++) {
    const angle = (step / arcSteps) * Math.PI;
    table.sines.push(Math.sin(angle));
    table.cosines.push(Math.cos(angle));
  }
  if (arcTables.size >= 64) arcTables.clear();
  arcTables.set(arcSteps, table);
  return table;
}

// Outlines being made and clipped, as x, y pairs. A piece's band is laid out
// in `outline` and clipped back and forth between it and `spare`, so stroke
// clipping allocates nothing for the thousands of pieces a frame holds.
let outline = new Float64Array(64);
let spare = new Float64Array(64);

// [[x, y], ...] for the first `count` pairs of a list of coordinates.
function pairs(points, count) {
  const list = [];
  for (let index = 0; index < count; index++)
    list.push([points[index * 2], points[index * 2 + 1]]);
  return list;
}

// Lays segmentBand's outline out in `outline` and returns its point count.
function band(ax, ay, bx, by, width, cap, arcSteps) {
  const length = Math.hypot(bx - ax, by - ay);
  if (!(length > 0) || !(width > 0)) return 0;
  const half = width / 2;
  const dx = (bx - ax) / length,
    dy = (by - ay) / length;
  const nx = -dy * half,
    ny = dx * half;
  if (cap === "round") {
    // Half-discs swept from one side of each end round to the other.
    const { sines, cosines } = arcTable(arcSteps);
    const steps = sines.length;
    if (outline.length < steps * 4) outline = new Float64Array(steps * 8);
    let at = 0;
    for (let end = 0; end < 2; end++) {
      const x = end ? ax : bx,
        y = end ? ay : by,
        sign = end ? -1 : 1;
      for (let step = 0; step < steps; step++) {
        const along = sines[step] * half * sign,
          across = cosines[step] * sign;
        outline[at++] = x + dx * along + nx * across;
        outline[at++] = y + dy * along + ny * across;
      }
    }
    return steps * 2;
  }
  const extend = cap === "square" ? half : 0;
  const ex = dx * extend,
    ey = dy * extend;
  outline[0] = ax - ex + nx;
  outline[1] = ay - ey + ny;
  outline[2] = bx + ex + nx;
  outline[3] = by + ey + ny;
  outline[4] = bx + ex - nx;
  outline[5] = by + ey - ny;
  outline[6] = ax - ex - nx;
  outline[7] = ay - ey - ny;
  return 4;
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

// Working lists shared between calls: the polygon's edges, each edge's
// inward distance at a segment's start (`starts`) and its change per unit
// along the segment, the edges a piece comes near, and an outline's sides.
const edgeX = [];
const edgeY = [];
const edgeDx = [];
const edgeDy = [];
const edgeLengths = [];
const starts = [];
const slopes = [];
const nearEdges = [];
const sides = [];
// convexWinding's points, reused from call to call.
const windingX = [];
const windingY = [];

// clipStrokeToConvexPolygon for several strokes inside one polygon, each
// `{ lines, width, cap, dash, arcSteps }`: their polygons in the same order,
// or null when the polygon is not convex.
export function clipStrokesToConvexPolygon(strokes, convex) {
  const polygons = strokes.map(() => []);
  return eachClippedStroke(strokes, convex, (stroke, points, count) =>
    polygons[stroke].push(pairs(points, count)),
  )
    ? polygons
    : null;
}

// clipStrokesToConvexPolygon's polygons handed over one at a time, in the
// same order, as `emit(stroke, points, count)`: the index of the stroke and
// `count` x, y pairs at the start of `points`, which the next polygon
// reuses. `emit` must not clip strokes itself. Returns false, having emitted
// nothing, when the polygon is not convex.
//
// The polygon's winding and edges are worked out once for all the strokes.
// A dash or line piece is clipped only against the edges it comes within a
// stroke's reach of: the edges it stays clear of would leave it as it is, so
// the result is the same as clipping it against every edge, and a piece
// wholly beyond one edge is dropped unclipped.
export function eachClippedStroke(strokes, convex, emit) {
  const winding = convexWinding(convex);
  if (!winding) return false;
  let edgeCount = 0;
  for (let index = 0; index < convex.length; index++) {
    const a = convex[index];
    const b = convex[(index + 1) % convex.length];
    const ax = a[0],
      ay = a[1];
    const length = Math.hypot(b[0] - ax, b[1] - ay);
    if (length > 0) {
      edgeX[edgeCount] = ax;
      edgeY[edgeCount] = ay;
      edgeDx[edgeCount] = b[0] - ax;
      edgeDy[edgeCount] = b[1] - ay;
      edgeLengths[edgeCount] = length;
      edgeCount++;
    }
  }
  for (let stroke = 0; stroke < strokes.length; stroke++) {
    const {
      lines,
      width,
      cap = "butt",
      dash = [],
      arcSteps = 8,
    } = strokes[stroke];
    // How far a stroke's outline reaches from the points of its segment.
    const reach = (width / 2) * (cap === "square" ? Math.SQRT2 : 1) * 1.0001;
    for (let line = 0; line < lines.length; line++) {
      const a = lines[line][0],
        b = lines[line][1];
      const ax = a[0],
        ay = a[1];
      const length = Math.hypot(b[0] - ax, b[1] - ay);
      if (!(length > 0)) continue;
      // The stretch [low, high] of the line whose points are all at least
      // `reach` inside every edge: an outline along it needs no clipping.
      let low = 0,
        high = length;
      for (let index = 0; index < edgeCount; index++) {
        const ox = edgeX[index],
          oy = edgeY[index],
          ex = edgeDx[index],
          ey = edgeDy[index];
        const start =
          (winding * cross(ex, ey, ax - ox, ay - oy)) / edgeLengths[index];
        const end =
          (winding * cross(ex, ey, b[0] - ox, b[1] - oy)) / edgeLengths[index];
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
      const dx = b[0] - ax,
        dy = b[1] - ay;
      // Dashes, or the whole line as one piece.
      const dashes = dash.length ? dashIntervals(length, dash) : null;
      const pieces = dashes ? dashes.length : 1;
      pieces: for (let piece = 0; piece < pieces; piece++) {
        const from = dashes ? dashes[piece][0] : 0,
          to = dashes ? dashes[piece][1] : length;
        // The piece's ends, at these distances along the line.
        const sx = ax + (dx * from) / length,
          sy = ay + (dy * from) / length,
          tx = ax + (dx * to) / length,
          ty = ay + (dy * to) / length;
        if (from >= low && to <= high) {
          const count = band(sx, sy, tx, ty, width, cap, arcSteps);
          if (count) emit(stroke, outline, count);
          continue;
        }
        // A distance is linear along the line, so its ends bound it.
        let near = 0;
        for (let index = 0; index < edgeCount; index++) {
          const first = starts[index] + slopes[index] * from;
          const last = starts[index] + slopes[index] * to;
          if (Math.max(first, last) <= -reach) continue pieces;
          if (Math.min(first, last) < reach) nearEdges[near++] = index;
        }
        const count = band(sx, sy, tx, ty, width, cap, arcSteps);
        if (!count) continue;
        const inside = clipToEdges(count, near, winding);
        if (inside) emit(stroke, outline, inside);
      }
    }
  }
  return true;
}

// Sutherland-Hodgman clipping of the `count` points in `outline` against the
// first `near` edges listed in `nearEdges` of a convex polygon wound
// `winding`, point for point as clipToConvexPolygon clips it against those
// edges. Leaves what is left in `outline` and returns its point count, or 0
// when it has no area. An edge with every point on its inner side leaves the
// outline as it is.
function clipToEdges(count, near, winding) {
  for (let index = 0; index < near && count; index++) {
    const edge = nearEdges[index];
    const ax = edgeX[edge],
      ay = edgeY[edge],
      ex = edgeDx[edge],
      ey = edgeDy[edge];
    let kept = 0;
    for (let point = 0; point < count; point++) {
      const side =
        winding *
        cross(ex, ey, outline[point * 2] - ax, outline[point * 2 + 1] - ay);
      sides[point] = side;
      if (side >= 0) kept++;
    }
    if (kept === count) continue;
    if (!kept) return 0;
    // Each point leaves at most itself and one crossing.
    if (spare.length < count * 4) spare = new Float64Array(count * 8);
    let at = 0;
    for (let point = 0; point < count; point++) {
      const next = point + 1 === count ? 0 : point + 1;
      const px = outline[point * 2],
        py = outline[point * 2 + 1];
      const sp = sides[point],
        sq = sides[next];
      if (sp >= 0) {
        spare[at++] = px;
        spare[at++] = py;
      }
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        spare[at++] = px + (outline[next * 2] - px) * t;
        spare[at++] = py + (outline[next * 2 + 1] - py) * t;
      }
    }
    const clipped = spare;
    spare = outline;
    outline = clipped;
    count = at / 2;
  }
  return outlineHasArea(count) ? count : 0;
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

// hasArea for the first `count` points in `outline`.
function outlineHasArea(count) {
  if (count < 3) return false;
  let area = 0;
  for (let index = 0; index < count; index++) {
    const next = index + 1 === count ? 0 : index + 1;
    area +=
      outline[index * 2] * outline[next * 2 + 1] -
      outline[next * 2] * outline[index * 2 + 1];
  }
  return area !== 0;
}

// +1 or -1 for a convex polygon wound counterclockwise or clockwise (in
// y-down screen terms, the sign of its cross products), 0 for one that is not
// convex, not simple, or has no area. Repeated points are allowed.
export function convexWinding(polygon) {
  // The polygon's points less each repeat of the point before it.
  const total = polygon.length;
  let count = 0;
  for (let index = 0; index < total; index++) {
    const point = polygon[index];
    const previous = polygon[(index + total - 1) % total];
    const x = point[0],
      y = point[1];
    if (x !== previous[0] || y !== previous[1]) {
      windingX[count] = x;
      windingY[count] = y;
      count++;
    }
  }
  if (count < 3) return 0;
  let sign = 0;
  let turning = 0;
  for (let index = 0; index < count; index++) {
    const next = index + 1 === count ? 0 : index + 1;
    const after = next + 1 === count ? 0 : next + 1;
    const ax = windingX[index],
      ay = windingY[index],
      bx = windingX[next],
      by = windingY[next],
      cx = windingX[after],
      cy = windingY[after];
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
