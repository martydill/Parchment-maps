import { biomeTraits } from "./biomes.js";
import {
  clipToConvexPolygon,
  convexWinding,
  createPolygonContainment,
} from "./geometry.js";
import { lcgRandom } from "./math.js";

// Seconds on the presentation clock, independent of voyage time and saves.
// This is a visual intertidal skin; never feed it into collision or routing.
export const VISUAL_TIDE_PERIOD = 240;

export function sampleVisualTide(time = 0) {
  const phase =
    ((time % VISUAL_TIDE_PERIOD) / VISUAL_TIDE_PERIOD) * Math.PI * 2;
  const exposure = (1 - Math.cos(phase)) / 2;
  return { level: 1 - exposure, exposure, waterline: exposure * 8 };
}

// Reuse the shoreline's local frame, so patches retain their position and
// shape across world copies. Broad sand lenses alternate with wet rock ledges.
export function planTidalShoreline(segments) {
  return segments
    .filter((s) => s.kind !== "marsh" && s.grain > 0.4)
    .map((s) => ({
      x: (s.a.x + s.b.x) / 2 + s.nx * 3,
      y: (s.a.y + s.b.y) / 2 + s.ny * 3,
      angle: Math.atan2(s.ty, s.tx),
      along: s.length * (0.55 + s.grain * 0.3),
      across: s.kind === "sand" ? 5 + s.grain * 5 : 3 + s.grain * 3,
      kind: s.kind,
      grain: s.grain,
      drop: coastDrop(s),
      pool: s.kind !== "sand" && s.grain > 0.82,
    }));
}

// A tidal patch in its own unit frame: x runs along the shore over [-1, 1],
// y across it, before the patch's length and exposed width stretch it into
// place. Sand is a lens of two cubic curves, rock a broken hexagon.
export const TIDAL_SAND_CURVES = Object.freeze([
  [
    [-1, 0],
    [-0.7, -0.75],
    [0.45, -0.85],
    [1, -0.12],
  ],
  [
    [1, -0.12],
    [0.6, 0.75],
    [-0.45, 0.9],
    [-1, 0],
  ],
]);
export const TIDAL_ROCK_OUTLINE = Object.freeze([
  [-1, 0],
  [-0.65, -0.7],
  [0.2, -0.9],
  [0.95, -0.2],
  [0.65, 0.65],
  [-0.4, 0.8],
]);
// The dark wet band along the lower edge and the small reflected sky plane,
// as unit-frame rectangles [left, top, width, height] that the outline clips.
export const TIDAL_WET_BAND = Object.freeze([-1, 0.2, 2, 0.8]);
export const TIDAL_HIGHLIGHT = Object.freeze([-0.6, -0.5, 1.05, 0.12]);

// A cubic curve as `steps` straight pieces, without its first point.
function flattenCubic([p0, p1, p2, p3], steps) {
  const points = [];
  for (let step = 1; step <= steps; step++) {
    const t = step / steps,
      u = 1 - t;
    const a = u * u * u,
      b = 3 * u * u * t,
      c = 3 * u * t * t,
      d = t * t * t;
    points.push([
      a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
      a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
    ]);
  }
  return points;
}

const rectangle = ([left, top, width, height]) => [
  [left, top],
  [left + width, top],
  [left + width, top + height],
  [left, top + height],
];

// The unit outline of each kind of patch as a polygon (sand's curves in
// `steps` pieces each, far finer than a pixel at any patch size), and the
// wet band and highlight clipped to it: the shapes a clip to the outline
// would leave of those rectangles, the same for every patch of that kind.
export function planTidalPatchShapes(steps = 64) {
  const shapes = {};
  for (const [kind, outline] of [
    ["sand", TIDAL_SAND_CURVES.flatMap((curve) => flattenCubic(curve, steps))],
    ["rock", TIDAL_ROCK_OUTLINE.map((point) => [...point])],
  ])
    shapes[kind] = {
      outline,
      wetBand: clipToConvexPolygon(rectangle(TIDAL_WET_BAND), outline),
      highlight: clipToConvexPolygon(rectangle(TIDAL_HIGHLIGHT), outline),
    };
  return shapes;
}

// The rock pool of a patch, in its unit frame: two ellipses
// [x, y, radiusX, radiusY, rotation] and a glint [left, top, width, height].
export function tidalPool(patch) {
  const center = (patch.grain - 0.9) * 3;
  return {
    basin: [center, 0.02, 0.25 + patch.grain * 0.1, 0.4, -0.15],
    water: [center - 0.02, -0.05, 0.25, 0.24, -0.15],
    glint: [center - 0.17, -0.16, 0.25, 0.06],
  };
}

// Whether a patch's whole pool lies inside a convex outline, so a clip to
// the outline would leave it whole. Each ellipse is tested by the corners of
// the box around it, which hold it.
export function tidalPoolFits(patch, outline) {
  const { basin, water, glint } = tidalPool(patch);
  const corners = [...rectangle(glint)];
  for (const [x, y, radiusX, radiusY, rotation] of [basin, water]) {
    const cos = Math.cos(rotation),
      sin = Math.sin(rotation);
    const halfX = Math.hypot(radiusX * cos, radiusY * sin),
      halfY = Math.hypot(radiusX * sin, radiusY * cos);
    corners.push(...rectangle([x - halfX, y - halfY, halfX * 2, halfY * 2]));
  }
  const winding = convexWinding(outline);
  if (!winding) return false;
  return corners.every(([x, y]) =>
    outline.every(([ax, ay], index) => {
      const [bx, by] = outline[(index + 1) % outline.length];
      return winding * ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) > 0;
    }),
  );
}

// World bounds of everything a tidal patch paints at a given exposure. The
// patch outline spans [-1, 1] along the shore and [-0.9, 0.9] across it in
// the patch's own frame (scaled by along and the exposed width), and every
// other fill of the patch is clipped to that outline.
export function tidalPatchBounds(patch, depth, exposure) {
  const across = patch.across * (0.25 + exposure * 0.75) * 0.9;
  const cos = Math.abs(Math.cos(patch.angle)),
    sin = Math.abs(Math.sin(patch.angle));
  const halfX = cos * patch.along + sin * across;
  const halfY = sin * patch.along + cos * across;
  const y = patch.y + depth * (patch.drop ?? 1);
  return {
    left: patch.x - halfX,
    right: patch.x + halfX,
    top: y - halfY,
    bottom: y + halfY,
  };
}

// A visual skin on the existing, unwrapped coastline. Authored navigation
// geometry stays fixed; both the chart plate and animated surf use this plan.
export function planShoreline(poly, seed, biome = "temperate") {
  if (poly.length < 3) return [];
  let area = 0;
  poly.forEach(([x, y], i) => {
    const next = poly[(i + 1) % poly.length];
    area += x * next[1] - next[0] * y;
  });
  const facing = Math.sign(area) || 1;
  const { shore } = biomeTraits(biome);
  const random = lcgRandom(seed);
  const segments = [];
  let distance = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    const previous = poly[(i - 1 + poly.length) % poly.length];
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    if (length < 0.01) continue;
    const tx = dx / length,
      ty = dy / length;
    const nx = ty * facing,
      ny = -tx * facing;
    const turn =
      ((a[0] - previous[0]) * dy - (a[1] - previous[1]) * dx) * facing;
    // Broad stretches stay coherent; tight concave coves favor broken stone.
    const variation = Math.sin((distance + length / 2) / 115 + seed * 0.73);
    let kind;
    if (shore === "marsh") kind = "marsh";
    else if (shore === "volcanic") kind = variation > 0.72 ? "rock" : "basalt";
    else if (shore === "alpine") kind = variation < -0.8 ? "sand" : "rock";
    else if (shore === "sandy")
      kind = variation < -0.72 && turn < 0 ? "rock" : "sand";
    else kind = variation > 0.56 && turn > -length * 7 ? "sand" : "rock";
    const samples = Math.max(1, Math.ceil(length / 18));
    for (let sample = 0; sample < samples; sample++) {
      const t = sample / samples,
        end = (sample + 1) / samples;
      const grain = random();
      segments.push({
        a: { x: a[0] + dx * t, y: a[1] + dy * t },
        b: { x: a[0] + dx * end, y: a[1] + dy * end },
        tx,
        ty,
        nx,
        ny,
        kind,
        grain,
        length: length / samples,
        phase: seed * 0.31 + (distance + length * t) / 43,
        shelf:
          kind === "sand"
            ? 42 + grain * 12
            : kind === "marsh"
              ? 22 + grain * 7
              : 14 + grain * 8,
      });
    }
    distance += length;
  }
  return settleWaterline(segments);
}

// How far below its raised edge each kind of coast meets the sea, as a share
// of the island's face depth. Beaches and marshes shelve gently; cliffs rise
// and fall along their length and only their tallest stretches use it all.
function waterlineTarget({ kind, phase }) {
  if (kind === "sand") return 0.36;
  if (kind === "marsh") return 0.3;
  return 0.8 + Math.sin(phase * 0.9) * 0.13 + Math.sin(phase * 2.3) * 0.07;
}

// Neighboring stretches blend, so a cliff walks down to the beach beside it.
// Both ends of a segment share their drop with the segments they touch.
function settleWaterline(segments) {
  const count = segments.length;
  let drops = segments.map(waterlineTarget);
  for (let pass = 0; pass < 3; pass++)
    drops = drops.map(
      (drop, i) =>
        (drops[(i - 1 + count) % count] + drop * 2 + drops[(i + 1) % count]) /
        4,
    );
  segments.forEach((segment, i) => {
    segment.dropA = (drops[(i - 1 + count) % count] + drops[i]) / 2;
    segment.dropB = (drops[i] + drops[(i + 1) % count]) / 2;
  });
  return segments;
}

// The share of the face depth at `t` along a segment, 1 when unplanned.
export function coastDrop({ dropA = 1, dropB = 1 }, t = 0.5) {
  return dropA + (dropB - dropA) * t;
}

// The share of the face depth where the coast passes closest to a point.
export function coastDropAt(segments, x, y) {
  let nearest = Infinity;
  let drop = 1;
  for (const segment of segments) {
    const { a, b } = segment;
    const distance = Math.hypot((a.x + b.x) / 2 - x, (a.y + b.y) / 2 - y);
    if (distance >= nearest) continue;
    nearest = distance;
    drop = coastDrop(segment);
  }
  return drop;
}

// Where the painted coast meets the sea: the eroded outline lowered by each
// point's own share of the face depth.
export function shorelineWaterline(segments, depth) {
  return segments.flatMap((segment) =>
    shorelineEdge(segment)
      .slice(0, -1)
      .map(([x, y], step) => [x, y + depth * coastDrop(segment, step / 4)]),
  );
}

// Joins neighboring segments of one kind into runs, so their faces are
// painted as single areas without a seam at every subdivision. Each point
// carries the averaged outward normal and its share of the face depth.
export function shorelineRuns(segments) {
  const count = segments.length;
  if (!count) return [];
  const corners = segments.map((s, i) => {
    const previous = segments[(i - 1 + count) % count];
    const nx = previous.nx + s.nx,
      ny = previous.ny + s.ny;
    const length = Math.hypot(nx, ny);
    return length < 0.001
      ? { nx: s.nx, ny: s.ny }
      : { nx: nx / length, ny: ny / length };
  });
  const pointsOf = (s, i) => {
    const from = corners[i],
      to = corners[(i + 1) % count];
    return shorelineEdge(s).map(([x, y], step) => {
      const t = step / 4;
      return {
        x,
        y,
        nx: from.nx + (to.nx - from.nx) * t,
        ny: from.ny + (to.ny - from.ny) * t,
        drop: coastDrop(s, t),
        phase: s.phase + (s.length * t) / 43,
      };
    });
  };
  const runs = [];
  segments.forEach((s, i) => {
    const run = runs.at(-1);
    const points = pointsOf(s, i);
    if (run?.kind === s.kind) run.points.push(...points.slice(1));
    else runs.push({ kind: s.kind, points });
  });
  if (runs.length > 1 && runs[0].kind === runs.at(-1).kind) {
    const last = runs.pop();
    runs[0].points = [...last.points, ...runs[0].points.slice(1)];
  }
  return runs;
}

// Fine erosion belongs to the painted chart, never the navigation polygon.
// Endpoints stay anchored; cuts are bounded by the local edge length so small
// islets and narrow coves retain their shape. The local frame survives wrapping.
export function shorelineEdge(segment) {
  const s = segment;
  const stone = s.kind === "rock" || s.kind === "basalt";
  const erosion =
    Math.min(3.8, s.length * 0.2) *
    (0.3 + s.grain * 0.7) *
    (stone ? 1 : s.kind === "marsh" ? 0.65 : 0.22);
  const points = [[s.a.x, s.a.y]];
  for (let step = 1; step < 4; step++) {
    const t = step / 4;
    const cut =
      erosion *
      Math.sin(Math.PI * t) *
      (stone ? 0.55 + 0.45 * Math.sin(step * 2.7 + s.grain * 9) ** 2 : 1);
    points.push([
      s.a.x + (s.b.x - s.a.x) * t - s.nx * cut,
      s.a.y + (s.b.y - s.a.y) * t - s.ny * cut,
    ]);
  }
  points.push([s.b.x, s.b.y]);
  return points;
}

export function shorelineOutline(segments) {
  return segments.flatMap((segment) => shorelineEdge(segment).slice(0, -1));
}

// Rejection sampling confines sediment to the actual crown or mountain face.
// A bounded number of attempts also handles empty, thin, or degenerate shapes.
export function planPigmentGrains(poly, seed, count = 100) {
  if (poly.length < 3 || count <= 0) return [];
  const xs = poly.map(([x]) => x),
    ys = poly.map(([, y]) => y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const width = Math.max(...xs) - left,
    height = Math.max(...ys) - top;
  if (width === 0 || height === 0) return [];
  const random = lcgRandom(seed);
  // Up to five samples per grain are tested against the same outline.
  const inside = createPolygonContainment(poly);
  const grains = [];
  for (
    let attempt = 0;
    attempt < count * 5 && grains.length < count;
    attempt++
  ) {
    const u = random(),
      v = random();
    const x = left + u * width,
      y = top + v * height;
    if (!inside(x, y)) continue;
    const sediment = random();
    grains.push({
      x,
      y,
      radius: 0.22 + sediment * 0.65,
      alpha: 0.06 + v * 0.12 + sediment * 0.09,
      light: sediment > 0.78,
    });
  }
  return grains;
}

// A sheet of tree-crown cells, each granulated exactly like one crown box
// [-size, size] x [-1.5 size, 0]. Renderers paint it once per pigment pair and
// fill every crown from a cell, instead of planning and painting dozens of
// grains per tree. Grains keep their absolute radii, matching a crown of
// `size`; each cell's grains stay inside its own box.
export function planGrainTile({
  size = 10,
  count = 65,
  columns = 4,
  rows = 4,
  seed = 9173,
} = {}) {
  const valid = (value) => Number.isFinite(value) && value > 0;
  const cellSize = valid(size) ? size : 10;
  const cellCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const across = valid(columns) ? Math.max(1, Math.floor(columns)) : 1;
  const down = valid(rows) ? Math.max(1, Math.floor(rows)) : 1;
  const cellWidth = cellSize * 2;
  const cellHeight = cellSize * 1.5;
  const cells = [];
  for (let row = 0; row < down; row++)
    for (let column = 0; column < across; column++) {
      const x = column * cellWidth;
      const y = row * cellHeight;
      const box = [
        [x, y],
        [x + cellWidth, y],
        [x + cellWidth, y + cellHeight],
        [x, y + cellHeight],
      ];
      const index = cells.length;
      cells.push({
        x,
        y,
        grains: planPigmentGrains(box, seed + index * 7919, cellCount),
      });
    }
  return {
    size: cellSize,
    columns: across,
    rows: down,
    cellWidth,
    cellHeight,
    width: across * cellWidth,
    height: down * cellHeight,
    cells,
  };
}

// Picks a tile cell from a tree's 0..1 variant, so neighboring trees differ.
export function grainTileCell(tile, variant) {
  const total = tile.columns * tile.rows;
  const value = Number.isFinite(variant) ? variant : 0;
  const index = Math.min(total - 1, Math.max(0, Math.floor(value * total)));
  return tile.cells[index];
}

// Segments with finer grain than this never break into surf.
export const SURF_GRAIN = 0.38;

// The segments that can break into surf, in shoreline order, gathered into
// runs of at most `size` for culling. Marsh never breaks, nor does fine grain.
// Each break keeps its midpoint, lowered by depth, and each run the bounds of
// its breaks' midpoints, so a run wholly off the view can be passed over.
export function planShoreBreaks(segments, depth = 0, size = 16) {
  const runs = [];
  let run = null;
  for (const segment of segments) {
    if (segment.kind === "marsh" || segment.grain < SURF_GRAIN) continue;
    const x = (segment.a.x + segment.b.x) / 2;
    const y = (segment.a.y + segment.b.y) / 2 + depth * coastDrop(segment);
    if (!run || run.breaks.length >= size) {
      run = { left: x, right: x, top: y, bottom: y, breaks: [] };
      runs.push(run);
    }
    run.breaks.push({ segment, x, y });
    run.left = Math.min(run.left, x);
    run.right = Math.max(run.right, x);
    run.top = Math.min(run.top, y);
    run.bottom = Math.max(run.bottom, y);
  }
  return runs;
}

// Whether any break of a run, shifted east by offset, could lie within margin
// of the view. Floating-point sums keep their order, so a run this rejects
// holds no break whose own shifted midpoint would pass the same test.
export function surfRunNearView(run, offset, margin, view) {
  return (
    run.right + offset + margin >= view.left &&
    run.left + offset - margin <= view.right &&
    run.bottom + margin >= view.top &&
    run.top - margin <= view.bottom
  );
}

export function sampleShoreBreak(segment, time, roughness = 0) {
  if (segment.kind === "marsh") return null;
  const energy = Math.max(0, Math.min(1, roughness));
  if (segment.kind === "sand") {
    const cycle = (((time * 0.14 + segment.phase / (Math.PI * 2)) % 1) + 1) % 1;
    // A quick incoming sheet leaves a thin, slowly retreating water line.
    const retreat = cycle < 0.24 ? 1 - cycle / 0.24 : (cycle - 0.24) / 0.76;
    return {
      reach: 1 + retreat * (9 + energy * 3),
      alpha: Math.sin(cycle * Math.PI) * 0.52,
      spray: 0,
    };
  }
  const impact =
    Math.max(0, Math.sin(time * (1.7 + energy * 0.6) + segment.phase)) ** 4;
  return {
    reach: 2 + impact * (5 + energy * 5),
    alpha: impact * 0.72,
    spray: impact,
  };
}

export function shorelineCliffFaces(segments, depth) {
  if (depth <= 0) return [];
  return segments
    .filter((s) => s.ny > 0 && (s.kind === "rock" || s.kind === "basalt"))
    .map((s) => ({
      a: s.a,
      b: s.b,
      depth,
      drops: [coastDrop(s, 0), coastDrop(s, 1)],
      kind: s.kind,
      normal: [s.nx, s.ny, 0],
      fissures: Array.from({ length: Math.floor(s.length / 7) }, (_, i) => ({
        x: s.a.x + s.tx * (i + 0.5) * 7,
        y: s.a.y + s.ty * (i + 0.5) * 7,
        variant: s.grain,
      })),
    }));
}

// Joined material areas replace per-segment border strokes. Average adjacent
// normals and vary the inland width slowly so subdivision never creates teeth.
export function shorelineMaterialRibbons(segments) {
  if (!segments.length) return [];
  const inner = segments.map((s, i) => {
    const previous = segments[(i - 1 + segments.length) % segments.length];
    let nx = previous.nx + s.nx,
      ny = previous.ny + s.ny;
    const length = Math.hypot(nx, ny);
    if (length < 0.001) {
      nx = s.nx;
      ny = s.ny;
    } else {
      nx /= length;
      ny /= length;
    }
    const base = s.kind === "sand" ? 13 : s.kind === "marsh" ? 17 : 8;
    const width =
      base *
      (1 + Math.sin(s.phase * 0.47) * 0.26 + Math.cos(s.phase * 0.19) * 0.14);
    return { x: s.a.x - nx * width, y: s.a.y - ny * width };
  });
  const runs = [];
  for (const [i, s] of segments.entries()) {
    let run = runs.at(-1);
    if (!run || run.kind !== s.kind) {
      run = { kind: s.kind, outer: [s.a], inner: [inner[i]] };
      runs.push(run);
    }
    run.outer.push(s.b);
    run.inner.push(inner[(i + 1) % segments.length]);
  }
  if (runs.length > 1 && runs[0].kind === runs.at(-1).kind) {
    const last = runs.pop(),
      first = runs[0];
    first.outer = [...last.outer, ...first.outer.slice(1)];
    first.inner = [...last.inner, ...first.inner.slice(1)];
  }
  return runs.map((run) => ({
    kind: run.kind,
    points: [...run.outer, ...run.inner.reverse()],
  }));
}
