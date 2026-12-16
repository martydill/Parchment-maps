import { clamp } from "./math.js";
import { damageNoise } from "./ship-damage.js";
import { isHonorPatchCell } from "./ship-identity.js";
import { PARCHMENT_PAPER, parchmentGrade } from "./ship-materials.js";
import { MAP_TILT_COS, MAP_TILT_SIN, MAP_TILT_TAN } from "./projection.js";

// Vessels are drawn the way 16th- and 17th-century chart ships were printed,
// but seen through the chart's own camera, from high above the sea, so they
// sit on the map like its coasts and towns. They are built in 3D so they
// turn with the course. This module holds the deterministic part: geometry in model
// units around the waterline origin, the hand-colouring palette, and the
// buckets the renderer caches drawings under.

// How much of the ground plane the viewpoint shows, and how far a height
// rises on screen: the chart's tilt, so ships match the land around them.
export const PRINT_VIEW = 1;
export const PRINT_RISE = MAP_TILT_TAN;
// Square sails belly forward, sag at the foot, and are cut generously, as
// engravers drew them; the yards are braced round a little to the wind.
const SAIL_BELLY = 0.55;
const SAIL_SCALE = 1.3;
const SAIL_SAG = 0.3;
const SAIL_BRACE = 0.55;
// The beam is drawn a little wider than true so a stern view keeps its body.
const BEAM_SCALE = 0.62;

export const PRINT_HEADING_STEPS = 120;
const TAU = Math.PI * 2;

const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const CASTLE_HEIGHTS = Object.freeze({
  high: 4.8,
  small: 1.5,
  tiny: 0.9,
  survey: 2.4,
});

// Geometry for a vessel sailing toward screen angle `heading` (0 is screen
// right, PI/2 screen down). Points are screen offsets in model units.
// `boomSide` (+1 starboard, -1 port; zero for none) is the lee side, which
// decides the swing of sails and booms where either side shows the same.
export function printShipShapes(profile, heading, { boomSide = 0 } = {}) {
  const V = PRINT_VIEW;
  const R = PRINT_RISE;
  const L = profile.length;
  const D = profile.deckHeight;
  const B = profile.beam * BEAM_SCALE;
  const angle = Number.isFinite(heading) ? heading : 0;
  const ch = Math.cos(angle);
  const sh = Math.sin(angle);
  // The side turned toward the viewer, who looks from the bottom of the screen.
  const near = ch >= 0 ? 1 : -1;
  const draft = D * 0.42;
  const half = (x) => {
    const u = x / (0.5 * L);
    return B * (u >= 0 ? Math.max(0, 1 - u * u) ** 0.7 : 1 - 0.42 * u * u);
  };
  const taper = (z) => (z >= 0 ? 1 : 1 - 0.55 * (z / -draft) ** 2);
  const ground = (x, y) => [x * ch - y * sh, x * sh + y * ch];
  // [x forward along the keel, z up, y athwartships]; a missing y means the
  // point lies on the hull side facing the viewer.
  const T = ([x, z, y]) => {
    const yy = y ?? near * half(x) * taper(z);
    const [gx, gy] = ground(x, yy);
    return [gx, gy * V - z * R];
  };
  const TT = (points) => points.map(T);
  const centre = (points) => points.map(([x, z]) => T([x, z, 0]));
  const depth = (x) => ground(x, 0)[1];
  const keelAxis = [ch, sh * V];
  const facing = Math.abs(ch) < 0.2 ? near : Math.sign(ch);
  // How near a point is to the viewer above the chart, for drawing order.
  const nearness = (x, z, y = 0) =>
    ground(x, y)[1] * MAP_TILT_SIN + z * MAP_TILT_COS;
  // Yards are braced and booms swung to leeward (with no wind, away from
  // the viewer). On a slant across the chart, where the lee side could hide
  // the cloth edge-on, they ease round to the side that shows the camera
  // the most, as engravers always drew them. The ease is gradual, so a ship
  // turning through any heading never flips her sails.
  const lee = boomSide ? Math.sign(boomSide) : -near;
  const slant =
    smoothstep(0.25, 0.7, Math.abs(ch)) * smoothstep(0.15, 0.45, Math.abs(sh));
  const brace = lerp(lee, Math.sign(sh * ch), slant);
  const braceAngle = brace * SAIL_BRACE;
  const yardAxis = [-Math.sin(braceAngle), Math.cos(braceAngle)];
  const bellyAxis = [Math.cos(braceAngle), Math.sin(braceAngle)];
  // A point on a square sail: `along` the yard from the mast, `forward` of
  // it, at height z.
  const S = (mastX, along, z, forward = 0) =>
    T([
      mastX + along * yardAxis[0] + forward * bellyAxis[0],
      z,
      along * yardAxis[1] + forward * bellyAxis[1],
    ]);
  // Running up or down the chart, booms swing wider so the cloth still shows.
  const boomY = lerp(
    lee * (0.5 + 0.4 * Math.abs(sh)),
    Math.sign(sh * ch) * 0.5,
    slant,
  );
  const swung = ([x, z], mastX) => T([x, z, (mastX - x) * boomY]);

  const sheer = (x) => {
    const u = x / (L / 2);
    return D + (u < 0 ? profile.sternRise : profile.bowRise) * u * u;
  };
  const castleH = CASTLE_HEIGHTS[profile.cabin] ?? 1.5;
  const sternTo = profile.cabin === "high" ? -0.25 * L : -0.32 * L;
  const foreFrom = profile.forecastle ? 0.3 * L : Infinity;
  const raise = (x) =>
    x <= sternTo ? castleH : x >= foreFrom ? castleH * 0.62 : 0;
  const bottom = (x) => -draft * (1 - 0.25 * (x / (L / 2)) ** 2);
  const topZ = (x) => sheer(x) + raise(x);

  const xs = Array.from({ length: 29 }, (_, i) => -0.5 * L + (L * i) / 28);
  const top = xs
    .filter(
      (x) =>
        Math.abs(x - sternTo) >= L / 56 && Math.abs(x - foreFrom) >= L / 56,
    )
    .map((x) => [x, topZ(x)]);
  top.push([sternTo - 0.01, sheer(sternTo) + castleH]);
  top.push([sternTo + 0.01, sheer(sternTo)]);
  if (Number.isFinite(foreFrom)) {
    top.push([foreFrom - 0.01, sheer(foreFrom)]);
    top.push([foreFrom + 0.01, sheer(foreFrom) + castleH * 0.62]);
  }
  top.sort((a, b) => a[0] - b[0]);
  const sternTop = top[0][1];
  const sternX = -0.5 * L;
  const profileLine = [
    [sternX, sternTop],
    ...top.filter(([x]) => x > sternX),
    [0.535 * L, top.at(-1)[1] + 0.7],
    [0.55 * L, D * 0.55],
    [0.51 * L, 0],
    [0.44 * L, bottom(0.44 * L)],
    ...xs
      .filter((x) => x < 0.4 * L && x > -0.42 * L)
      .toReversed()
      .map((x) => [x, bottom(x)]),
    [-0.47 * L, -draft * 0.7],
    [sternX, 0.2 * D],
  ];
  const side = (sideSign) =>
    profileLine.map(([x, z]) => T([x, z, sideSign * half(x) * taper(z)]));

  const s = { profile, heading: angle, near, view: V, T };
  s.tilt = clamp(
    Math.atan2(keelAxis[1] * facing, keelAxis[0] * facing),
    -0.9,
    0.9,
  );
  s.facing = facing;
  s.hull = side(near);
  s.farHull = side(-near);
  s.deck = [
    ...top.map(([x, z]) => T([x, z, near * half(x)])),
    ...top.toReversed().map(([x, z]) => T([x, z, -near * half(x)])),
  ];
  const sternHalf = half(sternX);
  const lowStern = [-0.47 * L, -draft * 0.7];
  s.transom = [
    T([sternX, sternTop, sternHalf]),
    T([sternX, sternTop, -sternHalf]),
    T([sternX, 0.2 * D, -sternHalf * taper(0.2 * D)]),
    T([...lowStern, -half(lowStern[0]) * taper(lowStern[1])]),
    T([...lowStern, half(lowStern[0]) * taper(lowStern[1])]),
    T([sternX, 0.2 * D, sternHalf * taper(0.2 * D)]),
  ];
  // The stern faces the viewer when she sails away up the screen.
  s.transomFacing = depth(1) < 0;
  s.sternWindows =
    castleH > 1
      ? [-1, 0, 1].map((i) => {
          const y = i * sternHalf * 0.5;
          const z = sternTop - Math.min(2.2, castleH * 0.55);
          const w = sternHalf * 0.22;
          return [
            T([sternX, z, y - w]),
            T([sternX, z, y + w]),
            T([sternX, z + 1.1, y + w]),
            T([sternX, z + 1.1, y - w]),
          ];
        })
      : [];
  s.windows =
    profile.cabin === "high"
      ? [0, 1, 2].map((i) => {
          const x = -0.46 * L + i * 2.6;
          const z = sheer(x) + castleH * 0.45;
          return TT([
            [x, z],
            [x + 1.4, z],
            [x + 1.4, z + 1.3],
            [x, z + 1.3],
          ]);
        })
      : [];
  // Level water under her whatever the heading, never narrower than half
  // her length so the engraved swell reads at every course.
  const waterHalf = Math.max(Math.abs(ch) * 0.64 * L, 0.5 * L);
  const waterY = 0.6 * B * Math.abs(ch) * V;
  s.waterline = [
    [-waterHalf, waterY],
    [waterHalf, waterY],
  ];
  s.bow = T([0.55 * L, 0, 0]);

  // Engraver's lines: along the planking on each side, across the deck.
  const run = Array.from({ length: 41 }, (_, i) => -0.5 * L + (L * i) / 40);
  s.nearLines = [];
  for (let t = 0.01; t < 1.02; t += 0.055) {
    s.nearLines.push({
      t,
      points: run.map((x) => T([x, lerp(topZ(x) + 0.3, bottom(x) - 0.3, t)])),
    });
  }
  s.farLines = [];
  for (let t = 0.02; t < 1; t += 0.07) {
    s.farLines.push(
      run.map((x) => {
        const z = lerp(topZ(x), bottom(x), t);
        return T([x, z, -near * half(x) * taper(z)]);
      }),
    );
  }
  const deckRun = run.filter((x) => Math.abs(x) < 0.48 * L);
  s.deckLines = [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9].map((f) =>
    deckRun.map((x) => T([x, sheer(x), f * half(x)])),
  );
  // Cargo hatches on the open deck, now that the chart's camera shows it.
  s.hatches = [0.12, -0.14]
    .map((f) => f * L)
    .filter((x) => x > sternTo + 2 && x < Math.min(foreFrom, 0.4 * L) - 2)
    .map((x) => {
      const w = half(x) * 0.42;
      const z = sheer(x) + 0.15;
      return [
        T([x - 1.2, z, -w]),
        T([x + 1.2, z, -w]),
        T([x + 1.2, z, w]),
        T([x - 1.2, z, w]),
      ];
    });
  const bandX = xs.filter((x) => Math.abs(x) < 0.47 * L);
  s.band = TT([
    ...bandX.map((x) => [x, sheer(x) - 0.7]),
    ...bandX.toReversed().map((x) => [x, sheer(x) - 1.9]),
  ]);
  s.capRail = TT(bandX.map((x) => [x, topZ(x)]));
  s.ports = [];
  if (profile.guns || L >= 36)
    for (let x = -0.3 * L; x <= 0.3 * L + 1e-9; x += L / 8)
      s.ports.push(
        TT([
          [x - 0.6, sheer(x) - 1.0],
          [x + 0.6, sheer(x) - 1.0],
          [x + 0.6, sheer(x) - 1.8],
          [x - 0.6, sheer(x) - 1.8],
        ]),
      );
  const castleBox = (from, to, h) =>
    TT([
      [from, sheer(from)],
      [from, sheer(from) + h],
      [to, sheer(to) + h],
      [to, sheer(to)],
    ]);
  s.castles = [castleBox(-0.5 * L, sternTo, castleH)];
  if (Number.isFinite(foreFrom))
    s.castles.push(castleBox(foreFrom, 0.5 * L, castleH * 0.62));

  const items = [];
  const rigging = [];
  const mastheads = [];
  const masts = profile.masts.map((mast, index) => ({
    ...mast,
    x: -mast.y,
    index,
  }));
  const fore = masts.reduce((a, b) => (b.x > a.x ? b : a));
  const main = masts.reduce((a, b) => (b.height > a.height ? b : a));
  const foreAndAft = (index) =>
    profile.rig === "gaff" ||
    profile.rig === "lateen" ||
    (profile.rig === "barque" && index === masts.length - 1);
  const bowTip = [0.76 * L, sheer(0.5 * L) + 4];
  s.bowsprit =
    profile.rig === "lateen"
      ? null
      : centre([[0.46 * L, sheer(0.46 * L)], bowTip]);
  s.masts = [];
  for (const mast of masts) {
    const base = sheer(mast.x);
    const head = mast.height + 1.5;
    s.masts.push({
      line: centre([
        [mast.x, base],
        [mast.x, head],
      ]),
    });
    if (!foreAndAft(mast.index)) {
      const tiers = Math.max(1, mast.sails);
      const zTop = mast.height * 0.95;
      const zBottom = base + 3.2;
      const span = (zTop - zBottom) / tiers;
      for (let tier = 0; tier < tiers; tier++) {
        const top0 = zTop - tier * span - (tier ? 0.3 : 0);
        const bottom0 = zTop - (tier + 1) * span + 0.4;
        const hw =
          SAIL_SCALE * mast.yard * 0.37 * (0.66 + 0.34 * ((tier + 1) / tiers));
        const grid = [];
        for (let v = 0; v <= 4; v++) {
          const row = [];
          for (let u = -3; u <= 3; u++) {
            const uu = u / 3;
            const vv = v / 4;
            // The belly bows the cloth forward, most toward the foot.
            const belly =
              SAIL_BELLY *
              hw *
              (1 - uu * uu * 0.7) *
              Math.sin((Math.PI / 2) * (0.15 + 0.85 * vv)) ** 0.9 *
              (vv > 0 ? 1 : 0.15);
            row.push(
              S(
                mast.x,
                uu * hw * (1 + 0.12 * Math.sin(Math.PI * vv)),
                lerp(top0, bottom0, vv) -
                  SAIL_SAG * (top0 - bottom0) * (1 - uu * uu) * vv * vv,
                belly,
              ),
            );
          }
          grid.push(row);
        }
        items.push({
          kind: "square",
          depth: nearness(mast.x, (top0 + bottom0) / 2),
          mast: mast.index,
          points: [
            ...grid[0],
            ...grid.slice(1).map((r) => r.at(-1)),
            ...grid.at(-1).toReversed().slice(1),
            ...grid
              .slice(1, -1)
              .toReversed()
              .map((r) => r[0]),
          ],
          grid,
          yard: [
            S(mast.x, -hw * 1.12, top0 + 0.25),
            S(mast.x, hw * 1.12, top0 + 0.25),
          ],
        });
      }
      for (const dx of [-2.2, -0.8, 0.8, 2.2])
        rigging.push([S(mast.x, 0, zTop), T([mast.x + dx, base, near * B])]);
      rigging.push([
        S(mast.x, 0, mast.height * 0.62),
        T([mast.x, base, -near * B * 0.9]),
      ]);
    } else {
      const low = base + 1.8;
      const lateen = profile.rig === "lateen";
      const corners = lateen
        ? [
            [mast.x + mast.yard * 0.45, low + 0.6],
            [mast.x - mast.yard * 0.55, mast.height * 1.02],
            [mast.x - mast.yard * 0.36, low],
          ]
        : [
            [mast.x, low],
            [mast.x, mast.height * 0.84],
            [mast.x - mast.yard * 0.9, mast.height * 0.98],
            [mast.x - mast.yard * 0.94, low],
          ];
      const n = corners.length;
      const cx = corners.reduce((a, p) => a + p[0], 0) / n;
      const cz = corners.reduce((a, p) => a + p[1], 0) / n;
      const ring = [];
      for (let i = 0; i < n; i++) {
        const a = corners[i];
        const b = corners[(i + 1) % n];
        const luff = !lateen && i === 0;
        for (let j = 0; j < 8; j++) {
          const t = j / 8;
          const px = lerp(a[0], b[0], t);
          const pz = lerp(a[1], b[1], t);
          const bulge = luff ? 0 : Math.sin(Math.PI * t) * 0.9;
          const r = Math.hypot(px - cx, pz - cz) || 1;
          ring.push([
            px + ((px - cx) / r) * bulge,
            pz + ((pz - cz) / r) * bulge,
          ]);
        }
      }
      const swing = (p) => swung(p, mast.x);
      items.push({
        kind: "fore-and-aft",
        depth: nearness(mast.x, mast.height * 0.6),
        mast: mast.index,
        points: ring.map(swing),
        spars: lateen
          ? [[swing(corners[0]), swing(corners[1])]]
          : [
              [swing(corners[1]), swing(corners[2])],
              [swing(corners[0]), swing(corners[3])],
            ],
      });
    }
    mastheads.push({
      top: T([mast.x, head, 0]),
      main: mast === main,
      depth: nearness(mast.x, head),
    });
    rigging.push([T([mast.x, head - 0.5, 0]), T([sternX, topZ(sternX), 0])]);
  }
  if (profile.rig !== "lateen") {
    items.push({
      kind: "jib",
      depth: nearness(0.6 * L, fore.height * 0.5),
      mast: fore.index,
      points: [
        T([fore.x + 0.4, fore.height * 0.78, 0]),
        T([...bowTip, 0]),
        T([0.43 * L, sheer(0.43 * L) + 1.2, -near * B * 0.5]),
      ],
    });
    rigging.push([T([fore.x, fore.height + 1, 0]), T([...bowTip, 0])]);
  }
  // Far sails are drawn first so the near ones cover them.
  s.items = items.sort((a, b) => a.depth - b.depth);
  s.rigging = rigging;
  s.mastheads = mastheads;
  s.ensign = {
    staff: centre([
      [-0.52 * L, sternTop],
      [-0.56 * L, sternTop + 5.5],
    ]),
    top: T([-0.56 * L, sternTop + 5.5, 0]),
    depth: nearness(-0.56 * L, sternTop + 5.5),
  };
  // A flag whose hoist is behind a nearer sail is hidden by it; flags are
  // drawn live over the cached print, so they must be left out instead.
  for (const flag of [...mastheads, s.ensign])
    flag.hidden = s.items.some(
      (item) =>
        item.depth > flag.depth + 0.5 && insidePolygon(flag.top, item.points),
    );
  s.bounds = boundsOf([
    ...s.hull,
    ...s.farHull,
    ...s.deck,
    ...s.items.flatMap((item) => item.points),
    ...s.items.flatMap((item) => item.yard ?? []),
    ...s.masts.flatMap((mast) => mast.line),
    ...s.rigging.flat(),
    ...s.nearLines.flatMap((line) => line.points),
    ...s.farLines.flat(),
    ...s.deckLines.flat(),
    ...s.hatches.flat(),
    ...(s.bowsprit ?? []),
    ...s.ensign.staff,
    ...s.waterline,
  ]);
  return s;
}

export function insidePolygon([x, y], points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

export function boundsOf(points) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : [0, 0, 0, 0];
}

// ---- Hand colouring --------------------------------------------------------

const PAPER_RGB = PARCHMENT_PAPER;
const DEFAULT_LIVERY = Object.freeze({
  bottom: "#3a2c20",
  topside: "#7a5a3a",
  cap: "#c9a46a",
  sail: "#ece0c2",
  cabin: Object.freeze({ side: "#7a5a3a" }),
});

function rgbOf(color) {
  if (typeof color !== "string") return null;
  if (/^#[0-9a-f]{6}$/i.test(color))
    return [1, 3, 5].map((offset) =>
      Number.parseInt(color.slice(offset, offset + 2), 16),
    );
  const match = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color);
  return match ? match.slice(1).map(Number) : null;
}

// A colourist's wash: the pigment toned into the chart's printed grade and
// thinned toward the paper by `paper`.
function washColour(color, fallback, paper) {
  const graded = rgbOf(
    parchmentGrade(rgbOf(color) ? color : fallback, {
      desaturate: 0.1,
      sepia: 0.08,
      paper: 0,
    }),
  );
  return graded.map((value, axis) =>
    Math.round(lerp(value, PAPER_RGB[axis], paper)),
  );
}

// Every class keeps its own timber and canvas, and each merchant house its
// colour on the rails and flags, so a fleet reads as many different ships.
export function printShipPalette(
  profile,
  { color = "#a83f2f", livery = null, honors = null } = {},
) {
  const base = profile.livery ?? DEFAULT_LIVERY;
  const hull = livery?.hull || base.topside;
  return {
    sail: washColour(livery?.sails || base.sail, DEFAULT_LIVERY.sail, 0.12),
    hull: washColour(hull, DEFAULT_LIVERY.topside, 0.3),
    bottom: washColour(base.bottom, DEFAULT_LIVERY.bottom, 0.38),
    castle: washColour(
      livery?.hull || base.cabin?.side || hull,
      DEFAULT_LIVERY.topside,
      0.3,
    ),
    rail: washColour(color, "#a83f2f", 0.08),
    cap: washColour(
      honors?.gilded ? "#c99a3a" : base.cap,
      DEFAULT_LIVERY.cap,
      0.1,
    ),
    flag: washColour(color, "#a83f2f", 0.04),
    bordered: Boolean(livery?.bordered),
  };
}

export function printPaletteKey(palette) {
  return [
    palette.sail,
    palette.hull,
    palette.bottom,
    palette.castle,
    palette.rail,
    palette.cap,
  ]
    .map((rgb) => rgb.join(","))
    .concat(palette.bordered ? "b" : "")
    .join("|");
}

// ---- Cache buckets ---------------------------------------------------------

export function headingBucket(heading, steps = PRINT_HEADING_STEPS) {
  const value = Number.isFinite(heading) ? heading : 0;
  const bucket = Math.round((value / TAU) * steps);
  return ((bucket % steps) + steps) % steps;
}

export function bucketHeading(bucket, steps = PRINT_HEADING_STEPS) {
  return (bucket / steps) * TAU;
}

// Device pixels per model unit, rounded up to a quarter octave so a drawing
// is reused while the camera eases its zoom and never drawn too coarse.
export function printScaleBucket(scale) {
  if (!(scale > 0) || !Number.isFinite(scale)) return 1;
  const octave = Math.ceil(Math.log2(scale) * 4 - 1e-9) / 4;
  return 2 ** clamp(octave, -3, 4);
}

// ---- Wear and honors -------------------------------------------------------

// Holes shot through a sail, in its own (u across, v down) unit square.
export function sailTearHoles(seed, tear, sailIndex) {
  const amount = clamp(Number(tear) || 0, 0, 1);
  const count = Math.round(amount * 4);
  return Array.from({ length: count }, (_, index) => {
    const salt = sailIndex * 31 + index * 7;
    return {
      u: 0.18 + damageNoise(seed, 700 + salt) * 0.64,
      v: 0.22 + damageNoise(seed, 740 + salt) * 0.62,
      r: 0.07 + damageNoise(seed, 780 + salt) * 0.08 * (0.5 + amount),
    };
  });
}

// Storm patches kept as an honor, as cells of a 3 by 3 sail grid.
export function sailPatchCells(patches, sailIndex) {
  const cells = [];
  for (let cell = 0; cell < 9; cell++) {
    if (isHonorPatchCell(patches, sailIndex, 0, cell))
      cells.push({
        u: (cell % 3) / 3,
        v: Math.floor(cell / 3) / 3,
        size: 1 / 3,
      });
  }
  return cells;
}

// Fresh repair patches on the hull side, in model units.
export function hullPatchSpots(profile, seed) {
  return [0, 1, 2].map((index) => {
    const along = clamp(
      -0.26 + index * 0.27 + (damageNoise(seed, 300 + index) - 0.5) * 0.12,
      -0.34,
      0.4,
    );
    return {
      x: -along * profile.length,
      z: profile.deckHeight * (0.3 + damageNoise(seed, 320 + index) * 0.35),
      halfLength: profile.beam * (0.3 + damageNoise(seed, 340 + index) * 0.14),
      halfHeight: 0.7 + damageNoise(seed, 360 + index) * 0.5,
    };
  });
}

// Gilt victory stars spaced along the quarter.
export function hullStarSpots(profile, count) {
  const total = Math.max(0, Math.floor(Number(count) || 0));
  return Array.from({ length: total }, (_, index) => ({
    x: -(0.12 + (0.32 * (index + 0.5)) / total) * profile.length,
    z: profile.deckHeight * 0.62,
  }));
}

// ---- Flags -----------------------------------------------------------------

// Downwind on screen for a vessel drawn with model heading `drawHeading`
// (its movement angle plus PI/2) and wind (windX, windY) in model axes.
// Flags hang upright, so they always stream a little sideways on screen:
// one streaming straight up or down the chart would show only its edge.
const FLAG_MAX_SLOPE = 1;
export function printFlagDirection(drawHeading, windX, windY) {
  const length = Math.hypot(windX, windY);
  if (!(length > 1e-6)) return [-1, 0];
  const c = Math.cos(drawHeading);
  const s = Math.sin(drawHeading);
  const x = (windX * c - windY * s) / length;
  const y = ((windX * s + windY * c) / length) * PRINT_VIEW;
  const side = x < 0 ? -1 : 1;
  const slope = clamp(
    Math.atan2(y, Math.abs(x)),
    -FLAG_MAX_SLOPE,
    FLAG_MAX_SLOPE,
  );
  return [side * Math.cos(slope), Math.sin(slope)];
}

// A ribbon streaming along `direction` from `top`, waving with `phase`. Its
// width runs along `across` (on screen, per unit of width); by default
// square to the direction. A flag hangs upright, so on the chart its width
// rises at the camera's tilt: pass [0, -PRINT_RISE].
export function flagRibbon(
  top,
  direction,
  {
    length,
    width,
    wave = 0.8,
    phase = 0,
    swallowtail = false,
    steps = 10,
    across = null,
  },
) {
  const [dx, dy] = direction;
  const [nx, ny] = across ?? [-dy, dx];
  const upper = [];
  const lower = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const sway = Math.sin(t * 6 + phase) * wave * t;
    const half = (width / 2) * (1 - t * 0.85);
    const x = top[0] + dx * length * t + nx * sway;
    const y = top[1] + dy * length * t + ny * sway;
    upper.push([x - nx * half, y - ny * half]);
    lower.push([x + nx * half, y + ny * half]);
  }
  if (swallowtail) {
    const notch = 0.82;
    const sway = Math.sin(notch * 6 + phase) * wave * notch;
    upper.push([
      top[0] + dx * length * notch + nx * sway,
      top[1] + dy * length * notch + ny * sway,
    ]);
  }
  return [...upper, ...lower.reverse()];
}
