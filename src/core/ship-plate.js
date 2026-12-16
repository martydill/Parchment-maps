// The large engraved plate of a vessel, for the dock, shipyard and other
// panels: a side elevation with the bow to the right, built from the same
// ship profile the chart draws, but with the detail a full-page print can
// carry. Everything here is plain geometry in model units (x forward, z up,
// the waterline at z = 0); src/ship-plate-rendering.js engraves it.
import { clamp } from "./math.js";
import { printShipPalette } from "./print-ship.js";

export const PLATE_WIDTH = 1536;
export const PLATE_HEIGHT = 1024;

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function bezierPoints(p0, p1, p2, p3, steps) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    return [
      a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
      a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
    ];
  });
}

export function sampleCurve(f, from, to, steps) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const x = lerp(from, to, i / steps);
    return [x, f(x)];
  });
}

// ---- Colour ----------------------------------------------------------------

const PAPER = [240, 228, 200];

export function hexRGB(hex, fallback) {
  const match = /^#([0-9a-f]{6})$/i.exec(typeof hex === "string" ? hex : "");
  if (!match) return fallback;
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const liftToPaper = (rgb, t) =>
  rgb.map((v, i) => Math.round(lerp(v, PAPER[i], t)));

// A plate is large enough to carry the livery's full colour; the chart's
// small sprites lift it toward the paper so that it reads at a glance.
export function plateColours(
  profile,
  { color = "#a83f2f", livery = null, honors = null } = {},
) {
  const small = printShipPalette(profile, { color, livery, honors });
  const base = profile.livery ?? {};
  return {
    ...small,
    hull: liftToPaper(hexRGB(livery?.hull || base.topside, small.hull), 0.12),
    bottom: liftToPaper(hexRGB(base.bottom, small.bottom), 0.1),
    castle: liftToPaper(
      hexRGB(livery?.hull || base.bulwark, small.castle),
      0.15,
    ),
    rail: liftToPaper(hexRGB(color, small.rail), 0.05),
    cap: liftToPaper(
      hexRGB(honors?.gilded ? "#c99a3a" : base.cap, small.cap),
      0.05,
    ),
    sail: liftToPaper(hexRGB(livery?.sails || base.sail, small.sail), 0.05),
    wale: liftToPaper(hexRGB(base.sheer, small.hull), 0.1),
  };
}

// ---- Hull ------------------------------------------------------------------

export function plateGeometry(profile) {
  // Plates draw the hull a little longer than the chart model, as marine
  // engravers did, so that the rig does not crowd it.
  const L = profile.length * 1.22;
  const half = L / 2;
  const D = profile.deckHeight * 0.92;
  const draft = D * 0.55;
  const sheer = (x) => {
    const u = clamp(x / half, -1.06, 1.08);
    return (
      D +
      profile.sternRise * 1.1 * smooth(0.15, 1, -u) ** 1.5 +
      profile.bowRise * 1.1 * smooth(0.3, 1.05, u) ** 1.6 +
      0.55 * u * u
    );
  };
  const castle = profile.forecastle
    ? (x) => 1.5 * smooth(0.5, 0.58, x / half)
    : () => 0;
  const quarter =
    profile.cabin === "high"
      ? (x) => 1.3 * smooth(-0.3, -0.38, x / half)
      : () => 0;
  const bulwark = (profile.bulwark ?? 1) * 1.15;
  const rail = (x) => sheer(x) + bulwark + castle(x) + quarter(x);
  const bowX = half * 1.08;
  const sternX = -half * 1.02;
  const heelX = -half * 0.84;
  const foreX = half * 0.42;
  const stem = bezierPoints(
    [bowX, rail(half)],
    [half * 1.04, draft * -0.1],
    [half * 0.86, -draft],
    [foreX, -draft],
    18,
  );
  // The counter: transom, knuckle, then a curve down to the sternpost.
  const knuckle = [-half * 0.97, sheer(-half) - 1.8];
  const sternpost = [-half * 0.865, 0.2];
  const counter = bezierPoints(
    knuckle,
    [-half * 0.93, sheer(-half) - 3.2],
    [-half * 0.88, 0.8],
    sternpost,
    10,
  );
  const hull = [
    ...sampleCurve(rail, sternX, half, 60),
    ...stem,
    [heelX + 1.4, -draft],
    [heelX, -draft + 0.3],
    ...counter.toReversed(),
    [sternX, rail(-half)],
  ];
  // The lowest point of the hull at x, so planking converges at the ends.
  const keelZ = (x) => {
    if (x > foreX) {
      let best = stem[0];
      for (const point of stem)
        if (Math.abs(point[0] - x) < Math.abs(best[0] - x)) best = point;
      return Math.min(best[1], rail(x) - 0.5);
    }
    if (x < heelX)
      return lerp(-draft + 0.3, sheer(-half) - 1.8, smooth(heelX, sternX, x));
    return -draft;
  };
  const masts = profile.masts
    .map((mast, index) => {
      const x = -mast.y * (L / 40) * 1.55 - L * 0.03;
      return {
        index,
        x,
        base: sheer(x),
        height: mast.height * 0.92,
        yard: mast.yard * 0.86,
        sails: mast.sails,
      };
    })
    .sort((a, b) => b.x - a.x);
  return {
    L,
    half,
    D,
    draft,
    sheer,
    rail,
    hull,
    stem,
    keelZ,
    bowX,
    sternX,
    heelX,
    masts,
    bulwark,
    sternpost,
    knuckle,
  };
}

// ---- Rig -------------------------------------------------------------------

// Masts, yards, sails and rigging lines. Sails come out in drawing order:
// those standing behind first, so nearer cloth hides them.
export function plateRig(profile, geo) {
  const { L, half, sheer, rail, masts } = geo;
  const square = profile.rig === "square" || profile.rig === "barque";
  const lateen = profile.rig === "lateen";
  const lines = [];
  const sails = [];
  const spars = [];
  const line = (a, b, width, alpha = 0.85) =>
    lines.push({ from: a, to: b, width, alpha });

  let bowsprit = null;
  if (!lateen) {
    const from = [half * 0.82, sheer(half * 0.82) + 0.4];
    const angle = 0.26;
    const length = L * (square ? 0.3 : 0.36);
    const end = [
      from[0] + Math.cos(angle) * length,
      from[1] + Math.sin(angle) * length,
    ];
    const boom = square ? L * 0.16 : 0;
    const tip = [
      end[0] + Math.cos(angle - 0.03) * boom,
      end[1] + Math.sin(angle - 0.03) * boom,
    ];
    bowsprit = { from, end, tip, jibBoom: square };
    // Martingale and bobstay.
    line(end, [end[0] - 1.2, end[1] - 3.2], 0.07, 0.8);
    line([end[0] - 1.2, end[1] - 3.2], tip, 0.07, 0.8);
    line(end, [geo.bowX - 0.8, 0.8], 0.07, 0.8);
  }

  const aft = masts.at(-1);
  const mastSpecs = masts.map((mast, order) => {
    const { x, base, height: H } = mast;
    const isAft = mast === aft && masts.length > 1;
    const gaff = profile.rig === "gaff" || (profile.rig === "barque" && isAft);
    const kind = lateen ? "lateen" : gaff ? "gaff" : "square";
    const lowTop = base + H * (lateen ? 0.95 : 0.5);
    const top = base + H;
    const width = 0.32 + L / 120;
    const topWidth = 1.6 + L / 30;
    const sections =
      kind === "square"
        ? [
            [base - 0.5, lowTop + 1.2, width],
            [lowTop - 1.4, base + H * 0.8, width * 0.7],
            [base + H * 0.77, top, width * 0.45],
          ]
        : [
            [base - 0.5, top - H * 0.18, width],
            [top - H * 0.25, top, width * 0.6],
          ];
    // Shrouds from the channel to the top, and their ratlines.
    const channelZ = sheer(x) + 0.2;
    const count = lateen ? 3 : 4 + (L > 38 ? 1 : 0);
    const headZ = lateen ? base + H * 0.7 : lowTop;
    const feet = Array.from(
      { length: count },
      (_, i) => x - 1 - i * (0.9 + L / 70),
    );
    const heads = feet.map((_, i) => [x - width - i * 0.06, headZ - 0.2]);
    feet.forEach((foot, i) => line([foot, channelZ + 0.75], heads[i], 0.09));
    for (let z = channelZ + 1.4; z < headZ - 1; z += 0.62) {
      const t = (z - channelZ - 0.75) / (headZ - 0.2 - channelZ - 0.75);
      line(
        [lerp(feet.at(-1), heads.at(-1)[0], t), z],
        [lerp(feet[0], heads[0][0], t), z],
        0.035,
        0.6,
      );
    }
    if (kind === "square") {
      // Topmast shrouds from the top's rim, and backstays to the channel.
      for (let i = 0; i < 3; i++)
        line(
          [x - topWidth + i * 0.4, lowTop + 0.5],
          [x - 0.2, base + H * 0.78],
          0.06,
        );
      for (let z = lowTop + 1.2; z < base + H * 0.76; z += 0.55) {
        const t = (z - lowTop - 0.5) / (H * 0.28);
        line(
          [lerp(x - topWidth, x - 0.2, t), z],
          [lerp(x - topWidth + 0.8, x - 0.2, t), z],
          0.03,
          0.55,
        );
      }
      line([x - 0.1, top - 0.3], [feet.at(-1) - 0.8, channelZ + 0.4], 0.07);
      line(
        [x - 0.1, base + H * 0.79],
        [feet.at(-1) - 0.3, channelZ + 0.4],
        0.07,
      );
    }
    // Stays forward: to the foot or top of the mast ahead, or the bowsprit.
    const ahead = masts[order - 1];
    if (ahead) {
      line(
        [x + 0.1, lowTop + 0.3],
        [ahead.x - 0.4, sheer(ahead.x) + 1.5],
        0.09,
      );
      line(
        [x + 0.1, base + H * 0.78],
        [ahead.x + 0.1, ahead.base + ahead.height * 0.5 + 0.5],
        0.07,
      );
      if (kind === "square")
        line(
          [x + 0.1, top - 0.5],
          [ahead.x + 0.1, ahead.base + ahead.height * 0.8],
          0.06,
        );
    } else if (bowsprit) {
      line(
        [x + 0.1, lowTop + 0.3],
        [bowsprit.from[0] + 2.5, bowsprit.from[1] + 0.8],
        0.1,
      );
      line(
        [x + 0.1, kind === "square" ? base + H * 0.78 : top - 0.6],
        bowsprit.end,
        0.08,
      );
      if (kind === "square") line([x + 0.1, top - 0.4], bowsprit.tip, 0.07);
    }

    // Sails on this mast.
    if (kind === "lateen") {
      const Y = mast.yard * (L / 40) * 1.7;
      const tack = [x + Y * 0.42, sheer(x + Y * 0.42) + 1.8];
      const peak = [x - Y * 0.62, top + 1.5];
      const clew = [x - Y * 0.5, sheer(x - Y * 0.5) + 2.4];
      sails.push({ kind: "lateen", points: [tack, peak, clew], mast: order });
      spars.push({ points: [tack, peak], width: 0.38 });
    } else if (kind === "gaff") {
      const cutter = profile.rig === "gaff";
      const boomZ = sheer(x) + 2.4;
      const throat = [x - width, base + H * (cutter ? 0.62 : 0.56)];
      const peak = [x - H * 0.48, base + H * (cutter ? 0.78 : 0.68)];
      const boomEnd = [x - H * (cutter ? 0.62 : 0.5), boomZ - 0.4];
      sails.push({
        kind: "gaff",
        points: [[x - width, boomZ], throat, peak, boomEnd],
        mast: order,
      });
      spars.push({
        points: [throat, [peak[0] - 0.8, peak[1] + 0.2]],
        width: 0.3,
      });
      spars.push({
        points: [
          [x - width, boomZ],
          [boomEnd[0] - 0.8, boomEnd[1]],
        ],
        width: 0.36,
      });
      if (cutter)
        sails.push({
          kind: "jib",
          points: [
            [x - width, top - 0.6],
            [peak[0] + 0.4, peak[1] + 0.3],
            [x - width, throat[1] + 0.6],
          ],
          mast: order,
        });
      // Peak halyard and topping lift.
      line(
        [x, top - 1],
        [lerp(throat[0], peak[0], 0.6), lerp(throat[1], peak[1], 0.6)],
        0.06,
      );
      line(
        [x, top - 2],
        [lerp(throat[0], peak[0], 0.95), lerp(throat[1], peak[1], 0.95)],
        0.06,
      );
      line([x, lowTop], boomEnd, 0.05);
    } else {
      const Y = mast.yard * (L / 40) * 0.6;
      const yardZ = [base + H * 0.47, base + H * 0.74, base + H * 0.94];
      const widths = [Y, Y * 0.8, Y * 0.62];
      const courseFoot = Math.max(sheer(x) + 2.6, rail(x) + 1.4);
      for (let tier = 0; tier < Math.min(3, mast.sails); tier++) {
        const zTop = yardZ[tier];
        const zFoot = tier === 0 ? courseFoot : yardZ[tier - 1] + 0.5;
        const halfWidth = widths[tier];
        sails.push({
          kind: "square",
          tier,
          x,
          zTop,
          zFoot,
          halfWidth,
          footHalfWidth:
            tier === 0 ? halfWidth * 1.05 : widths[tier - 1] * 0.98,
          reefs: [1, 2, 0][tier],
          mast: order,
        });
        // Lifts from the yardarms, and braces leading aft.
        line([x - halfWidth, zTop + 0.1], [x + 0.1, zTop + 2.2], 0.05);
        line([x + halfWidth, zTop + 0.1], [x + 0.1, zTop + 2.2], 0.05);
        line(
          [x - halfWidth, zTop],
          [x - halfWidth - 3 - tier, zTop - 4 - tier * 2],
          0.04,
          0.6,
        );
      }
      if (isAft && profile.rig === "square") {
        // A small spanker abaft the aftermost mast.
        const boomZ = sheer(x) + 2.6;
        const throat = [x - width, base + H * 0.42];
        const peak = [x - H * 0.32, base + H * 0.58];
        const boomEnd = [x - H * 0.36, boomZ - 0.4];
        sails.push({
          kind: "gaff",
          points: [[x - width, boomZ], throat, peak, boomEnd],
          behind: true,
          mast: order,
        });
        spars.push({ points: [throat, peak], width: 0.3 });
        spars.push({
          points: [
            [x - width, boomZ],
            [Math.max(boomEnd[0] - 0.5, geo.sternX - 3), boomEnd[1]],
          ],
          width: 0.36,
        });
      }
    }
    return {
      x,
      base,
      height: H,
      kind,
      lowTop,
      top,
      width,
      topWidth,
      sections,
      channel: { z: channelZ, feet },
    };
  });

  // Staysails between the masts, and jibs to the bowsprit.
  if (!lateen)
    for (let i = 1; i < mastSpecs.length; i++) {
      const mast = mastSpecs[i];
      const ahead = mastSpecs[i - 1];
      sails.push({
        kind: "jib",
        points: [
          [mast.x + 0.2, mast.lowTop - 0.6],
          [ahead.x - 0.6, sheer(ahead.x) + 3.6],
          [mast.x + 0.3, sheer(mast.x) + 6],
        ],
        behind: true,
        mast: i,
      });
    }
  if (bowsprit) {
    const fore = mastSpecs[0];
    const head =
      fore.kind === "square" ? fore.base + fore.height * 0.76 : fore.top - 1.5;
    sails.push({
      kind: "jib",
      points: [
        [fore.x + 0.4, head],
        [bowsprit.tip[0] - 0.8, bowsprit.tip[1] + 0.3],
        [lerp(fore.x, bowsprit.from[0], 0.75), sheer(half * 0.6) + 3.2],
      ],
      mast: 0,
    });
    sails.push({
      kind: "jib",
      points: [
        [fore.x + 0.4, fore.lowTop + 0.8],
        [bowsprit.end[0] - 0.4, bowsprit.end[1] + 0.3],
        [lerp(fore.x, bowsprit.from[0], 0.55), rail(half * 0.5) + 1.4],
      ],
      behind: true,
      mast: 0,
    });
  }
  const ordered = [
    ...sails.filter((sail) => sail.behind),
    ...sails.filter((sail) => !sail.behind),
  ];
  return { bowsprit, masts: mastSpecs, sails: ordered, lines, spars };
}

// ---- Framing ---------------------------------------------------------------

// Model-to-plate scale and origin, so the whole vessel, with its bowsprit,
// booms and flags, fills the plate.
export function plateFit(
  profile,
  geo,
  rig,
  width = PLATE_WIDTH,
  height = PLATE_HEIGHT,
) {
  const tallest = Math.max(...rig.masts.map((mast) => mast.top)) + 5;
  const x0 =
    geo.sternX - (profile.rig === "gaff" ? geo.L * 0.16 : geo.L * 0.08);
  const x1 =
    geo.bowX + (profile.rig === "lateen" ? geo.L * 0.12 : geo.L * 0.42);
  const z0 = -geo.draft - 2.5;
  const scale = Math.min(
    (width * 0.9) / (x1 - x0),
    (height * 0.9) / (tallest - z0),
  );
  return {
    scale,
    originX: width / 2 - ((x0 + x1) / 2) * scale,
    originY: height * 0.95 + z0 * scale,
  };
}

export function plateToPixels(fit, [x, z]) {
  return [fit.originX + x * fit.scale, fit.originY - z * fit.scale];
}

// Where the inspection diagram pins each ship system, in plate pixels.
export function platePins(profile, geo = plateGeometry(profile)) {
  const rig = plateRig(profile, geo);
  const fit = plateFit(profile, geo, rig);
  const main = geo.masts[Math.floor(geo.masts.length / 2)];
  const at = (point) => plateToPixels(fit, point).map(Math.round);
  return {
    hull: at([0, -geo.draft * 0.45]),
    rigging: at([main.x, main.base + main.height * 0.62]),
    rudder: at([geo.heelX - 0.6, -geo.draft * 0.3]),
    fittings: at([-geo.L * 0.05, geo.sheer(0) + 1.2]),
    weapons: at([geo.half * 0.32, geo.sheer(geo.half * 0.32) - 1.8]),
  };
}

// Gun ports along the main deck for armed or large vessels; scuppers else.
export function plateGunPorts(profile, geo) {
  if (!(profile.guns || profile.length >= 36)) return [];
  const count = Math.max(4, Math.round(geo.L / 6.5));
  return Array.from({ length: count }, (_, i) => {
    const x = lerp(-geo.half * 0.62, geo.half * 0.6, (i + 0.5) / count);
    return { x, z: geo.sheer(x) - 1.75, open: Boolean(profile.guns) };
  });
}
