import {
  sampleDeckCrew,
  sampleShipMotion,
  sampleWaterReflection,
} from "./core/seascape.js";
import { getShipModelProfile, timberShades } from "./core/ship-models.js";
import { parchmentGrade } from "./core/ship-materials.js";
import {
  convexHull,
  deepenPigment,
  pigmentChannels,
  pigmentHex,
  pigmentStyle,
  shadeDirection,
  shadeGlazeAlpha,
  watercolourPigment,
} from "./core/watercolour.js";
import {
  FORE_AFT_SWING_LIMIT,
  SQUARE_BRACE_LIMIT,
  sailFacingBrace,
  updateSailResponse,
  sampleSailPoint,
} from "./core/sail-cloth.js";
import { shipHalo } from "./core/ship-presence.js";
import { MAP_TILT_COS, MAP_TILT_SIN, MAP_TILT_TAN } from "./core/projection.js";
import { litPigment, sceneLighting } from "./core/lighting.js";
import {
  SAIL_TEAR_GRID,
  damageNoise,
  sailTearLayout,
  sailClothCells,
  smokePuffRender,
  splinterFlecks,
  createSmokeTrail,
  updateSmokeTrail,
} from "./core/ship-damage.js";
import { clamp, wrappedDelta } from "./core/math.js";
import { isHonorPatchCell } from "./core/ship-identity.js";
import {
  BIOLUMINESCENT_RGB,
  bioluminescentTwinkle,
} from "./core/bioluminescence.js";
import { createAlphaPalette } from "./style-palette.js";
import { createRadialStamp } from "./radial-stamp.js";
import { drawBowWater } from "./bow-water-rendering.js";

export { getShipModelProfile as shipDrawProfile } from "./core/ship-models.js";

const sternFoamStyle = createAlphaPalette("255,248,213", 0, 0.4, 128);
const sternCrestStyle = createAlphaPalette("255,249,218", 0, 0.2, 128);
const reflectionInkStyle = createAlphaPalette("45,57,45", 0, 0.34, 128);
const splinterPitchStyle = createAlphaPalette("46,30,17", 0.14, 0.72, 64);
const splinterWoodStyle = createAlphaPalette("171,124,66", 0.14, 0.76, 64);
const eddyGlowStyle = createAlphaPalette(BIOLUMINESCENT_RGB, 0, 0.3, 48);
const eddySpeckStyle = createAlphaPalette(BIOLUMINESCENT_RGB, 0, 0.85, 96);
const CONTACT_SHADOWS = [
  [1.3, "rgba(21,47,43,0.045)"],
  [1.12, "rgba(21,47,43,0.09)"],
  [1, "rgba(14,32,29,0.3)"],
];

// Presentation-only per-vessel state: smoke trails and the one-shot patch
// spawn animation. Keys are the persistent vessel objects the callers pass.
const smokeTrails = new WeakMap();
const sailResponses = new WeakMap();
const clothCells = new Map(
  [2, 3, 4].map((grid) => [grid, sailClothCells(grid)]),
);

function vesselSailResponse(key, options) {
  const response = updateSailResponse(sailResponses.get(key), options);
  sailResponses.set(key, response);
  return response;
}
const patchSpawns = new WeakMap();
const hullFaceCache = new WeakMap();
let smokeStamp = null;
function getSmokeStamp() {
  if (!smokeStamp) {
    smokeStamp = createRadialStamp({
      stops: [
        [0, "rgba(209,204,194,0.9)"],
        [0.5, "rgba(146,142,136,0.42)"],
        [1, "rgba(118,114,108,0)"],
      ],
      size: 64,
    });
  }
  return smokeStamp;
}

const haloStamps = new Map();
function getHaloStamp([r, g, b]) {
  const key = `${r},${g},${b}`;
  if (!haloStamps.has(key))
    haloStamps.set(
      key,
      createRadialStamp({
        stops: [
          [0, `rgba(${key},1)`],
          [0.35, `rgba(${key},0.55)`],
          [0.7, `rgba(${key},0.16)`],
          [1, `rgba(${key},0)`],
        ],
        size: 128,
      }),
    );
  return haloStamps.get(key);
}

// A faint warm glow on the chart around the player's ship, as if a candle
// were held over it. Screen keeps the glow from darkening the ink beneath.
export function drawShipHalo(c, x, y, lighting = sceneLighting()) {
  const halo = shipHalo(lighting);
  if (!(halo.alpha > 0.004)) return;
  const radius = halo.radius;
  c.save();
  c.globalCompositeOperation = "screen";
  c.globalAlpha = halo.alpha;
  c.drawImage(
    getHaloStamp(halo.color),
    x - radius,
    y - radius,
    radius * 2,
    radius * 2,
  );
  c.restore();
}

// A fine entry at the bow, the widest frame just forward of midships, and a
// flat transom astern give every hull a readable direction of travel.
const HULL_STATIONS = Object.freeze([
  [-0.5, 0.04],
  [-0.42, 0.4],
  [-0.3, 0.74],
  [-0.13, 0.96],
  [0.12, 0.98],
  [0.29, 0.88],
  [0.43, 0.7],
  [0.5, 0.52],
]);

// Catmull-Rom midpoints between each pair of stations smooth the faceted
// planking without changing the waterline used by shadows and spray.
const SMOOTH_HULL_STATIONS = Object.freeze(
  HULL_STATIONS.flatMap(([along, width], index) => {
    const next = HULL_STATIONS[index + 1];
    if (!next) return [[along, width]];
    const previous = HULL_STATIONS[Math.max(0, index - 1)][1];
    const after =
      HULL_STATIONS[Math.min(HULL_STATIONS.length - 1, index + 2)][1];
    const middle = (-previous + 9 * width + 9 * next[1] - after) / 16;
    return [
      [along, width],
      [(along + next[0]) / 2, Math.max(0.02, middle)],
    ];
  }),
);

// Raised bulwarks frame the deck; the rail is the ink line of the sheer.
// Custom or older profiles without their own height use this one.
const BULWARK_HEIGHT = 0.95;
function bulwarkHeight(profile) {
  return profile.bulwark ?? BULWARK_HEIGHT;
}
// Cross-section from the turn of the bilge to the rail: the side swells out
// to its widest wale, then tumbles home toward the cap rail.
const HULL_SECTION = Object.freeze([
  [0.66, 0],
  [0.93, 0.42],
  [1, 0.86],
  [0.95, 1],
]);
// Fallback timber for profiles built outside the model catalogue.
const DEFAULT_LIVERY = Object.freeze({
  bottom: "#3d2b21",
  topside: "#7a4c2b",
  sheer: "#5a3820",
  deck: "#9c7b52",
  bulwark: "#5c3a22",
  cap: "#d4b074",
  sail: "#eadbb8",
  cabin: Object.freeze({ top: "#a27a4b", side: "#6a4429" }),
});
function liveryOf(profile) {
  return profile.livery ?? DEFAULT_LIVERY;
}

// The player's hull paint covers the topsides and bulwarks; the bottom keeps
// more tar so the class's timber still reads through the chosen color.
function paintedLivery(livery, paint) {
  return {
    ...livery,
    bottom: mixHex(livery.bottom, paint, 0.45),
    topside: mixHex(livery.topside, paint, 0.78),
    sheer: mixHex(livery.sheer, paint, 0.72),
    bulwark: mixHex(livery.bulwark, paint, 0.7),
  };
}

function shipTransform(heading, motion) {
  // Hull, rigging, cloth, and reflections share one rotation per vessel draw.
  return {
    ...motion,
    cosRoll: Math.cos(motion.roll),
    sinRoll: Math.sin(motion.roll),
    cosPitch: Math.cos(motion.pitch),
    sinPitch: Math.sin(motion.pitch),
    cosHeading: Math.cos(heading),
    sinHeading: Math.sin(heading),
  };
}

function rotatePoint([x, y, z], motion) {
  // Roll around the keel, then pitch around the beam, before heading and
  // orthographic projection. Rigging and cloth use this same transform.
  const rolledX = x * motion.cosRoll + z * motion.sinRoll;
  const rolledZ = z * motion.cosRoll - x * motion.sinRoll;
  const pitchedY = y * motion.cosPitch - rolledZ * motion.sinPitch;
  z = y * motion.sinPitch + rolledZ * motion.cosPitch + motion.heave;
  x = rolledX;
  y = pitchedY;
  const cosine = motion.cosHeading;
  const sine = motion.sinHeading;
  return {
    x: x * cosine - y * sine,
    y: x * sine + y * cosine,
    z,
  };
}

function projectedPoint(point, heading, motion) {
  const world = rotatePoint(point, motion);
  return [world.x, world.y - world.z * MAP_TILT_TAN];
}

function deckHeight(profile, along) {
  const end = Math.max(0, (Math.abs(along) - 0.28) / 0.22);
  return (
    profile.deckHeight +
    (along < 0 ? profile.bowRise : profile.sternRise) * Math.min(1, end)
  );
}

function hullWidth(profile, along) {
  const position = Math.max(-0.5, Math.min(0.5, along));
  const stationIndex = HULL_STATIONS.findIndex(
    ([station]) => station >= position,
  );
  if (stationIndex <= 0) return profile.beam * HULL_STATIONS[0][1];
  const [start, startWidth] = HULL_STATIONS[stationIndex - 1];
  const [end, endWidth] = HULL_STATIONS[stationIndex];
  const ratio = (position - start) / (end - start);
  return profile.beam * (startWidth + (endWidth - startWidth) * ratio);
}

// Blend two #rrggbb pigments; the result stays hex so scene light applies.
function mixHex(from, to, amount) {
  const channel = (hex, offset) => parseInt(hex.slice(offset, offset + 2), 16);
  return (
    "#" +
    [1, 3, 5]
      .map((offset) =>
        Math.round(
          channel(from, offset) +
            (channel(to, offset) - channel(from, offset)) * amount,
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function smoothHullWidth(profile, index) {
  return profile.beam * SMOOTH_HULL_STATIONS[index][1];
}

function buildHullFaces(profile, seed = 0, paint = null) {
  const length = profile.length;
  const livery = paint
    ? paintedLivery(liveryOf(profile), paint)
    : liveryOf(profile);
  const strakeTimber = [livery.bottom, livery.topside, livery.sheer].map(
    timberShades,
  );
  const stations = SMOOTH_HULL_STATIONS.map(([along], index) => {
    const halfBeam = smoothHullWidth(profile, index);
    const y = along * length;
    const top = deckHeight(profile, along);
    const rail = top + bulwarkHeight(profile);
    const section = HULL_SECTION.map(([width, height]) => ({
      starboard: [halfBeam * width, y, 0.7 + (rail - 0.7) * height],
      port: [-halfBeam * width, y, 0.7 + (rail - 0.7) * height],
    }));
    return {
      along,
      section,
      deckEdge: [halfBeam * 0.86, y, top],
    };
  });

  const faces = [];
  const mix = (a, b, amount) =>
    a.map((value, axis) => value + (b[axis] - value) * amount);
  // Three strakes per side: tarred bottom, warm oak topsides, and the
  // darker sheer strake that carries the painted band below the rail.
  for (let index = 0; index < stations.length - 1; index++) {
    const current = stations[index].section;
    const next = stations[index + 1].section;
    for (let row = 0; row < 3; row++) {
      const lower = row;
      const upper = row + 1;
      const shades = strakeTimber[row];
      const fill =
        shades[
          Math.floor(
            damageNoise(seed * 19 + index * 7 + row * 31) * shades.length,
          ) % shades.length
        ];
      for (const side of ["starboard", "port"]) {
        const topA = current[upper][side];
        const bottomA = current[lower][side];
        const topB = next[upper][side];
        const bottomB = next[lower][side];
        faces.push({
          vertices:
            side === "starboard"
              ? [topA, bottomA, bottomB, topB]
              : [topA, topB, bottomB, bottomA],
          fill,
          outline: "rgba(48,31,19,.26)",
          grain: [mix(topA, bottomA, 0.5), mix(topB, bottomB, 0.5)],
        });
      }
    }
    // Inner bulwark faces lean toward the deck and sit in their own shade.
    const rail = current.at(-1);
    const railNext = next.at(-1);
    const edge = stations[index].deckEdge;
    const edgeNext = stations[index + 1].deckEdge;
    faces.push({
      vertices: [rail.starboard, railNext.starboard, edgeNext, edge],
      fill: livery.bulwark,
      outline: "rgba(40,26,16,.3)",
    });
    const mirror = ([x, y, z]) => [-x, y, z];
    faces.push({
      vertices: [rail.port, mirror(edge), mirror(edgeNext), railNext.port],
      fill: livery.bulwark,
      outline: "rgba(40,26,16,.3)",
    });
  }

  const bow = stations[0].section;
  const stern = stations.at(-1).section;
  faces.push({
    vertices: [
      bow.at(-1).starboard,
      bow.at(-1).port,
      bow[0].port,
      bow[0].starboard,
    ],
    fill: strakeTimber[1][2],
    outline: "#392419",
  });
  // The flat transom closes the stern from cap rail to waterline.
  faces.push({
    vertices: [
      stern.at(-1).port,
      stern.at(-1).starboard,
      ...stern
        .toReversed()
        .slice(1)
        .map((point) => point.starboard),
      ...stern.slice(0, -1).map((point) => point.port),
    ],
    fill: strakeTimber[2][2],
    outline: "#2e1c11",
  });

  // Holystoned deck planks, pale against the darker bulwarks.
  // Deck boards are scrubbed to a closer tone than the hull planking.
  const deckTones = timberShades(livery.deck, 0.45);
  for (let plank = 0; plank < 5; plank++) {
    const edge = (station, across) => [
      station.deckEdge[0] * across,
      station.deckEdge[1],
      station.deckEdge[2],
    ];
    faces.push({
      deck: true,
      vertices: [
        ...stations.map((station) => edge(station, -1 + (plank + 1) * 0.4)),
        ...stations
          .toReversed()
          .map((station) => edge(station, -1 + plank * 0.4)),
      ],
      fill: deckTones[(plank + Math.abs(Math.trunc(seed))) % deckTones.length],
      outline: "rgba(57,36,25,.28)",
    });
  }

  // Sheer and band polylines are shared by rail caps, paint, and shadows.
  faces.sheer = {
    rail: ["starboard", "port"].map((side) =>
      stations.map((station) => station.section.at(-1)[side]),
    ),
    band: ["starboard", "port"].map((side) =>
      stations.map((station) => {
        const [x, y, z] = mix(
          station.section[2][side],
          station.section[3][side],
          0.35,
        );
        return [x * 1.012, y, z];
      }),
    ),
  };
  return faces;
}

function drawHullContact(c, profile, motion, lighting) {
  const shadow = lighting.shadow;
  // Contact occlusion stays under the keel, including at sunset. Only the
  // soft outer penumbra spreads with heave; it never becomes a detached oval.
  const separation = clamp(motion.heave, 0, 2);
  c.save();
  c.globalAlpha = 0.65 + shadow.strength * 0.35;
  for (const [spread, style] of CONTACT_SHADOWS) {
    const softness = spread + (spread - 1) * separation * 0.15;
    const offset = Math.min(1.8, shadow.length) * (spread - 1);
    c.fillStyle = style;
    c.beginPath();
    for (const side of [-1, 1]) {
      const stations = side < 0 ? HULL_STATIONS : HULL_STATIONS.toReversed();
      for (const [index, [along, width]] of stations.entries()) {
        const x = side * profile.beam * width * softness;
        const y = along * profile.length * softness;
        const px =
          x * motion.cosHeading - y * motion.sinHeading + shadow.x * offset;
        const py =
          x * motion.sinHeading + y * motion.cosHeading + shadow.y * offset;
        if (side < 0 && index === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
    }
    c.closePath();
    c.fill();
  }
  c.restore();
}

function hullFaces(profile, seed = 0, paint = null) {
  // Only model dimensions, the timber seed, and hull paint affect this
  // geometry. Keep transformed faces separate so damage, heading, and light
  // remain live.
  if (!Object.isFrozen(profile)) return buildHullFaces(profile, seed, paint);
  let variants = hullFaceCache.get(profile);
  if (!variants) {
    variants = new Map();
    hullFaceCache.set(profile, variants);
  }
  const key = paint ? `${seed}|${paint}` : seed;
  if (!variants.has(key)) {
    // Bound memory even when a long voyage introduces many merchant seeds.
    if (variants.size >= 32) variants.delete(variants.keys().next().value);
    variants.set(key, buildHullFaces(profile, seed, paint));
  }
  return variants.get(key);
}

// The caller centers/scales this pass and clips it to water. Mirror height
// across z = 0, keeping the keel's map position and the live hull's pose.
export function drawHullReflection(c, profile, heading, environment = {}) {
  let motion = sampleShipMotion(environment);
  // A damaged hull lists and settles; its ink reflection leans with it.
  motion.roll += environment.heel || 0;
  motion.heave -= environment.settle || 0;
  motion = shipTransform(heading, motion);
  const time = environment.reducedMotion ? 0 : (environment.time ?? 0);
  const roughness = environment.roughness ?? 0;
  const daylight = environment.lighting?.daylight ?? 1;
  const polygons = hullFaces(profile).map(({ vertices }) => {
    const points = vertices.map((vertex) => {
      const point = rotatePoint(vertex, motion);
      return [point.x, point.y + Math.max(0, point.z) * MAP_TILT_TAN];
    });
    // Matching winding makes one ink silhouette, without dark seams where
    // adjacent or overlapping hull faces meet in the mirrored projection.
    const area = points.reduce((sum, [x, y], index) => {
      const next = points[(index + 1) % points.length];
      return sum + x * next[1] - next[0] * y;
    }, 0);
    return area < 0 ? points.toReversed() : points;
  });
  const points = polygons.flat();
  const left = Math.min(...points.map(([x]) => x)) - 6;
  const right = Math.max(...points.map(([x]) => x)) + 6;
  const top = Math.min(...points.map(([, y]) => y));
  const bottom = Math.max(...points.map(([, y]) => y));
  const sliceHeight = (bottom - top) / 8;
  const phase = (environment.seed ?? 0) * 2.399963;
  // Every slice fills the same silhouette, so trace it once. A Path2D keeps
  // its coordinates in user space, so each slice's ripple shift still applies.
  const silhouette = new Path2D();
  for (const polygon of polygons) {
    polygon.forEach(([x, y], index) => {
      if (index) silhouette.lineTo(x, y);
      else silhouette.moveTo(x, y);
    });
    silhouette.closePath();
  }

  for (let row = 0; row < 8; row++) {
    const ripple = sampleWaterReflection(time + phase, row, roughness);
    const fade = 1 - (row / 8) * 0.65;
    c.save();
    c.beginPath();
    c.rect(
      left,
      top + row * sliceHeight,
      right - left,
      sliceHeight * (0.78 + ripple.width * 0.17),
    );
    c.clip();
    // Shift the ink itself, rather than moving a wide clipping rectangle.
    c.translate(ripple.offset, 0);
    c.fillStyle = reflectionInkStyle(
      (0.18 + daylight * 0.16) * fade * ripple.alpha,
    );
    c.fill(silhouette);
    c.restore();
  }
}

// Stern and cabin glazing reflects warm daylight and glows from within once
// the lamps are lit, so a ship's stern reads even on a dark sea.
function lanternGlass(fill, lighting) {
  const channels = fill.match(/\d+/g)?.map(Number);
  if (!channels || channels.length < 3) return fill;
  const glow = [255, 205, 120];
  const amount = clamp(0.2 + (lighting.night ?? 0) * 0.75, 0, 1);
  return `rgb(${channels
    .slice(0, 3)
    .map((value, axis) => Math.round(value + (glow[axis] - value) * amount))
    .join(",")})`;
}

function drawLine3d(c, a, b, heading, color, width, z, motion, alpha = 1) {
  const pa = projectedPoint(a, heading, motion);
  const pb = projectedPoint(b, heading, motion);
  c.save();
  c.globalAlpha = alpha;
  c.strokeStyle = parchmentGrade(color);
  c.lineWidth = width / z;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(pa[0], pa[1]);
  c.lineTo(pb[0], pb[1]);
  c.stroke();
  c.restore();
}

function sailFaces(
  mast,
  profile,
  response,
  motion,
  mastIndex,
  tear = 0,
  seed = 0,
  grid = 3,
  cloth = null,
) {
  const faces = [];
  const fringes = [];
  const seams = [];
  const baseY = mast.y;
  const addCloth = (vertices, panel = 0, cellGrid = grid) => {
    const center = vertices.reduce(
      (sum, vertex) =>
        sum.map((value, index) => value + vertex[index] / vertices.length),
      [0, 0, 0],
    );
    const layout =
      tear > 0
        ? sailTearLayout(seed * 7 + mastIndex * 131 + panel * 29, tear)
        : null;
    const size = layout ? SAIL_TEAR_GRID : cellGrid;
    const cells = layout ? layout.cells : clothCells.get(size);
    const top = Math.max(...vertices.map((point) => point[2]));
    for (let index = 0; index < vertices.length; index++) {
      const a = vertices[index];
      const b = vertices[(index + 1) % vertices.length];
      const corner = (u, v) =>
        sampleSailPoint(a, b, center, u, v, {
          ...response,
          x: response.x * (1 + motion.gust * 0.14),
          y: response.y * (1 + motion.gust * 0.14),
          time: motion.time,
          seed,
          panel,
          freeEdge: index > 0 && Math.min(a[2], b[2]) < top - 1,
          reducedMotion: motion.reducedMotion,
        });
      cells.forEach((cell, cellIndex) => {
        if (layout?.torn.has(cellIndex)) return;
        const patched =
          cloth?.patches > 0 &&
          isHonorPatchCell(
            cloth.patches,
            mastIndex,
            panel * 5 + index,
            cellIndex,
          );
        faces.push({
          vertices: cell.points.map(([u, v]) => corner(u / size, v / size)),
          patched,
        });
      });
      // A segmented hem follows the moving foot without exposing mesh edges.
      for (let station = 0; station < size; station++)
        seams.push([
          corner(station / size, 0),
          corner((station + 1) / size, 0),
        ]);
      if (layout) {
        for (const [start, end] of layout.fringes)
          fringes.push([
            corner(start[0] / size, start[1] / size),
            corner(end[0] / size, end[1] / size),
          ]);
      }
    }
  };

  // Fore-and-aft headsail between the foremast and the bowsprit end.
  if (mastIndex === 0 && hasBowsprit(profile)) {
    const [, tip] = bowsprit(profile);
    const tack = tip.map(
      (value, axis) => value + (axis === 1 ? profile.length * 0.03 : 0),
    );
    const head = [0, baseY - 0.6, mast.height * 0.78];
    const clewAlong = (baseY - 4) / profile.length;
    const clew = [0, baseY - 4, deckHeight(profile, clewAlong) + 2.4];
    // A narrow headsail reads well with a coarser cloth lattice.
    addCloth([head, tack, clew], 11, 2);
  }

  const brace = braceAbout(
    mast,
    sailBrace(profile, mastIndex, response, motion),
  );
  for (const { vertices, panel } of sailPlan(mast, profile, mastIndex))
    addCloth(vertices.map(brace), panel);
  return { faces, fringes, seams };
}

function isForeAndAft(profile, index) {
  return (
    profile.rig === "gaff" ||
    profile.rig === "lateen" ||
    (profile.rig === "barque" && index === 2)
  );
}

// Each sail turns about its mast so the miniature shows its face: square
// yards brace round, booms and lateen yards swing out. The response eases
// both; a bare wind response falls back to the steady facing angle.
function sailBrace(profile, index, response, motion) {
  const foreAft = isForeAndAft(profile, index);
  const eased = foreAft ? response?.swing : response?.brace;
  if (Number.isFinite(eased)) return eased;
  const heading = Math.atan2(motion.sinHeading, motion.cosHeading);
  return foreAft
    ? sailFacingBrace(heading, 0, FORE_AFT_SWING_LIMIT)
    : sailFacingBrace(heading, Math.PI / 2, SQUARE_BRACE_LIMIT);
}

function braceAbout(mast, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return ([x, y, z]) => [
    x * cos - (y - mast.y) * sin,
    mast.y + x * sin + (y - mast.y) * cos,
    z,
  ];
}

// The unbraced outline of every sail on one mast, in ship space. Lateen and
// gaff canvas lies along the keel; square sails hang across the beam.
function sailPlan(mast, profile, index) {
  const y = mast.y;
  const low = deckHeight(profile, y / profile.length) + 1;
  if (profile.rig === "lateen")
    return [
      {
        panel: index,
        vertices: [
          [0, y + mast.yard * 0.55, mast.height * 1.02],
          [0, y - mast.yard * 0.45, low + 0.6],
          [0, y + mast.yard * 0.35, low],
        ],
      },
    ];
  if (isForeAndAft(profile, index))
    return [
      {
        panel: index,
        vertices: [
          [0, y + 0.4, mast.height * 0.86],
          [0, y + 0.4 + mast.yard * 0.8, mast.height],
          [0, y + mast.yard * 0.95, low],
          [0, y + 0.4, low],
        ],
      },
    ];
  return Array.from({ length: Math.max(1, mast.sails) }, (_, tier) => {
    const yard = mast.yard * (1 - tier * 0.08);
    const top = mast.height * (0.83 - tier * 0.22);
    const bottom = mast.height * (0.58 - tier * 0.22);
    return {
      panel: tier + index,
      vertices: [
        [-yard * 0.5, y, top],
        [yard * 0.5, y, top],
        [yard * 0.44, y + 1.4, bottom],
        [-yard * 0.44, y + 1.4, bottom],
      ],
    };
  });
}

function hasBowsprit(profile) {
  return profile.rig !== "lateen";
}

// The bowsprit steeves up from the stem, carrying the headsail tack.
function bowsprit(profile) {
  const heel = -0.4;
  return [
    [0, heel * profile.length, deckHeight(profile, heel) + 0.7],
    [
      0,
      -profile.length * 0.5 - profile.length * 0.24,
      deckHeight(profile, -0.5) + bulwarkHeight(profile) + 3.2,
    ],
  ];
}

// Spars follow the same attachments as the cloth, for both the visible timber
// and the shadows it casts. Lateen and gaff rigs have no square cross-yards.
function mastSpars(mast, profile, index, response, motion) {
  const brace = braceAbout(mast, sailBrace(profile, index, response, motion));
  const reach = (a, b, amount) =>
    a.map((value, axis) => value + (b[axis] - value) * amount);
  return sailPlan(mast, profile, index).flatMap(({ vertices }) => {
    if (profile.rig === "lateen") {
      // The long yard runs along the head of the sail, past both ends.
      const [peak, tack] = vertices;
      return [[reach(peak, tack, 1.1), reach(tack, peak, 1.08)].map(brace)];
    }
    if (isForeAndAft(profile, index)) {
      const [throat, peak, clew, tack] = vertices;
      return [
        [throat, peak].map(brace),
        [tack, reach(tack, clew, 1.06)].map(brace),
      ];
    }
    const [a, b] = vertices;
    return [
      [
        [a[0] * 1.1, a[1], a[2]],
        [b[0] * 1.1, b[1], b[2]],
      ].map(brace),
    ];
  });
}

function standingRigging(profile, z) {
  const lines = [];
  const add = (a, b) => lines.push([a, b]);
  for (const [index, mast] of profile.masts.entries()) {
    const head = [0, mast.y, mast.height * 0.94];
    // Shrouds fan from the masthead to the rail. At chart zoom keep just the
    // outer stays so the canvas silhouette remains readable.
    for (const side of [-1, 1])
      for (const along of z < 0.55 ? [0.08] : [-0.06, 0.08]) {
        const y = mast.y + profile.length * along;
        add(head, [
          side * hullWidth(profile, y / profile.length) * 0.98,
          y,
          deckHeight(profile, y / profile.length) + bulwarkHeight(profile),
        ]);
      }
    if (index === 0)
      add(
        head,
        hasBowsprit(profile)
          ? bowsprit(profile)[1]
          : [0, -profile.length * 0.5, deckHeight(profile, -0.5) + 0.3],
      );
    else {
      const previous = profile.masts[index - 1];
      add(head, [0, previous.y, previous.height * 0.94]);
    }
    if (index === profile.masts.length - 1)
      add(head, [0, profile.length * 0.46, deckHeight(profile, 0.46) + 0.3]);
  }
  return lines;
}

// Deck hands scramble as the storm arc builds: tiny ink figures hurry between
// the rail and the mast, appearing one by one, leaning into the work. They are
// drawn large for their scale so the scramble still reads at sailing zoom.
function drawDeckCrew(c, profile, heading, z, motion, intensity) {
  const time = motion.time || 0;
  for (let index = 0; index < 5; index++) {
    const pose = sampleDeckCrew(time, index, intensity);
    if (pose.alpha <= 0.03) continue;
    const along = pose.along;
    const half = hullWidth(profile, along) * 0.5 * pose.side;
    const footY = along * profile.length;
    const footZ = deckHeight(profile, along) + 0.35;
    const bob = Math.abs(pose.step) * 0.5;
    const lean = pose.side * 0.55;
    drawLine3d(
      c,
      [half, footY, footZ],
      [half + lean, footY - 0.8, footZ + 2.6 + bob],
      heading,
      "#2a1a0e",
      1.7,
      z,
      motion,
      pose.alpha * 0.9,
    );
    const head = projectedPoint(
      [half + lean, footY - 0.8, footZ + 3.2 + bob],
      heading,
      motion,
    );
    c.beginPath();
    c.arc(head[0], head[1], 0.66, 0, Math.PI * 2);
    c.fillStyle = `rgba(42,26,14,${pose.alpha * 0.9})`;
    c.fill();
    // The closest hands reach out to the rigging as they work.
    if (index < 2)
      drawLine3d(
        c,
        [half + lean, footY - 0.6, footZ + 2 + bob],
        [half * 1.9, footY + 1.4, footZ + 3.6 + bob],
        heading,
        "#2a1a0e",
        1.1,
        z,
        motion,
        pose.alpha * 0.75,
      );
  }
}

// A framed hatch grating sits amidships: a darker wash with its bars ruled
// faintly across it.
function shipDeckLines(c, profile, heading, motion, palette, ink) {
  const hatchY = profile.length * 0.03;
  const hatchSize = profile.beam * 0.25;
  const top = profile.deckHeight + 0.3;
  const corners = [
    [-hatchSize, hatchY - 1.4, top],
    [hatchSize, hatchY - 1.4, top],
    [hatchSize, hatchY + 1.4, top],
    [-hatchSize, hatchY + 1.4, top],
  ];
  wash(
    c,
    corners.map((point) => projectedPoint(point, heading, motion)),
    deepenPigment(palette.deck, 0.78),
    0.85,
    0.5,
    ink(0.35, 0.4),
    false,
  );
  c.save();
  c.lineCap = "round";
  c.beginPath();
  for (const across of [-0.5, 0, 0.5]) {
    c.moveTo(
      ...projectedPoint(
        [hatchSize * across, hatchY - 1.3, top],
        heading,
        motion,
      ),
    );
    c.lineTo(
      ...projectedPoint(
        [hatchSize * across, hatchY + 1.3, top],
        heading,
        motion,
      ),
    );
  }
  c.strokeStyle = pigmentStyle(palette.ink, 0.3);
  c.lineWidth = ink(0.3, 0.35);
  c.stroke();
  c.restore();
}

function drawHullDetails(c, profile, heading, z, motion, palette, ink) {
  const facingSide = Math.sin(heading) >= 0 ? 1 : -1;
  const strokeLine = (a, b, alpha, width) => {
    c.beginPath();
    c.moveTo(...projectedPoint(a, heading, motion));
    c.lineTo(...projectedPoint(b, heading, motion));
    c.strokeStyle = pigmentStyle(palette.ink, alpha);
    c.lineWidth = width;
    c.stroke();
  };
  c.save();
  c.lineCap = "round";
  if (profile.guns) {
    // Gun ports are dabs of shadow in the side, each with a run-out barrel.
    for (const y of [
      -profile.length * 0.2,
      -profile.length * 0.02,
      profile.length * 0.16,
      profile.length * 0.32,
    ]) {
      const along = y / profile.length;
      const x = facingSide * hullWidth(profile, along) * 1.005;
      const middle = deckHeight(profile, along) - 0.15;
      const port = [
        [x, y - 0.8, middle + 0.6],
        [x, y + 0.8, middle + 0.6],
        [x, y + 0.8, middle - 0.6],
        [x, y - 0.8, middle - 0.6],
      ].map((point) => projectedPoint(point, heading, motion));
      tracePath(c, port);
      c.fillStyle = pigmentStyle(palette.ink, 0.55);
      c.fill();
      strokeLine(
        [x, y, middle - 0.05],
        [x + facingSide * 1.1, y, middle - 0.05],
        0.55,
        ink(0.6, 0.6),
      );
    }
  }
  if (profile.outrigger) {
    for (const side of [-1, 1]) {
      const beam = side * (profile.beam + 5);
      const fore = -profile.length * 0.12;
      const aft = profile.length * 0.22;
      strokeLine(
        [side * profile.beam * 0.75, fore, 2],
        [beam, fore, 1.5],
        0.7,
        ink(0.6, 0.6),
      );
      strokeLine(
        [beam, fore, 1.5],
        [beam, profile.length * 0.3, 1.5],
        0.75,
        ink(0.8, 0.7),
      );
      strokeLine(
        [side * profile.beam * 0.75, aft, 2],
        [beam, aft, 1.5],
        0.7,
        ink(0.6, 0.6),
      );
    }
  }
  c.restore();
  // Deck cargo: bales and casks lashed amidships.
  for (let index = 0; index < profile.cargo; index++) {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = (column ? 1 : -1) * profile.beam * 0.23;
    const y = profile.length * (0.1 + row * 0.1);
    const size = profile.beam * 0.24;
    const base = profile.deckHeight + 0.12;
    washBlock(
      c,
      motion,
      [
        [x - size, y - 1.2, base],
        [x + size, y - 1.2, base],
        [x + size, y + 1.2, base],
        [x - size, y + 1.2, base],
      ],
      2.1,
      palette.cargoSide,
      palette.cargo,
      ink,
    );
  }
}

function drawHullWater(
  c,
  profile,
  motion,
  heading,
  z,
  bioluminescence,
  windX,
  windY,
  seed,
) {
  const strength = motion.wake;
  if (strength < 0.02) return;
  const beam = profile.beam;
  const length = profile.length;
  c.save();
  c.rotate(heading);
  c.lineCap = "round";

  drawBowWater(c, profile, motion, windX, windY, seed);

  // Uneven foam flecks mark the disturbed water behind the stern.
  for (let fleck = 0; fleck < 11; fleck++) {
    const distance = (fleck + Math.sin(fleck * 3.9) * 0.3) / 11;
    const cross = Math.sin(fleck * 9.13) * beam * (0.38 + distance * 0.48);
    const x = cross + motion.flutter * 0.25;
    const y = length * (0.48 + distance * 0.65);
    c.fillStyle = sternFoamStyle(strength * (0.18 + (1 - distance) * 0.22));
    c.beginPath();
    c.ellipse(
      x,
      y,
      0.65 + (fleck % 3) * 0.38,
      0.4 + (fleck % 4) * 0.2,
      0,
      0,
      Math.PI * 2,
    );
    c.fill();
    if (fleck % 4 === 0) {
      c.strokeStyle = sternCrestStyle(strength * (0.2 - distance * 0.08));
      c.lineWidth = 0.9 / z;
      c.beginPath();
      c.moveTo(x - 2.2, y + 0.8);
      c.quadraticCurveTo(x, y - 2.3, x + 2.9, y + 0.7);
      c.stroke();
    }
  }
  if (bioluminescence && bioluminescence.strength > 0.01)
    drawHullBioluminescence(c, profile, bioluminescence, strength);
  c.restore();
}

// In the luminous seas the hull's own churn wakes the plankton: specks cling
// to both bow-wave shoulders and scatter through the stern eddy around one
// soft pool astern. Screen composite keeps the teal out of the hull ink, and
// each speck keeps its own slow twinkle, flaring as it brightens.
function drawHullBioluminescence(c, profile, bioluminescence, strength) {
  const glow = bioluminescence.strength;
  const t = bioluminescence.time;
  const phase = bioluminescence.phase || 0;
  const beam = profile.beam;
  const length = profile.length;
  c.save();
  c.globalCompositeOperation = "screen";
  const speck = (x, y, radius, alpha) => {
    c.fillStyle = eddySpeckStyle(alpha);
    c.beginPath();
    c.ellipse(x, y, radius, radius * 0.72, 0, 0, Math.PI * 2);
    c.fill();
  };
  for (const side of [-1, 1]) {
    for (let fleck = 0; fleck < 3; fleck++) {
      const spread = (fleck + Math.sin(fleck * 3.3 + side) * 0.3) / 3;
      const twinkle = bioluminescentTwinkle(
        t,
        phase + fleck * 1.9 + side * 3.1,
      );
      if (twinkle < 0.3) continue;
      speck(
        side * (beam * (0.52 + spread * 0.55) + strength * 1.5),
        -length * (0.47 - spread * 0.3),
        0.4 + twinkle * 0.85,
        glow * twinkle * 0.85,
      );
    }
  }
  c.fillStyle = eddyGlowStyle(glow * 0.2);
  c.beginPath();
  c.ellipse(0, length * 0.62, beam * 1.35, length * 0.34, 0, 0, Math.PI * 2);
  c.fill();
  for (let fleck = 0; fleck < 5; fleck++) {
    const spread = (fleck + Math.sin(fleck * 2.7 + phase) * 0.25) / 5;
    const twinkle = bioluminescentTwinkle(t, phase + fleck * 2.63 + 0.7);
    if (twinkle < 0.3) continue;
    speck(
      Math.sin(fleck * 7.31 + phase) * beam * (0.35 + spread * 0.5),
      length * (0.5 + spread * 0.62),
      0.45 + twinkle * 0.95,
      glow * twinkle * 0.78,
    );
  }
  c.restore();
}

// Wood chips and torn timbers float in the ship's wake after a battering.
// Positions are deterministic; animation time only streams them slowly aft.
function drawSplinterFlecks(
  c,
  profile,
  heading,
  z,
  motion,
  damage,
  time,
  seed,
) {
  const flecks = splinterFlecks(seed, damage.splinters);
  if (!flecks.length) return;
  // The hull's clock freezes under reduced motion, and the chips follow it.
  const t = Number(motion.time ?? time) || 0;
  c.save();
  c.rotate(heading);
  for (const fleck of flecks) {
    const drift = (t * 0.05 + fleck.phase) % 0.45;
    const wobble = 0.5 + 0.5 * Math.sin(t * 1.2 + fleck.phase * 7);
    const x =
      fleck.side * profile.beam * fleck.athwart +
      Math.sin(t * 0.6 + fleck.phase * 9) * 0.9 +
      motion.flutter * 0.3;
    const y = (fleck.along * 1.3 - drift + 0.22) * profile.length;
    c.fillStyle = fleck.fresh
      ? splinterWoodStyle(0.22 + wobble * 0.32)
      : splinterPitchStyle(0.2 + wobble * 0.36);
    c.beginPath();
    c.ellipse(
      x,
      y,
      fleck.size * 1.5,
      fleck.size * 0.55,
      fleck.spin + wobble * 0.6,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
  c.restore();
}

// Fresh canvas nailed over mended planking. Patches pop on over a few frames
// after a repair, then weather and fade across the following days.
const PATCH_FRAMES = 16;
function drawRepairPatches(
  c,
  profile,
  heading,
  z,
  motion,
  damage,
  damageKey,
  lighting,
  seed,
) {
  let spawn = patchSpawns.get(damageKey);
  if (!spawn || spawn.day !== damage.patchedDay) {
    spawn = { day: damage.patchedDay, frames: 0 };
    patchSpawns.set(damageKey, spawn);
  }
  spawn.frames += 1;
  const grow = 1 - Math.pow(1 - Math.min(1, spawn.frames / PATCH_FRAMES), 3);
  const side = Math.sin(heading) >= 0 ? 1 : -1;
  const dim = 0.55 + 0.45 * (lighting?.strength ?? 1);
  for (let index = 0; index < 3; index++) {
    const along = Math.max(
      -0.34,
      Math.min(
        0.4,
        -0.26 + index * 0.27 + (damageNoise(seed, 300 + index) - 0.5) * 0.12,
      ),
    );
    const py = along * profile.length;
    const px = side * hullWidth(profile, along) * 1.04;
    const centerZ = clamp(
      1.6 + damageNoise(seed, 320 + index) * profile.deckHeight * 0.5,
      1.4,
      Math.max(1.4, deckHeight(profile, along) - 0.6),
    );
    const halfY = profile.beam * (0.3 + damageNoise(seed, 340 + index) * 0.14);
    const halfZ = 0.9 + damageNoise(seed, 360 + index) * 0.7;
    const corners = [
      [px, py - halfY, centerZ - halfZ],
      [px, py + halfY, centerZ - halfZ],
      [px, py + halfY, centerZ + halfZ],
      [px, py - halfY, centerZ + halfZ],
    ].map(([, y, height]) => [
      px,
      py + (y - py) * grow,
      centerZ + (height - centerZ) * grow,
    ]);
    const fresh = damage.patch;
    const tone = 196 + Math.round(38 * fresh);
    const alpha = (0.5 + fresh * 0.36) * dim;
    c.beginPath();
    corners
      .map((corner) => projectedPoint(corner, heading, motion))
      .forEach(([x, y], cornerIndex) => {
        if (cornerIndex) c.lineTo(x, y);
        else c.moveTo(x, y);
      });
    c.closePath();
    c.fillStyle = `rgba(${tone},${tone - 24},${Math.round(tone * 0.72)},${alpha.toFixed(3)})`;
    c.fill();
    c.strokeStyle = `rgba(84,60,34,${(0.7 * dim).toFixed(3)})`;
    c.lineWidth = 0.7 / z;
    c.stroke();
    // A cross-stitch and four nails hold each patch to the planking.
    drawLine3d(
      c,
      corners[0],
      corners[2],
      heading,
      `rgba(96,68,38,${(0.55 * dim).toFixed(3)})`,
      0.5,
      z,
      motion,
    );
    c.fillStyle = `rgba(59,42,26,${(0.9 * dim).toFixed(3)})`;
    for (const corner of corners) {
      const [x, y] = projectedPoint(corner, heading, motion);
      c.beginPath();
      c.arc(x, y, 0.3 / z, 0, Math.PI * 2);
      c.fill();
    }
  }
}

// Thin smoke streaming from a critically holed hull. The trail lives in world
// space and is keyed to the persistent vessel so it survives across frames.
function drawShipSmokeTrail(
  c,
  damageKey,
  x,
  y,
  z,
  environment = {},
  damage = null,
) {
  if (!damageKey || !damage?.smoke || environment.reducedMotion) return;
  const time = environment.time ?? 0;
  let trail = smokeTrails.get(damageKey);
  if (!trail) {
    trail = createSmokeTrail();
    smokeTrails.set(damageKey, trail);
  }
  const puffs = updateSmokeTrail(trail, {
    x,
    y,
    smoke: damage.smoke,
    time,
  });
  if (!puffs.length) return;
  const worldWidth = environment.worldWidth ?? 0;
  const daylight = environment.lighting?.daylight ?? 1;
  const stamp = getSmokeStamp();
  c.save();
  for (const puff of puffs) {
    const render = smokePuffRender(puff, environment);
    const px = worldWidth
      ? x + wrappedDelta(render.x, x, worldWidth)
      : render.x;
    const py = render.y - render.z * MAP_TILT_TAN;
    const size = render.radius * 2.2;
    c.globalAlpha = clamp(render.alpha * (0.5 + daylight * 0.5), 0, 1);
    c.drawImage(stamp, px - size / 2, py - size / 2, size, size);
  }
  c.restore();
}

// Cap rail, ink sheer line, and painted band follow the hull's smooth sheer
// as depth-sorted line faces, so sails in front of the hull still cover them.
// Scene light tints each wash after it is laid. Normalising by the noon
// top light leaves the class livery as painted in full daylight.
const NOON_TOP_LIGHT = 1.12;
function litWash(color, thin, lighting) {
  const lit = pigmentChannels(
    litPigment(
      pigmentHex(watercolourPigment(color, thin)),
      [0, 0, 1],
      lighting,
    ),
  );
  return lit.map((value) => Math.min(255, Math.round(value / NOON_TOP_LIGHT)));
}

// Every pigment one vessel needs, thinned toward the paper and lit once.
function watercolourPalette(profile, livery, color, lighting) {
  const base = livery?.hull
    ? paintedLivery(liveryOf(profile), livery.hull)
    : liveryOf(profile);
  const sail = livery?.sails || base.sail;
  const wash = (pigment, thin) => litWash(pigment, thin, lighting);
  return {
    topside: wash(base.topside, 0.18),
    bottom: wash(base.bottom, 0.2),
    bulwark: wash(base.bulwark, 0.24),
    deck: wash(base.deck, 0.3),
    cabinSide: wash(base.cabin.side, 0.2),
    cabinTop: wash(base.cabin.top, 0.3),
    cap: wash(base.cap, 0.25),
    band: wash(color, 0.22),
    sail: wash(sail, 0.22),
    patch: wash(
      /^#[0-9a-f]{6}$/i.test(sail) ? mixHex(sail, "#b99a68", 0.5) : "#b99a68",
      0.22,
    ),
    cargo: wash("#9c7647", 0.25),
    cargoSide: wash("#6b462a", 0.2),
    ink: wash("#483422", 0),
    shade: shadeDirection(lighting),
    glaze: shadeGlazeAlpha(lighting),
  };
}

// Raised castles: every hull keeps a stern castle over its cabin, and the
// great ships raise a forecastle over the bow as well.
function castleGeometry(profile) {
  const height =
    profile.cabin === "high"
      ? 4.6
      : profile.cabin === "tiny"
        ? 1.6
        : profile.cabin === "survey"
          ? 3.4
          : 2.8;
  const castles = [
    {
      from: profile.cabin === "high" ? 0.24 : 0.3,
      to: 0.47,
      height,
      windows: { high: 4, survey: 3, small: 2 }[profile.cabin] ?? 0,
    },
  ];
  if (profile.forecastle)
    castles.push({ from: -0.45, to: -0.3, height: height * 0.7, windows: 0 });
  return castles;
}

function castleBase(profile, castle) {
  const ends = [castle.from, castle.to].map((along) => ({
    y: along * profile.length,
    half: hullWidth(profile, along) * 0.74,
    base: deckHeight(profile, along) + 0.1,
  }));
  return [
    [-ends[0].half, ends[0].y, ends[0].base],
    [ends[0].half, ends[0].y, ends[0].base],
    [ends[1].half, ends[1].y, ends[1].base],
    [-ends[1].half, ends[1].y, ends[1].base],
  ];
}

// A closed path, rounded through the midpoints of its corners the way a
// brush turns, or straight-sided for small ruled shapes.
function tracePath(c, points, smooth = true) {
  c.beginPath();
  const count = points.length;
  if (!smooth || count < 3) {
    points.forEach(([x, y], index) =>
      index ? c.lineTo(x, y) : c.moveTo(x, y),
    );
    c.closePath();
    return;
  }
  const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  c.moveTo(...middle(points[count - 1], points[0]));
  for (let index = 0; index < count; index++) {
    const point = points[index];
    const next = middle(point, points[(index + 1) % count]);
    c.quadraticCurveTo(point[0], point[1], next[0], next[1]);
  }
  c.closePath();
}

// One translucent wash. Pigment drifts to the drying edge, so a soft bloom
// lines the inside of the rim and a darker tide line marks the edge itself.
function wash(c, points, channels, alpha, edge, width, smooth = true) {
  if (points.length < 3) return;
  tracePath(c, points, smooth);
  c.fillStyle = pigmentStyle(channels, alpha);
  c.fill();
  c.lineJoin = "round";
  c.save();
  c.clip();
  c.strokeStyle = pigmentStyle(deepenPigment(channels, 0.82), edge * 0.3);
  c.lineWidth = width * 4;
  c.stroke();
  c.restore();
  c.strokeStyle = pigmentStyle(deepenPigment(channels), edge);
  c.lineWidth = width;
  c.stroke();
}

// A box of washes: one for every visible wall, one for its top.
function washBlock(c, motion, base, height, side, top, ink) {
  const project = (point) => projectedPoint(point, 0, motion);
  const roof = base.map(([x, y, z]) => [x, y, z + height]);
  wash(
    c,
    convexHull([...base, ...roof].map(project)),
    side,
    0.9,
    0.5,
    ink(0.45, 0.5),
  );
  wash(c, roof.map(project), top, 0.92, 0.4, ink(0.4, 0.45));
}

// The hull outline at one height: starboard from bow to stern, then port.
function hullRing(profile, motion, width, height) {
  const side = (sign) =>
    SMOOTH_HULL_STATIONS.map(([along], index) =>
      projectedPoint(
        [
          sign * smoothHullWidth(profile, index) * width,
          along * profile.length,
          height(along),
        ],
        0,
        motion,
      ),
    );
  return [...side(1), ...side(-1).toReversed()];
}

function paintWatercolourHull(c, profile, motion, palette, castles, ink) {
  const rail = (along) => deckHeight(profile, along) + bulwarkHeight(profile);
  const water = hullRing(profile, motion, 0.82, () => 0.35);
  const railRing = hullRing(profile, motion, 0.95, rail);
  const deckRing = hullRing(profile, motion, 0.84, (along) =>
    deckHeight(profile, along),
  );
  const band = hullRing(profile, motion, 0.985, (along) => rail(along) - 0.55);
  const side = convexHull([...water, ...railRing]);
  wash(c, side, palette.topside, 0.92, 0.5, ink(0.5, 0.55));
  c.save();
  tracePath(c, side);
  c.clip();
  // Tar darkens the side toward the water in two soft strokes, then the
  // house colour runs as a painted band just under the rail.
  tracePath(c, water);
  c.strokeStyle = pigmentStyle(palette.bottom, 0.3);
  c.lineWidth = ink(2.6);
  c.stroke();
  c.strokeStyle = pigmentStyle(palette.bottom, 0.35);
  c.lineWidth = ink(1.2);
  c.stroke();
  tracePath(c, band);
  c.strokeStyle = pigmentStyle(palette.band, 0.72);
  c.lineWidth = ink(0.75, 0.6);
  c.stroke();
  c.restore();

  wash(c, railRing, palette.bulwark, 0.95, 0.45, ink(0.45, 0.5));
  wash(c, deckRing, palette.deck, 0.95, 0.35, ink(0.4, 0.45));
  // A few faint planks run fore and aft under the brush.
  c.save();
  tracePath(c, deckRing);
  c.clip();
  c.beginPath();
  for (const across of [-0.5, 0, 0.5])
    SMOOTH_HULL_STATIONS.forEach(([along], index) => {
      const [x, y] = projectedPoint(
        [
          across * smoothHullWidth(profile, index) * 0.84,
          along * profile.length,
          deckHeight(profile, along) + 0.02,
        ],
        0,
        motion,
      );
      if (index) c.lineTo(x, y);
      else c.moveTo(x, y);
    });
  c.strokeStyle = pigmentStyle(deepenPigment(palette.deck, 0.7), 0.22);
  c.lineWidth = ink(0.3, 0.35);
  c.stroke();
  c.restore();
  tracePath(c, railRing);
  c.strokeStyle = pigmentStyle(palette.cap, 0.5);
  c.lineWidth = ink(0.45, 0.5);
  c.stroke();

  for (const castle of castles)
    washBlock(
      c,
      motion,
      castleBase(profile, castle),
      castle.height,
      palette.cabinSide,
      palette.cabinTop,
      ink,
    );
}

// Larger vessels carry a glazed stern gallery across the aft castle wall. It
// reflects warm daylight and glows once the lamps are lit after dark.
function paintSternGallery(c, profile, motion, castles, lighting) {
  const castle = castles[0];
  if (!castle.windows) return;
  const origin = rotatePoint([0, 0, 0], motion);
  const aft = rotatePoint([0, 1, 0], motion);
  const normal = [aft.x - origin.x, aft.y - origin.y, aft.z - origin.z];
  if (normal[1] * MAP_TILT_SIN + normal[2] * MAP_TILT_COS <= 0.001) return;
  const [, , right] = castleBase(profile, castle);
  const [span, y, base] = [right[0] * 0.82, right[1] + 0.06, right[2]];
  const width = (span * 2) / castle.windows;
  const glass = lanternGlass(
    parchmentGrade(litPigment("#c49a56", normal, lighting)),
    lighting,
  );
  for (let index = 0; index < castle.windows; index++) {
    const left = -span + width * index + width * 0.2;
    const pane = [
      [left, y, base + castle.height * 0.72],
      [left + width * 0.6, y, base + castle.height * 0.72],
      [left + width * 0.6, y, base + castle.height * 0.36],
      [left, y, base + castle.height * 0.36],
    ].map((point) => projectedPoint(point, 0, motion));
    tracePath(c, pane, false);
    c.fillStyle = glass;
    c.fill();
  }
}

// Canvas, masts, and spars, painted back to front around each mast.
function paintWatercolourRig(
  c,
  profile,
  sails,
  motion,
  palette,
  lighting,
  ink,
  options,
) {
  const project = (point) => projectedPoint(point, 0, motion);
  const depthOf = (point) => {
    const world = rotatePoint(point, motion);
    return world.y * MAP_TILT_SIN + world.z * MAP_TILT_COS;
  };
  const strokeLines = (segments, channels, alpha, width) => {
    if (!segments.length) return;
    c.beginPath();
    for (const [a, b] of segments) {
      c.moveTo(...project(a));
      c.lineTo(...project(b));
    }
    c.strokeStyle = pigmentStyle(channels, alpha);
    c.lineWidth = width;
    c.stroke();
  };
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  // Standing rigging sits behind the canvas as faint ruled lines.
  strokeLines(
    standingRigging(profile, options.z),
    palette.ink,
    0.3,
    ink(0.22, 0.35),
  );
  if (hasBowsprit(profile))
    strokeLines([bowsprit(profile)], palette.ink, 0.75, ink(0.7, 0.6));
  const items = profile.masts
    .map((mast, index) => ({
      mast,
      index,
      sail: sails[index],
      depth: depthOf([0, mast.y, mast.height * 0.5]),
    }))
    .sort((a, b) => a.depth - b.depth);
  for (const { mast, index, sail, depth } of items) {
    const base = deckHeight(profile, mast.y / profile.length) + 0.6;
    const cap = [0, mast.y, mast.height * 0.62];
    const paintMast = () => {
      strokeLines([[[0, mast.y, base], cap]], palette.ink, 0.8, ink(0.85, 0.8));
      strokeLines(
        [[cap, [0, mast.y, mast.height]]],
        palette.ink,
        0.75,
        ink(0.55, 0.6),
      );
    };
    const vertices = sail.faces.flatMap((face) => face.vertices);
    const sailDepth = vertices.length
      ? vertices.reduce((sum, point) => sum + depthOf(point), 0) /
        vertices.length
      : -Infinity;
    const mastBehind = sailDepth >= depth;
    if (mastBehind) paintMast();
    paintSail(c, sail, project, palette, ink, options.bordered);
    if (!mastBehind) paintMast();
    strokeLines(
      mastSpars(mast, profile, index, options.response, motion),
      palette.ink,
      0.68,
      ink(0.55, 0.6),
    );
  }
  c.restore();
}

// Each sail is one wash: every surviving cloth cell joins a single nonzero
// path, so neighbouring cells never double the pigment or show the mesh.
function paintSail(c, sail, project, palette, ink, bordered) {
  if (!sail.faces.length) return;
  const polygons = sail.faces.map((face) => {
    const points = face.vertices.map(project);
    const area = points.reduce((sum, [x, y], index) => {
      const next = points[(index + 1) % points.length];
      return sum + x * next[1] - next[0] * y;
    }, 0);
    return {
      points: area < 0 ? points.toReversed() : points,
      patched: face.patched,
    };
  });
  const trace = (list) => {
    c.beginPath();
    for (const { points } of list) {
      points.forEach(([x, y], index) =>
        index ? c.lineTo(x, y) : c.moveTo(x, y),
      );
      c.closePath();
    }
  };
  const strokeEdge = (segments, channels, alpha, width) => {
    if (!segments.length) return;
    c.beginPath();
    for (const [a, b] of segments) {
      c.moveTo(...project(a));
      c.lineTo(...project(b));
    }
    c.strokeStyle = pigmentStyle(channels, alpha);
    c.lineWidth = width;
    c.stroke();
  };
  const shade = deepenPigment(palette.sail, 0.7);
  trace(polygons);
  c.fillStyle = pigmentStyle(palette.sail, 0.88);
  c.fill();
  c.save();
  c.clip();
  const patched = polygons.filter((polygon) => polygon.patched);
  if (patched.length) {
    trace(patched);
    c.fillStyle = pigmentStyle(palette.patch, 0.85);
    c.fill();
  }
  // The belly turned from the light takes a soft glaze of deeper pigment.
  const xs = polygons.flatMap(({ points }) => points.map(([x]) => x));
  const ys = polygons.flatMap(({ points }) => points.map(([, y]) => y));
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const cx = left + width * (0.5 + palette.shade[0] * 0.45);
  const cy = top + height * (0.5 + palette.shade[1] * 0.45);
  const glaze = c.createRadialGradient?.(
    cx,
    cy,
    0,
    cx,
    cy,
    Math.max(width, height) * 0.8,
  );
  if (glaze?.addColorStop) {
    glaze.addColorStop(0, pigmentStyle(shade, palette.glaze));
    glaze.addColorStop(1, pigmentStyle(shade, 0));
    c.fillStyle = glaze;
    c.fillRect(left - 1, top - 1, width + 2, height + 2);
  }
  strokeEdge(sail.seams, shade, 0.14, ink(1.6));
  c.restore();
  if (bordered) strokeEdge(sail.seams, palette.band, 0.85, ink(0.8, 0.9));
  else strokeEdge(sail.seams, shade, 0.5, ink(0.4, 0.5));
  // Ragged threads border the real gaps in damaged cloth.
  strokeEdge(sail.fringes, palette.ink, 0.7, ink(0.4, 0.5));
}

// Sunlight throws the hull, masts, and sails onto the water as one soft,
// even shade. Every polygon shares one nonzero fill, so overlapping cloth
// never doubles the darkness.
function drawCastShadow(c, faces, sheer, spars, heading, motion, lighting) {
  const shadow = lighting.shadow;
  const strength = shadow?.strength ?? 0;
  if (!(strength > 0.02)) return;
  const reach = Math.min(0.9, shadow.length);
  const ground = ({ x, y, z }) => [
    x + shadow.x * reach * Math.max(0, z),
    y + shadow.y * reach * Math.max(0, z),
  ];
  const polygons = faces
    .filter((face) => face.cloth)
    .map((face) => face.world.map(ground));
  const rail = [...sheer.rail[0], ...sheer.rail[1].toReversed()].map(
    (point) => {
      const world = rotatePoint(point, motion);
      return ground(world);
    },
  );
  polygons.push(rail);
  c.save();
  c.fillStyle = `rgba(42,52,40,${(0.075 * strength).toFixed(3)})`;
  c.beginPath();
  for (const polygon of polygons) {
    const area = polygon.reduce((sum, [x, y], index) => {
      const next = polygon[(index + 1) % polygon.length];
      return sum + x * next[1] - next[0] * y;
    }, 0);
    const points = area < 0 ? polygon.toReversed() : polygon;
    points.forEach(([x, y], index) =>
      index ? c.lineTo(x, y) : c.moveTo(x, y),
    );
    c.closePath();
  }
  c.fill();
  c.strokeStyle = `rgba(42,52,40,${(0.06 * strength).toFixed(3)})`;
  c.lineWidth = 0.45;
  c.lineCap = "round";
  c.beginPath();
  for (const [a, b] of spars) {
    const [ax, ay] = ground({ x: a[0], y: a[1], z: a[2] });
    const [bx, by] = ground({ x: b[0], y: b[1], z: b[2] });
    c.moveTo(ax, ay);
    c.lineTo(bx, by);
  }
  c.stroke();
  c.restore();
}

function drawShipModel(
  c,
  vesselClass,
  seed,
  color,
  x,
  y,
  heading,
  z,
  windX = 0,
  windY = 0,
  motion = sampleShipMotion(),
  lighting = sceneLighting(),
  isPlayer = false,
  damage = null,
  damageKey = null,
  time = 0,
  crew = 0,
  bioluminescence = null,
  sailResponse = { x: windX, y: windY },
  identity = null,
) {
  const profile = getShipModelProfile(vesselClass, seed);
  // The player's livery and earned honors; merchant hulls pass neither.
  const livery = identity?.livery || null;
  const honors = identity?.honors || null;
  if (livery?.trim) color = livery.trim;
  // A holed hull lists to one side and settles lower into the water.
  if (damage)
    motion = {
      ...motion,
      roll: motion.roll + damage.heel,
      heave: motion.heave - damage.settle,
    };
  motion = shipTransform(heading, motion);
  c.save();
  c.translate(x, y);
  drawHullWater(
    c,
    profile,
    motion,
    heading,
    z,
    bioluminescence,
    windX,
    windY,
    seed,
  );
  drawHullContact(c, profile, motion, lighting);
  if (damage?.splinters > 0)
    drawSplinterFlecks(c, profile, heading, z, motion, damage, time, seed);

  const hull = hullFaces(profile, seed, livery?.hull || null);
  const palette = watercolourPalette(profile, livery, color, lighting);
  const castles = castleGeometry(profile);
  const sails = profile.masts.map((mast, index) =>
    sailFaces(
      mast,
      profile,
      sailResponse,
      motion,
      index,
      damage?.tear ?? 0,
      seed,
      z < 0.55 ? 2 : 3,
      livery || honors
        ? { color: livery?.sails, patches: honors?.patches || 0 }
        : null,
    ),
  );
  const spars = profile.masts.flatMap((mast, index) => {
    const lines = [
      [
        [0, mast.y, profile.deckHeight],
        [0, mast.y, mast.height],
      ],
    ];
    lines.push(...mastSpars(mast, profile, index, sailResponse, motion));
    return lines.map((line) =>
      line.map((point) => {
        const world = rotatePoint(point, motion);
        return [world.x, world.y, world.z];
      }),
    );
  });
  // The bowsprit shades the water, but sits too low to cross any canvas.
  const castSpars = hasBowsprit(profile)
    ? [
        ...spars,
        bowsprit(profile).map((point) => {
          const world = rotatePoint(point, motion);
          return [world.x, world.y, world.z];
        }),
      ]
    : spars;
  const cloth = sails.flatMap((sail) =>
    sail.faces.map((face) => ({
      cloth: true,
      world: face.vertices.map((vertex) => rotatePoint(vertex, motion)),
    })),
  );
  drawCastShadow(c, cloth, hull.sheer, castSpars, heading, motion, lighting);
  // Washes and their wet edges scale with the vessel, but never thin below
  // a fraction of a pixel at chart zoom.
  const ink = (units, pixels = units) => Math.max(units, pixels / z);
  paintWatercolourHull(c, profile, motion, palette, castles, ink);
  paintSternGallery(c, profile, motion, castles, lighting);

  if (honors) drawHonorMarks(c, profile, heading, z, motion, honors);
  if (damage?.patch > 0 && damageKey)
    drawRepairPatches(
      c,
      profile,
      heading,
      z,
      motion,
      damage,
      damageKey,
      lighting,
      seed,
    );
  shipDeckLines(c, profile, heading, motion, palette, ink);
  if (isPlayer && crew > 0.02)
    drawDeckCrew(c, profile, heading, z, motion, crew);
  drawHullDetails(c, profile, heading, z, motion, palette, ink);
  if ((livery?.figurehead && livery.figurehead !== "none") || honors?.gilded)
    drawFigurehead(c, profile, heading, z, motion, lighting, {
      kind: livery?.figurehead || "none",
      gilded: Boolean(honors?.gilded),
      trim: color,
    });
  paintWatercolourRig(c, profile, sails, motion, palette, lighting, ink, {
    bordered: Boolean(livery?.bordered),
    response: sailResponse,
    z,
  });

  // A tiny two-tone pennant is the only bright color on the timber model.
  const leadMast = profile.masts[Math.floor(profile.masts.length / 2)];
  const pennantTop = projectedPoint(
    [0, leadMast.y, leadMast.height],
    heading,
    motion,
  );
  const windLength = Math.hypot(windX, windY);
  const pennantLength = (isPlayer ? 9 : 6) * (0.92 + motion.gust * 0.08);
  const pennantX = windX / windLength;
  const pennantY = windY / windLength;
  const pennantTip = projectedPoint(
    [
      pennantX * pennantLength - pennantY * motion.flutter,
      leadMast.y + pennantY * pennantLength + pennantX * motion.flutter,
      leadMast.height - 1.1 + motion.flutter * 0.7,
    ],
    heading,
    motion,
  );
  const pennantBase = projectedPoint(
    [0, leadMast.y, leadMast.height - (isPlayer ? 2.6 : 1.7)],
    heading,
    motion,
  );
  c.beginPath();
  c.moveTo(...pennantTop);
  c.lineTo(...pennantTip);
  c.lineTo(...pennantBase);
  c.closePath();
  const pennantPigment = parchmentGrade(color, FLAG_GRADE);
  c.fillStyle = pennantPigment;
  c.fill();
  // The flag's own pigment pools at its edge; no ink outline.
  c.strokeStyle = pigmentStyle(
    deepenPigment(watercolourPigment(pennantPigment, 0), 0.75),
    0.55,
  );
  c.lineWidth = (isPlayer ? 0.45 : 0.35) / z;
  c.lineJoin = "round";
  c.stroke();
  // Honor flags fly from the fore and aft masts, below the house pennant
  // when a single mast has to carry them all.
  if (honors?.pennant) {
    const mast = profile.masts[0];
    drawHonorFlag(c, mast, heading, z, motion, pennantX, pennantY, {
      drop: mast === leadMast ? 3.4 : 0.4,
      length: 11,
      width: 2.6,
      color: "#a3241c",
      swallowtail: true,
    });
  }
  if (honors?.streamer) {
    const mast = profile.masts.at(-1);
    drawHonorFlag(c, mast, heading, z, motion, pennantX, pennantY, {
      drop: mast === leadMast ? (honors.pennant ? 6.6 : 3.4) : 0.4,
      length: 19,
      width: 1.3,
      color: "#7fb7df",
      swallowtail: false,
    });
  }
  c.restore();
}

// Flags and painted honors keep more color than timber, but still sit in
// the chart's ink-on-parchment grade.
const FLAG_GRADE = Object.freeze({ desaturate: 0.2, sepia: 0.12, paper: 0.06 });

// A cloth honor flag streaming downwind from one masthead.
function drawHonorFlag(c, mast, heading, z, motion, windX, windY, flag) {
  const top = mast.height - flag.drop;
  const wave = motion.flutter;
  const along = (distance, lift = 0, sway = 0) =>
    projectedPoint(
      [
        windX * distance - windY * sway,
        mast.y + windY * distance + windX * sway,
        top - lift,
      ],
      heading,
      motion,
    );
  // The cloth's lower edge hangs and swings out sideways, so the flag keeps
  // a readable width under the chart's steep overhead tilt.
  const lower = (distance, share, sway) =>
    along(distance, flag.width * share, sway + flag.width * share * 0.9);
  const points = [
    along(0, 0),
    along(flag.length * 0.5, 0.2, wave * 0.8),
    along(flag.length, 0.3, wave * 1.4),
  ];
  if (flag.swallowtail)
    points.push(
      lower(flag.length * 0.72, 0.5, wave * 1.1),
      lower(flag.length, 1, wave * 1.4),
    );
  else points.push(lower(flag.length, 0.45, wave * 1.4));
  points.push(lower(flag.length * 0.5, 1, wave * 0.8));
  points.push(lower(0, 1, 0));
  c.beginPath();
  points.forEach(([x, y], index) => (index ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fillStyle = parchmentGrade(flag.color, FLAG_GRADE);
  c.fill();
  c.strokeStyle = "rgba(61,38,24,.7)";
  c.lineWidth = 0.35 / z;
  c.stroke();
}

// Permanent battle honors on the hull: healed scars, a smoke-blackened
// gunwale, and gilded victory stars along the quarter.
function drawHonorMarks(c, profile, heading, z, motion, honors) {
  const side = Math.sin(heading) >= 0 ? 1 : -1;
  const sideX = (along, inset = 0.95) =>
    side * hullWidth(profile, along) * inset;
  if (honors.scorch) {
    for (let index = 0; index < 5; index++) {
      const from = -0.12 + index * 0.07;
      const to = from + 0.06;
      drawLine3d(
        c,
        [sideX(from, 0.99), from * profile.length, deckHeight(profile, from)],
        [sideX(to, 0.99), to * profile.length, deckHeight(profile, to) - 0.4],
        heading,
        "rgba(28,20,15,.62)",
        1.5 - (index % 2) * 0.4,
        z,
        motion,
      );
    }
  }
  for (const scar of honors.scars || []) {
    const along = scar.along;
    const y = along * profile.length;
    const height = deckHeight(profile, along) * scar.height;
    const half = scar.length / 2;
    const start = [sideX(along), y - half, height - scar.tilt];
    const end = [sideX(along), y + half, height + scar.tilt];
    drawLine3d(c, start, end, heading, "#c9a878", 0.75, z, motion, 0.9);
    for (const t of [0.3, 0.7]) {
      const mid = start.map((value, axis) => value + (end[axis] - value) * t);
      drawLine3d(
        c,
        [mid[0], mid[1], mid[2] - 0.45],
        [mid[0], mid[1], mid[2] + 0.45],
        heading,
        "#3a2616",
        0.35,
        z,
        motion,
      );
    }
  }
  if (honors.stars > 0) {
    const first = 0.12;
    const last = 0.44;
    for (let index = 0; index < honors.stars; index++) {
      const along =
        first + ((last - first) * (index + 0.5)) / Math.max(1, honors.stars);
      const [x, y] = projectedPoint(
        [
          sideX(along, 1.01),
          along * profile.length,
          deckHeight(profile, along) * 0.78,
        ],
        heading,
        motion,
      );
      const r = 0.75;
      c.beginPath();
      for (let point = 0; point < 8; point++) {
        const angle = (point * Math.PI) / 4 - Math.PI / 2;
        const radius = point % 2 ? r * 0.42 : r;
        const px = x + Math.cos(angle) * radius;
        const py = y + Math.sin(angle) * radius;
        if (point) c.lineTo(px, py);
        else c.moveTo(px, py);
      }
      c.closePath();
      c.fillStyle = parchmentGrade("#e7bf55", FLAG_GRADE);
      c.fill();
    }
  }
}

// Figurehead silhouettes in (forward, up) units, from the stem outward.
const FIGUREHEAD_SHAPES = Object.freeze({
  maiden: {
    body: [
      [0, -1.2],
      [1.2, -0.4],
      [1.9, 0.6],
      [2.1, 1.4],
      [1.6, 1.6],
      [1.1, 0.8],
      [0.2, 0.4],
    ],
    head: [2.15, 1.95, 0.55],
  },
  lion: {
    body: [
      [0, -1],
      [1.4, -0.6],
      [2.2, 0.2],
      [2.6, 1],
      [2, 1.7],
      [1.2, 1.5],
      [0.3, 0.6],
    ],
    head: [2, 1.05, 0.9],
  },
  eagle: {
    body: [
      [0, -0.6],
      [1.5, -0.2],
      [2.4, 0.5],
      [1.6, 0.6],
      [2.2, 1.8],
      [1, 1],
      [0.2, 0.7],
    ],
    head: [2.5, 0.85, 0.42],
  },
  serpent: {
    body: [
      [0, -0.8],
      [1.2, -0.6],
      [1.8, 0.2],
      [1.4, 0.9],
      [2, 1.6],
      [2.8, 1.7],
      [2.4, 2.1],
      [1.5, 1.9],
      [0.9, 1],
      [0.2, 0.3],
    ],
    head: null,
  },
  dolphin: {
    body: [
      [0, -0.7],
      [1.6, -0.3],
      [2.6, 0.4],
      [3, 0.4],
      [2.5, 0.9],
      [1.6, 1.2],
      [1.8, 1.8],
      [1.2, 1.2],
      [0.2, 0.5],
    ],
    head: null,
  },
  // A gilded bow with no carving still shows a gold scroll on the stem.
  none: {
    body: [
      [0, -0.4],
      [0.9, 0],
      [1.2, 0.7],
      [0.6, 0.9],
      [0.1, 0.5],
    ],
    head: null,
  },
});

function drawFigurehead(c, profile, heading, z, motion, lighting, options) {
  const shape = FIGUREHEAD_SHAPES[options.kind] || FIGUREHEAD_SHAPES.none;
  const scale = Math.max(0.7, profile.beam / 8);
  const stem = -profile.length * 0.5;
  const base = deckHeight(profile, -0.5) - 0.8;
  const point = ([forward, up]) =>
    projectedPoint(
      [0, stem - forward * scale, base + up * scale],
      heading,
      motion,
    );
  const pigment = parchmentGrade(
    litPigment(
      options.gilded ? "#d9a93a" : "#cdb084",
      [0, -0.7, 0.7],
      lighting,
    ),
  );
  c.beginPath();
  shape.body.forEach((vertex, index) => {
    const [x, y] = point(vertex);
    if (index) c.lineTo(x, y);
    else c.moveTo(x, y);
  });
  c.closePath();
  c.fillStyle = pigment;
  c.fill();
  c.strokeStyle = parchmentGrade(options.gilded ? "#7a5418" : options.trim);
  c.lineWidth = 0.5 / z;
  c.lineJoin = "round";
  c.stroke();
  if (shape.head) {
    const [x, y] = point(shape.head);
    c.beginPath();
    c.arc(x, y, shape.head[2] * scale, 0, Math.PI * 2);
    c.fillStyle = pigment;
    c.fill();
    c.stroke();
  }
}

// The hull eddy glow is presentation-only state: strength 0..1 from the
// caller's region lookup, a shimmer clock already zeroed for reduced motion,
// and the vessel's seed so each hull scatters its colonies differently.
function hullBioluminescence(environment) {
  const strength = environment.bioluminescence;
  if (!(strength > 0.01)) return null;
  return {
    strength,
    time: environment.time ?? 0,
    phase: (environment.seed ?? 0) * 2.399963,
  };
}

export function drawMerchantShip(
  c,
  merchant,
  z = 1,
  renderX = merchant.x,
  environment = {},
) {
  const angle = merchant.angle || 0;
  const damage = merchant.damage || null;
  const damageKey = merchant.damageKey || null;
  const motion = sampleShipMotion({
    time: 0,
    speed: merchant.speed || 0,
    ...environment,
    seed: merchant.idNum || 0,
  });
  motion.time = environment.reducedMotion ? 0 : (environment.time ?? 0);
  motion.reducedMotion = environment.reducedMotion;
  const response = vesselSailResponse(
    environment.sailKey || damageKey || merchant,
    {
      ...environment,
      angle,
      time: environment.time ?? 0,
    },
  );
  const relativeWind = (environment.windAngle || 0) - angle;
  const lighting = { ...sceneLighting(), ...environment.lighting };
  drawShipModel(
    c,
    merchant.vesselClass,
    merchant.idNum,
    merchant.color || "#a83f2f",
    renderX,
    merchant.y,
    angle + Math.PI / 2,
    z,
    Math.sin(relativeWind) * motion.billow,
    -Math.cos(relativeWind) * motion.billow,
    motion,
    lighting,
    false,
    damage,
    damageKey,
    environment.time ?? 0,
    0,
    hullBioluminescence({ ...environment, seed: merchant.idNum || 0 }),
    response,
  );
  // Smoke climbs from the deck and drifts astern, so it renders above the
  // hull while the oldest puffs fall away behind it.
  if (damage?.smoke)
    drawShipSmokeTrail(
      c,
      damageKey,
      renderX,
      merchant.y,
      z,
      environment,
      damage,
    );
}

export function drawShip(
  c,
  x,
  y,
  angle,
  windAngle = 0,
  windStrength = 0,
  vesselClass = "cutter",
  z = 1,
  environment = {},
) {
  const relativeWind = windAngle - angle;
  const damage = environment.damage || null;
  const damageKey = environment.damageKey || null;
  const clock = environment.time ?? performance.now() / 1000;
  const motion = {
    ...sampleShipMotion({
      time: clock,
      ...environment,
      windStrength,
    }),
    // Deck hands sample the same frozen clock the hull does.
    time: environment.reducedMotion ? 0 : clock,
    reducedMotion: environment.reducedMotion,
  };
  const response = vesselSailResponse(environment.sailKey || damageKey || c, {
    ...environment,
    angle,
    windAngle,
    windStrength,
    time: clock,
  });
  const lighting = { ...sceneLighting(), ...environment.lighting };
  c.save();
  c.translate(x, y);
  const playerScale = 1.82;
  c.scale(playerScale, playerScale);
  drawShipModel(
    c,
    vesselClass,
    0,
    "#b84a30",
    0,
    0,
    angle + Math.PI / 2,
    z / playerScale,
    Math.sin(relativeWind) * motion.billow,
    -Math.cos(relativeWind) * motion.billow,
    motion,
    lighting,
    true,
    damage,
    damageKey,
    environment.time ?? 0,
    environment.crew || 0,
    hullBioluminescence(environment),
    response,
    environment.livery || environment.honors
      ? {
          livery: environment.livery || null,
          honors: environment.honors || null,
        }
      : null,
  );
  c.restore();
  // Smoke climbs from the deck and drifts astern, drawn in the caller's
  // transform so its sizes match the merchant fleet's smoke.
  if (damage?.smoke)
    drawShipSmokeTrail(c, damageKey, x, y, z, environment, damage);
}
