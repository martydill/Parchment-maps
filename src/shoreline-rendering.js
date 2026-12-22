import {
  coastDrop,
  planPigmentGrains,
  planTidalPatchShapes,
  sampleShoreBreak,
  SURF_GRAIN,
  shorelineEdge,
  shorelineMaterialRibbons,
  shorelineRuns,
  shorelineWaterline,
  TIDAL_ROCK_OUTLINE,
  TIDAL_SAND_CURVES,
  tidalPool,
  tidalPoolFits,
} from "./core/shoreline.js";
import { createAlphaPalette } from "./style-palette.js";

const foamStroke = createAlphaPalette("255,245,211", 0, 0.72, 48);
const sprayFill = createAlphaPalette("255,249,223", 0, 0.55, 32);

// Drawn over the sea inside its existing land/cliff masks. The narrow patches
// stay within the painted shelf and never replace the authored coastline.
// Everything stays inside the outline, within tidalPatchBounds: the wet band
// and highlight are filled as their unit shapes already clipped to it, so a
// patch needs no clip of its own unless its pool might cross the outline.
const tidalShapes = planTidalPatchShapes();
// SVG path data for a closed polygon.
const polygonData = (polygon) =>
  `M${polygon.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
// Unit-frame paths shared by every patch, built on first use (and again
// if the path class itself is replaced, as test stand-ins do).
let tidalPaths = null;
function tidalPathsOf(kind) {
  if (tidalPaths?.Path !== Path2D) {
    const [[start]] = TIDAL_SAND_CURVES;
    const curves = TIDAL_SAND_CURVES.map(
      ([, ...points]) => `C${points.map(([x, y]) => `${x} ${y}`).join(" ")}`,
    );
    tidalPaths = {
      Path: Path2D,
      sand: { outline: new Path2D(`M${start.join(" ")}${curves.join("")}Z`) },
      rock: { outline: new Path2D(polygonData(TIDAL_ROCK_OUTLINE)) },
    };
    for (const name of ["sand", "rock"]) {
      const { wetBand, highlight } = tidalShapes[name];
      tidalPaths[name].wetBand = new Path2D(polygonData(wetBand));
      tidalPaths[name].highlight = new Path2D(polygonData(highlight));
    }
  }
  return tidalPaths[kind];
}
const poolFits = new WeakMap();
function poolFitsOutline(patch) {
  let fits = poolFits.get(patch);
  if (fits === undefined) {
    fits = tidalPoolFits(patch, tidalShapes.rock.outline);
    poolFits.set(patch, fits);
  }
  return fits;
}
export function drawTidalShore(c, patch, depth, tide) {
  if (tide.exposure < 0.001) return;
  const sand = patch.kind === "sand";
  const paths = tidalPathsOf(sand ? "sand" : "rock");
  c.save();
  c.translate(patch.x, patch.y + depth * (patch.drop ?? 1));
  c.rotate(patch.angle);
  c.scale(patch.along, patch.across * (0.25 + tide.exposure * 0.75));
  c.globalAlpha *= tide.exposure;
  c.fillStyle = sand ? "#c5b780" : materials[patch.kind].face;
  c.fill(paths.outline);
  if (patch.pool && !poolFitsOutline(patch)) c.clip(paths.outline);
  // The lower edge stays dark and wet, with a small reflected sky plane.
  c.fillStyle = sand ? "rgba(110,109,74,.35)" : "rgba(22,46,44,.52)";
  c.fill(paths.wetBand);
  c.fillStyle = sand ? "rgba(239,221,165,.5)" : "rgba(165,181,155,.28)";
  c.fill(paths.highlight);
  if (patch.pool) {
    const { basin, water, glint } = tidalPool(patch);
    c.beginPath();
    c.ellipse(...basin, 0, Math.PI * 2);
    c.fillStyle = "#264e50";
    c.fill();
    c.beginPath();
    c.ellipse(...water, 0, Math.PI * 2);
    c.fillStyle = "#5e9188";
    c.fill();
    c.fillStyle = "rgba(225,238,205,.5)";
    c.fillRect(...glint);
  }
  c.restore();
}

const materials = {
  sand: {
    pool: "107,91,53",
    water: "116,181,155",
    edge: "#e4cf98",
    face: "#bea574",
  },
  rock: {
    pool: "59,65,55",
    water: "56,116,113",
    edge: "#b3b196",
    face: "#6d7769",
    wet: "#3f4f49",
  },
  basalt: {
    pool: "44,53,52",
    water: "41,96,104",
    edge: "#656d60",
    face: "#3b4b49",
    wet: "#26393a",
  },
  marsh: {
    pool: "49,79,61",
    water: "42,77,65",
    edge: "#7f9670",
    face: "#536e56",
  },
};

function polygonPath(c, poly) {
  c.beginPath();
  poly.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

// A wash's gradient lives in unit space and only its colour varies, so one
// gradient per pigment serves every coast drawn on a canvas. The chart bake
// draws thousands of washes, and building each gradient anew was a large
// share of its time.
const washGradientsByContext = new WeakMap();
function washGradient(c, rgb, opacity) {
  let washGradients = washGradientsByContext.get(c);
  if (!washGradients) {
    washGradients = new Map();
    washGradientsByContext.set(c, washGradients);
  }
  const key = `${rgb}|${opacity}`;
  let pigment = washGradients.get(key);
  if (!pigment) {
    pigment = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    pigment.addColorStop(0, `rgba(${rgb},${opacity})`);
    pigment.addColorStop(0.45, `rgba(${rgb},${opacity * 0.65})`);
    pigment.addColorStop(1, `rgba(${rgb},0)`);
    washGradients.set(key, pigment);
  }
  return pigment;
}

function wash(c, x, y, along, across, angle, rgb, opacity) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(along, across);
  c.fillStyle = washGradient(c, rgb, opacity);
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

export function drawPigmentGranulation(
  c,
  poly,
  seed,
  ground,
  light,
  count = 100,
) {
  c.save();
  polygonPath(c, poly);
  c.clip();
  const alpha = c.globalAlpha;
  for (const grain of planPigmentGrains(poly, seed, count)) {
    c.globalAlpha = alpha * grain.alpha;
    c.fillStyle = grain.light ? light : ground;
    c.fillRect(grain.x, grain.y, grain.radius * 1.6, grain.radius);
  }
  c.restore();
}

// Feathered wet-on-wet shelves, masked against both the top and raised face.
// These gradients are baked into the chart once, never allocated per frame.
export function drawCoastalWater(c, poly, segments, depth) {
  c.save();
  const xs = poly.map(([x]) => x),
    ys = poly.map(([, y]) => y);
  for (const outline of [poly, shorelineWaterline(segments, depth)]) {
    c.beginPath();
    const left = Math.min(...xs) - 150,
      top = Math.min(...ys) - 150;
    c.rect(
      left,
      top,
      Math.max(...xs) - left + 150,
      Math.max(...ys) - top + depth + 150,
    );
    outline.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.clip("evenodd");
  }
  for (const s of segments) {
    const x = (s.a.x + s.b.x) / 2 + s.nx * 5;
    const y = (s.a.y + s.b.y) / 2 + depth * coastDrop(s) + s.ny * 5;
    wash(
      c,
      x,
      y,
      Math.max(24, s.length * 1.6),
      s.shelf * 1.3,
      Math.atan2(s.ty, s.tx),
      materials[s.kind].water,
      s.kind === "marsh" ? 0.23 : 0.2,
    );
    wash(
      c,
      x,
      y,
      Math.max(18, s.length * 1.1),
      s.shelf * 0.43,
      Math.atan2(s.ty, s.tx),
      s.kind === "sand" ? "212,221,177" : materials[s.kind].pool,
      s.kind === "sand" ? 0.18 : 0.14,
    );
  }
  c.restore();
}

// The outline of a horizontal band of a coast's face. `from` and `to` are
// shares of the way from the raised edge (0) down to the waterline (1), and
// `sway` wanders each edge up and down so bands never run parallel.
function facePoint(point, share, depth, sway, out = 0) {
  const wander =
    Math.sin(point.phase * 2.1 + share * 5) * 0.6 +
    Math.sin(point.phase * 5.3 + share * 9) * 0.4;
  return [
    point.x + point.nx * out,
    point.y +
      depth * point.drop * (share + wander * sway) +
      point.ny * out * (1 + wander * 0.4),
  ];
}
function bandPath(c, points, depth, { from, to, sway = 0, out = 0 }) {
  polygonPath(c, [
    ...points.map((point) => facePoint(point, from, depth, from ? sway : 0)),
    ...points.map((point) => facePoint(point, to, depth, sway, out)).reverse(),
  ]);
}

// Beaches and marsh banks: one continuous slope from the dry ground at the
// top, through damp sand, to a wet edge the sea shows through.
const SOFT_BANDS = {
  sand: [
    { from: 0, to: 0.98, out: 1.5, color: "rgba(222,199,146,.55)" },
    { from: 0, to: 0.8, sway: 0.07, color: "rgba(229,207,154,.8)" },
    { from: 0, to: 0.5, sway: 0.12, color: "rgba(233,214,164,.75)" },
    { from: 0.52, to: 0.94, sway: 0.1, color: "rgba(150,122,78,.2)" },
    { from: 0.74, to: 1, sway: 0.08, out: 1, color: "rgba(96,104,82,.22)" },
  ],
  marsh: [
    { from: 0, to: 0.98, out: 1.2, color: "rgba(104,130,92,.6)" },
    { from: 0, to: 0.72, sway: 0.1, color: "rgba(127,150,112,.75)" },
    { from: 0.6, to: 1, sway: 0.1, color: "rgba(52,82,66,.3)" },
  ],
};

function drawSoftFace(c, run, depth) {
  for (const band of SOFT_BANDS[run.kind]) {
    bandPath(c, run.points, depth, band);
    c.fillStyle = band.color;
    c.fill();
  }
}

// A stretch of cliff. Neighbors overlap by a hair, so no undercoat shows
// between them as a line of upright posts.
const FACE_OVERLAP = 0.6;
function drawStoneFace(c, s, depth) {
  const material = materials[s.kind];
  const edge = shorelineEdge(s);
  const foot = edge.map(([x, y], step) => [
    x,
    y + depth * coastDrop(s, step / 4),
  ]);
  const drop = depth * coastDrop(s);
  const ox = s.tx * FACE_OVERLAP,
    oy = s.ty * FACE_OVERLAP;
  const [ax, ay] = edge[0],
    [bx, by] = edge.at(-1);
  polygonPath(c, [
    [ax - ox, ay - oy],
    ...edge,
    [bx + ox, by + oy],
    [foot.at(-1)[0] + ox, foot.at(-1)[1] + oy],
    ...[...foot].reverse(),
    [foot[0][0] - ox, foot[0][1] - oy],
  ]);
  // Shade perpendicular to the edge so adjacent subdivisions agree along the
  // entire sloping coast, rather than revealing separate rectangular tiles.
  const face = c.createLinearGradient(
    s.a.x,
    s.a.y,
    s.a.x + s.nx * s.ny * drop,
    s.a.y + s.ny * s.ny * drop,
  );
  face.addColorStop(0, material.edge);
  face.addColorStop(0.14, material.edge);
  face.addColorStop(0.78, material.face);
  // The tide keeps the foot of the rock dark.
  face.addColorStop(1, material.wet);
  c.fillStyle = face;
  c.fill();
  // Broken planes: a shadowed cleft leaning one way and a lit slab the other.
  const at = (along, down) => [
    s.a.x + (s.b.x - s.a.x) * along,
    s.a.y + (s.b.y - s.a.y) * along + drop * down,
  ];
  const lean = s.grain - 0.5;
  polygonPath(c, [
    at(0.1 + s.grain * 0.3, 0.06),
    at(0.42 + s.grain * 0.3, 0.12),
    at(0.5 + lean * 0.6, 0.62),
    at(0.36 + lean, 0.98),
    at(0.06 + lean * 0.4, 0.94),
    at(0.2 + lean * 0.3, 0.5),
  ]);
  c.fillStyle = `rgba(28,42,40,${0.1 + s.grain * 0.14})`;
  c.fill();
  if (s.grain < 0.55) {
    polygonPath(c, [
      at(0.55, 0.16),
      at(0.94, 0.1),
      at(0.86 + lean * 0.2, 0.44),
      at(0.62, 0.52 + s.grain * 0.2),
    ]);
    c.fillStyle = "rgba(226,219,184,.2)";
    c.fill();
  }
  if (s.grain > 0.58) {
    c.save();
    polygonPath(c, [...edge, ...[...foot].reverse()]);
    c.clip();
    // Short, wandering strata and diagonal faults leave generous gaps.
    // Their spacing follows the rock grain rather than repeating contour bands.
    c.lineCap = "round";
    for (let layer = 0; layer < 2; layer++) {
      const along = s.length * (0.12 + layer * 0.23);
      const down = drop * (0.28 + layer * 0.31 + s.grain * 0.12);
      const x = s.a.x + s.tx * along;
      const y = s.a.y + s.ty * along + down;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + s.tx * s.length * 0.19, y + s.ty * s.length * 0.19 - 0.7);
      c.lineTo(x + s.tx * s.length * 0.47, y + s.ty * s.length * 0.47 + 0.4);
      c.strokeStyle = layer ? "rgba(32,49,43,.38)" : "rgba(237,225,180,.5)";
      c.lineWidth = 0.45 + s.grain * 0.22;
      c.stroke();
    }
    c.beginPath();
    c.moveTo(...at(0.32, 0.04));
    c.lineTo(...at(0.48, 0.43));
    c.lineTo(...at(0.4, 0.8));
    c.strokeStyle = "rgba(29,43,36,.42)";
    c.lineWidth = 0.6;
    c.stroke();
    c.restore();
  }
}

// Fallen blocks lie at the foot of the cliff, half in the water.
function drawFallenRock(c, s, depth) {
  if (s.grain < 0.5) return;
  const material = materials[s.kind];
  const blocks = s.grain > 0.8 ? 3 : 2;
  for (let block = 0; block < blocks; block++) {
    const roll = (s.grain * (37 + block * 19)) % 1;
    const along = (block + 0.2 + roll * 0.6) / blocks;
    const drop = depth * coastDrop(s, along);
    const size = Math.min(4.6, drop * 0.24) * (0.45 + roll * 0.55);
    const x = s.a.x + (s.b.x - s.a.x) * along;
    const y = s.a.y + (s.b.y - s.a.y) * along + drop + size * (roll - 0.3);
    c.fillStyle = "rgba(24,52,54,.3)";
    c.beginPath();
    c.ellipse(x, y + size * 0.45, size * 1.35, size * 0.5, 0, 0, Math.PI * 2);
    c.fill();
    const top = [
      [x - size, y + size * 0.3],
      [x - size * 0.7, y - size * (0.35 + roll * 0.25)],
      [x + size * (roll - 0.5) * 0.5, y - size * 0.8],
      [x + size * 0.75, y - size * 0.3],
      [x + size, y + size * 0.35],
    ];
    polygonPath(c, [...top, [x, y + size * 0.6]]);
    c.fillStyle = material.face;
    c.fill();
    polygonPath(c, [...top.slice(1, 4), [x - size * 0.1, y - size * 0.05]]);
    c.fillStyle = material.edge;
    c.fill();
  }
}

export function drawCoastalFaces(c, segments, depth) {
  if (depth <= 0) return;
  c.save();
  const stone = segments.filter(
    (s) => s.ny > 0 && (s.kind === "rock" || s.kind === "basalt"),
  );
  for (const s of stone) drawStoneFace(c, s, depth);
  const runs = shorelineRuns(segments);
  for (const run of runs) if (SOFT_BANDS[run.kind]) drawSoftFace(c, run, depth);
  for (const run of runs) {
    if (run.kind === "marsh") continue;
    // A broken lace of still foam seats the coast in the water.
    bandPath(c, run.points, depth, { from: 0.97, to: 1, sway: 0.03, out: 1.8 });
    c.fillStyle =
      run.kind === "sand" ? "rgba(250,243,216,.5)" : "rgba(232,238,218,.3)";
    c.fill();
  }
  for (const s of stone) drawFallenRock(c, s, depth);
  c.restore();
}

export function drawCoastalLand(c, poly, segments) {
  c.save();
  polygonPath(c, poly);
  c.clip();
  for (const s of segments) {
    // Sand carries onto the land; only other shores darken at their edge.
    const sand = s.kind === "sand";
    wash(
      c,
      (s.a.x + s.b.x) / 2 - s.nx * 3,
      (s.a.y + s.b.y) / 2 - s.ny * 3,
      Math.max(22, s.length * 1.6),
      23 + s.grain * 8,
      Math.atan2(s.ty, s.tx),
      sand ? "231,211,160" : materials[s.kind].pool,
      sand ? 0.5 : 0.16,
    );
  }
  const alpha = c.globalAlpha;
  // One connected filled area per material, with a gently varying inland edge.
  for (const ribbon of shorelineMaterialRibbons(segments)) {
    polygonPath(
      c,
      ribbon.points.map((point) => [point.x, point.y]),
    );
    c.globalAlpha = alpha * (ribbon.kind === "sand" ? 0.48 : 0.22);
    c.fillStyle = materials[ribbon.kind].edge;
    c.fill();
    c.globalAlpha = alpha;
  }
  for (const s of segments) {
    const x = s.a.x + (s.b.x - s.a.x) * s.grain - s.nx * 5;
    const y = s.a.y + (s.b.y - s.a.y) * s.grain - s.ny * 5;
    if (s.kind === "sand") {
      // Pale, diffuse dry sand merges inland instead of outlining the beach.
      wash(
        c,
        x - s.nx * 6,
        y - s.ny * 6,
        27,
        15,
        Math.atan2(s.ty, s.tx),
        "232,218,167",
        0.19,
      );
      // Dry sand collects pigment in uneven pinpricks, not a solid border.
      for (let grain = 0; grain < 9; grain++) {
        const u = (s.grain * 17 + grain * 0.6180339) % 1;
        const v = (s.grain * 31 + grain * 0.3819661) % 1;
        const gx = s.a.x + s.tx * s.length * u - s.nx * (2.5 + v * 11);
        const gy = s.a.y + s.ty * s.length * u - s.ny * (2.5 + v * 11);
        c.beginPath();
        c.ellipse(gx, gy, 0.28 + v * 0.4, 0.22 + u * 0.23, 0, 0, Math.PI * 2);
        c.fillStyle =
          grain % 3 ? "rgba(114,89,47,.32)" : "rgba(255,241,195,.7)";
        c.fill();
      }
      if (s.grain > 0.7) {
        c.beginPath();
        c.moveTo(x - s.nx * 9 - s.tx * 4, y - s.ny * 9 - s.ty * 4);
        c.quadraticCurveTo(
          x - s.nx * 12,
          y - s.ny * 12,
          x - s.nx * 9 + s.tx * 5,
          y - s.ny * 9 + s.ty * 5,
        );
        c.strokeStyle = "rgba(149,120,66,.24)";
        c.lineWidth = 0.45;
        c.stroke();
      }
    } else if (s.kind === "marsh" && s.grain > 0.83) {
      wash(
        c,
        x - s.nx * 12,
        y - s.ny * 12,
        28,
        18,
        Math.atan2(s.ty, s.tx),
        "113,146,102",
        0.32,
      );
      wash(
        c,
        x - s.nx * 19,
        y - s.ny * 19,
        17,
        11,
        Math.atan2(s.ty, s.tx) + 0.4,
        "197,183,112",
        0.24,
      );
      const reach = 18 + s.grain * 13,
        width = 5 + s.grain * 4;
      c.beginPath();
      c.moveTo(x - s.tx * width * 0.3, y - s.ty * width * 0.3);
      c.bezierCurveTo(
        x - s.nx * reach * 0.18 - s.tx * width * 0.4,
        y - s.ny * reach * 0.18 - s.ty * width * 0.4,
        x - s.nx * reach * 0.25 - s.tx * width * 1.1,
        y - s.ny * reach * 0.25 - s.ty * width * 1.1,
        x - s.nx * reach * 0.55 - s.tx * width * 0.9,
        y - s.ny * reach * 0.55 - s.ty * width * 0.9,
      );
      c.bezierCurveTo(
        x - s.nx * reach * 0.9 - s.tx * width,
        y - s.ny * reach * 0.9 - s.ty * width,
        x - s.nx * reach * 1.1 + s.tx * width * 0.4,
        y - s.ny * reach * 1.1 + s.ty * width * 0.4,
        x - s.nx * reach * 0.7 + s.tx * width * 0.7,
        y - s.ny * reach * 0.7 + s.ty * width * 0.7,
      );
      c.bezierCurveTo(
        x - s.nx * reach * 0.45 + s.tx * width,
        y - s.ny * reach * 0.45 + s.ty * width,
        x - s.nx * reach * 0.25 + s.tx * width * 0.25,
        y - s.ny * reach * 0.25 + s.ty * width * 0.25,
        x + s.tx * width * 0.3,
        y + s.ty * width * 0.3,
      );
      c.closePath();
      const pool = c.createLinearGradient(
        x,
        y,
        x - s.nx * reach,
        y - s.ny * reach,
      );
      pool.addColorStop(0, "rgba(44,84,70,.28)");
      pool.addColorStop(0.65, "rgba(68,110,82,.3)");
      pool.addColorStop(1, "rgba(68,110,82,.04)");
      c.fillStyle = pool;
      c.fill();
      // Reeds grow in occasional patches beside pools, rather than a perimeter fence.
      for (let tuft = 0; tuft < 4; tuft++) {
        const rx = x - s.nx * (12 + tuft * 3) + s.tx * (tuft - 1.5) * 4;
        const ry = y - s.ny * (12 + tuft * 3) + s.ty * (tuft - 1.5) * 4;
        polygonPath(c, [
          [rx - 2, ry],
          [rx - 3, ry - 6],
          [rx, ry - 3],
          [rx + 2, ry - 8],
          [rx + 2, ry],
        ]);
        c.fillStyle =
          tuft % 2 ? "rgba(163,178,116,.52)" : "rgba(70,100,56,.48)";
        c.fill();
      }
    } else if ((s.kind === "rock" || s.kind === "basalt") && s.grain > 0.62) {
      const size = 7 + s.grain * 6;
      polygonPath(c, [
        [x - s.tx * size, y - s.ty * size],
        [
          x - s.nx * size * 0.8 - s.tx * size * 0.4,
          y - s.ny * size * 0.8 - s.ty * size * 0.4,
        ],
        [
          x - s.nx * size * 1.2 + s.tx * size * 0.3,
          y - s.ny * size * 1.2 + s.ty * size * 0.3,
        ],
        [x + s.tx * size * 0.85, y + s.ty * size * 0.85],
        [x + s.nx * 2, y + s.ny * 2],
      ]);
      c.fillStyle =
        s.kind === "basalt" ? "rgba(52,68,59,.44)" : "rgba(83,100,79,.4)";
      c.fill();
      // An offset wash gives a slab a lit plane without tracing its perimeter.
      wash(
        c,
        x - s.nx * size * 0.45 - s.tx * 2,
        y - s.ny * size * 0.45 - s.ty * 2,
        size * 0.8,
        size * 0.48,
        Math.atan2(s.ty, s.tx),
        "192,199,167",
        0.22,
      );
      // Split the shelf into offset plates with an open, irregular fault.
      c.beginPath();
      c.moveTo(x - s.tx * size * 0.6, y - s.ty * size * 0.6);
      c.lineTo(
        x - s.nx * size * 0.48 + s.tx * 1.2,
        y - s.ny * size * 0.48 + s.ty * 1.2,
      );
      c.lineTo(
        x - s.nx * size * 0.92 - s.tx * 2,
        y - s.ny * size * 0.92 - s.ty * 2,
      );
      c.strokeStyle = "rgba(39,54,44,.42)";
      c.lineWidth = 0.65;
      c.stroke();
      c.beginPath();
      c.moveTo(
        x + s.tx * size * 0.33 - s.nx * size * 0.18,
        y + s.ty * size * 0.33 - s.ny * size * 0.18,
      );
      c.lineTo(
        x + s.tx * size * 0.6 - s.nx * size * 0.54,
        y + s.ty * size * 0.6 - s.ny * size * 0.54,
      );
      c.strokeStyle = "rgba(225,219,181,.5)";
      c.lineWidth = 0.7;
      c.stroke();
    }
  }
  c.restore();
}

// Collects the surf of many shoreline segments and paints it in a handful of
// paths: foam lines that share a shade and width are stroked together, and
// spray drops that share a shade are filled together, rather than one stroke
// and one fill per segment. Same-colored strokes and fills commute, so only
// the order between foam and spray of neighboring segments changes. The
// numeric buffers are kept between frames.
export function createShoreBreakBatch() {
  // Sand foam is drawn thinner than the foam on stone.
  const foam = [new Map(), new Map()];
  const spray = new Map();
  const batch = (styles, style) => {
    let entry = styles.get(style);
    if (!entry) styles.set(style, (entry = { points: [], count: 0 }));
    return entry;
  };
  return {
    // `offsetX` places a world copy of the segment's coast.
    add(segment, depth, time, roughness, tide, offsetX = 0) {
      if (segment.grain < SURF_GRAIN) return;
      const wave = sampleShoreBreak(segment, time, roughness);
      if (!wave || wave.alpha < 0.025) return;
      const s = segment;
      const sand = s.kind === "sand";
      const reach = wave.reach + (tide?.waterline ?? 0);
      const x = (s.a.x + s.b.x) / 2 + offsetX + s.nx * reach;
      const y = (s.a.y + s.b.y) / 2 + depth * coastDrop(s) + s.ny * reach;
      const half = s.length * (sand ? 0.25 + s.grain * 0.2 : 0.18);
      const line = batch(foam[sand ? 0 : 1], foamStroke(wave.alpha * 0.68));
      const { points } = line;
      points[line.count++] = x - s.tx * half;
      points[line.count++] = y - s.ty * half;
      points[line.count++] = x + s.nx * 1.5;
      points[line.count++] = y + s.ny * 1.5;
      points[line.count++] = x + s.tx * half;
      points[line.count++] = y + s.ty * half;
      if (wave.spray <= 0.4) return;
      const drops = batch(spray, sprayFill(wave.spray * 0.55));
      for (let drop = 0; drop < 3; drop++) {
        const reach = (drop + 1) * 2.4 * wave.spray;
        drops.points[drops.count++] = x + s.nx * reach + s.tx * (drop - 1) * 3;
        drops.points[drops.count++] = y + s.ny * reach + s.ty * (drop - 1) * 3;
      }
    },
    // Paints everything added since the last draw, then empties the batch.
    draw(c, zoom) {
      for (const [index, styles] of foam.entries()) {
        let width = (index === 0 ? 0.7 : 1.15) / zoom;
        for (const [style, line] of styles) {
          if (!line.count) continue;
          if (width) {
            c.lineWidth = width;
            width = 0;
          }
          const { points } = line;
          c.strokeStyle = style;
          c.beginPath();
          for (let i = 0; i < line.count; i += 6) {
            c.moveTo(points[i], points[i + 1]);
            c.quadraticCurveTo(
              points[i + 2],
              points[i + 3],
              points[i + 4],
              points[i + 5],
            );
          }
          c.stroke();
          line.count = 0;
        }
      }
      const radius = 0.7 / zoom;
      for (const [style, drops] of spray) {
        if (!drops.count) continue;
        const { points } = drops;
        c.fillStyle = style;
        c.beginPath();
        for (let i = 0; i < drops.count; i += 2) {
          c.moveTo(points[i] + radius, points[i + 1]);
          c.arc(points[i], points[i + 1], radius, 0, Math.PI * 2);
        }
        c.fill();
        drops.count = 0;
      }
    },
  };
}

// One segment's surf, for callers outside the batched sea surface.
export function drawShoreBreak(c, segment, depth, time, roughness, zoom, tide) {
  const batch = createShoreBreakBatch();
  batch.add(segment, depth, time, roughness, tide);
  batch.draw(c, zoom);
}
