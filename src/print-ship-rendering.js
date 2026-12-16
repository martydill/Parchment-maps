import {
  boundsOf,
  bucketHeading,
  flagRibbon,
  headingBucket,
  hullPatchSpots,
  hullStarSpots,
  PRINT_RISE,
  printFlagDirection,
  printPaletteKey,
  printScaleBucket,
  printShipShapes,
  sailPatchCells,
  sailTearHoles,
} from "./core/print-ship.js";

// Vessels drawn as hand-coloured prints: tone comes only from fine hatching
// that follows the cloth and the planking; each line swells and tapers like a
// burin cut; outlines stay thin and break where the light falls; colour is a
// thin, uneven wash laid over the print. A finished drawing is cached per
// heading and zoom, so a ship costs one image draw on most frames, and only
// the flags are drawn live so they keep streaming with the wind.

const INK = [40, 30, 22];
const VELLUM = "rgb(234,222,192)";
const HONOR_PENNANT = [163, 52, 38];
const HONOR_STREAMER = [116, 160, 196];

const rgba = ([r, g, b], a = 1) =>
  `rgba(${r | 0},${g | 0},${b | 0},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (x, y = 0) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

function polygon(points) {
  const path = new Path2D();
  points.forEach(([x, y], index) =>
    index ? path.lineTo(x, y) : path.moveTo(x, y),
  );
  path.closePath();
  return path;
}

function resample(points, count) {
  const distance = [0];
  for (let i = 1; i < points.length; i++)
    distance.push(
      distance[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
        ),
    );
  const total = distance.at(-1) || 1;
  const result = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const at = (total * i) / (count - 1);
    while (j < distance.length - 2 && distance[j + 1] < at) j++;
    const t = (at - distance[j]) / (distance[j + 1] - distance[j] || 1);
    result.push([
      lerp(points[j][0], points[j + 1][0], t),
      lerp(points[j][1], points[j + 1][1], t),
    ]);
  }
  return result;
}

// Line width in model units, never thinner than a fraction of a pixel.
const lineWidth = (g, units) => Math.max(units, 0.45 * g.px);
// Hatch spacing in model units, never closer than about a pixel.
const hatchGap = (g, units) => Math.max(units, 1.15 * g.px);

// One burin cut: a ribbon that swells in the middle and tapers to points,
// with a slight tremor.
function cut(g, points, width, alpha, seed = 0, taper = 0.5) {
  if (points.length < 2 || alpha <= 0.01) return;
  const count = Math.max(3, Math.min(40, points.length * 2));
  const p = resample(points, count);
  const left = [];
  const right = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(count - 1, i + 1)];
    let nx = -(b[1] - a[1]);
    let ny = b[0] - a[0];
    const length = Math.hypot(nx, ny) || 1;
    nx /= length;
    ny /= length;
    const swell = Math.sin(Math.PI * t) ** taper;
    const w =
      Math.max(
        width * (0.25 + 0.75 * swell) * (0.8 + 0.4 * hash(seed, i)),
        0.35 * g.px,
      ) / 2;
    const tremor = (hash(seed + 3, i) - 0.5) * 0.3 * width;
    left.push([p[i][0] + nx * (w + tremor), p[i][1] + ny * (w + tremor)]);
    right.push([p[i][0] - nx * (w - tremor), p[i][1] - ny * (w - tremor)]);
  }
  g.fillStyle = rgba(INK, alpha);
  g.fill(polygon([...left, ...right.reverse()]));
}

// A cut whose darkness follows shade(t, point), split into short runs so the
// tone grades along it.
function gradedCut(g, points, width, shadeAt, seed) {
  const runs = 12;
  const p = resample(points, runs + 1);
  for (let i = 0; i < runs; i++) {
    const shade = shadeAt((i + 0.5) / runs, p[i]);
    if (shade < 0.06) continue;
    cut(
      g,
      [p[i], p[i + 1]],
      width * (0.55 + 0.7 * shade),
      clamp(shade * 1.05, 0, 0.95),
      seed * 31 + i,
      0.15,
    );
  }
}

// A thin outline with small breaks on its lit stretches.
function outline(g, points, width, alpha, seed, breaks = 0.18) {
  let run = [points[0]];
  for (let i = 1; i <= points.length; i++) {
    const point = points[i % points.length];
    if (run.length > 2 && hash(seed, i) < breaks) {
      cut(g, run, width, alpha, seed + i);
      run = [point];
      continue;
    }
    run.push(point);
  }
  cut(g, run, width, alpha, seed + 99);
}

// Clear what lies behind a nearer surface; in a direct (uncached) drawing
// there is nothing of the ship's own to clear.
function erase(g, path) {
  if (!g.canErase) return;
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.fill(path);
  g.restore();
}

// ---- The plate -------------------------------------------------------------

function engravedSea(g, s) {
  const [a, b] = s.waterline;
  const y0 = a[1];
  const half = Math.abs(b[0] - a[0]) / 2;
  let seed = 0;
  for (let row = 0; row < 3; row++) {
    const y = y0 + 0.3 + row * 0.8;
    const reach = half * (1.1 - row * 0.18);
    let x = -reach;
    while (x < reach) {
      const length = 1.2 + hash(x, y) * 2;
      const edge = 1 - Math.abs(x + length / 2) / reach;
      if (edge > 0.05)
        cut(
          g,
          [
            [x, y],
            [x + length * 0.5, y - 0.35],
            [x + length, y],
          ],
          lineWidth(g, 0.07),
          0.25 + edge * 0.55,
          row * 50 + seed++,
        );
      x += length + 0.5 + hash(y, x) * 1.2;
    }
  }
}

function hullPlate(g, s, details) {
  const far = polygon(s.farHull);
  erase(g, far);
  g.save();
  g.clip(far);
  s.farLines.forEach((line, i) =>
    cut(g, line, lineWidth(g, 0.06), 0.75, 900 + i),
  );
  g.restore();

  const deck = polygon(s.deck);
  erase(g, deck);
  g.save();
  g.clip(deck);
  s.deckLines.forEach((line, i) =>
    cut(g, line, lineWidth(g, 0.045), 0.35, 700 + i),
  );
  g.restore();
  // Hatches: dark gratings framed by their coamings.
  for (const [i, hatch] of s.hatches.entries()) {
    g.fillStyle = rgba(INK, 0.28);
    g.fill(polygon(hatch));
    for (let t = 0.2; t < 0.9; t += 0.2)
      cut(
        g,
        [
          [
            lerp(hatch[0][0], hatch[1][0], t),
            lerp(hatch[0][1], hatch[1][1], t),
          ],
          [
            lerp(hatch[3][0], hatch[2][0], t),
            lerp(hatch[3][1], hatch[2][1], t),
          ],
        ],
        lineWidth(g, 0.04),
        0.6,
        720 + i * 9 + t,
        0,
      );
    outline(g, hatch, lineWidth(g, 0.07), 0.9, 730 + i, 0);
  }

  if (s.transomFacing) {
    const transom = polygon(s.transom);
    erase(g, transom);
    const [x0, y0, x1, y1] = boundsOf(s.transom);
    g.save();
    g.clip(transom);
    for (let y = y0; y < y1; y += hatchGap(g, 0.3))
      cut(
        g,
        [
          [x0, y],
          [x1, y],
        ],
        lineWidth(g, 0.06),
        0.6 + (0.3 * (y - y0)) / (y1 - y0),
        y * 13,
      );
    g.restore();
    outline(g, s.transom, lineWidth(g, 0.07), 0.9, 33, 0);
    for (const window of s.sternWindows) {
      erase(g, polygon(window));
      outline(g, window, lineWidth(g, 0.05), 0.85, 34, 0);
    }
  }

  // The near side: lines that run with the planking, darker toward the keel
  // and through the wale, crossed by short diagonals low down.
  const near = polygon(s.hull);
  erase(g, near);
  g.save();
  g.clip(near);
  s.nearLines.forEach(({ t, points }, i) => {
    const wale = t > 0.12 && t < 0.24;
    const scorch = details.scorch && t < 0.2 ? 0.35 : 0;
    gradedCut(
      g,
      points,
      lineWidth(g, 0.07),
      (u) =>
        clamp(
          0.25 +
            t * 0.75 +
            (wale ? 0.3 : 0) +
            scorch -
            0.25 * Math.sin(Math.PI * u) * (1 - t),
          0,
          1,
        ),
      400 + i,
    );
  });
  const [hx0, hy0, hx1, hy1] = boundsOf(s.hull);
  const dx = Math.cos(s.tilt - 0.9);
  const dy = Math.sin(s.tilt - 0.9);
  const span = hx1 - hx0 + hy1 - hy0;
  const midX = (hx0 + hx1) / 2;
  const midY = (hy0 + hy1) / 2;
  for (let o = -span; o < span; o += hatchGap(g, 0.36))
    gradedCut(
      g,
      [
        [midX + o - dx * span, midY - dy * span],
        [midX + o + dx * span, midY + dy * span],
      ],
      lineWidth(g, 0.055),
      (u, p) => smooth(hy0 + (hy1 - hy0) * 0.4, hy1, p[1]) * 0.85,
      600 + o,
    );
  g.restore();

  g.fillStyle = rgba(INK, 0.9);
  for (const port of s.ports) g.fill(polygon(port));
  for (const castle of s.castles)
    outline(g, castle, lineWidth(g, 0.055), 0.7, 77, 0.1);
  outline(g, s.hull, lineWidth(g, 0.09), 0.9, 51, 0.08);

  // Healed battle scars: pale seams crossed by stitches.
  for (const scar of details.scars) {
    const x = -scar.along * s.profile.length;
    const z = s.profile.deckHeight * scar.height;
    const a = s.T([x - scar.length / 2, z - scar.tilt]);
    const b = s.T([x + scar.length / 2, z + scar.tilt]);
    cut(g, [a, b], lineWidth(g, 0.12), 0.8, x);
  }
  // Fresh repair patches: pale boards nailed over the holes.
  for (const spot of details.hullPatches) {
    const corners = [
      [spot.x - spot.halfLength, spot.z - spot.halfHeight],
      [spot.x + spot.halfLength, spot.z - spot.halfHeight],
      [spot.x + spot.halfLength, spot.z + spot.halfHeight],
      [spot.x - spot.halfLength, spot.z + spot.halfHeight],
    ].map((corner) => s.T(corner));
    erase(g, polygon(corners));
    outline(g, corners, lineWidth(g, 0.06), 0.85, spot.x, 0);
    cut(g, [corners[0], corners[2]], lineWidth(g, 0.04), 0.6, spot.z);
  }
}

function mastPlate(g, mast) {
  const [a, b] = mast.line;
  const o = 0.22;
  cut(
    g,
    [
      [a[0] - o, a[1]],
      [b[0] - o * 0.4, b[1]],
    ],
    lineWidth(g, 0.06),
    0.85,
    3,
    0.15,
  );
  cut(
    g,
    [
      [a[0] + o, a[1]],
      [b[0] + o * 0.4, b[1]],
    ],
    lineWidth(g, 0.09),
    0.95,
    4,
    0.15,
  );
  for (let t = 0; t < 1; t += 0.06) {
    const x = lerp(a[0], b[0], t);
    const y = lerp(a[1], b[1], t);
    cut(
      g,
      [
        [x, y],
        [x + o, y + 0.1],
      ],
      lineWidth(g, 0.04),
      0.6,
      t * 50,
    );
  }
}

// Map (u across, v down) on a square sail's grid to a point.
function onGrid(grid, u, v) {
  const rows = grid.length - 1;
  const cols = grid[0].length - 1;
  const i = Math.min(rows - 1, Math.floor(v * rows));
  const j = Math.min(cols - 1, Math.floor(u * cols));
  const fv = v * rows - i;
  const fu = u * cols - j;
  const top = [
    lerp(grid[i][j][0], grid[i][j + 1][0], fu),
    lerp(grid[i][j][1], grid[i][j + 1][1], fu),
  ];
  const bottom = [
    lerp(grid[i + 1][j][0], grid[i + 1][j + 1][0], fu),
    lerp(grid[i + 1][j][1], grid[i + 1][j + 1][1], fu),
  ];
  return [lerp(top[0], bottom[0], fv), lerp(top[1], bottom[1], fv)];
}

// Points around a (u, v) patch of sail, for holes and patches.
function sailPatch(item, u0, v0, u1, v1) {
  const corner = (u, v) =>
    item.grid
      ? onGrid(item.grid, u, v)
      : (() => {
          const [x0, y0, x1, y1] = boundsOf(item.points);
          return [lerp(x0, x1, u), lerp(y0, y1, v)];
        })();
  return [corner(u0, v0), corner(u1, v0), corner(u1, v1), corner(u0, v1)];
}

function squareSailPlate(g, item, index) {
  const grid = item.grid;
  const rowAt = (t) =>
    grid[0].map((_, j) => onGrid(grid, j / (grid[0].length - 1), t));
  const columnAt = (f) =>
    grid.map((_, i) => onGrid(grid, f, i / (grid.length - 1)));
  const right = grid[0].at(-1)[0] > grid[0][0][0];
  const shadeAt = (u, t) =>
    clamp(
      smooth(0.3, 1, right ? u : 1 - u) * 0.9 +
        Math.exp(-t / 0.07) * 0.8 +
        smooth(0.8, 1, t) * 0.25,
      0,
      1,
    );
  const path = polygon(item.points);
  erase(g, path);
  g.save();
  g.clip(path);
  const height = Math.hypot(
    grid[0][0][0] - grid.at(-1)[0][0],
    grid[0][0][1] - grid.at(-1)[0][1],
  );
  const rows = Math.max(8, Math.round(height / hatchGap(g, 0.26)));
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    gradedCut(
      g,
      rowAt(t),
      lineWidth(g, 0.06),
      (u) => shadeAt(u, t),
      index * 100 + j,
    );
  }
  const columns = Math.round(rows * 0.7);
  for (let j = 1; j < columns; j++) {
    const f = j / columns;
    gradedCut(
      g,
      columnAt(f),
      lineWidth(g, 0.05),
      (t) => clamp((shadeAt(f, t) - 0.45) * 1.6, 0, 0.8),
      index * 100 + 60 + j,
    );
  }
  g.restore();
}

function foreAndAftSailPlate(g, s, item, index) {
  const path = polygon(item.points);
  erase(g, path);
  const [x0, y0, x1, y1] = boundsOf(item.points);
  g.save();
  g.clip(path);
  // Cloths run up the sail; the shade gathers toward the leech.
  const right = s.near > 0 === s.facing > 0;
  for (let x = x0; x <= x1; x += hatchGap(g, 0.26)) {
    const u = (x - x0) / (x1 - x0 || 1);
    const shade = smooth(0.25, 1, right ? u : 1 - u) * 0.9;
    gradedCut(
      g,
      [
        [x, y0],
        [x + 0.15, y1],
      ],
      lineWidth(g, 0.06),
      (t) => shade * (0.6 + 0.4 * t),
      index * 100 + x,
    );
  }
  g.restore();
}

function sailPlate(g, s, item, index, details) {
  if (item.kind === "square") squareSailPlate(g, item, index);
  else foreAndAftSailPlate(g, s, item, index);
  // Kept storm patches: squares of newer cloth, stitched round.
  for (const cell of details.patchCells(index)) {
    const patch = sailPatch(
      item,
      cell.u + 0.06,
      cell.v + 0.06,
      cell.u + cell.size - 0.06,
      cell.v + cell.size - 0.06,
    );
    erase(g, polygon(patch));
    outline(g, patch, lineWidth(g, 0.04), 0.7, index * 9 + cell.u, 0);
  }
  outline(
    g,
    item.points,
    lineWidth(g, details.bordered ? 0.14 : 0.07),
    0.85,
    index * 7 + 1,
    details.bordered ? 0 : 0.22,
  );
  if (item.yard) cut(g, item.yard, lineWidth(g, 0.2), 0.95, index + 5, 0.35);
  for (const spar of item.spars ?? [])
    cut(g, spar, lineWidth(g, 0.17), 0.95, index + 9, 0.3);
  // Shot holes: the cloth is gone and the torn edge curls.
  for (const [hole, points] of holeOutlines(item, details.holes(index))) {
    erase(g, polygon(points));
    outline(g, points, lineWidth(g, 0.05), 0.8, hole.u * 99, 0.3);
  }
}

// The ragged edge of each shot hole, mapped onto its sail.
function holeOutlines(item, holes) {
  return holes.map((hole) => {
    const ring = Array.from({ length: 9 }, (_, i) => {
      const angle = (i / 9) * Math.PI * 2;
      const r = hole.r * (0.7 + hash(hole.u * 50, i) * 0.6);
      return [
        clamp(hole.u + Math.cos(angle) * r, 0.02, 0.98),
        clamp(hole.v + Math.sin(angle) * r, 0.02, 0.98),
      ];
    });
    return [hole, ring.map(([u, v]) => sailPatch(item, u, v, u, v)[0])];
  });
}

function plate(g, s, details) {
  engravedSea(g, s);
  for (const [a, b] of s.rigging)
    cut(g, [a, b], lineWidth(g, 0.045), 0.6, a[0] + b[1], 0.1);
  if (s.bowsprit) cut(g, s.bowsprit, lineWidth(g, 0.18), 0.95, 17, 0.3);
  hullPlate(g, s, details);
  for (const mast of s.masts) mastPlate(g, mast);
  s.items.forEach((item, index) => sailPlate(g, s, item, index, details));
  cut(g, s.ensign.staff, lineWidth(g, 0.08), 0.9, 61);
}

// ---- Colour ----------------------------------------------------------------

let mottle = null;
// Soft pools of more and less pigment, so no wash reads as a flat fill.
function mottlePattern(g) {
  if (!mottle) {
    const small = document.createElement("canvas");
    small.width = small.height = 24;
    const sg = small.getContext("2d");
    const image = sg.createImageData(24, 24);
    for (let i = 0; i < 24 * 24; i++)
      image.data[i * 4 + 3] = 255 * hash(i, 5) ** 1.6;
    sg.putImageData(image, 0, 0);
    mottle = document.createElement("canvas");
    mottle.width = mottle.height = 192;
    mottle.getContext("2d").drawImage(small, 0, 0, 192, 192);
  }
  return g.createPattern(mottle, "repeat");
}

function washLayers(s, palette, details) {
  const lower = s.nearLines.filter(({ t }) => t > 0.62);
  const bottomBand =
    lower.length > 1
      ? polygon([...lower[0].points, ...lower.at(-1).points.toReversed()])
      : null;
  const hulls = [polygon(s.farHull), polygon(s.hull)];
  if (s.transomFacing) hulls.push(polygon(s.transom));
  // The sails go on last and cover the hull colour behind them, as their
  // engraving covers the hull's.
  return [
    [palette.hull, 0.42, hulls],
    [palette.hull, 0.22, [polygon(s.deck)]],
    [palette.bottom, 0.4, bottomBand ? [bottomBand] : []],
    [palette.castle, 0.35, s.castles.map(polygon)],
    [palette.rail, 0.75, [polygon(s.band)]],
    [palette.cap, details.gilded ? 0.85 : 0.5, [railRibbon(s.capRail)]],
    [palette.sail, 0.55, s.items.map((item) => polygon(item.points)), true],
  ];
}

// A narrow band along the cap rail for its paint or gilding.
function railRibbon(points) {
  return polygon([
    ...points.map(([x, y]) => [x, y - 0.25]),
    ...points.toReversed().map(([x, y]) => [x, y + 0.45]),
  ]);
}

function paintWashes(g, s, palette, details, size, transform) {
  const layer = document.createElement("canvas");
  layer.width = size[0];
  layer.height = size[1];
  const w = layer.getContext("2d");
  w.setTransform(...transform);
  w.canErase = true;
  for (const [color, alpha, paths, covers] of washLayers(s, palette, details)) {
    if (covers) for (const path of paths) erase(w, path);
    w.fillStyle = rgba(color, alpha);
    for (const path of paths) w.fill(path);
  }
  w.setTransform(1, 0, 0, 1, 0, 0);
  w.globalCompositeOperation = "destination-out";
  w.globalAlpha = 0.55;
  w.fillStyle = mottlePattern(w);
  w.fillRect(0, 0, layer.width, layer.height);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "multiply";
  g.filter = `blur(${(0.25 * transform[0]).toFixed(2)}px)`;
  g.drawImage(layer, 0.18 * transform[0], 0.12 * transform[0]);
  g.restore();
}

function vellumPaths(s) {
  const paths = [
    polygon(s.farHull),
    polygon(s.deck),
    polygon(s.hull),
    ...s.items.map((item) => polygon(item.points)),
  ];
  if (s.transomFacing) paths.push(polygon(s.transom));
  return paths;
}

// ---- Cached drawings -------------------------------------------------------

const CACHE_LIMIT = 320;
const MAX_SPRITE_PIXELS = 1400;
const MARGIN = 2.5;
const spriteCache = new Map();
const profileIds = new WeakMap();
let nextProfileId = 1;
// Fresh drawings allowed per frame before neighbouring headings stand in.
const FRAME_BUDGET_MS = 6;
let budgetFrame = -1;
let budgetSpent = 0;

function profileId(profile) {
  let id = profileIds.get(profile);
  if (!id) {
    id = nextProfileId++;
    profileIds.set(profile, id);
  }
  return id;
}

function canCache() {
  return typeof document !== "undefined" && typeof Path2D !== "undefined";
}

// Night darkens the whole print as it darkens the chart, and lights the
// stern lanterns once the dusk has properly fallen.
function nightShade(g, shapes, details, cover) {
  if (details.night <= 0) return;
  g.save();
  g.fillStyle = `rgba(18,24,38,${(details.night * 0.5).toFixed(3)})`;
  cover();
  g.restore();
  if (!details.lamps) return;
  g.fillStyle = `rgba(255,198,112,${(0.35 + details.night * 0.55).toFixed(3)})`;
  const lit = [...shapes.windows];
  if (shapes.transomFacing) lit.push(...shapes.sternWindows);
  for (const window of lit) g.fill(polygon(window));
}

function renderSprite(shapes, palette, details, scale) {
  const [bx0, by0, bx1, by1] = shapes.bounds;
  const x0 = bx0 - MARGIN;
  const y0 = by0 - MARGIN;
  let pixels = scale;
  const span = Math.max(bx1 - bx0, by1 - by0) + MARGIN * 2;
  if (span * pixels > MAX_SPRITE_PIXELS) pixels = MAX_SPRITE_PIXELS / span;
  const width = Math.ceil((bx1 - bx0 + MARGIN * 2) * pixels);
  const height = Math.ceil((by1 - by0 + MARGIN * 2) * pixels);
  const transform = [pixels, 0, 0, pixels, -x0 * pixels, -y0 * pixels];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d");
  // Vellum under the ship, so the print sits on skin rather than sea.
  g.setTransform(...transform);
  g.save();
  g.globalAlpha = 0.55;
  g.fillStyle = VELLUM;
  g.filter = `blur(${(0.5 * pixels).toFixed(2)}px)`;
  for (const path of vellumPaths(shapes)) g.fill(path);
  g.restore();
  paintWashes(g, shapes, palette, details, [width, height], transform);
  // The plate is cut on its own layer, then printed into the colour.
  const plateCanvas = document.createElement("canvas");
  plateCanvas.width = width;
  plateCanvas.height = height;
  const p = plateCanvas.getContext("2d");
  p.setTransform(...transform);
  p.px = 1 / pixels;
  p.canErase = true;
  plate(p, shapes, details);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "multiply";
  g.drawImage(plateCanvas, 0, 0);
  g.restore();
  // Shot holes go right through the cloth, its colour and the vellum, so
  // the sea shows where the sail was.
  g.canErase = true;
  shapes.items.forEach((item, index) => {
    for (const [, points] of holeOutlines(item, details.holes(index)))
      erase(g, polygon(points));
  });
  drawStars(g, shapes, details.stars);
  nightShade(g, shapes, details, () => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-atop";
    g.fillRect(0, 0, width, height);
  });
  return {
    canvas,
    x: x0,
    y: y0,
    width: width / pixels,
    height: height / pixels,
    mastheads: shapes.mastheads,
    ensign: shapes.ensign,
  };
}

function frameNumber() {
  return typeof performance !== "undefined"
    ? Math.floor(performance.now() / 16)
    : 0;
}

function cachedSprite(baseKey, bucket, build) {
  const key = `${baseKey}|${bucket}`;
  const hit = spriteCache.get(key);
  if (hit) {
    spriteCache.delete(key);
    spriteCache.set(key, hit);
    return hit;
  }
  const frame = frameNumber();
  if (frame !== budgetFrame) {
    budgetFrame = frame;
    budgetSpent = 0;
  }
  // Over budget, a drawing a few degrees off stands in until the next frame.
  if (budgetSpent > FRAME_BUDGET_MS)
    for (let step = 1; step <= 6; step++)
      for (const side of [-1, 1]) {
        const near = spriteCache.get(`${baseKey}|${bucket + side * step}`);
        if (near) return near;
      }
  const started = performance.now();
  const sprite = build();
  budgetSpent += performance.now() - started;
  spriteCache.set(key, sprite);
  while (spriteCache.size > CACHE_LIMIT)
    spriteCache.delete(spriteCache.keys().next().value);
  return sprite;
}

export function printSpriteCacheSize() {
  return spriteCache.size;
}

export function clearPrintSpriteCache() {
  spriteCache.clear();
}

function detailsFor({ seed, tear, patch, honors, night, palette }) {
  const tearLevel = Math.round(clamp(tear || 0, 0, 1) * 4) / 4;
  return {
    tear: tearLevel,
    holes: (index) =>
      tearLevel > 0 ? sailTearHoles(seed, tearLevel, index) : [],
    patchCells: (index) =>
      honors?.patches > 0 ? sailPatchCells(honors.patches, index) : [],
    hullPatches: [],
    patch: patch > 0,
    scars: honors?.scars ?? [],
    scorch: Boolean(honors?.scorch),
    gilded: Boolean(honors?.gilded),
    stars: honors?.stars ?? 0,
    bordered: palette.bordered,
    night: Math.round(clamp(night || 0, 0, 1) * 4) / 4,
    lamps: false,
  };
}

function honorsKey(details) {
  return [
    details.tear,
    details.patch ? 1 : 0,
    details.scars.length,
    details.scorch ? 1 : 0,
    details.gilded ? 1 : 0,
    details.stars,
    details.night,
    details.lamps ? 1 : 0,
  ].join(",");
}

// ---- Live flags ------------------------------------------------------------

function drawFlag(c, points, color, px) {
  const path = polygon(points);
  c.fillStyle = rgba(color, 0.82);
  c.fill(path);
  c.strokeStyle = rgba(INK, 0.75);
  c.lineWidth = Math.max(0.06, 0.45 * px);
  c.lineJoin = "round";
  c.stroke(path);
}

// Flags hang upright in the wind, so their width rises at the chart's tilt
// while they stream out level over the sea.
const UPRIGHT = [0, -PRINT_RISE];
const above = ([x, y], height) => [x, y - height * PRINT_RISE];

function drawFlags(c, sprite, options, px) {
  const { palette, windX, windY, drawHeading, motion, honors, isPlayer } =
    options;
  const direction = printFlagDirection(drawHeading, windX, windY);
  const flutter = motion?.flutter ?? 0;
  const gust = motion?.gust ?? 0;
  const time = motion?.time ?? 0;
  const reach = (isPlayer ? 1.15 : 1) * (0.92 + gust * 0.08);
  const ribbon = (top, options) =>
    flagRibbon(top, direction, { across: UPRIGHT, ...options });
  for (const [index, head] of sprite.mastheads.entries()) {
    if (head.hidden) continue;
    drawFlag(
      c,
      ribbon(head.top, {
        length: (head.main ? 8 : 5) * reach,
        width: head.main ? 2.4 : 2,
        wave: 0.5 + Math.abs(flutter) * 0.3,
        phase: time * 6 + index * 1.7,
      }),
      palette.flag,
      px,
    );
  }
  if (!sprite.ensign.hidden)
    drawFlag(
      c,
      ribbon(above(sprite.ensign.top, -1.4), {
        length: 4 * reach,
        width: 3.4,
        wave: 0.35,
        phase: time * 4,
        steps: 6,
      }),
      palette.flag,
      px,
    );
  // Honors fly from mastheads in sight; the tall main is never hidden.
  const shown = sprite.mastheads.filter((head) => !head.hidden);
  const heads = shown.length
    ? shown
    : sprite.mastheads.filter((head) => head.main);
  if (honors?.pennant)
    drawFlag(
      c,
      ribbon(above(heads[0].top, -3.4), {
        length: 10,
        width: 4,
        wave: 0.7,
        phase: time * 5,
        swallowtail: true,
      }),
      HONOR_PENNANT,
      px,
    );
  if (honors?.streamer) {
    const head = heads.at(-1);
    drawFlag(
      c,
      ribbon(above(head.top, heads.length > 1 ? -0.8 : -6.6), {
        length: 17,
        width: 2.2,
        wave: 0.9,
        phase: time * 5 + 2,
      }),
      HONOR_STREAMER,
      px,
    );
  }
}

// Gilt victory stars along the quarter.
function drawStars(g, shapes, stars) {
  if (!stars) return;
  g.fillStyle = "rgba(214,176,86,.9)";
  for (const spot of hullStarSpots(shapes.profile, stars)) {
    const [x, y] = shapes.T([spot.x, spot.z]);
    const points = Array.from({ length: 8 }, (_, point) => {
      const angle = (point * Math.PI) / 4 - Math.PI / 2;
      const radius = point % 2 ? 0.3 : 0.7;
      return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    });
    g.fill(polygon(points));
  }
}

function transformScale(c) {
  const m = typeof c.getTransform === "function" ? c.getTransform() : null;
  const scale = m ? Math.hypot(m.a, m.b) : NaN;
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

// Draw a vessel at the current origin. `drawHeading` is the model heading
// (movement angle plus PI/2); the context's transform sets the size.
export function drawPrintShip(c, options) {
  const {
    profile,
    drawHeading,
    palette,
    seed = 0,
    windX = 0,
    motion = null,
    tear = 0,
    patch = 0,
    honors = null,
    lighting = null,
  } = options;
  const heading = drawHeading - Math.PI / 2;
  const bucket = headingBucket(heading);
  const boomSide = Math.abs(windX) > 0.05 ? Math.sign(windX) : 0;
  const night = lighting?.night ?? 0;
  const details = detailsFor({ seed, tear, patch, honors, night, palette });
  details.lamps = night > 0.35;
  if (details.patch) details.hullPatches = hullPatchSpots(profile, seed);
  const scale = transformScale(c);
  const shapesFor = (b) =>
    printShipShapes(profile, bucketHeading(b), { boomSide });

  c.save();
  // A gentle roll about the waterline and the swell's rise and fall.
  c.translate(0, -(motion?.heave ?? 0) * 0.6);
  c.rotate((motion?.roll ?? 0) * 0.5);
  let sprite;
  if (canCache()) {
    const baseKey = [
      profileId(profile),
      printPaletteKey(palette),
      printScaleBucket(scale),
      boomSide,
      details.tear || details.patch ? seed : 0,
      honorsKey(details),
    ].join("/");
    sprite = cachedSprite(baseKey, bucket, () =>
      renderSprite(
        shapesFor(bucket),
        palette,
        details,
        printScaleBucket(scale),
      ),
    );
    c.drawImage(sprite.canvas, sprite.x, sprite.y, sprite.width, sprite.height);
  } else {
    // Without an offscreen canvas the print is cut straight onto the chart.
    const shapes = shapesFor(bucket);
    c.px = 1 / scale;
    c.fillStyle = VELLUM;
    for (const path of vellumPaths(shapes)) c.fill(path);
    for (const [color, alpha, paths] of washLayers(shapes, palette, details)) {
      c.fillStyle = rgba(color, alpha);
      for (const path of paths) c.fill(path);
    }
    plate(c, shapes, details);
    drawStars(c, shapes, details.stars);
    nightShade(c, shapes, details, () => {
      for (const path of vellumPaths(shapes)) c.fill(path);
    });
    sprite = { mastheads: shapes.mastheads, ensign: shapes.ensign };
  }
  drawFlags(c, sprite, options, 1 / scale);
  c.restore();
}
