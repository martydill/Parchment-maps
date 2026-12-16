// Land-avoiding navigation for sea lanes and player course markers.
//
// Rival merchants and the player's fleet follow fixed polylines ("sea lanes").
// Several of those lanes cut straight across islands. This module bakes a
// land-avoiding detour into a lane's waypoints by rasterizing the world's land
// polygons into a grid once, then running a small A* per lane segment that
// crosses land. Everything here is pure and deterministic; DOM/Canvas live in
// app.js. The grid is cylindrical in x (the world wraps horizontally), so a
// lane that crosses the east/west seam still routes the short way around.

import { wrap, wrappedDelta } from "./math.js";

const EPS = 0.00001;
const SQRT2 = Math.SQRT2;

// The eight neighbor steps, orthogonal first, as column and row offsets.
const DIRECTION_COLS = [1, -1, 0, 0, 1, 1, -1, -1];
const DIRECTION_ROWS = [0, 0, 1, -1, 1, -1, 1, -1];
const DIRECTION_DIAGONAL = [false, false, false, false, true, true, true, true];

// Rasterize every land polygon into a blocked-cell grid. The grid wraps in x,
// so polygons that straddle the world seam are filled at x-offsets -W, 0, +W
// (bbox-culled), matching pointInWrappedPolygon. No dilation: navigating on raw
// land keeps existing sea lanes navigable. Conservative mode also blocks every
// coast edge cell, keeping player course markers clear of thin headlands.
export function buildSeaField(
  lands,
  { width, height, cellSize = 10, conservative = false },
) {
  const cols = Math.max(1, Math.ceil(width / cellSize));
  const rows = Math.max(1, Math.ceil(height / cellSize));
  const grid = new Uint8Array(cols * rows);
  const field = { grid, cols, rows, cellSize, width, height };
  const offsets = [-width, 0, width];
  for (const land of lands) {
    const poly = land && land.poly;
    if (!Array.isArray(poly) || poly.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const point of poly) {
      if (point[0] < minX) minX = point[0];
      if (point[0] > maxX) maxX = point[0];
    }
    for (const offset of offsets) {
      if (maxX + offset < 0 || minX + offset >= width) continue;
      rasterizePolygon(field, poly, offset);
      if (conservative) rasterizeCoastline(field, poly, offset);
    }
  }
  return field;
}

// Block the cells under each shoal ellipse ([x, y, radiusX, radiusY, ...]) so
// player courses steer around shallows instead of across them. `reach` is the
// fraction of each radius to block: a reach of 0.75 covers every point whose
// grounding exposure (1 − normalized distance) exceeds 0.25, comfortably
// outside the 0.4 exposure at which a ship under way runs aground. Returns
// the same field, mutated, for chaining.
export function blockSeaEllipses(field, ellipses, { reach = 0.75 } = {}) {
  const { cols, rows, cellSize, grid, width } = field;
  for (const ellipse of ellipses || []) {
    const [x, y, radiusX, radiusY] = ellipse;
    const rx = radiusX * reach;
    const ry = radiusY * reach;
    if (!(rx > 0 && ry > 0)) continue;
    const r0 = Math.max(0, Math.floor((y - ry) / cellSize));
    const r1 = Math.min(rows - 1, Math.floor((y + ry) / cellSize));
    const c0 = Math.floor((x - rx) / cellSize);
    const c1 = Math.floor((x + rx) / cellSize);
    for (let r = r0; r <= r1; r += 1) {
      const cy = (r + 0.5) * cellSize;
      for (let c = c0; c <= c1; c += 1) {
        const cx = (c + 0.5) * cellSize;
        const dx = wrappedDelta(cx, x, width) / rx;
        const dy = (cy - y) / ry;
        if (dx * dx + dy * dy <= 1) grid[r * cols + wrapCol(field, c)] = 1;
      }
    }
  }
  return field;
}

// Block every cell touched by a coastline, including thin headlands that lie
// between scanlines. Player course markers use this stricter field so even a
// simplified leg cannot clip a small protrusion of the actual land polygon.
function rasterizeCoastline(field, poly, offset) {
  const { cols, rows, cellSize, grid } = field;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dy = b[1] - a[1];
    const r0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - EPS) / cellSize));
    const r1 = Math.min(rows - 1, Math.floor(Math.max(a[1], b[1]) / cellSize));
    for (let r = r0; r <= r1; r += 1) {
      const t0 = dy ? Math.max(0, Math.min(1, (r * cellSize - a[1]) / dy)) : 0;
      const t1 = dy
        ? Math.max(0, Math.min(1, ((r + 1) * cellSize - a[1]) / dy))
        : 1;
      const x0 = a[0] + (b[0] - a[0]) * t0 + offset;
      const x1 = a[0] + (b[0] - a[0]) * t1 + offset;
      const c0 = Math.max(0, Math.floor((Math.min(x0, x1) - EPS) / cellSize));
      const c1 = Math.min(cols - 1, Math.floor(Math.max(x0, x1) / cellSize));
      for (let c = c0; c <= c1; c += 1) grid[r * cols + c] = 1;
    }
  }
}

function rasterizePolygon(field, poly, offset) {
  const { cols, rows, cellSize, grid } = field;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of poly) {
    if (point[1] < minY) minY = point[1];
    if (point[1] > maxY) maxY = point[1];
  }
  let r0 = Math.floor(minY / cellSize);
  let r1 = Math.floor(maxY / cellSize);
  if (r0 < 0) r0 = 0;
  if (r1 >= rows) r1 = rows - 1;
  const last = poly[poly.length - 1];
  for (let r = r0; r <= r1; r += 1) {
    const y = (r + 0.5) * cellSize;
    const crossings = [];
    let px = last[0];
    let py = last[1];
    for (let i = 0; i < poly.length; i += 1) {
      const cx = poly[i][0];
      const cy = poly[i][1];
      if (py > y !== cy > y) {
        crossings.push(((cx - px) * (y - py)) / (cy - py + EPS) + px + offset);
      }
      px = cx;
      py = cy;
    }
    if (crossings.length < 2) continue;
    crossings.sort((a, b) => a - b);
    const base = r * cols;
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      let c0 = Math.floor(crossings[k] / cellSize);
      let c1 = Math.floor(crossings[k + 1] / cellSize);
      if (c0 < 0) c0 = 0;
      if (c1 >= cols) c1 = cols - 1;
      for (let c = c0; c <= c1; c += 1) grid[base + c] = 1;
    }
  }
}

function wrapCol(field, col) {
  const { cols } = field;
  return ((col % cols) + cols) % cols;
}

function cellCenterWorld(field, col, row) {
  const c = wrapCol(field, col);
  return [
    c * field.cellSize + field.cellSize / 2,
    row * field.cellSize + field.cellSize / 2,
  ];
}

function isCellBlocked(field, col, row) {
  if (row < 0 || row >= field.rows) return true;
  return field.grid[row * field.cols + wrapCol(field, col)] === 1;
}

// True when no land cell lies under (or, with padding, near) the segment. The
// segment is walked in the wrapped-x direction at half-cell spacing so a thin
// spur between samples can't slip through.
export function segmentClear(field, ax, ay, bx, by, options) {
  const padding = options?.padding ?? 0;
  const dx = wrappedDelta(bx, ax, field.width);
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-9) return cellOpenAt(field, ax, ay, padding);
  const step = field.cellSize / 2;
  const count = Math.max(1, Math.ceil(dist / step));
  if (padding !== 0) {
    for (let i = 0; i <= count; i += 1) {
      const t = i / count;
      if (!cellOpenAt(field, ax + dx * t, ay + dy * t, padding)) return false;
    }
    return true;
  }
  // Without padding each sample reads one cell, and half-cell steps read
  // most cells twice: skip a sample that lands in the cell just found open.
  const { cols, rows, grid, cellSize, width } = field;
  let previous = -1;
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    const col = Math.floor(wrap(ax + dx * t, width) / cellSize);
    const row = Math.floor((ay + dy * t) / cellSize);
    if (row < 0 || row >= rows) return false;
    const cell = row * cols + wrapCol(field, col);
    if (cell === previous) continue;
    if (grid[cell]) return false;
    previous = cell;
  }
  return true;
}

function cellOpenAt(field, x, y, padding) {
  const { cols, rows, grid } = field;
  const col = Math.floor(wrap(x, field.width) / field.cellSize);
  const row = Math.floor(y / field.cellSize);
  if (row < 0 || row >= rows) return false;
  for (let dr = -padding; dr <= padding; dr += 1) {
    const rr = row + dr;
    if (rr < 0 || rr >= rows) continue;
    for (let dc = -padding; dc <= padding; dc += 1) {
      const cc = wrapCol(field, col + dc);
      if (grid[rr * cols + cc]) return false;
    }
  }
  return true;
}

function snapToOpenCell(field, x, y, towardX, towardY, ring) {
  const startCol = Math.floor(wrap(x, field.width) / field.cellSize);
  const startRow = Math.floor(y / field.cellSize);
  const gx = wrappedDelta(towardX, x, field.width);
  const gy = towardY - y;
  const glen = Math.hypot(gx, gy) || 1;
  const ux = gx / glen;
  const uy = gy / glen;
  for (let radius = 0; radius <= ring; radius += 1) {
    let best = null;
    let bestScore = -Infinity;
    for (let dr = -radius; dr <= radius; dr += 1) {
      for (let dc = -radius; dc <= radius; dc += 1) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue;
        const col = startCol + dc;
        const row = startRow + dr;
        if (isCellBlocked(field, col, row)) continue;
        const [wx, wy] = cellCenterWorld(field, col, row);
        const vx = wrappedDelta(wx, x, field.width);
        const vy = wy - y;
        const vlen = Math.hypot(vx, vy) || 1;
        const score = (vx * ux + vy * uy) / vlen;
        if (score > bestScore) {
          bestScore = score;
          best = { col, row };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

function heuristic(field, aCol, aRow, gCol, gRow) {
  const dc = Math.abs(wrappedDelta(gCol, aCol, field.cols));
  const dr = Math.abs(gRow - aRow);
  const min = Math.min(dc, dr);
  return dc + dr - min + min * SQRT2;
}

function createHeap() {
  const keys = [];
  const pris = [];
  let size = 0;
  return {
    push(key, pri) {
      keys[size] = key;
      pris[size] = pri;
      size += 1;
      let i = size - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (pris[parent] <= pris[i]) break;
        const tp = pris[parent];
        pris[parent] = pris[i];
        pris[i] = tp;
        const tk = keys[parent];
        keys[parent] = keys[i];
        keys[i] = tk;
        i = parent;
      }
    },
    pop() {
      if (size === 0) return -1;
      const topKey = keys[0];
      size -= 1;
      keys[0] = keys[size];
      pris[0] = pris[size];
      let i = 0;
      while (true) {
        const left = 2 * i + 1;
        const right = 2 * i + 2;
        let smallest = i;
        if (left < size && pris[left] < pris[smallest]) smallest = left;
        if (right < size && pris[right] < pris[smallest]) smallest = right;
        if (smallest === i) break;
        const tp = pris[smallest];
        pris[smallest] = pris[i];
        pris[i] = tp;
        const tk = keys[smallest];
        keys[smallest] = keys[i];
        keys[i] = tk;
        i = smallest;
      }
      return topKey;
    },
  };
}

// A* over the land grid from (ax,ay) to (bx,by). Returns a list of [x,y]
// waypoints in world coordinates (each in [0,width)) or null if no route is
// found within maxNodes. Start/goal are snapped toward the other endpoint so a
// coastal port can still begin and end. The search wraps in x.
export function findSeaPath(
  field,
  ax,
  ay,
  bx,
  by,
  { maxNodes = 12000, snapRing = 6 } = {},
) {
  const start = snapToOpenCell(field, ax, ay, bx, by, snapRing);
  if (!start) return null;
  const goal = snapToOpenCell(field, bx, by, ax, ay, snapRing);
  if (!goal) return null;

  const { cols, rows } = field;
  const startKey = start.row * cols + wrapCol(field, start.col);
  const goalKey = goal.row * cols + wrapCol(field, goal.col);
  if (startKey === goalKey) return null;

  const heap = createHeap();
  const stamp = beginSearch(field.grid.length);
  const grid = field.grid;
  // Neighbors lie at most one column off the sheet: wrap them back.
  const wrapNear = (col) =>
    col < 0 ? col + cols : col >= cols ? col - cols : col;
  reached[startKey] = stamp;
  scores[startKey] = 0;
  parents[startKey] = -1;
  heap.push(
    startKey,
    heuristic(field, start.col, start.row, goal.col, goal.row),
  );

  let expanded = 0;
  let current;
  while ((current = heap.pop()) !== -1) {
    if (closedAt[current] === stamp) continue;
    closedAt[current] = stamp;
    expanded += 1;
    if (expanded > maxNodes) return null;
    if (current === goalKey) {
      return reconstructPath(field, stamp, current, startKey);
    }
    const cRow = Math.floor(current / cols);
    const cCol = current - cRow * cols;
    const g = scores[current];
    for (let direction = 0; direction < 8; direction += 1) {
      const dc = DIRECTION_COLS[direction];
      const dr = DIRECTION_ROWS[direction];
      const diagonal = DIRECTION_DIAGONAL[direction];
      const nRow = cRow + dr;
      if (nRow < 0 || nRow >= rows) continue;
      const nCol = cCol + dc;
      const nKey = nRow * cols + wrapNear(nCol);
      if (grid[nKey] === 1) continue;
      // A diagonal step may not cut between two blocked orthogonal cells.
      if (diagonal) {
        if (grid[cRow * cols + wrapNear(nCol)] === 1) continue;
        if (grid[nRow * cols + cCol] === 1) continue;
      }
      if (closedAt[nKey] === stamp) continue;
      const tentative = g + (diagonal ? SQRT2 : 1);
      if (tentative < (reached[nKey] === stamp ? scores[nKey] : Infinity)) {
        reached[nKey] = stamp;
        scores[nKey] = tentative;
        parents[nKey] = current;
        heap.push(
          nKey,
          tentative + heuristic(field, nCol, nRow, goal.col, goal.row),
        );
      }
    }
  }
  return null;
}

// Per-cell search bookkeeping shared by every search: a cell's entries count
// only when its stamp is the current search's, so nothing is cleared between
// searches. Searches never nest, so one set of arrays serves them all.
let searchStamp = 0;
let reached = new Uint32Array(0);
let closedAt = new Uint32Array(0);
let scores = new Float64Array(0);
let parents = new Int32Array(0);

// Readies the arrays for a field of `cells` cells and returns the new stamp.
function beginSearch(cells) {
  if (reached.length < cells || searchStamp >= 0xffffffff) {
    reached = new Uint32Array(cells);
    closedAt = new Uint32Array(cells);
    scores = new Float64Array(cells);
    parents = new Int32Array(cells);
    searchStamp = 0;
  }
  return ++searchStamp;
}

function reconstructPath(field, stamp, current, startKey) {
  const path = [];
  let key = current;
  while (key !== -1) {
    const row = Math.floor(key / field.cols);
    const col = key - row * field.cols;
    path.push(cellCenterWorld(field, col, row));
    if (key === startKey) break;
    key = reached[key] === stamp ? parents[key] : -1;
  }
  path.reverse();
  return path;
}

// Greedy line-of-sight simplification: from each kept point, jump to the
// farthest later point whose direct segment is land-free. Never introduces a
// land-crossing segment.
export function smoothSeaPath(field, points, { padding = 0 } = {}) {
  if (points.length < 2) return points.map((point) => [point[0], point[1]]);
  const out = [points[0]];
  let i = 0;
  while (i < points.length - 1) {
    let j = points.length - 1;
    while (j > i + 1) {
      if (
        segmentClear(
          field,
          points[i][0],
          points[i][1],
          points[j][0],
          points[j][1],
          { padding },
        )
      )
        break;
      j -= 1;
    }
    out.push(points[j]);
    i = j;
  }
  return out;
}

function withoutRepeats(field, points) {
  const out = [];
  for (const point of points)
    if (!out.length || !samePoint(field, out[out.length - 1], point))
      out.push(point);
  return out;
}

function samePoint(field, a, b) {
  return (
    Math.abs(wrappedDelta(b[0], a[0], field.width)) < 0.5 &&
    Math.abs(b[1] - a[1]) < 0.5
  );
}

// Nearest open-water cell centre to (x, y) within `ring` cells (searching every
// direction), or null if none. Used to lift waypoints that the world transform
// dropped onto a coast back into the sea.
function nearestOpenCellWorld(field, x, y, ring) {
  const col = Math.floor(wrap(x, field.width) / field.cellSize);
  const row = Math.floor(y / field.cellSize);
  let best = null;
  let bestDist = Infinity;
  for (let dr = -ring; dr <= ring; dr += 1) {
    const r = row + dr;
    if (r < 0 || r >= field.rows) continue;
    for (let dc = -ring; dc <= ring; dc += 1) {
      if (isCellBlocked(field, col + dc, r)) continue;
      const [wx, wy] = cellCenterWorld(field, col + dc, r);
      const d = Math.hypot(wrappedDelta(wx, x, field.width), wy - y);
      if (d < bestDist) {
        bestDist = d;
        best = [wx, wy];
      }
    }
  }
  return best;
}

// Lift a waypoint that the world transform dropped onto land to the nearest
// open water within `ring` cells. Returns null when no water is in reach (the
// waypoint is deep inland); the caller drops such waypoints rather than
// forcing a route through them.
function snapWaypoint(field, point, ring) {
  if (cellOpenAt(field, point[0], point[1], 0)) return [point[0], point[1]];
  return nearestOpenCellWorld(field, point[0], point[1], ring);
}

const dilatedFields = new WeakMap();

// The field with every blocked cell grown by `cells` in each direction, so a
// route through its open water keeps that margin from coasts and shoals.
// Cached per field: the course planner asks for it on every replot.
export function dilateSeaField(field, cells = 1) {
  let byMargin = dilatedFields.get(field);
  if (!byMargin) dilatedFields.set(field, (byMargin = new Map()));
  if (byMargin.has(cells)) return byMargin.get(cells);
  const { cols, rows } = field;
  const grid = new Uint8Array(field.grid.length);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      let blocked = false;
      for (let dr = -cells; dr <= cells && !blocked; dr++) {
        const r = row + dr;
        if (r < 0 || r >= rows) continue;
        for (let dc = -cells; dc <= cells; dc++) {
          if (field.grid[r * cols + wrapCol(field, col + dc)]) {
            blocked = true;
            break;
          }
        }
      }
      grid[row * cols + col] = Number(blocked);
    }
  }
  const wide = { ...field, grid };
  byMargin.set(cells, wide);
  return wide;
}

// A course that keeps `clearance` cells of open water off coasts and shoals,
// joined to the exact endpoints over clear water, or null when the margin
// closes the way.
function courseWithClearance(field, start, goal, clearance) {
  const wide = dilateSeaField(field, clearance);
  const from = snapWaypoint(wide, start, 6);
  const to = snapWaypoint(wide, goal, 6);
  if (!from || !to) return null;
  if (!segmentClear(field, ...start, ...from)) return null;
  if (!segmentClear(field, ...to, ...goal)) return null;
  const middle = segmentClear(wide, ...from, ...to)
    ? [from, to]
    : findSeaPath(wide, ...from, ...to, {
        maxNodes: wide.grid.length,
        snapRing: 0,
      });
  if (!middle) return null;
  // A padded check on the field reads exactly the cells the widened field
  // folds into one, so smooth against that and read one cell per sample.
  const path = withoutRepeats(
    field,
    smoothSeaPath(wide, [start, ...middle, goal]),
  );
  // An endpoint already inside the margin needs no jog out to it first:
  // drop a turn within reach of either end where plain water joins past it.
  const reach = field.cellSize * (clearance + 1);
  const near = (a, b) =>
    Math.hypot(wrappedDelta(b[0], a[0], field.width), b[1] - a[1]) <= reach;
  while (
    path.length > 2 &&
    near(path[0], path[1]) &&
    segmentClear(field, ...path[0], ...path[2])
  )
    path.splice(1, 1);
  while (
    path.length > 2 &&
    near(path.at(-1), path.at(-2)) &&
    segmentClear(field, ...path.at(-3), ...path.at(-1))
  )
    path.splice(-2, 1);
  return path;
}

// A player course must never fall back to a land-crossing line. Coastal
// endpoints may sit in a blocked grid cell, so end the line in nearby water.
// Where the water allows, the course keeps a cell of sea room from coasts
// and shoals, so a ship steering its bearing does not graze the shallows at
// every headland.
export function findCoursePath(
  field,
  origin,
  destination,
  { clearance = 1 } = {},
) {
  const start = snapWaypoint(field, [origin.x, origin.y], 6);
  const goal = snapWaypoint(field, [destination.x, destination.y], 6);
  if (!start || !goal) return [];
  if (segmentClear(field, ...start, ...goal, { padding: clearance }))
    return [start, goal];
  if (clearance > 0) {
    const roomy = courseWithClearance(field, start, goal, clearance);
    if (roomy) return roomy;
  }
  if (segmentClear(field, ...start, ...goal)) return [start, goal];
  const path = findSeaPath(field, ...start, ...goal, {
    maxNodes: field.grid.length,
    snapRing: 0,
  });
  if (!path) return [];
  return smoothSeaPath(field, [start, ...path, goal]);
}

// Bake a land-avoiding version of a lane's waypoints. Waypoints on land are
// lifted to the nearest open water; ones too far inland to snap are dropped so
// the route runs between their (sea-going) neighbours instead. Each consecutive
// pair is kept straight when already clear, otherwise re-routed via findSeaPath;
// a pair with no route falls back to its straight segment (never worse than
// authored). Output stays in [0,width) with consecutive points within width/2,
// so orientRoute/unwrapPath reconstruct it downstream.
export function routeLaneAroundLand(
  field,
  waypoints,
  { snapRing = 24, maxNodes } = {},
) {
  if (!Array.isArray(waypoints) || waypoints.length < 2) {
    return (waypoints || []).map((point) => [point[0], point[1]]);
  }
  const snapped = waypoints
    .map((point) => snapWaypoint(field, point, snapRing))
    .filter(Boolean);
  if (snapped.length < 2) {
    return waypoints.map((point) => [point[0], point[1]]);
  }
  const out = [];
  for (let i = 0; i < snapped.length - 1; i += 1) {
    const a = snapped[i];
    const b = snapped[i + 1];
    let leg;
    if (segmentClear(field, a[0], a[1], b[0], b[1])) {
      leg = [a, b];
    } else {
      // Lanes are baked once, so a long detour that exhausts the ordinary
      // search budget is retried across the whole field rather than left
      // running straight through land.
      const path =
        findSeaPath(field, a[0], a[1], b[0], b[1], { maxNodes }) ??
        findSeaPath(field, a[0], a[1], b[0], b[1], {
          maxNodes: field.cols * field.rows,
        });
      // Smooth the whole leg, endpoints included. The path starts at the
      // centre of the waypoint's own cell; a centre within half a unit of the
      // waypoint is dropped first, so every shortcut that survives smoothing
      // is one that was actually checked from the point that stays.
      leg = path
        ? smoothSeaPath(field, withoutRepeats(field, [a, ...path, b]))
        : [a, b];
    }
    for (const point of leg) {
      const copy = [point[0], point[1]];
      if (out.length && samePoint(field, out[out.length - 1], copy)) continue;
      out.push(copy);
    }
  }
  return out;
}
