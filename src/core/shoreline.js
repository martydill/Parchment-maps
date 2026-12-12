import { pointInPolygon } from "./geometry.js";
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
      pool: s.kind !== "sand" && s.grain > 0.82,
    }));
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
    if (biome === "marsh") kind = "marsh";
    else if (biome === "volcanic") kind = variation > 0.72 ? "rock" : "basalt";
    else if (biome === "alpine") kind = variation < -0.8 ? "sand" : "rock";
    else if (biome === "arid" || biome === "tropical")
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
  return segments;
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

// Raised coast faces lean back a little, so a wall facing the viewer still
// catches some overhead sun; its compass bearing decides the rest.
export const CLIFF_BATTER = 0.34;
// The weathered top lip rounds over toward the sky and reads as a lit rim.
export const CLIFF_LIP_TILT = 1.4;

export const CLIFF_SEAM_OVERLAP = 0.6;

// Shared depth fractions keep strata continuous from one segment to the next.
const STRATA_DEPTHS = [0.34, 0.62];

// Geometry for one raised coast face: normals for litPigment, the line
// where it meets the sea, and (for stone) a couple of fine bedding planes that
// follow the eroded edge. Wobble vanishes at segment ends so runs join cleanly.
export function planCliffFace(segment, depth) {
  const s = segment;
  if (!(depth > 0)) return null;
  const stone = s.kind === "rock" || s.kind === "basalt";
  const edge = shorelineEdge(s);
  const last = edge.length - 1;
  const drop = (fraction, wobble = 0) =>
    edge.map(([x, y], i) => [
      x,
      y + depth * fraction + Math.sin((Math.PI * i) / last) * wobble,
    ]);
  // Faces overlap their neighbours slightly along the coast, so antialiased
  // clip edges never let the dark underpaint show through as tile seams.
  const pad = (points) =>
    points.map(([x, y], i) => {
      const reach =
        i === 0 ? -CLIFF_SEAM_OVERLAP : i === last ? CLIFF_SEAM_OVERLAP : 0;
      return [x + s.tx * reach, y + s.ty * reach];
    });
  const base = drop(1);
  return {
    stone,
    outline: [...pad(edge), ...pad(base).reverse()],
    normal: [s.nx, s.ny, CLIFF_BATTER],
    lipNormal: [s.nx, s.ny, CLIFF_LIP_TILT],
    base,
    strata: stone
      ? STRATA_DEPTHS.map((fraction, layer) =>
          drop(fraction, depth * 0.07 * (s.grain - 0.5) * (layer ? -1 : 1)),
        )
      : [],
  };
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
    if (!pointInPolygon(x, y, poly)) continue;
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
