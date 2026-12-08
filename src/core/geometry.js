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
