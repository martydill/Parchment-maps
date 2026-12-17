import {
  sampleDeckCrew,
  sampleShipMotion,
  sampleWaterReflection,
} from "./core/seascape.js";
import { getShipModelProfile, timberShades } from "./core/ship-models.js";
import {
  gradedLitPigment,
  parchmentGrade,
  parchmentGradeChannels,
  sailStitchLines,
} from "./core/ship-materials.js";
import {
  updateSailResponse,
  sampleSailPoint,
  sailBacklight,
  sailShadowSegment,
} from "./core/sail-cloth.js";
import { MAP_TILT_COS, MAP_TILT_SIN, MAP_TILT_TAN } from "./core/projection.js";
import { litChannels, litPigment, sceneLighting } from "./core/lighting.js";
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
import { eachClippedStroke } from "./core/geometry.js";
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

// Torn cloth layouts by sail and tear; a damaged ship redraws the same rips
// every frame until its next hit or repair.
const tearLayouts = new Map();

function tearLayout(seed, tear) {
  const key = `${seed}|${tear}`;
  let layout = tearLayouts.get(key);
  if (!layout) {
    if (tearLayouts.size >= 256) tearLayouts.clear();
    layout = sailTearLayout(seed, tear);
    tearLayouts.set(key, layout);
  }
  return layout;
}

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

// Box pigments for a cabin or castle, shaded from the class's cabin colors.
function cabinColors(livery) {
  const [side, , shade, light] = timberShades(livery.cabin.side);
  return {
    top: livery.cabin.top,
    bow: side,
    stern: shade,
    port: shade,
    starboard: light,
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

function rotatePoint(point, motion) {
  // Roll around the keel, then pitch around the beam, before heading and
  // orthographic projection. Rigging and cloth use this same transform.
  let x = point[0],
    y = point[1],
    z = point[2];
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
  // Every slice fills the same silhouette, so trace it once. A Path2D keeps
  // its coordinates in user space, so each slice's ripple shift still applies.
  const silhouette = new Path2D();
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const { vertices } of hullFaces(profile)) {
    const points = [];
    for (const vertex of vertices) {
      const point = rotatePoint(vertex, motion);
      points.push([point.x, point.y + Math.max(0, point.z) * MAP_TILT_TAN]);
    }
    // Matching winding makes one ink silhouette, without dark seams where
    // adjacent or overlapping hull faces meet in the mirrored projection.
    let area = 0;
    for (let index = 0; index < points.length; index++) {
      const next = points[(index + 1) % points.length];
      area = area + points[index][0] * next[1] - next[0] * points[index][1];
    }
    if (area < 0) points.reverse();
    // The silhouette is only filled, and a fill closes every subpath itself.
    // An explicit closePath would cost more each time: Chromium measures the
    // whole path so far on every call.
    for (let index = 0; index < points.length; index++) {
      const [x, y] = points[index];
      if (index) silhouette.lineTo(x, y);
      else silhouette.moveTo(x, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  left -= 6;
  right += 6;
  const sliceHeight = (bottom - top) / 8;
  const phase = (environment.seed ?? 0) * 2.399963;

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

function boxFaces(x1, x2, y1, y2, z1, z2, colors = {}) {
  const a = [x1, y1, z1],
    b = [x2, y1, z1],
    c = [x2, y2, z1],
    d = [x1, y2, z1],
    A = [x1, y1, z2],
    B = [x2, y1, z2],
    C = [x2, y2, z2],
    D = [x1, y2, z2];
  return [
    { vertices: [a, d, c, b], fill: colors.bottom || "#634021" },
    {
      vertices: [a, b, B, A],
      fill: colors.bow || "#73492b",
      outline: "#402719",
    },
    {
      vertices: [d, D, C, c],
      fill: colors.stern || "#57371f",
      outline: "#402719",
    },
    {
      vertices: [a, A, D, d],
      fill: colors.port || "#644025",
      outline: "#402719",
    },
    {
      vertices: [b, c, C, B],
      fill: colors.starboard || "#815430",
      outline: "#402719",
    },
    {
      vertices: [A, B, C, D],
      fill: colors.top || "#c09051",
      outline: "#402719",
    },
  ];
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

// A face's average depth into the tilted chart, which orders its painting.
function meanDepth(vertices) {
  let total = 0;
  for (const point of vertices)
    total = total + point.y * MAP_TILT_SIN + point.z * MAP_TILT_COS;
  return total / vertices.length;
}

const screenPoint = (point) => [point.x, point.y - point.z * MAP_TILT_TAN];
// The normal of a flat, upward face such as a rail cap or a deck line.
const UP = Object.freeze([0, 0, 1]);
const SAIL_GLOW = [255, 237, 188];

// Cloth lit from its visible side, then warmed by the light passing through.
function clothFill(face, normal, facing, transmission, lighting) {
  const sign = facing < 0 ? -1 : 1;
  const visibleNormal = [normal[0] * sign, normal[1] * sign, normal[2] * sign];
  const lit = litChannels(face.fill, visibleNormal, lighting);
  if (lit && lit[0] >= 0 && lit[1] >= 0 && lit[2] >= 0) {
    const glow = (axis) =>
      Math.round(
        lit[axis] + (SAIL_GLOW[axis] - lit[axis]) * transmission * 0.65,
      );
    return parchmentGradeChannels(glow(0), glow(1), glow(2));
  }
  const channels = litPigment(face.fill, visibleNormal, lighting)
    .match(/\d+/g)
    .map(Number);
  return parchmentGrade(
    `rgb(${channels.map((value, axis) => Math.round(value + (SAIL_GLOW[axis] - value) * transmission * 0.65)).join(",")})`,
  );
}

// The spar shadows that fall across a sail face and come near it on screen.
function clothShadows(vertices, normal, spars) {
  const plane = vertices.map(({ x, y, z }) => [x, y, z]);
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const point of vertices) {
    const y = point.y - point.z * MAP_TILT_TAN;
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  left -= 1.5;
  right += 1.5;
  top -= 1.5;
  bottom += 1.5;
  const shadows = [];
  for (const [a, b] of spars) {
    const segment = sailShadowSegment(plane, normal, a, b);
    if (!segment) continue;
    const points = [
      [segment[0][0], segment[0][1] - segment[0][2] * MAP_TILT_TAN],
      [segment[1][0], segment[1][1] - segment[1][2] * MAP_TILT_TAN],
    ];
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const [x, y] of points) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    if (maxX < left || minX > right || maxY < top || minY > bottom) continue;
    shadows.push(points);
  }
  return shadows;
}

function worldFace(face, heading, order, motion, lighting, spars) {
  const vertices = face.vertices.map((vertex) => rotatePoint(vertex, motion));
  if (face.line)
    return {
      ...face,
      fill: gradedLitPigment(face.fill, UP, lighting),
      projected: vertices.map(screenPoint),
      depth: meanDepth(vertices) + (face.depthBias ?? 0),
      order,
    };
  const first = vertices[0];
  const second = vertices[1];
  // Deck station edges curve along the keel. Cross an actual plank width to
  // find its upward normal, rather than three points on that curved edge.
  const third = face.deck ? vertices.at(-1) : vertices[2];
  const abX = second.x - first.x,
    abY = second.y - first.y,
    abZ = second.z - first.z;
  const acX = third.x - first.x,
    acY = third.y - first.y,
    acZ = third.z - first.z;
  const normalX = abY * acZ - abZ * acY,
    normalY = abZ * acX - abX * acZ,
    normalZ = abX * acY - abY * acX;
  const length = Math.hypot(normalX, normalY, normalZ) || 1;
  const normal = [normalX / length, normalY / length, normalZ / length];
  const facing = normal[1] * MAP_TILT_SIN + normal[2] * MAP_TILT_COS;
  if (!face.doubleSided && facing <= 0.001) return null;
  // Deck planks are painted before everything standing on or around them;
  // their averaged depth would otherwise hide the far bulwark and rail.
  const depth =
    meanDepth(vertices) + (face.deck ? -1000 : 0) + (face.depthBias ?? 0);
  let fill = gradedLitPigment(face.fill, normal, lighting);
  // Lit glazing keeps its warmth; it is the one emissive accent on a hull.
  if (face.glow) fill = lanternGlass(fill, lighting);
  let opacity = 1;
  let shadows;
  let transmission = 0;
  if (face.cloth) {
    ({ opacity, transmission } = sailBacklight(normal, facing, lighting));
    fill = clothFill(face, normal, facing, transmission, lighting);
    if (lighting.daylight > 0.02 && lighting.storm < 0.95)
      shadows = clothShadows(vertices, normal, spars);
  }
  return {
    ...face,
    fill,
    world: face.cloth ? vertices : undefined,
    projected: vertices.map(screenPoint),
    grain: face.grain?.map((point) => projectedPoint(point, heading, motion)),
    stitches: face.stitches?.map((line) =>
      line.map((point) => projectedPoint(point, heading, motion)),
    ),
    hem: face.hem?.map((point) => projectedPoint(point, heading, motion)),
    edgeLight:
      lighting.daylight *
        (1 - lighting.storm * 0.85) *
        (0.1 + transmission * 0.7) +
      lighting.night * (1 - lighting.storm * 0.25) * 0.12,
    opacity,
    shadows,
    shadowAlpha:
      lighting.daylight *
      (1 - lighting.storm * 0.85) *
      (0.2 + transmission * 0.16),
    depth,
    order,
  };
}

const GRAIN_INK = "rgba(48,31,19,.2)";
const GRAIN_WIDTH = 0.35;
const STITCH_INK = "rgba(104,81,48,.32)";
const STITCH_DOTS = "rgba(255,243,207,.65)";
const SPAR_SHADOW = "#594930";

// The strokes a face clips to itself, in painting order: its hem, the spar
// shadows across it, then its grain or stitches and their dashes. `cap` is
// the line cap the face starts from.
function faceDecorations(face, z, cap) {
  const passes = [];
  if (face.hem)
    // The warm, translucent selvedge stays on the cloth. It follows the
    // bowed silhouette and cannot glow across a torn cell or the hull.
    passes.push({
      lines: [face.hem],
      style: "#ffdda6",
      alpha: face.edgeLight * 0.4,
      width: 1.2 + 0.6 / z,
      cap,
    });
  const shaded = face.shadows?.length > 0;
  if (shaded) {
    cap = "round";
    passes.push(
      {
        lines: face.shadows,
        style: SPAR_SHADOW,
        alpha: face.shadowAlpha * 0.3,
        width: 1.8 + 0.8 / z,
        cap,
      },
      {
        lines: face.shadows,
        style: SPAR_SHADOW,
        alpha: face.shadowAlpha,
        width: 0.8 + 0.4 / z,
        cap,
      },
    );
  }
  if (face.grain)
    passes.push({
      lines: [face.grain],
      style: GRAIN_INK,
      alpha: 1,
      width: GRAIN_WIDTH / z,
      cap,
    });
  else if (face.stitches?.length)
    passes.push(
      {
        lines: face.stitches,
        style: STITCH_INK,
        alpha: 1,
        width: 0.45 / z,
        cap,
      },
      {
        lines: face.stitches,
        style: STITCH_DOTS,
        alpha: 1,
        width: 0.45 / z,
        cap,
        dash: [0.55 / z, 1.25 / z],
      },
    );
  return passes;
}

// Enough sides for a round cap of this many screen pixels to stay within a
// small fraction of a pixel of a true circle.
const capSteps = (width, z) =>
  Math.max(2, Math.min(8, Math.ceil(width * z * 2)));

// Most faces only fill and outline, so they set their own style instead of
// saving the context. Grain, stitches, hems, and spar shadows stay inside
// their face: on a convex face, the part of each stroke inside it is filled
// directly, which is what clipping that stroke to the face would leave, so
// no clip is needed. Only a face that is not convex saves the context and
// clips; the cap and dash it changes end with it. Lines and outlines leave a
// round join behind, but every other stroke here is a lone segment with no
// join, so each face paints just as it would from the caller's state.
// Each decoration pass with any stroke left inside its face is one path of
// clipped stroke outlines, filled in the pass's style once its last outline
// is traced.
const decoration = { c: null, passes: null, open: -1 };

function traceDecoration(pass, points, count) {
  const { c } = decoration;
  if (pass !== decoration.open) {
    fillDecoration();
    c.beginPath();
    decoration.open = pass;
  }
  c.moveTo(points[0], points[1]);
  for (let index = 1; index < count; index++)
    c.lineTo(points[index * 2], points[index * 2 + 1]);
}

function fillDecoration() {
  const { c, passes, open } = decoration;
  if (open < 0) return;
  c.fillStyle = passes[open].style;
  c.globalAlpha = passes[open].alpha;
  c.fill();
  decoration.open = -1;
}

// Move to a polygon's first point and draw lines through the rest.
function tracePolygon(c, points) {
  for (let index = 0; index < points.length; index++)
    if (index) c.lineTo(points[index][0], points[index][1]);
    else c.moveTo(points[index][0], points[index][1]);
}

function paintFaces(c, faces, z) {
  faces.sort((a, b) => a.depth - b.depth || a.order - b.order);
  c.save();
  const cap = c.lineCap;
  // Strokes the caller dashes cannot be filled as plain outlines.
  const fillable = !c.getLineDash?.()?.length;
  for (const face of faces) {
    if (face.line) {
      const points = face.projected;
      c.beginPath();
      c.moveTo(points[0][0], points[0][1]);
      for (let index = 1; index < points.length; index++)
        c.lineTo(points[index][0], points[index][1]);
      c.strokeStyle = face.fill;
      c.lineJoin = "round";
      c.lineWidth = face.width / z;
      c.globalAlpha = face.opacity;
      c.stroke();
      continue;
    }
    c.beginPath();
    tracePolygon(c, face.projected);
    c.closePath();
    c.fillStyle = face.fill;
    c.globalAlpha = face.opacity;
    c.fill();
    c.globalAlpha = 1;
    if (face.outline) {
      c.strokeStyle = face.outline;
      c.lineWidth = (face.deck || face.grain ? 0.3 : 0.5) / z;
      c.lineJoin = "round";
      c.stroke();
    }
    const passes = faceDecorations(face, z, cap);
    if (!passes.length) continue;
    for (const pass of passes) pass.arcSteps = capSteps(pass.width, z);
    if (fillable) {
      decoration.c = c;
      decoration.passes = passes;
      decoration.open = -1;
      const filled = eachClippedStroke(passes, face.projected, traceDecoration);
      fillDecoration();
      decoration.c = decoration.passes = null;
      if (filled) {
        c.globalAlpha = 1;
        continue;
      }
    }
    // A face twisted out of convex shape clips its strokes instead.
    c.save();
    c.clip();
    for (const { lines, style, alpha, width, cap, dash } of passes) {
      c.beginPath();
      for (const [a, b] of lines) {
        c.moveTo(...a);
        c.lineTo(...b);
      }
      c.strokeStyle = style;
      c.globalAlpha = alpha;
      c.lineWidth = width;
      c.lineCap = cap;
      if (dash) c.setLineDash(dash);
      c.stroke();
    }
    c.restore();
  }
  c.restore();
}

function drawLine3d(c, a, b, heading, color, width, z, motion, alpha = 1) {
  c.save();
  strokeLine3d(c, a, b, heading, color, width, z, motion, alpha);
  c.restore();
}

// drawLine3d without a save and restore of its own, for runs of lines that
// the caller wraps in one: each line sets every property it strokes with.
function strokeLine3d(c, a, b, heading, color, width, z, motion, alpha = 1) {
  const pa = projectedPoint(a, heading, motion);
  const pb = projectedPoint(b, heading, motion);
  c.globalAlpha = alpha;
  c.strokeStyle = parchmentGrade(color);
  c.lineWidth = width / z;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(pa[0], pa[1]);
  c.lineTo(pb[0], pb[1]);
  c.stroke();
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
  const sailColor = cloth?.color || liveryOf(profile).sail;
  const patchColor = mixHex(sailColor, "#b99a68", 0.5);
  const faces = [];
  const fringes = [];
  const seams = [];
  const baseY = mast.y;
  const sails = Math.max(1, mast.sails);
  const addCloth = (vertices, panel = 0, cellGrid = grid) => {
    const center = vertices.reduce(
      (sum, vertex) =>
        sum.map((value, index) => value + vertex[index] / vertices.length),
      [0, 0, 0],
    );
    const layout =
      tear > 0
        ? tearLayout(seed * 7 + mastIndex * 131 + panel * 29, tear)
        : null;
    const size = layout ? SAIL_TEAR_GRID : cellGrid;
    const cells = layout ? layout.cells : clothCells.get(size);
    const top = Math.max(...vertices.map((point) => point[2]));
    for (let index = 0; index < vertices.length; index++) {
      const a = vertices[index];
      const b = vertices[(index + 1) % vertices.length];
      const wind = {
        x: response.x * (1 + motion.gust * 0.14),
        y: response.y * (1 + motion.gust * 0.14),
        time: motion.time,
        seed,
        panel,
        freeEdge: index > 0 && Math.min(a[2], b[2]) < top - 1,
        reducedMotion: motion.reducedMotion,
      };
      // Where each lattice point of this fan billows to, sampled once and
      // shared by the cells, hem, and seams that meet there.
      const lattice = [];
      const corner = (u, v) =>
        (lattice[u * (size + 1) + v] ??= sampleSailPoint(
          a,
          b,
          center,
          u / size,
          v / size,
          wind,
        ));
      cells.forEach((cell, cellIndex) => {
        if (layout?.torn.has(cellIndex)) return;
        // Carry the undeformed cloth's seam station as a vertex attribute.
        // Interpolating it keeps stitches sewn to the fabric as it billows.
        const material = cell.points.map(([u, v]) => [
          a[0] + (b[0] - a[0]) * (u / size) + (center[0] - a[0]) * (v / size),
          ...corner(u, v),
        ]);
        const patched =
          cloth?.patches > 0 &&
          isHonorPatchCell(
            cloth.patches,
            mastIndex,
            panel * 5 + index,
            cellIndex,
          );
        faces.push({
          vertices: material.map((point) => point.slice(1)),
          fill: patched ? patchColor : sailColor,
          cloth: true,
          hem:
            cell.points.filter(([, v]) => v === 0).length === 2
              ? cell.points
                  .filter(([, v]) => v === 0)
                  .map(([u]) => corner(u, 0))
              : null,
          stitches: sailStitchLines(material).map((line) =>
            line.map((point) => point.slice(1)),
          ),
          doubleSided: true,
        });
      });
      // A segmented hem follows the moving foot without exposing mesh edges.
      for (let station = 0; station < size; station++)
        seams.push([corner(station, 0), corner(station + 1, 0)]);
      if (layout) {
        for (const [start, end] of layout.fringes)
          fringes.push([corner(start[0], start[1]), corner(end[0], end[1])]);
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

  if (profile.rig === "lateen") {
    const yard = mast.yard;
    const lower = deckHeight(profile, baseY / profile.length) + 1;
    const peak = [0, baseY - 2, mast.height];
    const forward = [-yard * 0.28, baseY - 4, mast.height * 0.9];
    const aft = [yard * 0.9, baseY + 11, lower];
    addCloth([peak, forward, aft], mastIndex);
    return { faces, fringes, seams };
  }

  if (profile.rig === "gaff" || (profile.rig === "barque" && mastIndex === 2)) {
    const low = deckHeight(profile, baseY / profile.length) + 1;
    const top = [0, baseY - 1, mast.height];
    const peak = [mast.yard * 0.9, baseY + 5, mast.height * 0.8];
    const clew = [mast.yard * 0.72, baseY + 12, low];
    const tack = [-mast.yard * 0.22, baseY + 7, low];
    addCloth([top, peak, clew, tack], mastIndex);
    return { faces, fringes, seams };
  }

  for (let tier = 0; tier < sails; tier++) {
    const yard = mast.yard * (1 - tier * 0.08);
    const top = mast.height * (0.83 - tier * 0.22);
    const bottom = mast.height * (0.58 - tier * 0.22);
    const vertices = [
      [-yard * 0.5, baseY, top],
      [yard * 0.5, baseY, top],
      [yard * 0.44, baseY + 1.4, bottom],
      [-yard * 0.44, baseY + 1.4, bottom],
    ];
    addCloth(vertices, tier + mastIndex);
  }
  return { faces, fringes, seams };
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
function mastSpars(mast, profile, index) {
  const low = deckHeight(profile, mast.y / profile.length) + 1;
  if (profile.rig === "lateen")
    return [
      [
        [-mast.yard * 0.28, mast.y - 4, mast.height * 0.9],
        [mast.yard * 0.9, mast.y + 11, low],
      ],
    ];
  if (profile.rig === "gaff" || (profile.rig === "barque" && index === 2))
    return [
      [
        [0, mast.y - 1, mast.height],
        [mast.yard * 0.9, mast.y + 5, mast.height * 0.8],
      ],
      [
        [-mast.yard * 0.22, mast.y + 7, low],
        [mast.yard * 0.72, mast.y + 12, low],
      ],
    ];
  return Array.from({ length: mast.sails }, (_, tier) => {
    const yard = mast.yard * (1 - tier * 0.08);
    const height = mast.height * (0.83 - tier * 0.22);
    return [
      [-yard * 0.55, mast.y, height],
      [yard * 0.55, mast.y, height],
    ];
  });
}

function standingRigging(profile, z) {
  const lines = [];
  const add = (a, b) =>
    lines.push({
      vertices: [a, b],
      line: true,
      fill: "#514333",
      width: 0.35,
      opacity: 0.68,
    });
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

function strokeSegments3d(c, segments, heading, color, width, z, motion) {
  if (!segments.length) return;
  c.save();
  c.strokeStyle = color;
  c.lineWidth = width / z;
  c.lineCap = "round";
  c.beginPath();
  for (const [a, b] of segments) {
    c.moveTo(...projectedPoint(a, heading, motion));
    c.lineTo(...projectedPoint(b, heading, motion));
  }
  c.stroke();
  c.restore();
}

// Staggered butt joints break each deck plank into lengths of timber, and a
// framed hatch grating sits amidships. Each family is a single ink stroke.
function shipDeckLines(c, profile, heading, z, motion) {
  const joints = [];
  const stride = 5.4;
  for (let plank = 0; plank < 5; plank++) {
    const left = -1 + plank * 0.4 + 0.04;
    const right = left + 0.32;
    for (
      let y = -profile.length * 0.36 + ((plank * 2.3) % stride);
      y <= profile.length * 0.4;
      y += stride
    ) {
      const along = y / profile.length;
      const half = hullWidth(profile, along) * 0.86;
      const height = deckHeight(profile, along) + 0.05;
      joints.push([
        [half * left, y, height],
        [half * right, y, height],
      ]);
    }
  }
  strokeSegments3d(c, joints, heading, "rgba(74,48,28,.4)", 0.4, z, motion);

  const hatchY = profile.length * 0.03;
  const hatchSize = profile.beam * 0.25;
  const top = profile.deckHeight + 0.3;
  const corners = [
    [-hatchSize, hatchY - 1.4],
    [hatchSize, hatchY - 1.4],
    [hatchSize, hatchY + 1.4],
    [-hatchSize, hatchY + 1.4],
  ];
  const coaming = corners.map(([x, y], index) => [
    [x, y, top],
    [...corners[(index + 1) % 4], top],
  ]);
  const grating = [-0.5, 0, 0.5].map((across) => [
    [hatchSize * across, hatchY - 1.3, top],
    [hatchSize * across, hatchY + 1.3, top],
  ]);
  strokeSegments3d(c, grating, heading, "rgba(52,34,21,.65)", 0.45, z, motion);
  strokeSegments3d(c, coaming, heading, "#3e2817", 0.9, z, motion);
}

function drawHullDetails(c, profile, heading, z, motion, lighting) {
  const facingSide = Math.sin(heading) >= 0 ? 1 : -1;
  if (profile.guns) {
    // Square ports with red-ochre lids, cut into the sheer strake.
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
      c.beginPath();
      port.forEach(([px, py], index) =>
        index ? c.lineTo(px, py) : c.moveTo(px, py),
      );
      c.closePath();
      c.fillStyle = "#3a2a1c";
      c.fill();
      c.strokeStyle = "#8c3d26";
      c.lineWidth = 0.45 / z;
      c.stroke();
      drawLine3d(
        c,
        [x, y, middle - 0.05],
        [x + facingSide * 2.1, y, middle - 0.05],
        heading,
        "#2b2018",
        0.75,
        z,
        motion,
      );
    }
  }
  if (profile.outrigger) {
    for (const side of [-1, 1]) {
      const beam = side * (profile.beam + 5);
      drawLine3d(
        c,
        [side * profile.beam * 0.75, -profile.length * 0.12, 2],
        [beam, -profile.length * 0.12, 1.5],
        heading,
        "#4b321f",
        0.9,
        z,
        motion,
      );
      drawLine3d(
        c,
        [beam, -profile.length * 0.12, 1.5],
        [beam, profile.length * 0.3, 1.5],
        heading,
        "#4b321f",
        1.1,
        z,
        motion,
      );
      drawLine3d(
        c,
        [side * profile.beam * 0.75, profile.length * 0.22, 2],
        [beam, profile.length * 0.22, 1.5],
        heading,
        "#4b321f",
        0.9,
        z,
        motion,
      );
    }
  }
  for (let index = 0; index < profile.cargo; index++) {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = (column ? 1 : -1) * profile.beam * 0.23;
    const y = profile.length * (0.1 + row * 0.1);
    const size = profile.beam * 0.24;
    const faces = boxFaces(
      x - size,
      x + size,
      y - 1.2,
      y + 1.2,
      profile.deckHeight + 0.12,
      profile.deckHeight + 2.2,
      {
        top: index % 2 ? "#9c7647" : "#8d6a3f",
        bow: "#634127",
        stern: "#563822",
        port: "#6b462a",
        starboard: "#7d5633",
      },
    );
    paintFaces(
      c,
      faces
        .map((face, order) => worldFace(face, heading, order, motion, lighting))
        .filter(Boolean),
      z,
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
function sheerLines(sheer, color, cap) {
  // Each side runs bow to stern as one polyline; the last crosses the transom.
  const across = (points) => [points[0].at(-1), points[1].at(-1)];
  const runs = [
    ...sheer.rail.map((rail, side) => [rail, sheer.band[side]]),
    [across(sheer.rail), across(sheer.band)],
  ];
  return runs.flatMap(([rail, band]) => [
    {
      vertices: band,
      line: true,
      fill: color,
      width: 1.05,
      opacity: 0.92,
      depthBias: 0.6,
    },
    {
      vertices: rail,
      line: true,
      fill: "#2a1a10",
      width: 0.95,
      opacity: 0.9,
      depthBias: 0.6,
    },
    {
      vertices: rail.map(([x, y, height]) => [x, y, height + 0.12]),
      line: true,
      fill: cap,
      width: 0.4,
      opacity: 0.9,
      depthBias: 0.6,
    },
  ]);
}

// Larger vessels carry a glazed stern gallery across the aft cabin wall.
function sternWindows(profile, cabin) {
  const count = { high: 4, survey: 3, small: 2 }[profile.cabin] ?? 0;
  if (!count) return [];
  const y = cabin.end + 0.06;
  const span = cabin.width * 0.82;
  const width = (span * 2) / count;
  return Array.from({ length: count }, (_, index) => {
    const left = -span + width * index + width * 0.2;
    const right = left + width * 0.6;
    return {
      vertices: [
        [left, y, cabin.base + cabin.height * 0.72],
        [right, y, cabin.base + cabin.height * 0.72],
        [right, y, cabin.base + cabin.height * 0.38],
        [left, y, cabin.base + cabin.height * 0.38],
      ],
      fill: "#c49a56",
      outline: "#2e1c11",
      glow: true,
    };
  });
}

// Square-rigged lower masts carry a fighting top where the topmast steps.
function mastTops(profile) {
  if (profile.rig !== "square" && profile.rig !== "barque") return [];
  return profile.masts
    .filter((_, index) => profile.rig === "square" || index < 2)
    .flatMap((mast) => {
      const height = mast.height * 0.6;
      return boxFaces(
        -1.5,
        1.5,
        mast.y - 1.4,
        mast.y + 0.9,
        height,
        height + 0.45,
        {
          top: "#8f6337",
          bow: "#4a2f1c",
          stern: "#3f2818",
          port: "#4a2f1c",
          starboard: "#5a3a22",
        },
      );
    });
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
    let area = 0;
    for (let index = 0; index < polygon.length; index++) {
      const next = polygon[(index + 1) % polygon.length];
      area = area + polygon[index][0] * next[1] - next[0] * polygon[index][1];
    }
    if (area < 0) polygon.reverse();
    // This path is only filled, and a fill closes every subpath itself. An
    // explicit closePath would cost more each time: Chromium measures the
    // whole path so far on every call.
    for (let index = 0; index < polygon.length; index++) {
      const [x, y] = polygon[index];
      if (index) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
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
  const cabinStart = profile.length * 0.17;
  const cabinEnd = profile.length * 0.43;
  const cabinWidth = profile.beam * (profile.cabin === "high" ? 0.62 : 0.48);
  const cabinHeight =
    profile.cabin === "high"
      ? 7.5
      : profile.cabin === "survey"
        ? 5.4
        : profile.cabin === "tiny"
          ? 2.8
          : 4.1;
  const structures = boxFaces(
    -cabinWidth,
    cabinWidth,
    cabinStart,
    cabinEnd,
    deckHeight(profile, 0.3) + 0.1,
    deckHeight(profile, 0.3) + cabinHeight,
    cabinColors(liveryOf(profile)),
  );
  // Carracks raise a forecastle over the bow to match their high stern.
  if (profile.forecastle) {
    const half = hullWidth(profile, -0.36) * 0.78;
    const base = deckHeight(profile, -0.36) + 0.1;
    structures.push(
      ...boxFaces(
        -half,
        half,
        -profile.length * 0.44,
        -profile.length * 0.28,
        base,
        base + 2.7,
        cabinColors(liveryOf(profile)),
      ),
    );
  }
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
    lines.push(...mastSpars(mast, profile, index));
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
  const faces = [
    ...hull,
    ...structures,
    ...sternWindows(profile, {
      end: cabinEnd,
      width: cabinWidth,
      base: deckHeight(profile, 0.3) + 0.1,
      height: cabinHeight,
    }),
    ...mastTops(profile),
    ...sheerLines(hull.sheer, color, liveryOf(profile).cap),
    ...sails.flatMap((sail) => sail.faces),
    ...standingRigging(profile, z),
  ]
    .map((face, order) =>
      worldFace(face, heading, order, motion, lighting, spars),
    )
    .filter(Boolean);
  drawCastShadow(c, faces, hull.sheer, castSpars, heading, motion, lighting);
  paintFaces(c, faces, z);

  // Moving hems hold the silhouette together; ragged threads border the real
  // gaps in damaged cloth without filling those holes back in.
  {
    c.save();
    for (const sail of sails) {
      for (const [a, b] of sail.seams)
        if (livery?.bordered)
          strokeLine3d(c, a, b, heading, color, 0.95, z, motion, 0.92);
        else
          strokeLine3d(c, a, b, heading, "rgba(70,49,29,.75)", 0.3, z, motion);
      for (const [a, b] of sail.fringes)
        strokeLine3d(
          c,
          a,
          b,
          heading,
          "rgba(58,40,24,.85)",
          0.55,
          z,
          motion,
          0.9,
        );
    }
    c.restore();
  }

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

  // The raised stern works as a quarterdeck; a rail and cabin windows make
  // the larger merchant hulls read clearly even at chart scale.
  const railY = profile.length * 0.39;
  const railZ = deckHeight(profile, 0.39) + cabinHeight + 0.45;
  c.save();
  strokeLine3d(
    c,
    [-cabinWidth, railY, railZ],
    [cabinWidth, railY, railZ],
    heading,
    "#3f291a",
    0.9,
    z,
    motion,
  );
  for (const side of [-1, 1]) {
    const xSide = side * cabinWidth * 0.74;
    for (const yWindow of [profile.length * 0.23, profile.length * 0.32]) {
      strokeLine3d(
        c,
        [xSide, yWindow, deckHeight(profile, 0.3) + cabinHeight * 0.43],
        [xSide, yWindow, deckHeight(profile, 0.3) + cabinHeight * 0.64],
        heading,
        "#39271b",
        1.2,
        z,
        motion,
      );
    }
    // Small rail caps catch the shared scene light, without metallic outlines.
    strokeLine3d(
      c,
      [side * cabinWidth, railY - 0.6, railZ + 0.12],
      [side * cabinWidth, railY + 0.6, railZ + 0.12],
      heading,
      litPigment(honors?.gilded ? "#e2b54a" : "#c39b55", [0, 0, 1], lighting),
      0.8,
      z,
      motion,
      0.85,
    );
  }
  c.restore();
  shipDeckLines(c, profile, heading, z, motion);
  if (isPlayer && crew > 0.02)
    drawDeckCrew(c, profile, heading, z, motion, crew);
  drawHullDetails(c, profile, heading, z, motion, lighting);
  if ((livery?.figurehead && livery.figurehead !== "none") || honors?.gilded)
    drawFigurehead(c, profile, heading, z, motion, lighting, {
      kind: livery?.figurehead || "none",
      gilded: Boolean(honors?.gilded),
      trim: color,
    });

  // Standing rigging and bowsprit give the model a readable three dimensional
  // silhouette. Cloth and its seams share a curved, wind-driven surface.
  c.save();
  if (hasBowsprit(profile)) {
    const [heel, tip] = bowsprit(profile);
    strokeLine3d(c, heel, tip, heading, "#3a2618", 1.1, z, motion);
    strokeLine3d(
      c,
      heel.map((v, axis) => v + (axis === 2 ? 0.3 : 0)),
      tip.map((v, axis) => v + (axis === 2 ? 0.3 : 0)),
      heading,
      litPigment("#c39b5e", [0, 0, 1], lighting),
      0.35,
      z,
      motion,
      0.85,
    );
  }
  for (const [index, mast] of profile.masts.entries()) {
    const base = deckHeight(profile, mast.y / profile.length) + 0.6;
    const top = [0, mast.y, mast.height];
    const cap = [0, mast.y, mast.height * 0.62];
    // Lower masts are stout; the topmasts above the cap taper to the truck.
    strokeLine3d(
      c,
      [0, mast.y, base],
      cap,
      heading,
      "#2f2015",
      1.45,
      z,
      motion,
    );
    strokeLine3d(c, cap, top, heading, "#352519", 0.85, z, motion);
    strokeLine3d(
      c,
      [-0.75, mast.y, base + 1.3],
      [0.75, mast.y, base + 1.3],
      heading,
      litPigment("#c39b55", [0, 0, 1], lighting),
      0.7,
      z,
      motion,
      0.8,
    );
    strokeLine3d(
      c,
      [-0.35, mast.y, base + 1],
      [-0.25, mast.y, mast.height - 1],
      heading,
      litPigment("#c49a5c", [-1, 0, 0.4], lighting),
      0.45,
      z,
      motion,
      0.85,
    );
    for (const [a, b] of mastSpars(mast, profile, index)) {
      strokeLine3d(c, a, b, heading, "#3b2819", 0.95, z, motion);
      strokeLine3d(
        c,
        a.map((v, axis) => v + (axis === 2 ? 0.25 : 0)),
        b.map((v, axis) => v + (axis === 2 ? 0.25 : 0)),
        heading,
        litPigment("#bd9a62", [0, 0, 1], lighting),
        0.3,
        z,
        motion,
        0.8,
      );
    }
  }
  c.restore();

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
  c.fillStyle = parchmentGrade(color, FLAG_GRADE);
  c.fill();
  c.strokeStyle = isPlayer ? "#f3d58f" : "#3d2618";
  c.lineWidth = (isPlayer ? 0.9 : 0.55) / z;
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
  const sampled = sampleShipMotion({
    time: clock,
    ...environment,
    windStrength,
  });
  // The point of sail heels her to leeward and throws more spray at speed.
  const sail = environment.sail || null;
  const motion = {
    ...sampled,
    roll: sampled.roll + (sail?.heel ?? 0),
    spray: sampled.spray + (sail?.spray ?? 0) * 0.9,
    wake: sampled.wake * (1 + (sail?.spray ?? 0) * 0.35),
    surge: sail?.spray ?? 0,
    // Deck hands sample the same frozen clock the hull does.
    time: environment.reducedMotion ? 0 : clock,
    reducedMotion: environment.reducedMotion,
  };
  const response = vesselSailResponse(environment.sailKey || damageKey || c, {
    ...environment,
    angle,
    windAngle,
    windStrength,
    luff: sail?.luff ?? 0,
    strain: sail?.strain ?? 0,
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
