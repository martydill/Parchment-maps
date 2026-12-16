// Engraves the large plate of a vessel (see src/core/ship-plate.js) for the
// dock inspection and shipyard: a burin-cut ink layer over mottled,
// hand-laid washes, composited like a coloured print.
import {
  PLATE_HEIGHT,
  PLATE_WIDTH,
  bezierPoints as bezier,
  plateColours,
  plateFit,
  plateGeometry,
  plateGunPorts,
  plateRig,
  sampleCurve as sample,
} from "./core/ship-plate.js";
import { getShipModelProfile } from "./core/ship-models.js";

const INK = [38, 28, 20];
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (x, y = 0) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const rgba = ([r, g, b], a = 1) =>
  `rgba(${r | 0},${g | 0},${b | 0},${clamp(a, 0, 1).toFixed(3)})`;

function createCanvas(width, height) {
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return new globalThis.OffscreenCanvas(width, height);
}

// ---- Ink -------------------------------------------------------------------

function makeInk(g, px, seed) {
  // A burin cut: a ribbon that swells and tapers, with a faint tremor.
  function cut(points, width, alpha = 0.9, taper = 0.35, s = 0) {
    if (points.length < 2) return;
    const n = points.length;
    const left = [];
    const right = [];
    for (let i = 0; i < n; i++) {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(n - 1, i + 1)];
      let dx = b[0] - a[0];
      let dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const t = i / (n - 1);
      const swell = 1 - taper + taper * Math.sin(Math.PI * t) ** 0.6;
      const tremor = 1 + (hash(seed + s * 13.1, i * 0.7) - 0.5) * 0.25;
      const w = Math.max(px * 0.45, (width * swell * tremor) / 2);
      const [x, y] = points[i];
      left.push([x - dy * w, y + dx * w]);
      right.push([x + dy * w, y - dx * w]);
    }
    g.fillStyle = rgba(INK, alpha);
    g.beginPath();
    left.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    for (let i = n - 1; i >= 0; i--) g.lineTo(right[i][0], right[i][1]);
    g.closePath();
    g.fill();
  }
  // A thin even line, for rigging.
  function line(points, width, alpha = 0.85) {
    g.strokeStyle = rgba(INK, alpha);
    g.lineWidth = Math.max(px * 0.6, width);
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }
  // Broken outline: long cuts with small gaps, as a hand would lift.
  function outline(points, width, alpha = 0.9, s = 0) {
    const n = points.length;
    let start = 0;
    let k = 0;
    while (start < n - 1) {
      const span = 6 + Math.floor(hash(seed + s, k) * 14);
      const end = Math.min(n - 1, start + span);
      cut(points.slice(start, end + 1), width, alpha, 0.5, s + k);
      start = end + (hash(seed + s, k + 50) < 0.25 ? 1 : 0);
      k++;
      if (end === n - 1) break;
    }
  }
  function dot(x, y, rx, ry, rgb, alpha) {
    g.fillStyle = rgba(rgb, alpha);
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.fill();
  }
  return { cut, line, outline, dot };
}

function resample(points, count) {
  const d = [0];
  for (let i = 1; i < points.length; i++)
    d.push(
      d[i - 1] +
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
        ),
    );
  const total = d.at(-1) || 1;
  const out = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const at = (total * i) / (count - 1);
    while (j < d.length - 2 && d[j + 1] < at) j++;
    const t = (at - d[j]) / (d[j + 1] - d[j] || 1);
    out.push([
      lerp(points[j][0], points[j + 1][0], t),
      lerp(points[j][1], points[j + 1][1], t),
    ]);
  }
  return out;
}

const closed = (points) => [...points, points[0]];

function pathOf(g, points) {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

// ---- Plate -----------------------------------------------------------------

export function drawShipPlate(
  canvas,
  profile,
  {
    color = "#a83f2f",
    livery = null,
    honors = null,
    seed = 7,
    sea = true,
  } = {},
) {
  const W = canvas.width;
  const H = canvas.height;
  const g = canvas.getContext("2d");
  const geo = plateGeometry(profile);
  const rig = plateRig(profile, geo);
  const { L, half, draft, sheer, rail, hull, keelZ } = geo;
  const palette = plateColours(profile, { color, livery, honors });
  const fit = plateFit(profile, geo, rig, W, H);
  const k = fit.scale;
  const px = 1 / k;

  const layer = () => {
    const cv = createCanvas(W, H);
    const c = cv.getContext("2d");
    c.setTransform(k, 0, 0, -k, fit.originX, fit.originY);
    return { cv, c };
  };
  const wash = layer();
  const ink = layer();
  const I = makeInk(ink.c, px, seed);
  const w = wash.c;
  const fill = (points, rgb, a) => {
    w.fillStyle = rgba(rgb, a);
    pathOf(w, points);
    w.fill();
  };

  if (sea) drawSea(I, L);
  // The sea is cut away where the hull stands in front of it.
  ink.c.save();
  ink.c.globalCompositeOperation = "destination-out";
  pathOf(ink.c, hull);
  ink.c.fill();
  ink.c.restore();

  // ---- Hull washes: topsides, bottom, the painted band and bulwark.
  w.save();
  pathOf(w, hull);
  w.clip();
  w.fillStyle = rgba(palette.hull, 0.75);
  w.fillRect(-L, -draft - 2, L * 2, 40);
  fill(
    [...sample(() => 0.2, -L, L, 2), [L, -draft - 3], [-L, -draft - 3]],
    palette.bottom,
    0.55,
  );
  fill(
    [
      ...sample((x) => sheer(x) - 0.55, -L, L, 40),
      ...sample((x) => sheer(x) - 1.85, L, -L, 40),
    ],
    palette.wale,
    0.7,
  );
  fill(
    [...sample(rail, -L, L, 60), ...sample(sheer, L, -L, 60)],
    palette.rail,
    0.6,
  );
  w.restore();

  // ---- Hull ink: planking with graded shading for the round of the hull.
  ink.c.save();
  pathOf(ink.c, hull);
  ink.c.clip();
  const strakes = 22;
  const strake = (t) => (x) => lerp(sheer(x), keelZ(x), t ** 1.05);
  for (let i = 1; i < strakes; i++) {
    const t = i / strakes;
    const z = strake(t);
    const shade =
      0.08 + 0.8 * smooth(0.3, 1, t) ** 1.5 + 0.25 * (1 - smooth(0, 0.12, t));
    I.cut(
      sample(z, geo.sternX - 2, geo.bowX + 2, 80),
      0.07 + 0.08 * shade,
      0.45 + 0.45 * shade,
      0.15,
      i,
    );
    // Butt joints, staggered.
    const above = strake((i - 1) / strakes);
    for (let b = 0; b < 6; b++) {
      const x = lerp(geo.sternX, geo.bowX, (b + ((i * 0.37) % 1)) / 6);
      I.line(
        [
          [x, z(x)],
          [x, above(x)],
        ],
        0.06,
        0.5,
      );
    }
    // Hatching between strakes, darker toward the bilge.
    const fills = Math.round(shade * 2.2);
    for (let f = 1; f <= fills; f++) {
      I.cut(
        sample(
          strake(t - f / (fills + 1) / strakes),
          geo.sternX - 2,
          geo.bowX + 2,
          60,
        ),
        0.05 + 0.04 * shade,
        0.35 + 0.4 * shade,
        0.4,
        i * 7 + f,
      );
    }
  }
  // Round of the bow and run of the stern: hatching across the curves.
  for (let j = 0; j < 22; j++) {
    const x = lerp(half * 0.55, geo.bowX + 1, j / 21);
    I.cut(
      [
        [x - 0.6, rail(x) - 0.5],
        [x + 0.7, -draft],
      ],
      0.05,
      0.35 * smooth(0.3, 1, j / 21) + 0.1,
      0.5,
      300 + j,
    );
  }
  for (let j = 0; j < 16; j++) {
    const x = lerp(geo.sternX, -half * 0.68, j / 15);
    I.cut(
      [
        [x + 0.5, rail(x) - 0.3],
        [x - 0.4, -draft],
      ],
      0.05,
      0.4 * (1 - j / 15) + 0.08,
      0.5,
      400 + j,
    );
  }
  for (let i = 1; i < 4; i++)
    I.cut(
      sample((x) => lerp(sheer(x), rail(x), i / 4), geo.sternX, geo.bowX, 60),
      0.06,
      0.45,
      0.2,
      500 + i,
    );
  ink.c.restore();

  // Wales, sheer and cap rail: heavy continuous cuts.
  I.cut(
    sample((x) => sheer(x) - 0.55, geo.sternX + 0.2, half, 70),
    0.32,
    0.95,
    0.15,
    11,
  );
  I.cut(
    sample((x) => sheer(x) - 1.85, geo.sternX + 0.3, half * 0.97, 70),
    0.32,
    0.95,
    0.15,
    12,
  );
  I.cut(sample(sheer, geo.sternX, half * 1.02, 70), 0.18, 0.9, 0.2, 13);
  I.cut(
    sample((x) => rail(x) - 0.12, geo.sternX, half * 1.03, 70),
    0.3,
    0.95,
    0.15,
    14,
  );
  fill(
    [
      ...sample(rail, geo.sternX, half * 1.03, 50),
      ...sample((x) => rail(x) - 0.3, half * 1.03, geo.sternX, 50),
    ],
    palette.cap,
    0.75,
  );
  for (let x = geo.sternX + 1.2; x < half * 0.95; x += 1.5)
    I.line(
      [
        [x, sheer(x) + 0.1],
        [x, rail(x) - 0.25],
      ],
      0.08,
      0.6,
    );
  I.cut(
    sample(() => 0.15, geo.heelX + 0.5, half * 0.98, 50),
    0.12,
    0.7,
    0.2,
    15,
  );
  I.outline(resample(closed(hull), 260), 0.26, 0.95, 16);

  drawRudder(I, fill, geo, palette);
  drawStern(I, fill, profile, geo, palette);
  drawPorts(I, ink.c, fill, profile, geo, palette);
  if (rig.bowsprit) drawBowsprit(I, fill, rig.bowsprit);
  drawBow(I, fill, geo, palette);

  // Channels and deadeyes, then rigging behind the sails.
  for (const [index, mast] of rig.masts.entries()) {
    const { z, feet } = mast.channel;
    I.cut(
      [
        [feet.at(-1) - 0.5, z],
        [mast.x + 0.4, z],
      ],
      0.38,
      0.95,
      0.1,
      90 + index,
    );
    for (const fx of feet) {
      I.line(
        [
          [fx, z],
          [fx - 0.2, sheer(fx) - 1.6],
        ],
        0.08,
        0.85,
      );
      I.dot(fx, z + 0.45, 0.26, 0.3, INK, 0.9);
      I.dot(fx, z + 0.45, 0.12, 0.15, [200, 170, 120], 0.9);
    }
  }
  for (const { from, to, width, alpha } of rig.lines)
    I.line([from, to], width, alpha);

  const cover = (points) => {
    // Clear what is behind the cloth on both layers, so the sail hides it.
    for (const c of [ink.c, w]) {
      c.save();
      c.globalCompositeOperation = "destination-out";
      pathOf(c, points);
      c.fillStyle = "#000";
      c.fill();
      c.restore();
    }
  };
  for (const [index, sail] of rig.sails.entries()) {
    if (sail.kind === "square")
      drawSquareSail(I, fill, cover, sail, index, palette);
    else drawForeAndAftSail(I, ink.c, fill, cover, sail, index, palette);
  }
  for (const spar of rig.spars)
    I.cut(resample(spar.points, 24), spar.width, 0.97, 0.4, spar.points[0][0]);
  for (const [index, mast] of rig.masts.entries())
    drawMast(I, fill, mast, index);

  drawFlags(I, fill, rig, geo, palette, honors);
  compose(g, wash.cv, ink.cv, W, H, k, seed);
}

function drawSea(I, L) {
  for (let i = 0; i < 26; i++) {
    const z = 0.4 - i * 0.42;
    const spread = 0.62 + 0.03 * i;
    const pts = sample(
      (x) =>
        z + Math.sin(x * 0.55 + i * 1.7) * 0.18 + Math.sin(x * 0.17 + i) * 0.12,
      -L * spread - hash(i, 3) * 4,
      L * spread + hash(i, 4) * 4,
      90,
    );
    // Broken into strokes that fade at the ends of the band.
    let s = 0;
    while (s < pts.length - 1) {
      const len = 6 + Math.floor(hash(i, s) * 18);
      const seg = pts.slice(s, s + len);
      const mid = seg[Math.floor(seg.length / 2)][0];
      const fade = 1 - smooth(L * 0.35, L * spread, Math.abs(mid));
      const depth = 1 - i / 30;
      if (hash(s, i + 9) > 0.18 && fade > 0.05)
        I.cut(seg, 0.11 + 0.05 * depth, 0.55 * fade * depth, 0.7, i * 31 + s);
      s += len + 1 + Math.floor(hash(s, i) * 3);
    }
  }
  // Little wave crests either side.
  for (let j = 0; j < 14; j++) {
    const side = j % 2 ? 1 : -1;
    const x = side * (L * 0.55 + hash(j, 7) * L * 0.3);
    const z = 0.2 - hash(j, 8) * 4;
    const r = 0.7 + hash(j, 9) * 0.8;
    I.cut(
      Array.from({ length: 9 }, (_, i) => {
        const a = Math.PI * (0.1 + i / 10);
        return [x + Math.cos(a) * r * side, z + Math.sin(a) * r * 0.6];
      }),
      0.12,
      0.6,
      0.6,
      j,
    );
  }
}

function drawRudder(I, fill, geo, palette) {
  const { half, heelX, draft } = geo;
  const r = [
    [-half * 0.865, 0.6],
    [-half * 0.865 - 1.3, 0.3],
    [heelX - 1.9, -draft + 0.1],
    [heelX + 0.1, -draft + 0.3],
  ];
  fill(r, palette.bottom, 0.5);
  I.outline(resample(closed(r), 60), 0.2, 0.95, 17);
  const along = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
  for (let i = 1; i < 6; i++)
    I.cut(
      [along(r[0], r[3], i / 6), along(r[1], r[2], i / 6)],
      0.14,
      0.85,
      0.2,
      18 + i,
    );
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const a = along(r[0], r[3], t);
    I.line([[a[0] - 0.1, a[1]], along(r[1], r[2], t)], 0.04, 0.4);
  }
}

function drawStern(I, fill, profile, geo, palette) {
  const { half, sheer, rail, sternX } = geo;
  const high = profile.cabin === "high";
  for (let row = 0; row < (high ? 2 : 1); row++) {
    const z = sheer(-half) + 0.4 + row * 1.7 + (high ? 0.4 : -0.6);
    for (let i = 0; i < (high ? 4 : 2); i++) {
      const x = sternX + 1.4 + i * 1.25;
      const win = [
        [x, z],
        [x + 0.85, z],
        [x + 0.85, z + 1],
        [x, z + 1],
      ];
      fill(win, [60, 70, 80], 0.45);
      I.outline(closed(win), 0.12, 0.9, 30 + i + row * 7);
      I.line(
        [
          [x + 0.42, z],
          [x + 0.42, z + 1],
        ],
        0.05,
        0.7,
      );
      I.line(
        [
          [x, z + 0.5],
          [x + 0.85, z + 0.5],
        ],
        0.05,
        0.7,
      );
    }
  }
  if (high) {
    // Quarter gallery: a carved box hung on the quarter.
    const x0 = sternX + 0.6;
    const x1 = sternX + 6.2;
    const zt = rail(-half) - 0.3;
    const zb = sheer(-half) - 1.4;
    const gallery = [
      [x0, zt],
      [x1, zt - 0.6],
      [x1 - 0.6, zb],
      [x0 + 1.6, zb - 1.4],
    ];
    fill(gallery, palette.cap, 0.35);
    I.outline(closed(gallery), 0.18, 0.95, 40);
    for (let i = 1; i < 5; i++)
      I.line(
        [
          [lerp(x0, x1, i / 5), zt - 0.2],
          [lerp(x0 + 1.4, x1 - 0.6, i / 5), zb],
        ],
        0.05,
        0.6,
      );
  }
  // Taffrail lantern.
  const lx = sternX + 0.6;
  const lz = rail(-half);
  I.line(
    [
      [lx, lz],
      [lx, lz + 1.4],
    ],
    0.12,
    0.9,
  );
  const lantern = [
    [lx - 0.45, lz + 1.4],
    [lx + 0.45, lz + 1.4],
    [lx + 0.3, lz + 2.6],
    [lx - 0.3, lz + 2.6],
  ];
  fill(lantern, [214, 170, 80], 0.6);
  I.outline(closed(lantern), 0.1, 0.9, 41);
  I.cut(
    [
      [lx - 0.35, lz + 2.6],
      [lx, lz + 3.2],
      [lx + 0.35, lz + 2.6],
    ],
    0.1,
    0.9,
    0.3,
    42,
  );
}

function drawPorts(I, c, fill, profile, geo, palette) {
  const ports = plateGunPorts(profile, geo);
  if (!ports.length) {
    for (let x = -geo.half * 0.6; x < geo.half * 0.6; x += 3.2)
      I.cut(
        [
          [x, geo.sheer(x) + 0.05],
          [x + 0.6, geo.sheer(x) + 0.05],
        ],
        0.14,
        0.8,
        0.5,
        x,
      );
    return;
  }
  for (const [i, { x, z, open }] of ports.entries()) {
    c.fillStyle = rgba(INK, 0.92);
    pathOf(c, [
      [x - 0.6, z - 0.5],
      [x + 0.6, z - 0.5],
      [x + 0.6, z + 0.55],
      [x - 0.6, z + 0.55],
    ]);
    c.fill();
    if (!open) continue;
    // Open lid hinged above, and the gun's muzzle.
    const lid = [
      [x - 0.65, z + 0.6],
      [x + 0.65, z + 0.6],
      [x + 0.75, z + 1.55],
      [x - 0.55, z + 1.55],
    ];
    fill(lid, palette.rail, 0.6);
    I.outline(closed(lid), 0.1, 0.9, 50 + i);
    I.line(
      [
        [x - 0.4, z + 0.9],
        [x + 0.45, z + 1.3],
      ],
      0.05,
      0.6,
    );
    I.dot(x + 0.05, z, 0.32, 0.3, [150, 130, 100], 0.9);
    I.dot(x + 0.05, z, 0.15, 0.14, INK, 1);
  }
}

function drawBowsprit(I, fill, { from, end, tip, jibBoom }) {
  I.cut([from, end], 0.75, 0.95, 0.35, 60);
  if (jibBoom) I.cut([[end[0] - 2, end[1] - 0.4], tip], 0.42, 0.95, 0.4, 61);
  fill(
    [
      [from[0], from[1] - 0.38],
      [end[0], end[1] - 0.25],
      [end[0], end[1] + 0.25],
      [from[0], from[1] + 0.38],
    ],
    [160, 120, 70],
    0.4,
  );
}

function drawBow(I, fill, geo, palette) {
  const { half, sheer, rail } = geo;
  const sx = geo.bowX;
  const sz = rail(half);
  // Head rails and the figurehead scroll.
  I.cut(
    bezier(
      [sx, sz - 0.4],
      [sx + 1.5, sz - 1.5],
      [sx + 1.2, sz - 3.2],
      [sx - 0.2, sz - 3.8],
      12,
    ),
    0.22,
    0.95,
    0.3,
    70,
  );
  I.cut(
    bezier(
      [half * 0.78, sheer(half * 0.78) + 0.2],
      [half * 0.9, sz - 0.4],
      [sx, sz - 1.2],
      [sx + 1.1, sz - 2],
      12,
    ),
    0.13,
    0.85,
    0.3,
    71,
  );
  const scroll = Array.from({ length: 18 }, (_, i) => {
    const a = i * 0.45;
    const r = 0.9 * (1 - i / 22);
    return [sx + 0.7 + Math.cos(a) * r, sz - 0.9 + Math.sin(a) * r];
  });
  I.cut(scroll, 0.14, 0.95, 0.3, 72);
  fill(scroll, palette.cap, 0.6);
  // Cathead and anchor.
  const ax = half * 0.74;
  const az = sheer(ax) - 0.4;
  I.cut(
    [
      [ax - 0.4, rail(ax) - 0.2],
      [ax + 0.8, rail(ax) + 0.4],
    ],
    0.4,
    0.95,
    0.2,
    73,
  );
  I.cut(
    [
      [ax + 0.6, az + 0.5],
      [ax + 0.3, az - 3.8],
    ],
    0.28,
    0.95,
    0.2,
    74,
  );
  I.cut(
    [
      [ax - 0.6, az + 0.25],
      [ax + 1.8, az + 0.55],
    ],
    0.22,
    0.95,
    0.2,
    75,
  );
  I.cut(
    bezier(
      [ax - 1, az - 2.8],
      [ax - 0.6, az - 4.2],
      [ax + 1, az - 4.3],
      [ax + 1.5, az - 2.8],
      12,
    ),
    0.26,
    0.95,
    0.2,
    76,
  );
  for (const fx of [-1, 1.5])
    I.cut(
      [
        [ax + fx, az - 2.8],
        [ax + fx * 0.8 + (fx > 0 ? 0.4 : -0.4), az - 2.4],
      ],
      0.3,
      0.95,
      0.3,
      77 + fx,
    );
  I.line(
    [
      [ax + 0.65, az + 0.6],
      [ax + 0.7, rail(ax) + 0.3],
    ],
    0.06,
    0.8,
  );
}

function drawMast(I, fill, mast, index) {
  const { x, base, height: Hm, lowTop, top, width: wid, topWidth: tw } = mast;
  for (const [z0, z1, ww] of mast.sections) {
    fill(
      [
        [x - ww, z0],
        [x - ww * 0.85, z1],
        [x + ww * 0.85, z1],
        [x + ww, z0],
      ],
      [176, 132, 80],
      0.55,
    );
    I.cut(
      [
        [x - ww, z0],
        [x - ww * 0.85, z1],
      ],
      0.12,
      0.95,
      0.1,
      index * 3,
    );
    I.cut(
      [
        [x + ww, z0],
        [x + ww * 0.85, z1],
      ],
      0.16,
      0.95,
      0.1,
      index * 3 + 1,
    );
    // Shading down the lee of the spar, and iron hoops.
    for (let h = z0 + 0.6; h < z1; h += 0.45)
      I.line(
        [
          [x + ww * 0.15, h],
          [x + ww * 0.8, h - 0.1],
        ],
        0.04,
        0.45,
      );
    for (let h = z0 + 2; h < z1 - 1; h += 3.2)
      I.line(
        [
          [x - ww, h],
          [x + ww, h],
        ],
        0.08,
        0.85,
      );
  }
  if (mast.kind === "square") {
    // The top: a platform with its trestle, the caps and the crosstrees.
    const platform = [
      [x - tw, lowTop],
      [x + tw * 0.7, lowTop],
      [x + tw * 0.55, lowTop + 0.6],
      [x - tw * 0.85, lowTop + 0.6],
    ];
    fill(platform, [150, 110, 64], 0.55);
    I.outline(closed(platform), 0.14, 0.95, 80 + index);
    I.line(
      [
        [x - tw, lowTop - 0.5],
        [x + 0.2, lowTop],
      ],
      0.07,
      0.8,
    );
    I.cut(
      [
        [x - wid * 1.5, lowTop + 1.2],
        [x + wid * 1.8, lowTop + 1.2],
      ],
      0.35,
      0.95,
      0.1,
      85 + index,
    );
    const capZ = base + Hm * 0.8 + 0.4;
    I.cut(
      [
        [x - wid, capZ],
        [x + wid * 1.2, capZ],
      ],
      0.22,
      0.95,
      0.1,
      86 + index,
    );
    I.line(
      [
        [x - tw * 0.7, base + Hm * 0.78],
        [x + tw * 0.5, base + Hm * 0.78],
      ],
      0.12,
      0.9,
    );
  }
  I.dot(x, top + 0.15, wid * 0.7, 0.25, INK, 0.95);
  if (mast.kind !== "lateen")
    I.cut(
      [
        [x - wid * 0.8, base],
        [x - wid * 0.8, base + 1.6],
      ],
      0.1,
      0.9,
      0.1,
      99,
    );
}

function drawSquareSail(I, fill, cover, sail, index, palette) {
  const { x, zTop, zFoot, halfWidth: hw, footHalfWidth: fw } = sail;
  // The sail bellies forward a little as it fills.
  const belly = (zTop - zFoot) * 0.2;
  const leech = (side, t) => [
    x +
      lerp(side * hw, side * fw, t) +
      side * Math.sin(Math.PI * t) * belly * 0.3,
    lerp(zTop, zFoot, t),
  ];
  const n = 18;
  const left = Array.from({ length: n + 1 }, (_, i) => leech(-1, i / n));
  const right = Array.from({ length: n + 1 }, (_, i) => leech(1, i / n));
  const roach = (u) => zFoot + (1 - (2 * u - 1) ** 2) * (zTop - zFoot) * 0.15;
  const foot = Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    return [lerp(left[n][0], right[n][0], u), roach(u)];
  });
  const head = Array.from({ length: n + 1 }, (_, i) => [
    lerp(left[0][0], right[0][0], i / n),
    zTop,
  ]);
  const outline = [
    ...head,
    ...right.slice(1),
    ...foot.toReversed().slice(1),
    ...left.toReversed().slice(1, -1),
  ];
  cover(outline);
  fill(outline, palette.sail, 0.5);
  // A point on the cloth, u across from the left leech and v down.
  const at = (u, v) => {
    const l = leech(-1, v);
    const r = leech(1, v);
    const zf = v >= 0.999 ? roach(u) : lerp(zTop, roach(u), v);
    return [
      lerp(l[0], r[0], u),
      zf - Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * (zTop - zFoot) * 0.1,
    ];
  };
  // Shading cut along the cloths: dense in the shadowed weather leech, open
  // in the lit belly, deepening again toward the lee leech.
  const lines = Math.round((hw * 2) / 0.24);
  for (let c = 1; c < lines; c++) {
    const u = c / lines;
    const shade =
      0.95 * (1 - smooth(0, 0.4, u)) ** 1.2 + 0.45 * smooth(0.78, 1, u);
    if (shade < 0.12 && c % 4) continue;
    const reach = clamp(0.35 + shade * 0.9, 0.3, 1);
    I.cut(
      Array.from({ length: 16 }, (_, i) => at(u, (i / 15) * reach)),
      0.035 + 0.08 * shade,
      0.25 + 0.6 * shade,
      0.8,
      index * 100 + c,
    );
  }
  // The foot of the belly, where the cloth turns under.
  for (let r = 0; r < 6; r++) {
    const v = 0.78 + r * 0.035;
    I.cut(
      Array.from({ length: 24 }, (_, i) => at(i / 23, v)),
      0.04 + 0.015 * r,
      0.25 + 0.08 * r,
      0.8,
      index * 60 + r,
    );
  }
  // Reef bands with reef points.
  for (let rf = 0; rf < sail.reefs; rf++) {
    const v = 0.12 + rf * 0.12;
    I.cut(
      Array.from({ length: 24 }, (_, i) => at(i / 23, v)),
      0.07,
      0.8,
      0.3,
      index * 7 + rf,
    );
    for (let i = 1; i < 23; i += 1.5) {
      const [bx, bz] = at(i / 23, v);
      I.line(
        [
          [bx, bz + 0.25],
          [bx + 0.05, bz - 0.35],
        ],
        0.035,
        0.75,
      );
    }
  }
  // Bolt rope, yard and footropes.
  I.outline(resample(closed(outline), 120), 0.14, 0.95, index * 9);
  const ext = hw + 0.8;
  I.cut(
    [
      [x - ext, zTop + 0.1],
      [x + ext, zTop + 0.1],
    ],
    0.42,
    0.97,
    0.5,
    index * 11,
  );
  fill(
    [
      [x - ext, zTop - 0.12],
      [x + ext, zTop - 0.12],
      [x + ext, zTop + 0.3],
      [x - ext, zTop + 0.3],
    ],
    [170, 125, 70],
    0.5,
  );
  I.line(
    sample(
      (xx) => zTop - 0.9 + 0.5 * ((xx - x) / ext) ** 2,
      x - ext + 0.3,
      x + ext - 0.3,
      12,
    ),
    0.04,
    0.6,
  );
}

function foreAndAftOutline(sail) {
  const pts = sail.points;
  if (sail.kind === "lateen") {
    const [tack, peak, clew] = pts;
    // The leech and foot curve as the cloth fills.
    const bag = Math.hypot(peak[0] - clew[0], peak[1] - clew[1]) * 0.12;
    const leech = bezier(
      peak,
      [lerp(peak[0], clew[0], 0.3) - bag, lerp(peak[1], clew[1], 0.3)],
      [lerp(peak[0], clew[0], 0.7) - bag * 1.2, lerp(peak[1], clew[1], 0.7)],
      clew,
      14,
    );
    const foot = bezier(
      clew,
      [lerp(clew[0], tack[0], 0.3), clew[1] - 0.8],
      [lerp(clew[0], tack[0], 0.7), tack[1] - 0.8],
      tack,
      14,
    );
    return [tack, peak, ...leech.slice(1), ...foot.slice(1, -1)];
  }
  // Leech and foot bowed a little; the luff stays straight.
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const nx = -(b[1] - a[1]);
    const ny = b[0] - a[0];
    const len = Math.hypot(nx, ny) || 1;
    const bow = i === 0 ? 0 : 0.045;
    for (let j = 0; j < 10; j++) {
      const t = j / 10;
      const sag = Math.sin(Math.PI * t) * bow * len;
      out.push([
        lerp(a[0], b[0], t) - (nx / len) * sag,
        lerp(a[1], b[1], t) - (ny / len) * sag,
      ]);
    }
  }
  return out;
}

function drawForeAndAftSail(I, c, fill, cover, sail, index, palette) {
  const pts = foreAndAftOutline(sail);
  cover(pts);
  fill(pts, palette.sail, 0.5);
  c.save();
  pathOf(c, pts);
  c.clip();
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  const [bx0, bx1, by0, by1] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...zs),
    Math.max(...zs),
  ];
  // Seams across the cloth.
  const ang =
    sail.kind === "lateen" ? -0.95 : sail.kind === "gaff" ? 1.35 : 0.55;
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const span = Math.hypot(bx1 - bx0, by1 - by0);
  const cx = (bx0 + bx1) / 2;
  const cy = (by0 + by1) / 2;
  for (let o = -span; o < span; o += 1.6)
    I.line(
      [
        [cx + dy * o - dx * span, cy - dx * o - dy * span],
        [cx + dy * o + dx * span, cy - dx * o + dy * span],
      ],
      0.03,
      0.28,
    );
  // Belly shading parallel to the luff, densest near it.
  const [luffA, luffB] = sail.points;
  const nx0 = -(luffB[1] - luffA[1]);
  const ny0 = luffB[0] - luffA[0];
  const len = Math.hypot(nx0, ny0) || 1;
  const mx = xs.reduce((a, v) => a + v, 0) / xs.length;
  const mz = zs.reduce((a, v) => a + v, 0) / zs.length;
  const side = Math.sign(nx0 * (mx - luffA[0]) + ny0 * (mz - luffA[1])) || 1;
  const nx = (nx0 / len) * side;
  const ny = (ny0 / len) * side;
  const ux = (luffB[0] - luffA[0]) / len;
  const uy = (luffB[1] - luffA[1]) / len;
  const depth = pts.reduce(
    (a, p) => Math.max(a, (p[0] - luffA[0]) * nx + (p[1] - luffA[1]) * ny),
    0.1,
  );
  for (let o = 0.15; o < depth; o += 0.26) {
    const t = o / depth;
    const shade =
      0.95 * (1 - smooth(0, 0.32, t)) ** 1.4 + 0.4 * smooth(0.8, 1, t);
    if (shade < 0.12) continue;
    I.cut(
      resample(
        [
          [luffA[0] + nx * o - ux * span, luffA[1] + ny * o - uy * span],
          [luffB[0] + nx * o + ux * span, luffB[1] + ny * o + uy * span],
        ],
        24,
      ),
      0.035 + 0.08 * shade,
      0.2 + 0.6 * shade,
      0.2,
      index * 40 + o * 3,
    );
  }
  c.restore();
  I.outline(resample(closed(pts), 100), 0.14, 0.95, index * 9 + 3);
}

function drawFlags(I, fill, rig, geo, palette, honors) {
  const flag = (top, length, width, phase, rgb, swallow = false) => {
    const upper = [];
    const lower = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = top[0] - t * length;
      const wave = Math.sin(t * 5 + phase) * 0.35 * t * width;
      const hw = (width / 2) * (1 - t * (swallow ? 0.3 : 0.85));
      upper.push([x, top[1] + wave + hw]);
      lower.push([x, top[1] + wave - hw]);
    }
    if (swallow) {
      const tip = upper.at(-1);
      upper.push([tip[0] + length * 0.12, (tip[1] + lower.at(-1)[1]) / 2]);
    }
    const poly = [...upper, ...lower.toReversed()];
    fill(poly, rgb, 0.85);
    I.outline(closed(poly), 0.08, 0.9, phase * 10);
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      I.line(
        [
          [
            lerp(upper[0][0], upper.at(-2)[0], t),
            lerp(upper[0][1], upper.at(-2)[1], t) - 0.05,
          ],
          [
            lerp(lower[0][0], lower.at(-1)[0], t),
            lerp(lower[0][1], lower.at(-1)[1], t) + 0.05,
          ],
        ],
        0.03,
        0.35 * (i % 2 ? 1 : 0.5),
      );
    }
  };
  const masts = rig.masts;
  const main = masts[Math.floor(masts.length / 2)];
  for (const [i, m] of masts.entries())
    flag([m.x, m.top + 0.6], m === main ? 9 : 6, 1.1, i * 1.7, palette.flag);
  // The ensign on its staff astern.
  const sx = geo.sternX - 0.2;
  const sz = geo.rail(-geo.half);
  I.cut(
    [
      [sx + 0.4, sz - 0.6],
      [sx - 0.6, sz + 5.2],
    ],
    0.16,
    0.95,
    0.2,
    120,
  );
  flag([sx - 0.55, sz + 4.4], 4.6, 3, 2.2, palette.flag);
  if (honors?.pennant)
    flag([masts[0].x, masts[0].top - 2], 11, 1.8, 3, [163, 52, 38], true);
  if (honors?.streamer)
    flag([masts.at(-1).x, masts.at(-1).top - 0.5], 16, 0.9, 4, [116, 160, 196]);
}

// Washes mottled with paper noise and offset a hair, then the ink printed
// over them.
function compose(g, washCanvas, inkCanvas, W, H, k, seed) {
  const noise = createCanvas(48, 48);
  const nc = noise.getContext("2d");
  const img = nc.createImageData(48, 48);
  for (let i = 0; i < 48 * 48; i++)
    img.data[i * 4 + 3] = 255 * hash(i, seed) ** 1.8;
  nc.putImageData(img, 0, 0);
  const big = createCanvas(480, 480);
  const bc = big.getContext("2d");
  bc.imageSmoothingEnabled = true;
  bc.drawImage(noise, 0, 0, 480, 480);
  const w = washCanvas.getContext("2d");
  w.save();
  w.setTransform(1, 0, 0, 1, 0, 0);
  w.globalCompositeOperation = "destination-out";
  w.globalAlpha = 0.4;
  w.fillStyle = w.createPattern(big, "repeat");
  w.fillRect(0, 0, W, H);
  w.restore();
  g.save();
  g.clearRect(0, 0, W, H);
  g.filter = `blur(${(0.12 * k).toFixed(2)}px)`;
  g.drawImage(washCanvas, k * 0.12, k * 0.08);
  g.filter = "none";
  g.globalCompositeOperation = "multiply";
  g.drawImage(inkCanvas, 0, 0);
  g.restore();
}

// ---- Cached plates ---------------------------------------------------------

const plateUrls = new Map();

// A data URL of the class's plate, engraved once and kept; null where there
// is no canvas to engrave on (as under Node).
export function shipPlateUrl(vesselClass, options = {}) {
  const key = JSON.stringify([vesselClass, options]);
  if (plateUrls.has(key)) return plateUrls.get(key);
  let url = null;
  try {
    if (typeof document === "undefined") return null;
    const canvas = createCanvas(PLATE_WIDTH, PLATE_HEIGHT);
    drawShipPlate(canvas, getShipModelProfile(vesselClass), options);
    url = canvas.toDataURL("image/webp", 0.9);
    if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/png");
  } catch {
    url = null;
  }
  plateUrls.set(key, url);
  return url;
}
