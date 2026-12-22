import {
  seasonAtDay,
  seasonalAppearance,
  seasonalSeaPalette,
} from "./core/seasons.js";
import { createMountainShadowRendering } from "./mountain-shadow-rendering.js";
import { PORT_NAMES, LAND_NAMES } from "./names.js";
import {
  createWrappedPolygonLookup,
  polygonCentroid,
} from "./core/geometry.js";
import { unwrapPath } from "./core/routes.js";
import { portEvolution } from "./core/regional.js";
import { MAP_TILT_TAN } from "./core/projection.js";
import { mulberry32 } from "./core/math.js";
import { createRenderCadence, RENDER_LANES } from "./core/render-quality.js";
import {
  planLightningBolt,
  skyFlashAlpha,
  taperedOutline,
} from "./core/lightning.js";
import { coastFaceDepth } from "./core/seascape.js";
import { sheetRects, touchesRects } from "./core/sheet-window.js";
import { LIGHT_DIRECTION } from "./core/lighting.js";
import {
  COMPASS_HUB_RATIO,
  COMPASS_ROSES,
  TITLE_CARTOUCHE,
  WIND_ROSE_NAMES,
  cartoucheInscription,
  createRhumbWeb,
  edgeDepthAt,
  fitLetteringSize,
  foxingClusters,
  islandTint,
  rhumbInk,
  rhumbRayAngles,
  tatteredEdge,
  tidelineRingPoints,
  tidelines,
  waxDrops,
} from "./core/chart-decor.js";
import { createRadialStamp } from "./radial-stamp.js";
import { drawParchmentShoal } from "./shoal-rendering.js";
import { GRAPHICS_PROFILES } from "./core/graphics-quality.js";
import { weatherAppearance } from "./core/weather.js";
import {
  fogBankThinning,
  fogClearing,
  weatherLight,
} from "./core/weather-light.js";
import { planTerrainIllustration, terrainBiome } from "./core/terrain.js";
import {
  drawTerrainIllustration,
  terrainPalette,
  seasonalLandColor,
} from "./terrain-rendering.js";
import { drawRiverMouths, drawRiverSediment } from "./river-rendering.js";
import { createTerrainDetailRendering } from "./sculpted-terrain-rendering.js";
import { planShoreline, shorelineOutline } from "./core/shoreline.js";
import {
  drawCoastalWater,
  drawCoastalFaces,
  drawCoastalLand,
} from "./shoreline-rendering.js";
export {
  drawMerchantShip,
  drawShip,
  shipDrawProfile,
} from "./ship-rendering.js";
import {
  lands,
  ports,
  roughSeas,
  seaRegionLabels,
  worldCurrents,
  worldMonsters,
  worldShoals,
} from "./world-data.js";

const REGIONAL_PIGMENTS = [
  "#aa6446",
  "#5f8279",
  "#8c7452",
  "#6f7890",
  "#876b84",
  "#7d885b",
];

export function portAccentColor(port) {
  if (port.home) return "#bb8544";
  const region = port.land || port.realm || port.name;
  let hash = 0;
  for (const character of region)
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return REGIONAL_PIGMENTS[hash % REGIONAL_PIGMENTS.length];
}

// Cache for viewport calculations to avoid redundant math operations
const viewportCache = {
  lastCameraX: 0,
  lastCameraY: 0,
  lastZoom: 0,
  lastViewportWidth: 0,
  lastViewportHeight: 0,
  lastWorldWidth: 0,
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
  dirty: true,

  update(cameraX, cameraY, viewportWidth, viewportHeight, zoom, worldWidth) {
    if (
      this.dirty ||
      Math.abs(this.lastCameraX - cameraX) > 1 ||
      Math.abs(this.lastCameraY - cameraY) > 1 ||
      Math.abs(this.lastZoom - zoom) > 0.01 ||
      this.lastViewportWidth !== viewportWidth ||
      this.lastViewportHeight !== viewportHeight ||
      this.lastWorldWidth !== worldWidth
    ) {
      this.lastCameraX = cameraX;
      this.lastCameraY = cameraY;
      this.lastZoom = zoom;
      this.lastViewportWidth = viewportWidth;
      this.lastViewportHeight = viewportHeight;
      this.lastWorldWidth = worldWidth;

      const visibleHalfWidth = viewportWidth / (2 * zoom);
      const visibleHalfHeight = viewportHeight / (2 * zoom);

      this.left = cameraX - visibleHalfWidth;
      this.right = cameraX + visibleHalfWidth;
      this.top = cameraY - visibleHalfHeight;
      this.bottom = cameraY + visibleHalfHeight;
      this.dirty = false;
    }
  },

  checkCircle(x, y, radius, cameraX, worldWidth) {
    const wrappedX = x + Math.round((cameraX - x) / worldWidth) * worldWidth;
    return (
      wrappedX + radius >= this.left &&
      wrappedX - radius <= this.right &&
      y + radius >= this.top &&
      y - radius <= this.bottom
    );
  },
};

export function wrappedCircleIntersectsViewport(
  x,
  y,
  radius,
  cameraX,
  cameraY,
  viewportWidth,
  viewportHeight,
  zoom,
  worldWidth,
) {
  viewportCache.update(
    cameraX,
    cameraY,
    viewportWidth,
    viewportHeight,
    zoom,
    worldWidth,
  );
  return viewportCache.checkCircle(x, y, radius, cameraX, worldWidth);
}

export function createRoughSeaParticles(seas, isOnLand) {
  return seas.map((sea, seaIndex) => {
    const rnd = mulberry32(9300 + seaIndex * 131);
    const particles = [];
    const count = Math.round(22 * sea.strength);
    for (let i = 0; i < count; i++) {
      const baseX = (rnd() - 0.5) * sea.rx * 1.75;
      const baseY = (rnd() - 0.5) * sea.ry * 1.75;
      const speed = 0.00042 + rnd() * 0.0002;
      const phaseOffset = rnd() * Math.PI * 2;
      const swell = 4 + rnd() * 7;
      const scale = 0.7 + rnd() * 0.7;
      const rotation = sea.angle + (rnd() - 0.5) * 0.24;
      if (!isOnLand(sea.x + baseX, sea.y + baseY))
        particles.push({
          baseX,
          baseY,
          phaseOffset,
          rotation,
          scale,
          speed,
          swell,
        });
    }
    return particles;
  });
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp255(v) {
  return (v < 0 ? 0 : v > 255 ? 255 : v) | 0;
}

const lightningState = {
  nextStrike: 0,
  flashUntil: 0,
  boltX: 0,
  boltSeed: 0,
  boltKey: "",
  bolt: null,
  nextFlicker: 0,
  flickerUntil: 0,
};
let sheetLightGradient = null;
// 0..1 brightness of the current lightning strike at `time` (the same clock
// passed to drawWeatherEffects), for post-processing that blooms the flash.
export function lightningFlashLevel(time) {
  const remain = (lightningState.flashUntil - time) / 240;
  return remain > 0 ? Math.min(1, remain) : 0;
}
let sheetLightSize = "";

// Deterministic, allocation-free pseudo-random in [0, 1) keyed by (index, salt)
// so cloud, fog, and rain particles keep stable shapes across frames.
function weatherRand(i, salt = 0) {
  let t = Math.imul((i | 0) + Math.imul(salt | 0, 2654435761), 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// At most 28 clouds with four puffs each. Retint a puff's stamp only when
// its pigment changes; motion and thickness use transforms and globalAlpha.
// Pigment follows the storm in 1/64 steps (about 1.5 levels of grey each),
// and a step retints a few stamps per frame rather than every puff at once.
const cloudPuffStyles = Array.from({ length: 28 * 4 }, () => ({
  rgb: "",
  tone: null,
  stamp: null,
}));
const DAY_WEATHER_LIGHT = weatherLight(null);
const CLOUD_TONE_STEPS = 64;
const CLOUD_RETINTS_PER_FRAME = 16;
// A puff is a billowing cloud mass rather than a single radial blob: many
// soft lobes cluster around an uneven spine, small bites fray the rim, and
// each lobe is lit at its crown so the crevices between them read as shade.
// A few neutral masses are baked once; every puff retints a copy of one.
const CLOUD_MASS_WIDTH = 256;
const CLOUD_MASS_HEIGHT = 160;
const CLOUD_MASS_VARIANTS = 8;
// How much wider a mass is drawn than the puff radius it stands for: the
// lobes fill about three quarters of the texture and fade out at the rim.
const CLOUD_MASS_SCALE = 1.3;
const CLOUD_MASS_ASPECT = CLOUD_MASS_HEIGHT / CLOUD_MASS_WIDTH;
const cloudMasses = [];
const CLOUD_LOBE_STOPS = [
  [0, "rgba(255,255,255,1)"],
  [0.45, "rgba(255,255,255,0.85)"],
  [0.75, "rgba(255,255,255,0.35)"],
  [1, "rgba(255,255,255,0)"],
];
const CLOUD_CROWN_STOPS = [
  [0, "rgba(255,255,255,0.95)"],
  [0.6, "rgba(255,255,255,0.35)"],
  [1, "rgba(255,255,255,0)"],
];
const CLOUD_BITE_STOPS = [
  [0, "rgba(0,0,0,0.55)"],
  [1, "rgba(0,0,0,0)"],
];

function fillSoftDisc(c, x, y, radius, stops) {
  const gradient = c.createRadialGradient(x, y, 0, x, y, radius);
  for (const [position, color] of stops) gradient.addColorStop(position, color);
  c.fillStyle = gradient;
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.fill();
}

function cloudMass(variant) {
  if (cloudMasses[variant]) return cloudMasses[variant];
  const canvas = document.createElement("canvas");
  canvas.width = CLOUD_MASS_WIDTH;
  canvas.height = CLOUD_MASS_HEIGHT;
  const c = canvas.getContext("2d");
  const w = CLOUD_MASS_WIDTH;
  const h = CLOUD_MASS_HEIGHT;
  const salt = 200 + variant * 7;
  let seed = 0;
  const rand = (offset = 0) => weatherRand(seed++, salt + offset);
  const lobes = [];
  // An uneven spine of large lobes gives each mass its own silhouette.
  const core = 5 + Math.floor(rand() * 3);
  const tilt = (rand() - 0.5) * 0.3;
  for (let i = 0; i < core; i++) {
    const along = i / (core - 1) - 0.5;
    const r = h * (0.2 + rand() * 0.11) * (1 - Math.abs(along) * 0.45);
    lobes.push([
      w / 2 + along * w * 0.52 + (rand() - 0.5) * w * 0.05,
      h / 2 + along * w * tilt + (rand() - 0.5) * h * 0.18,
      r,
    ]);
  }
  // Smaller billows scallop the rim of the elliptical body.
  const billows = 16 + Math.floor(rand() * 6);
  for (let i = 0; i < billows; i++) {
    const angle = (i / billows) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    const reach = 0.72 + rand() * 0.28;
    const r = h * (0.08 + rand() * 0.09);
    lobes.push([
      w / 2 + Math.cos(angle) * (w * 0.36 - r) * reach,
      h / 2 + Math.sin(angle) * (h * 0.34 - r) * reach,
      r,
    ]);
  }
  for (const [x, y, r] of lobes) fillSoftDisc(c, x, y, r, CLOUD_LOBE_STOPS);
  // Soft bites fray the rim so no puff keeps a smooth outline.
  c.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 14; i++) {
    const angle = rand() * Math.PI * 2;
    const reach = 0.9 + rand() * 0.25;
    fillSoftDisc(
      c,
      w / 2 + Math.cos(angle) * w * 0.34 * reach,
      h / 2 + Math.sin(angle) * h * 0.32 * reach,
      h * (0.05 + rand() * 0.07),
      CLOUD_BITE_STOPS,
    );
  }
  // Neutral shade in the crevices, lit crowns on every lobe.
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = "rgb(178,178,182)";
  c.fillRect(0, 0, w, h);
  for (const [x, y, r] of lobes)
    fillSoftDisc(c, x - r * 0.18, y - r * 0.22, r * 0.85, CLOUD_CROWN_STOPS);
  c.globalCompositeOperation = "source-over";
  cloudMasses[variant] = canvas;
  return canvas;
}

// Paints `mass` into `stamp` multiplied by a pigment: the lit crowns take
// the colour and the crevices a shade of it, with the mass's own alpha.
function tintCloudMass(stamp, mass, rgb) {
  const c = stamp.getContext("2d");
  c.save();
  c.globalCompositeOperation = "copy";
  c.drawImage(mass, 0, 0);
  c.globalCompositeOperation = "multiply";
  c.fillStyle = `rgb(${rgb})`;
  c.fillRect(0, 0, stamp.width, stamp.height);
  c.globalCompositeOperation = "destination-in";
  c.drawImage(mass, 0, 0);
  c.restore();
}

function createCloudStamp() {
  const stamp = document.createElement("canvas");
  stamp.width = CLOUD_MASS_WIDTH;
  stamp.height = CLOUD_MASS_HEIGHT;
  return stamp;
}

// A grey veil of slanted streaks hangs under the heaviest clouds so a squall
// reads as rain falling from them, not just darker sky. Baked once.
let rainCurtainStamp;
function rainCurtain() {
  if (rainCurtainStamp) return rainCurtainStamp;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const c = canvas.getContext("2d");
  c.fillStyle = "rgba(86,98,114,0.45)";
  c.fillRect(0, 0, 128, 256);
  c.lineCap = "round";
  for (let i = 0; i < 90; i++) {
    const x = weatherRand(i, 61) * 128;
    const y = weatherRand(i, 62) * 200 - 20;
    const length = 60 + weatherRand(i, 63) * 110;
    c.strokeStyle = `rgba(74,86,104,${0.2 + weatherRand(i, 64) * 0.35})`;
    c.lineWidth = 1.5 + weatherRand(i, 65) * 2.5;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x, y + length);
    c.stroke();
  }
  // Fade in under the cloud, trail off toward the sea, feather the sides.
  c.globalCompositeOperation = "destination-in";
  const down = c.createLinearGradient(0, 0, 0, 256);
  down.addColorStop(0, "rgba(0,0,0,0)");
  down.addColorStop(0.18, "rgba(0,0,0,1)");
  down.addColorStop(0.55, "rgba(0,0,0,0.7)");
  down.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = down;
  c.fillRect(0, 0, 128, 256);
  const across = c.createLinearGradient(0, 0, 128, 0);
  across.addColorStop(0, "rgba(0,0,0,0)");
  across.addColorStop(0.3, "rgba(0,0,0,1)");
  across.addColorStop(0.7, "rgba(0,0,0,1)");
  across.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = across;
  c.fillRect(0, 0, 128, 256);
  rainCurtainStamp = canvas;
  return canvas;
}

// Clouds that need stamps of their own get them a few at a time, so the
// frame on which a sky clouds over (two dozen clouds at once in a storm)
// does not create every canvas at once. A cloud waits, unseen, until it has
// all its stamps. `cloudsLeftWaiting` counts the paints that left one
// waiting, and keeps the soft weather layer repainting until none is.
const NEW_CLOUDS_PER_FRAME = 4;
let cloudsLeftWaiting = 0;

// Paper grain marks in the parchment base, painted in batches so a sliced
// seasonal bake can pause between them.
const PARCHMENT_GRAIN = 26000;
const GRAIN_BATCH = 6500;
let cloudShadowStamp;
const fogBankStamps = [];
let coastalFogStamp = null;
let stormFrontStamp;
let sunbreakStamp;
let sunbeamStamp;

const STORM_FRONT_MASSES = 9;
const stormFrontMasses = [];
// The front's masses share its slate pigment, painted flat over the mass's
// alpha so the wall stays dark and even.
function stormFrontMass(variant) {
  if (stormFrontMasses[variant]) return stormFrontMasses[variant];
  const stamp = createCloudStamp();
  const c = stamp.getContext("2d");
  c.drawImage(cloudMass(variant + 4), 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = "rgb(30,43,60)";
  c.fillRect(0, 0, stamp.width, stamp.height);
  c.globalCompositeOperation = "source-over";
  stormFrontMasses[variant] = stamp;
  return stamp;
}

// Paints the eight cloud masses during start-up rather than on the first
// cloudy frame, where they would take longer than the rest of it. Drawing
// each once onto a scratch pixel makes the browser rasterize it now: a
// canvas's drawing is otherwise left until something first reads it.
export function prepareWeatherArt() {
  const scratch = document.createElement("canvas");
  scratch.width = scratch.height = 1;
  const c = scratch.getContext("2d");
  for (let variant = 0; variant < CLOUD_MASS_VARIANTS; variant++)
    c.drawImage(cloudMass(variant), 0, 0, 1, 1);
}

function drawStormFront(c, front, windAngle, vw, vh, time) {
  if (!front || front.storm <= 0.01 || front.cloud <= 0.01) return;
  stormFrontStamp ||= createRadialStamp({
    size: 256,
    stops: [
      [0, "rgba(25,39,59,1)"],
      [0.55, "rgba(38,52,68,.65)"],
      [1, "rgba(38,52,68,0)"],
    ],
  });
  const span = Math.hypot(vw, vh);
  c.save();
  c.translate(vw / 2, vh / 2);
  c.rotate(windAngle);
  c.globalAlpha *= front.cloud * front.storm * 0.24;
  const frontAlpha = c.globalAlpha;
  // One connected bank advances from the windward edge. Uneven scallops and
  // a broad transparent falloff leave a readable clear side of the front.
  const advance = -span * (0.72 - front.storm * 0.65);
  for (let i = 0; i < 6; i++) {
    const drift = Math.sin(time * 0.00012 + i * 1.7) * 22;
    const radius = span * (0.42 + weatherRand(i, 91) * 0.1);
    c.drawImage(
      stormFrontStamp,
      advance + drift - radius,
      (i / 5 - 0.5) * span - radius * 0.65,
      radius * 2,
      radius * 1.3,
    );
  }
  // Billowing masses break up the bank's leading edge, so the front arrives
  // as a ragged wall of cloud rather than a few overlapping washes.
  for (let i = 0; i < STORM_FRONT_MASSES; i++) {
    const width = span * (0.22 + weatherRand(i, 93) * 0.1);
    const height = width * CLOUD_MASS_ASPECT;
    const drift = Math.sin(time * 0.00012 + i * 2.3) * 18;
    const along = (i / (STORM_FRONT_MASSES - 1) - 0.5) * span * 1.1;
    const lead = span * (0.36 + weatherRand(i, 94) * 0.1);
    c.globalAlpha = frontAlpha * (1.4 + weatherRand(i, 95) * 0.8);
    c.drawImage(
      stormFrontMass(i % 4),
      advance + drift + lead - width / 2,
      along + (weatherRand(i, 96) - 0.5) * span * 0.08 - height / 2,
      width,
      height,
    );
  }
  c.restore();
}

function drawSunbreak(c, strength, daylight, vw, vh, time) {
  const light = strength * daylight;
  if (light <= 0.01) return;
  sunbreakStamp ||= createRadialStamp({
    size: 256,
    stops: [
      [0, "rgba(255,234,171,1)"],
      [0.5, "rgba(255,238,192,.35)"],
      [1, "rgba(255,238,192,0)"],
    ],
  });
  sunbeamStamp ||= createRadialStamp({
    size: 256,
    stops: [
      [0, "rgba(255,241,193,1)"],
      [0.5, "rgba(255,241,193,.6)"],
      [1, "rgba(255,241,193,0)"],
    ],
  });
  c.save();
  c.globalCompositeOperation = "screen";
  c.globalAlpha *= light * 0.28;
  const opening = vw * 0.68 + Math.sin(time * 0.00008) * vw * 0.025;
  for (let i = 0; i < 3; i++) {
    // Stretched falloffs give each shaft soft edges and a tapered end.
    c.save();
    c.translate(opening + (i - 1) * vw * 0.16 - vw * 0.2, vh * 0.46);
    c.rotate(Math.atan2(vw * (0.28 + i * 0.035), vh));
    c.drawImage(sunbeamStamp, -vw * 0.055, -vh * 0.85, vw * 0.11, vh * 1.7);
    c.restore();
  }
  c.drawImage(sunbreakStamp, opening - vw * 0.65, -vh * 0.2, vw, vh * 1.4);
  c.restore();
}

// Gives waiting clouds their stamps, within this frame's allowance, and
// brings each puff's pigment to the storm's tone and the time of day.
function tintCloudPuffs(count, tone, light) {
  // A puff's pigment depends on the storm tone and on the time of day.
  const toneKey = `${tone}|${light.key}`;
  const stormLightBoost = tone * 0.12;
  const fairLightBoost = (1 - tone) * 0.58;
  const stormTint = tone > 0.4 ? 8 : 0;
  const [lr, lg, lb] = light.cloudTint;
  let retints = CLOUD_RETINTS_PER_FRAME;
  let newClouds = NEW_CLOUDS_PER_FRAME;
  let waiting = false;
  for (let i = 0; i < count; i++) {
    const puffs = i % 3 === 2 ? 4 : 3;
    if (!cloudPuffStyles[i * 4].stamp) {
      if (newClouds === 0) {
        waiting = true;
        continue;
      }
      newClouds--;
      for (let j = 0; j < puffs; j++)
        cloudPuffStyles[i * 4 + j].stamp = createCloudStamp();
    }
    // Per-cloud lightness: storms skew dark, fair weather skews bright, and
    // every cloud varies across the full dark-to-light range.
    const baseLight = clamp01(
      stormLightBoost + fairLightBoost + (weatherRand(i, 7) - 0.5) * 0.7,
    );
    for (let j = 0; j < puffs; j++) {
      const styleIndex = i * 4 + j;
      const style = cloudPuffStyles[styleIndex];
      // A puff that has never been tinted must be, whatever the budget.
      if (style.tone === toneKey || (style.tone !== null && retints-- <= 0))
        continue;
      style.tone = toneKey;
      const puffLight = clamp01(
        baseLight + (weatherRand(i * 7 + j, 12) - 0.5) * 0.4,
      );
      const val = (45 + puffLight * 205) * light.cloudValue;
      const tint = (weatherRand(i * 5 + j, 13) - 0.5) * 18;
      const cr = clamp255(val + tint + lr);
      const cg = clamp255(val + tint * 0.5 + lg);
      const cb = clamp255(val - tint * 0.3 + stormTint + lb);
      const rgb = `${cr},${cg},${cb}`;
      if (style.rgb === rgb) continue;
      // The masses never change. Retint a copy instead of rebuilding
      // gradients or resizing a texture as the storm evolves.
      tintCloudMass(
        style.stamp,
        cloudMass(styleIndex % CLOUD_MASS_VARIANTS),
        rgb,
      );
      style.rgb = rgb;
    }
  }
  if (waiting) cloudsLeftWaiting++;
}

function drawWeatherClouds(
  c,
  cloud,
  storm,
  windAngle,
  windStrength,
  vw,
  vh,
  time,
  cullOffscreen = false,
  particleScale = 1,
  light = DAY_WEATHER_LIGHT,
  rain = 0,
) {
  if (cloud <= 0.01) return;
  const count = Math.round((8 + cloud * 9 + storm * 11) * particleScale);
  // Clouds roll across the whole screen with the wind — fast enough to read
  // as motion even when the wind blows mostly north/south, and over the
  // player's circle of visibility rather than only at the horizon.
  const rollDir = Math.cos(windAngle) >= 0 ? 1 : -1;
  const rollSpeed = 0.022 + windStrength * 0.05 + storm * 0.05;
  const sway = Math.sin(windAngle);
  c.save();
  c.rotate(windAngle);
  const cos = Math.cos(-windAngle);
  const sin = Math.sin(-windAngle);

  tintCloudPuffs(
    count,
    Math.round(storm * CLOUD_TONE_STEPS) / CLOUD_TONE_STEPS,
    light,
  );
  const cloudAlphaFactor = (0.55 + cloud * 0.5) * (0.7 + storm * 0.5);
  const baseAlpha = c.globalAlpha;
  // Curtains need both a storm and falling rain, and slant like the drops.
  const curtainRain = clamp01(storm * rain * 1.2);
  const curtainSlant =
    (Math.cos(windAngle) * (6 + windStrength * 7 + rain * 6)) /
    (11 + rain * 16);

  for (let i = 0; i < count; i++) {
    // A cloud still waiting for its stamps stays out of the sky.
    if (!cloudPuffStyles[i * 4].stamp) continue;
    const layer = i % 3; // 0 far .. 2 near — nearer banks loom larger
    const speed = rollSpeed * (0.45 + layer * 0.45 + weatherRand(i, 1) * 0.5);
    const span = vw + 900;
    let x = (weatherRand(i, 2) * span + time * speed * rollDir) % span;
    if (x < 0) x += span;
    x -= 450;
    const baseY = weatherRand(i, 3) * (vh + 360) - 180;
    const y = baseY + Math.sin(time * 0.0004 + i) * 10 * sway;
    const size = 150 + weatherRand(i, 4) * (180 + layer * 90);
    const rx = size;
    const ry = size * (0.42 + weatherRand(i, 5) * 0.28);
    // Per-cloud thickness: some dense and heavy, some thin and wispy.
    const thick = weatherRand(i, 9);
    const alpha = clamp01((0.06 + thick * 0.24) * cloudAlphaFactor);
    // Rain hangs from the heaviest clouds in a squall. The curtain is drawn
    // upright on screen, slanted with the falling rain, and its top tucks
    // under the cloud drawn next.
    if (
      curtainRain > 0.05 &&
      layer > 0 &&
      weatherRand(i, 41) < 0.3 + storm * 0.45
    ) {
      const width = rx * (0.75 + weatherRand(i, 42) * 0.4);
      const height = ry * (2.2 + weatherRand(i, 43) * 1.2);
      const lean = height * Math.abs(curtainSlant);
      if (
        !cullOffscreen ||
        (x + width + lean >= -1 &&
          x - width - lean <= vw + 1 &&
          y + height >= -1 &&
          y - ry <= vh + 1)
      ) {
        c.save();
        c.rotate(-windAngle);
        c.translate(x, y);
        c.transform(1, 0, curtainSlant, 1, 0, 0);
        c.globalAlpha =
          baseAlpha *
          curtainRain *
          light.cloudValue *
          (0.25 + weatherRand(i, 44) * 0.25);
        c.drawImage(rainCurtain(), -width / 2, -ry * 0.4, width, height);
        c.restore();
      }
    }
    // A cloud is a small cluster of billowing masses so its body varies in
    // colour, thickness, and outline instead of reading as a flat disc.
    const puffs = layer === 2 ? 4 : 3;
    for (let j = 0; j < puffs; j++) {
      const px =
        x +
        ((j / (puffs - 1) - 0.5) * 0.75 +
          (weatherRand(i * 4 + j, 16) - 0.5) * 0.25) *
          rx;
      const py = y + (weatherRand(i * 4 + j, 17) - 0.5) * ry * 0.7;
      const style = cloudPuffStyles[i * 4 + j];
      const pr = rx * (0.55 + weatherRand(i * 3 + j, 14) * 0.4);
      const halfWidth = pr * CLOUD_MASS_SCALE;
      const halfHeight = halfWidth * CLOUD_MASS_ASPECT;
      // The mass turns with the wind, so cull by its circumscribed circle.
      const reach = Math.hypot(halfWidth, halfHeight);
      if (
        cullOffscreen &&
        (px + reach < -1 ||
          px - reach > vw + 1 ||
          py + reach < -1 ||
          py - reach > vh + 1)
      )
        continue;
      const unrotX = px * cos - py * sin;
      const unrotY = px * sin + py * cos;
      c.globalAlpha =
        baseAlpha * alpha * (0.75 + weatherRand(i * 4 + j, 15) * 0.5);
      c.drawImage(
        style.stamp,
        unrotX - halfWidth,
        unrotY - halfHeight,
        halfWidth * 2,
        halfHeight * 2,
      );
    }
  }

  c.restore();
}

function drawCloudShadows(
  c,
  cloud,
  storm,
  windAngle,
  vw,
  vh,
  time,
  light = DAY_WEATHER_LIGHT,
) {
  if (cloud < 0.1 || light.shadow <= 0.01) return;
  const direction = Math.cos(windAngle) >= 0 ? 1 : -1;
  cloudShadowStamp ||= createRadialStamp({
    stops: [
      [0, "rgba(28,47,58,1)"],
      [1, "rgba(28,47,58,0)"],
    ],
  });
  c.save();
  c.globalAlpha *= cloud * (0.035 + storm * 0.085) * light.shadow;
  for (let index = 0; index < 7; index++) {
    const span = vw + 600;
    const drift = (time * (0.012 + index * 0.001) * direction) % span;
    const x = ((weatherRand(index, 30) * span + drift + span) % span) - 300;
    const y = weatherRand(index, 31) * (vh + 250) - 125;
    const radius = 170 + weatherRand(index, 32) * 120;
    c.save();
    c.translate(x, y);
    c.rotate(windAngle * 0.2);
    c.scale(1, 0.55);
    c.drawImage(cloudShadowStamp, -radius, -radius, radius * 2, radius * 2);
    c.restore();
  }
  c.restore();
}

function drawRainImpacts(c, rain, vw, vh, time, particleScale = 1) {
  if (rain < 0.15) return;
  c.save();
  c.strokeStyle = `rgba(225,237,228,${rain * 0.2})`;
  c.lineWidth = 0.9;
  const count = Math.round((12 + rain * 35) * particleScale);
  for (let index = 0; index < count; index++) {
    const phase = (time * 0.0017 + weatherRand(index, 40)) % 1;
    const x = weatherRand(index, 41) * vw;
    const y = weatherRand(index, 42) * vh;
    c.globalAlpha = Math.sin(phase * Math.PI);
    c.beginPath();
    c.ellipse(x, y, 1 + phase * 8, (1 + phase * 8) * 0.35, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.restore();
}

// `scene` places the fog: `ship` is the vessel's screen position, `sightRadius`
// its visibility radius in CSS pixels, `coastal` the on-screen coastal fog
// sites ({ x, y, radius, phase, density } in CSS pixels), and `light` the
// weatherLight() tint. Without them the fog keeps the screen-centered look.
function drawWeatherFog(c, fog, vw, vh, time, particleScale = 1, scene = {}) {
  if (fog <= 0.01) return;
  const light = scene.light ?? DAY_WEATHER_LIGHT;
  const rgb = light.fog.join(",");
  const cx = scene.ship?.x ?? vw / 2;
  const cy = scene.ship?.y ?? vh / 2;
  const sight = scene.sightRadius;
  const ring = fogClearing({ fog, sightRadius: sight, width: vw, height: vh });
  const inheritedAlpha = c.globalAlpha;
  c.save();
  // A faint wash mutes the whole scene into murk.
  c.fillStyle = `rgba(${rgb},${ring.washAlpha * light.fogAlpha})`;
  c.fillRect(0, 0, vw, vh);
  // Edge fog thickens beyond the ship's sight, so the horizon feels swallowed
  // by the mist while the water around the vessel stays clear.
  const edge = c.createRadialGradient(cx, cy, ring.inner, cx, cy, ring.outer);
  edge.addColorStop(0, `rgba(${rgb},0)`);
  edge.addColorStop(1, `rgba(${rgb},${ring.edgeAlpha * light.fogAlpha})`);
  c.fillStyle = edge;
  c.fillRect(0, 0, vw, vh);
  // Each bank's aspect ratio is deterministic; its pigment follows the light.
  const bankStamp = (index, ratio) => {
    const stamp = fogBankStamps[index];
    if (stamp?.light === light.key) return stamp.canvas;
    const canvas = createRadialStamp({
      aspectRatio: ratio,
      canvas: stamp?.canvas,
      stops: [
        [0, `rgba(${rgb},1)`],
        [1, `rgba(${rgb},0)`],
      ],
    });
    fogBankStamps[index] = { canvas, light: light.key };
    return canvas;
  };
  // Drifting low fog banks rolling across the water, thinner near the ship.
  const count = Math.round((4 + Math.round(fog * 5)) * particleScale);
  const span = vw + 500;
  for (let i = 0; i < count; i++) {
    const speed = 0.004 + weatherRand(i, 11) * 0.01;
    let x = (weatherRand(i, 12) * span + time * speed) % span;
    if (x < 0) x += span;
    x -= 250;
    const y = weatherRand(i, 13) * (vh + 300) - 150;
    const rx = 220 + weatherRand(i, 14) * 220;
    const ry = 90 + weatherRand(i, 15) * 70;
    const thin = fogBankThinning(Math.hypot(x - cx, y - cy), sight);
    const a = (0.05 + weatherRand(i, 16) * 0.06) * fog * thin * light.fogAlpha;
    c.globalAlpha = inheritedAlpha * a;
    c.drawImage(bankStamp(i, ry / rx), x - rx, y - rx, rx * 2, rx * 2);
  }
  // Sea fog clings to the coasts: banks anchored to the chart just offshore,
  // breathing slowly, so headlands and bays emerge from it as the ship nears.
  const coastal = scene.coastal;
  if (coastal?.length && particleScale > 0) {
    if (coastalFogStamp?.light !== light.key)
      coastalFogStamp = {
        light: light.key,
        canvas: createRadialStamp({
          aspectRatio: 0.62,
          canvas: coastalFogStamp?.canvas,
          stops: [
            [0, `rgba(${rgb},1)`],
            [0.55, `rgba(${rgb},.55)`],
            [1, `rgba(${rgb},0)`],
          ],
        }),
      };
    for (const site of coastal) {
      const breathe = 0.8 + 0.2 * Math.sin(time * 0.00021 + site.phase);
      const thin = fogBankThinning(Math.hypot(site.x - cx, site.y - cy), sight);
      const a = 0.16 * fog * site.density * breathe * thin * light.fogAlpha;
      if (a <= 0.004) continue;
      const r = site.radius;
      c.globalAlpha = inheritedAlpha * a;
      c.drawImage(coastalFogStamp.canvas, site.x - r, site.y - r, r * 2, r * 2);
    }
  }
  c.restore();
}

// Cache for directional fog calculations
const dirFogCache = {
  context: null,
  lastAheadVis: 0,
  lastAsternVis: 0,
  lastHeading: 0,
  lastVW: 0,
  lastVH: 0,
  lastGradient: null,
  lastContrast: 0,
  lastDirection: 0,
  lastCX: 0,
  lastCY: 0,
  lastDX: 0,
  lastDY: 0,
  lastLight: "",
  valid: false,
};

function drawDirectionalFog(
  c,
  aheadVisibilityKm,
  asternVisibilityKm,
  headingAngle,
  vw,
  vh,
  light = DAY_WEATHER_LIGHT,
) {
  if (aheadVisibilityKm == null || asternVisibilityKm == null) return;
  const aheadFog = clamp01((7.5 - aheadVisibilityKm) / 5.5);
  const asternFog = clamp01((7.5 - asternVisibilityKm) / 5.5);
  const contrast = Math.abs(aheadFog - asternFog);
  if (contrast <= 0.04) return;

  // Check cache validity
  if (
    dirFogCache.valid &&
    dirFogCache.context === c &&
    Math.abs(dirFogCache.lastAheadVis - aheadVisibilityKm) < 0.1 &&
    Math.abs(dirFogCache.lastAsternVis - asternVisibilityKm) < 0.1 &&
    Math.abs(dirFogCache.lastHeading - headingAngle) < 0.01 &&
    dirFogCache.lastVW === vw &&
    dirFogCache.lastVH === vh &&
    dirFogCache.lastLight === light.key &&
    Math.abs(dirFogCache.lastContrast - contrast) < 0.01
  ) {
    c.save();
    c.fillStyle = dirFogCache.lastGradient;
    c.fillRect(0, 0, vw, vh);
    c.restore();
    return;
  }

  const denseAhead = aheadFog > asternFog;
  const direction = headingAngle - Math.PI / 2 + (denseAhead ? 0 : Math.PI);
  const cx = vw / 2;
  const cy = vh / 2;
  const span = Math.hypot(vw, vh);
  const dx = Math.cos(direction) * span;
  const dy = Math.sin(direction) * span;

  const gradient = c.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  const rgb = light.fog.join(",");
  const strength = contrast * light.fogAlpha;
  gradient.addColorStop(0, `rgba(${rgb},0)`);
  gradient.addColorStop(0.48, `rgba(${rgb},${strength * 0.08})`);
  gradient.addColorStop(1, `rgba(${rgb},${strength * 0.36})`);

  // Update cache
  dirFogCache.context = c;
  dirFogCache.lastAheadVis = aheadVisibilityKm;
  dirFogCache.lastAsternVis = asternVisibilityKm;
  dirFogCache.lastHeading = headingAngle;
  dirFogCache.lastVW = vw;
  dirFogCache.lastVH = vh;
  dirFogCache.lastGradient = gradient;
  dirFogCache.lastContrast = contrast;
  dirFogCache.lastDirection = direction;
  dirFogCache.lastCX = cx;
  dirFogCache.lastCY = cy;
  dirFogCache.lastDX = dx;
  dirFogCache.lastDY = dy;
  dirFogCache.lastLight = light.key;
  dirFogCache.valid = true;

  c.save();
  c.fillStyle = gradient;
  c.fillRect(0, 0, vw, vh);
  c.restore();
}

function drawWeatherRain(
  c,
  rain,
  windAngle,
  windStrength,
  vw,
  vh,
  time,
  particleScale = 1,
) {
  if (rain <= 0.01) return;
  const count = Math.round(rain * 330 * particleScale);
  const slant = Math.cos(windAngle) * (6 + windStrength * 7 + rain * 6);
  const len = 11 + rain * 16;
  const fall = 0.55 + rain * 1.1;
  c.save();
  c.strokeStyle = `rgba(188,204,228,${0.16 + rain * 0.2})`;
  c.lineWidth = 1;
  c.beginPath();
  for (let i = 0; i < count; i++) {
    const ox = weatherRand(i, 21) * (vw + 240) - 120;
    const sp = 0.6 + weatherRand(i, 22) * 0.7;
    let y = (weatherRand(i, 23) * vh + time * fall * sp) % (vh + 50);
    if (y < 0) y += vh + 50;
    c.moveTo(ox, y);
    c.lineTo(ox + slant, y + len);
  }
  c.stroke();
  c.restore();
}

// `bolt` comes from a graphics profile: intervalScale spaces strikes further
// apart, segments simplify the jag, and glow drops the expensive shadow pass.
function drawWeatherLightning(c, lightning, vw, vh, time, bolt, arc) {
  const cadenceMs = arc?.cadence ? arc.cadence * 1000 : 0;
  const flicker = arc?.flicker || 0;
  if (lightning <= 0.01 && flicker <= 0.01) {
    lightningState.flashUntil = 0;
    lightningState.flickerUntil = 0;
    return;
  }
  const pace = bolt || GRAPHICS_PROFILES.high.lightning;
  const s = lightningState;
  if (time >= s.nextStrike && lightning > 0.01) {
    s.flashUntil = time + 150 + lightning * 90;
    s.boltX = vw * (0.12 + weatherRand(time | 0, 31) * 0.76);
    s.boltSeed = (time | 0) & 0xffff;
    // The storm arc tightens the cadence as it builds, while the graphics
    // profile spaces strikes out on lower tiers. Without an arc, heavier
    // storms still throw strikes more often.
    const beat =
      (cadenceMs ||
        2400 + weatherRand(time | 0, 32) * (5600 - lightning * 3000)) *
      pace.intervalScale;
    s.nextStrike = time + beat * (0.7 + weatherRand(time | 0, 32) * 0.6);
  }
  if (flicker > 0.01 && time >= s.nextFlicker) {
    // Sheet lightning flickers inside the cloud while the cell is still
    // brewing — the promise of strikes before any bolt reaches the water.
    s.flickerUntil = time + 110 + flicker * 100;
    s.nextFlicker =
      time +
      (cadenceMs || 4200) *
        pace.intervalScale *
        (0.5 + weatherRand(time | 0, 33) * 0.9);
  }
  if (time < s.flickerUntil) {
    const glow = ((s.flickerUntil - time) / 180) * flicker;
    const size = `${vw}:${vh}`;
    if (!sheetLightGradient || sheetLightSize !== size) {
      // A top-biased wash reads as light trapped inside the cloud deck.
      sheetLightGradient = c.createLinearGradient(0, 0, 0, vh * 0.85);
      sheetLightGradient.addColorStop(0, "rgba(205,218,246,1)");
      sheetLightGradient.addColorStop(1, "rgba(205,218,246,0)");
      sheetLightSize = size;
    }
    c.save();
    c.fillStyle = sheetLightGradient;
    c.globalAlpha = Math.max(0, glow) * 0.17;
    c.fillRect(0, 0, vw, vh);
    c.restore();
  }
  if (time >= s.flashUntil) return;
  const remain = (s.flashUntil - time) / 240;
  c.save();
  c.fillStyle = `rgba(222,230,255,${skyFlashAlpha(remain, lightning)})`;
  c.fillRect(0, 0, vw, vh);
  drawLightningBolt(c, vw, vh, Math.min(1, Math.max(0, remain) * 2.6), pace);
  c.restore();
}

// Light held in the clouds where the bolt leaves them and thrown on the water
// where it lands, so a strike lights its surroundings rather than the screen.
function strikeGlow(c, { x, y }, radius, alpha) {
  const glow = c.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, `rgba(226,234,255,${alpha})`);
  glow.addColorStop(0.35, `rgba(196,212,250,${alpha * 0.45})`);
  glow.addColorStop(1, "rgba(180,200,246,0)");
  c.fillStyle = glow;
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.fill();
}

// A forked bolt brushed in ink: a dark indigo stroke with bare, bright paper
// left down its middle.
function drawLightningBolt(c, vw, vh, alpha, pace) {
  if (alpha <= 0.05) return;
  const s = lightningState;
  const key = `${s.boltSeed}:${s.boltX}:${vw}:${vh}:${pace.segments}`;
  if (s.boltKey !== key) {
    s.boltKey = key;
    s.bolt = planLightningBolt({
      x: s.boltX,
      width: vw,
      height: vh,
      seed: s.boltSeed + 1,
      segments: pace.segments,
      branches: pace.branches,
    });
  }
  const { start, end, channels } = s.bolt;
  strikeGlow(c, start, vh * 0.55, alpha * 0.6);
  strikeGlow(c, end, vh * 0.16, alpha * 0.5);
  const trace = (width, spread) => {
    c.beginPath();
    for (const channel of channels) {
      taperedOutline(
        channel.points,
        channel.width * width + spread,
        channel.tip * width + spread * channel.tip,
      ).forEach((point, i) =>
        i ? c.lineTo(point.x, point.y) : c.moveTo(point.x, point.y),
      );
      c.closePath();
    }
  };
  trace(6, 2.6);
  c.fillStyle = `rgba(38,46,92,${alpha * 0.5})`;
  c.fill();
  trace(4, 0.7);
  if (pace.glow) {
    c.shadowColor = "rgba(214,226,255,0.95)";
    c.shadowBlur = 22;
  }
  c.fillStyle = `rgba(246,249,255,${alpha})`;
  c.fill();
}

// The watercolor rainbow that follows a broken squall: a broad spectral band
// on a radial gradient, clipped to a wedge whose center sits far below the
// frame so only a shallow arch crosses the view. A pigment pass reads on the
// light chart, and a screen pass keeps the band luminous over lingering
// storm cloud; their slight offset bleeds like pigment on wet paper.
function drawRainbow(c, strength, vw, vh, time) {
  if (strength <= 0.02) return;
  const drift = Math.sin(time * 0.00005) * vh * 0.024;
  const cx = vw * 0.5 + drift;
  const cy = vh * 2.04;
  const radius = vh * 2.1;
  c.save();
  c.beginPath();
  c.moveTo(cx, cy);
  c.arc(cx, cy, radius * 1.03, -Math.PI * 0.87, -Math.PI * 0.13);
  c.closePath();
  c.clip();
  const band = (offset, alpha, operation) => {
    const wash = c.createRadialGradient(
      cx + offset,
      cy,
      radius * 0.86,
      cx + offset,
      cy,
      radius,
    );
    const stop = (position, color, share) =>
      wash.addColorStop(position, `rgba(${color},${alpha * share})`);
    stop(0, "146,120,196", 0);
    stop(0.18, "146,120,196", 0.34); // violet, innermost
    stop(0.34, "112,150,214", 0.42);
    stop(0.5, "116,186,150", 0.44);
    stop(0.66, "226,208,130", 0.44);
    stop(0.82, "224,140,90", 0.4);
    stop(1, "214,92,74", 0.3); // red, outermost
    c.save();
    c.globalCompositeOperation = operation;
    c.fillStyle = wash;
    c.fillRect(0, 0, vw, vh);
    c.restore();
  };
  band(-vh * 0.008, strength * 0.55, "source-over");
  band(vh * 0.009, strength * 0.45, "screen");
  c.restore();
}

// Cache for weather calculations to avoid redundant string operations and math
const weatherCache = {
  lastName: "",
  lastRoughness: -1,
  lastVisibilityKm: -1,
  cachedResult: null,

  calculate(name, roughness, visibilityKm) {
    if (
      this.cachedResult &&
      this.lastName === name &&
      Math.abs(this.lastRoughness - roughness) < 0.01 &&
      Math.abs(this.lastVisibilityKm - visibilityKm) < 0.1
    ) {
      return this.cachedResult;
    }

    this.lastName = name;
    this.lastRoughness = roughness;
    this.lastVisibilityKm = visibilityKm;
    this.cachedResult = weatherAppearance({ name, roughness, visibilityKm });

    return this.cachedResult;
  },
};

let softWeatherCanvas;
let softWeatherContext;
// Opposite the sea surface and the depth wash at 60 Hz (see RENDER_LANES).
const weatherSoftCadence = createRenderCadence(
  1000 / 30,
  0,
  RENDER_LANES.softWeather,
);

function weatherSoftContext(opts, target) {
  if (!opts.softLayerScale) return target;
  softWeatherCanvas ||= document.createElement("canvas");
  softWeatherContext ||= softWeatherCanvas.getContext("2d");
  const width = Math.ceil(opts.vw * opts.softLayerScale);
  const height = Math.ceil(opts.vh * opts.softLayerScale);
  if (
    softWeatherCanvas.width !== width ||
    softWeatherCanvas.height !== height
  ) {
    softWeatherCanvas.width = width;
    softWeatherCanvas.height = height;
    dirFogCache.valid = false;
  }
  const soft = softWeatherContext;
  soft.setTransform(1, 0, 0, 1, 0, 0);
  soft.clearRect(0, 0, width, height);
  soft.globalAlpha = 1;
  soft.globalCompositeOperation = "source-over";
  soft.setTransform(width / opts.vw, 0, 0, height / opts.vh, 0, 0);
  return soft;
}

// Renders the full atmospheric stack for the current weather. `opts.roughness`
// and `opts.visibilityKm` come from the interpolated weather pattern; the name
// adds hints (mist/fog/cloud/rain) on top of the continuous values.
export function drawWeatherEffects(c, opts) {
  const roughness = opts.roughness || 0;
  const visibilityKm = opts.visibilityKm;
  const vw = opts.vw;
  const vh = opts.vh;
  const time = opts.reducedMotion ? 0 : opts.time || 0;
  const windAngle = opts.windAngle || 0;
  const windStrength = opts.windStrength || 0;
  const aheadVisibilityKm = opts.aheadVisibilityKm;
  const asternVisibilityKm = opts.asternVisibilityKm;
  const headingAngle = opts.headingAngle || 0;
  const particleScale = Number.isFinite(opts.particleScale)
    ? Math.max(0, Math.min(1, opts.particleScale))
    : 1;

  let weather =
    opts.front ?? weatherCache.calculate(opts.name, roughness, visibilityKm);
  // A named squall zone still takes precedence over a distant fair-weather front.
  if (opts.front && opts.name === "Squall waters") {
    const local = weatherCache.calculate(opts.name, roughness, visibilityKm);
    weather = { ...weather, sunbreak: 0 };
    for (const channel of ["storm", "cloud", "rain", "lightning"])
      weather[channel] = Math.max(weather[channel], local[channel]);
  }
  const { storm, fog, cloud, rain, lightning } = weather;
  const arc = opts.arc;
  const ink = arc?.ink || 0;
  // Weather is painted over the night wash, so it is lit here. Callers that
  // pass no lighting keep the daylight pigments.
  const light = opts.lighting ? weatherLight(opts.lighting) : DAY_WEATHER_LIGHT;
  const fogScene = {
    light,
    ship: opts.ship,
    sightRadius: opts.sightRadius,
    coastal: opts.coastalFog,
  };

  if (
    storm <= 0.01 &&
    fog <= 0.01 &&
    cloud <= 0.01 &&
    rain <= 0.01 &&
    ink <= 0.005 &&
    !(arc?.rainbow > 0.02)
  )
    return;

  // Cloud banks, washes, and fog are soft images. Composite them at a lower
  // resolution once; rain, lightning, and clearing rays retain sharp geometry.
  // They drift slowly in screen space, so the low-resolution image refreshes
  // at 30 Hz like the mist and night mask, and is composited every frame.
  const paintSoft = (soft) => {
    // The storm arc darkens the sky in distinct grades, so each step reads as
    // a decision rather than a smear. It sits under everything else.
    if (ink > 0.005) {
      soft.save();
      soft.fillStyle = `rgba(26,35,52,${ink})`;
      soft.fillRect(0, 0, vw, vh);
      soft.restore();
    }
    // A cool wash unifies the weather while leaving chart ink legible.
    if (storm > 0.01) {
      soft.save();
      soft.fillStyle = `rgba(49,72,98,${storm * 0.18})`;
      soft.fillRect(0, 0, vw, vh);
      soft.restore();
    }

    drawCloudShadows(soft, cloud, storm, windAngle, vw, vh, time, light);
    drawStormFront(soft, weather, windAngle, vw, vh, time);
    drawWeatherClouds(
      soft,
      cloud,
      storm,
      windAngle,
      windStrength,
      vw,
      vh,
      time,
      Boolean(opts.softLayerScale),
      particleScale,
      light,
      rain,
    );
    drawWeatherFog(soft, fog, vw, vh, time, particleScale, fogScene);
    drawDirectionalFog(
      soft,
      aheadVisibilityKm,
      asternVisibilityKm,
      headingAngle,
      vw,
      vh,
      light,
    );
  };
  if (!opts.softLayerScale) paintSoft(c);
  else {
    const width = Math.ceil(vw * opts.softLayerScale);
    const height = Math.ceil(vh * opts.softLayerScale);
    if (
      weatherSoftCadence.shouldRender(time, {
        x: 0,
        y: 0,
        width,
        height,
        key: `${vw}:${vh}:${particleScale}`,
        drift: [
          storm,
          fog,
          cloud,
          ink,
          windAngle,
          windStrength,
          headingAngle,
          aheadVisibilityKm,
          asternVisibilityKm,
          light.key,
          Math.round(opts.ship?.x ?? 0),
          Math.round(opts.ship?.y ?? 0),
          Math.round(opts.sightRadius ?? 0),
          // Coastal fog is anchored to the chart and moves with the camera.
          opts.fogAnchor ?? "",
          // On a still clock, only a change here paints the clouds that the
          // last image left waiting for stamps.
          cloudsLeftWaiting,
        ].join(":"),
        tick: opts.tick,
      })
    )
      paintSoft(weatherSoftContext(opts, c));
    c.drawImage(softWeatherCanvas, 0, 0, vw, vh);
  }
  drawWeatherRain(
    c,
    rain,
    windAngle,
    windStrength,
    vw,
    vh,
    time,
    particleScale,
  );
  drawRainImpacts(c, rain, vw, vh, time, particleScale);
  const sunbreak = weather.sunbreak || 0;
  drawSunbreak(
    c,
    sunbreak * (1 + (arc?.gold || 0) * 0.9),
    opts.daylight ?? 1,
    vw,
    vh,
    time,
  );
  // The break floods gold across the deck a beat before the rainbow arches.
  if (arc?.gold > 0.02) {
    c.save();
    c.globalCompositeOperation = "screen";
    c.fillStyle = `rgba(255,198,112,${arc.gold * 0.12})`;
    c.fillRect(0, 0, vw, vh);
    c.restore();
  }
  drawRainbow(c, arc?.rainbow || 0, vw, vh, time);
  // A frozen animation clock must not leave a lightning flash stuck on screen.
  drawWeatherLightning(
    c,
    opts.reducedMotion ? 0 : lightning,
    vw,
    vh,
    time,
    opts.lightning,
    arc,
  );
}

export function drawSceneLightWash(c, lighting, width, height) {
  c.save();
  // Daylight adds no wash: a pale screen layer lifted every ink line toward
  // grey and left the chart looking faded at midday.
  const twilight = Math.max(lighting.sunrise || 0, lighting.sunset || 0);
  if (twilight > 0.01) {
    c.fillStyle = `rgba(225,116,58,${twilight * 0.16})`;
    c.fillRect(0, 0, width, height);
  }
  if (lighting.storm > 0.01) {
    c.fillStyle = `rgba(63,96,128,${lighting.storm * 0.11})`;
    c.fillRect(0, 0, width, height);
  }
  c.restore();
}

export async function createMapRendering({
  WORLD,
  game,
  merchantRoutePaths,
  portMiniaturePlacements = new Map(),
  // The weathered-skin photograph, passed up front so the sheet is baked once.
  parchmentTexture = null,
  // Centre of the title cartouche in world units (see placeTitleCartouche).
  titleCartouche = null,
  // Resolution of the baked sheet relative to world units. Phones bake a
  // smaller sheet; every caller maps world coordinates through `chartScale`.
  chartScale = 1,
  // Called between slices of startup work so the page can paint and handle
  // input; resolves when the browser has had a turn. With it the terrain is
  // planned here in slices and the sheet stays blank until `paintSheet`.
  // Without it the whole sheet is painted here in one task.
  yieldToBrowser = null,
  // Receives the planning's completed fraction (0..1) between slices.
  onProgress = null,
  // Paints whole season sheets off the main thread (see
  // createSeasonSheetBaker): `bake(day, regionalEconomy)` resolves to an
  // image of the sheet for that day, or rejects if it cannot. Budgeted
  // season changes use it, and paint here in slices once it has failed.
  seasonSheetBaker = null,
}) {
  // Bounds reject distant islands first; the bake tests thousands of points.
  const onLand = createWrappedPolygonLookup(
    lands.map((land) => land.poly),
    WORLD.w,
  );
  const wrappedDistance = (x1, y1, x2, y2) => {
    const directX = Math.abs(x1 - x2);
    const dx = Math.min(directX, WORLD.w - directX);
    return Math.hypot(dx, y1 - y2);
  };
  const mapLayer = document.createElement("canvas");
  const bakeScale =
    Number.isFinite(chartScale) && chartScale > 0 && chartScale <= 1
      ? chartScale
      : 1;
  mapLayer.width = Math.max(1, Math.round(WORLD.w * bakeScale));
  mapLayer.height = Math.max(1, Math.round(WORLD.h * bakeScale));
  const sheetContext = mapLayer.getContext("2d");
  const riverPaths = [];
  const riverBridges = [];
  const terrainPlans = new Map();
  const shorePlans = lands.map((land, index) =>
    planShoreline(land.poly, 811 + index * 59, terrainBiome(land)),
  );
  const coastOutlines = shorePlans.map(shorelineOutline);
  const coastBounds = coastOutlines.map((outline) => {
    const bounds = { left: Infinity, top: Infinity, right: -1e9, bottom: -1e9 };
    for (const [x, y] of outline) {
      bounds.left = Math.min(bounds.left, x);
      bounds.right = Math.max(bounds.right, x);
      bounds.top = Math.min(bounds.top, y);
      bounds.bottom = Math.max(bounds.bottom, y);
    }
    return bounds;
  });
  const terrainIslands = [];
  // `seasonDay` and `seasonKey` describe the pigments the live sheet shows.
  let seasonDay = game.day;
  let seasonKey = seasonAtDay(seasonDay).key;
  // A seasonal re-bake under way: its day, key, generator, and target sheet.
  let seasonBake = null;
  // While startup has painted only the waters around the ship, the rectangles
  // painted so far (see sheetRects); null once the sheet is whole.
  let paintedRects = null;
  // The next stretch of sea being painted ahead of the ship meanwhile.
  let extension = null;
  const terrainDetailRendering = createTerrainDetailRendering({
    world: WORLD,
    islands: terrainIslands,
    paletteFor: (biome) =>
      terrainPalette(biome, seasonalAppearance(seasonDay, biome)),
  });

  // A lower-resolution persistent exploration mask keeps fog rendering fast on
  // mobile while retaining a soft, hand-painted edge on the parchment chart.
  const FOG_MASK_SCALE = 0.18;
  const exploredMask = document.createElement("canvas");
  exploredMask.width = Math.ceil(WORLD.w * FOG_MASK_SCALE);
  exploredMask.height = Math.ceil(WORLD.h * FOG_MASK_SCALE);
  const exploredCtx = exploredMask.getContext("2d", {
    willReadFrequently: true,
  });
  const fogCanvas = document.createElement("canvas");
  const fogCtx = fogCanvas.getContext("2d");
  const minimapFog = document.createElement("canvas");
  minimapFog.width = 1200;
  minimapFog.height = 800;
  const minimapFogCtx = minimapFog.getContext("2d");

  function drawPortIcon(c, p) {
    c.save();
    c.translate(p.x, p.y);
    const regional = game.regionalEconomy[p.name];
    const evolution = regional ? portEvolution(regional) : {};
    c.fillStyle = "rgba(41,35,28,.16)";
    c.beginPath();
    c.ellipse(
      -LIGHT_DIRECTION.x * 15,
      -LIGHT_DIRECTION.y * 12,
      34,
      8,
      0,
      0,
      Math.PI * 2,
    );
    c.fill();
    const placement = portMiniaturePlacements.get(p.name);
    const illustrated = Boolean(placement);
    if (placement) {
      c.save();
      c.setLineDash([3, 4]);
      c.strokeStyle = "rgba(75,56,38,.48)";
      c.lineWidth = 1.2;
      for (const offset of [-WORLD.w, 0, WORLD.w]) {
        c.beginPath();
        c.moveTo(offset, 0);
        c.lineTo(placement.x - p.x + offset, placement.y - p.y);
        c.stroke();
      }
      c.restore();
      // Cached architectural plates are drawn with the live trade world so
      // investment and crises update the skyline without rebaking the atlas.
    }
    c.strokeStyle = "#291b10";
    c.fillStyle = "#a83f2f";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(0, 0, illustrated ? 5 : 8, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = portAccentColor(p);
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(0, 0, illustrated ? 10 : 13, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "#291b10";
    c.lineWidth = 2;
    if (!illustrated && evolution.warehouses) {
      c.fillStyle = "rgba(111,66,31,.78)";
      c.fillRect(7, -21, 20, 14);
      c.strokeRect(7, -21, 20, 14);
      c.fillStyle = "rgba(44,31,23,.28)";
      c.fillRect(22, -20, 5, 12);
      c.beginPath();
      c.moveTo(5, -21);
      c.lineTo(17, -29);
      c.lineTo(29, -21);
      c.stroke();
    }
    if (!illustrated && evolution.cranes) {
      c.beginPath();
      c.moveTo(31, -6);
      c.lineTo(31, -39);
      c.lineTo(52, -39);
      c.lineTo(39, -31);
      c.moveTo(47, -37);
      c.lineTo(47, -21);
      c.stroke();
    }
    if (!illustrated && evolution.foundries) {
      c.fillStyle = "rgba(67,51,38,.82)";
      c.fillRect(-39, -29, 9, 23);
      c.strokeRect(-39, -29, 9, 23);
      c.fillStyle = "rgba(76,67,56,.3)";
      c.beginPath();
      c.arc(-34, -37, 7, 0, Math.PI * 2);
      c.fill();
    }
    if (!illustrated && evolution.fortifications) {
      c.beginPath();
      c.moveTo(-45, -4);
      c.lineTo(-45, -18);
      c.lineTo(-39, -18);
      c.lineTo(-39, -13);
      c.lineTo(-31, -13);
      c.lineTo(-31, -4);
      c.stroke();
    }
    if (evolution.crisis) {
      c.fillStyle = "#8d231c";
      c.font = "700 18px Georgia";
      c.fillText("!", -52, -24);
    }
    if (!illustrated) {
      c.beginPath();
      c.moveTo(0, -10);
      c.lineTo(0, -34);
      c.lineTo(20, -25);
      c.lineTo(0, -18);
      c.stroke();
      c.lineWidth = 1.6;
      c.fillStyle = "rgba(85,55,28,.72)";
      c.fillRect(-25, -18, 8, 12);
      c.strokeRect(-25, -18, 8, 12);
      c.fillRect(-15, -25, 10, 19);
      c.strokeRect(-15, -25, 10, 19);
      c.fillStyle = "rgba(36,29,22,.26)";
      c.fillRect(-8, -24, 3, 18);
      c.beginPath();
      c.moveTo(-28, -18);
      c.lineTo(-21, -27);
      c.lineTo(-14, -18);
      c.stroke();
      c.beginPath();
      c.moveTo(-17, -25);
      c.lineTo(-10, -35);
      c.lineTo(-3, -25);
      c.stroke();
      c.strokeStyle = "rgba(244,211,148,.74)";
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(-28, -18);
      c.lineTo(-21, -27);
      c.lineTo(-17, -22);
      c.moveTo(-17, -25);
      c.lineTo(-10, -35);
      c.lineTo(-6, -29);
      c.stroke();
    }
    c.restore();
  }
  function polyPath(c, poly) {
    c.beginPath();
    poly.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.closePath();
  }
  function appendPolyPath(c, poly) {
    poly.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.closePath();
  }
  function translatedPoly(poly, offsetX) {
    return poly.map(([x, y]) => [x + offsetX, y]);
  }
  function polygonWorldOffsets(poly, margin = 0) {
    const xs = poly.map(([x]) => x);
    const offsets = [0];
    if (Math.min(...xs) < margin) offsets.push(WORLD.w);
    if (Math.max(...xs) > WORLD.w - margin) offsets.push(-WORLD.w);
    return offsets;
  }
  function drawWrappedPolyPath(c, poly, drawPath, margin = 0) {
    for (const offset of polygonWorldOffsets(poly, margin)) {
      drawPath(translatedPoly(poly, offset));
    }
  }
  function wrappedClipPath(c, poly) {
    c.beginPath();
    for (const offset of polygonWorldOffsets(poly)) {
      appendPolyPath(c, translatedPoly(poly, offset));
    }
  }
  function drawWaveGlyph(c, x, y, s = 1, alpha = 0.18) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.strokeStyle = `rgba(48,58,49,${alpha})`;
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(-7, 0, 7, Math.PI * 0.08, Math.PI * 0.92);
    c.arc(7, 0, 7, Math.PI * 0.08, Math.PI * 0.92);
    c.stroke();
    c.restore();
  }
  function drawRoughWaterMark(c, x, y, s, angle = 0, alpha = 0.32) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(s, s);
    c.strokeStyle = `rgba(43,48,39,${alpha})`;
    c.lineCap = "round";
    c.lineWidth = 1.35;
    c.beginPath();
    c.moveTo(-14, 3);
    c.quadraticCurveTo(-8, -8, -2, 1);
    c.quadraticCurveTo(4, 10, 11, -2);
    c.quadraticCurveTo(15, -7, 20, 1);
    c.stroke();
    c.globalAlpha = 0.58;
    c.beginPath();
    c.moveTo(-9, 8);
    c.quadraticCurveTo(-3, 3, 3, 8);
    c.quadraticCurveTo(9, 13, 15, 7);
    c.stroke();
    c.restore();
  }
  function drawRock(c, x, y, s = 8) {
    c.save();
    c.translate(x, y);
    c.strokeStyle = "rgba(50,37,22,.72)";
    c.fillStyle = "rgba(105,79,44,.45)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-s, 4);
    c.lineTo(-s * 0.42, -s * 0.72);
    c.lineTo(s * 0.15, -s);
    c.lineTo(s * 0.78, -s * 0.25);
    c.lineTo(s, 4);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.ellipse(0, 7, s * 1.5, s * 0.45, 0, 0, Math.PI * 2);
    c.strokeStyle = "rgba(65,54,34,.28)";
    c.stroke();
    c.restore();
  }
  function drawShoal(c, x, y, rx, ry, label) {
    // Paint seam copies with the same plate so wrapped charts join cleanly.
    for (const offset of [-WORLD.w, 0, WORLD.w]) {
      c.save();
      c.translate(offset, 0);
      drawParchmentShoal(c, x, y, rx, ry);
      if (label) {
        c.fillStyle = "rgba(45,33,20,.7)";
        c.font = "italic 20px Georgia";
        c.textAlign = "center";
        c.fillText(label, x, y - ry - 13);
      }
      c.restore();
    }
  }
  function drawRoute(c, points, label) {
    const unwrapped = unwrapPath(points, points[0][0], WORLD.w);
    for (const offset of [-WORLD.w, 0, WORLD.w]) {
      c.save();
      c.translate(offset, 0);
      c.strokeStyle = "rgba(55,39,22,.40)";
      c.fillStyle = "rgba(55,39,22,.50)";
      c.lineWidth = 1.7;
      c.setLineDash([9, 10]);
      c.beginPath();
      unwrapped.forEach((p, i) =>
        i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]),
      );
      c.stroke();
      c.setLineDash([]);
      for (let i = 1; i < unwrapped.length - 1; i++) {
        const [x, y] = unwrapped[i];
        c.save();
        c.translate(x, y);
        c.rotate(Math.PI / 4);
        c.strokeRect(-5, -5, 10, 10);
        c.restore();
      }
      if (label) {
        const mid = unwrapped[Math.floor(unwrapped.length / 2)];
        c.font = "italic 17px Georgia";
        c.textAlign = "center";
        c.fillText(label, mid[0], mid[1] - 16);
      }
      c.restore();
    }
  }
  function drawCurrent(c, x, y, angle, label) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.strokeStyle = "rgba(54,62,48,.34)";
    c.lineWidth = 2;
    for (let row = -1; row <= 1; row++) {
      c.beginPath();
      c.moveTo(-55, row * 15);
      c.bezierCurveTo(-15, row * 15 - 12, 20, row * 15 + 12, 55, row * 15);
      c.stroke();
      c.beginPath();
      c.moveTo(45, row * 15 - 7);
      c.lineTo(58, row * 15);
      c.lineTo(45, row * 15 + 7);
      c.stroke();
    }
    c.restore();
    c.save();
    c.fillStyle = "rgba(47,39,25,.58)";
    c.font = "italic 18px Georgia";
    c.textAlign = "center";
    c.fillText(label, x, y + 52);
    c.restore();
  }
  function drawSeaMonster(c, x, y, s = 1) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.strokeStyle = "rgba(51,39,23,.68)";
    c.fillStyle = "rgba(86,74,42,.22)";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-35, 18);
    c.bezierCurveTo(-10, -18, 8, -24, 20, -2);
    c.bezierCurveTo(32, 20, 13, 33, -3, 25);
    c.bezierCurveTo(-18, 18, -14, 5, -4, 2);
    c.stroke();
    c.beginPath();
    c.moveTo(15, -3);
    c.quadraticCurveTo(34, -25, 45, -12);
    c.quadraticCurveTo(52, -3, 38, 5);
    c.stroke();
    c.beginPath();
    c.arc(37, -10, 2.3, 0, Math.PI * 2);
    c.fillStyle = "rgba(45,31,18,.8)";
    c.fill();
    c.beginPath();
    c.moveTo(42, -18);
    c.lineTo(48, -29);
    c.lineTo(50, -16);
    c.stroke();
    c.beginPath();
    c.moveTo(-10, 26);
    c.bezierCurveTo(-20, 43, -38, 45, -45, 31);
    c.stroke();
    c.restore();
  }
  // A Catalan-style wind rose: split vermilion-and-gold petals on the
  // cardinal points, verdant ones between, a fleur-de-lis at north, a cross
  // at east, and the classical winds named around the rim.
  function drawCompassRose(c, cx, cy, r = 86) {
    c.save();
    c.translate(cx, cy);
    c.strokeStyle = "rgba(42,28,16,.62)";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 1;
    c.beginPath();
    c.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "rgba(42,28,16,.45)";
    for (let index = 0; index < 32; index += 1) {
      const angle = -Math.PI / 2 + (index * Math.PI) / 16;
      const inner = index % 8 === 0 ? r * 0.72 : r * 0.79;
      c.beginPath();
      c.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      c.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
      c.stroke();
    }
    const drawPetal = (angle, length, width, leftFill, rightFill) => {
      c.save();
      c.rotate(angle);
      c.fillStyle = leftFill;
      c.beginPath();
      c.moveTo(0, -length);
      c.lineTo(-width, 0);
      c.lineTo(0, 0);
      c.closePath();
      c.fill();
      c.fillStyle = rightFill;
      c.beginPath();
      c.moveTo(0, -length);
      c.lineTo(width, 0);
      c.lineTo(0, 0);
      c.closePath();
      c.fill();
      c.strokeStyle = "rgba(42,28,16,.55)";
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(0, -length);
      c.lineTo(-width, 0);
      c.lineTo(0, 0);
      c.lineTo(width, 0);
      c.closePath();
      c.stroke();
      c.restore();
    };
    const VERMILION = "rgba(146,44,34,.82)";
    const GOLD = "rgba(178,138,62,.8)";
    const VIRIDIAN = "rgba(44,98,66,.78)";
    const UMBER = "rgba(76,54,30,.78)";
    for (let index = 0; index < 8; index += 1) {
      const angle = (index * Math.PI) / 4;
      const cardinal = index % 2 === 0;
      drawPetal(
        angle,
        cardinal ? r * 0.95 : r * 0.72,
        cardinal ? r * 0.11 : r * 0.09,
        index % 2 === 0 ? VERMILION : VIRIDIAN,
        index % 2 === 0 ? GOLD : UMBER,
      );
    }
    for (let index = 0; index < 16; index += 1) {
      if (index % 2 === 0) continue;
      drawPetal(
        (index * Math.PI) / 8,
        r * 0.5,
        r * 0.055,
        "rgba(64,46,26,.5)",
        "rgba(64,46,26,.5)",
      );
    }
    // Gilded hub.
    c.fillStyle = GOLD;
    c.beginPath();
    c.arc(0, 0, r * COMPASS_HUB_RATIO, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "rgba(42,28,16,.7)";
    c.lineWidth = 1;
    c.stroke();
    // Fleur-de-lis marks north; the cross marks east.
    const fleur = (x, y, s) => {
      c.save();
      c.translate(x, y);
      c.scale(s, s);
      c.fillStyle = "rgba(48,31,17,.85)";
      c.beginPath();
      c.moveTo(0, -7);
      c.bezierCurveTo(3.2, -4.5, 3.4, -1.5, 0.9, 0.4);
      c.lineTo(2.6, 0.4);
      c.lineTo(2.6, 1.9);
      c.lineTo(-2.6, 1.9);
      c.lineTo(-2.6, 0.4);
      c.lineTo(-0.9, 0.4);
      c.bezierCurveTo(-3.4, -1.5, -3.2, -4.5, 0, -7);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(-1.9, 2.7);
      c.quadraticCurveTo(0, 5.6, 1.9, 2.7);
      c.quadraticCurveTo(1.4, 4.6, 0, 5);
      c.quadraticCurveTo(-1.4, 4.6, -1.9, 2.7);
      c.closePath();
      c.fill();
      c.restore();
    };
    fleur(0, -r - 9, 1.15);
    c.strokeStyle = "rgba(48,31,17,.85)";
    c.lineWidth = 1.7;
    c.save();
    c.translate(r + 8, 0);
    c.beginPath();
    c.moveTo(0, -4.5);
    c.lineTo(0, 4.5);
    c.moveTo(-4.5, 0);
    c.lineTo(4.5, 0);
    c.stroke();
    c.restore();
    // The eight classical winds in small capitals around the rim.
    c.fillStyle = "rgba(45,30,17,.78)";
    c.font = `700 ${Math.max(7, Math.round(r * 0.1))}px Georgia`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (const wind of WIND_ROSE_NAMES) {
      c.fillText(
        wind.label,
        Math.cos(wind.angle) * r * 1.22,
        Math.sin(wind.angle) * r * 1.22,
      );
    }
    c.restore();
  }

  function roundedRectPath(c, x, y, width, height, radius) {
    const safeRadius = Math.min(radius, width / 2, height / 2);
    c.moveTo(x + safeRadius, y);
    c.lineTo(x + width - safeRadius, y);
    c.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
    c.lineTo(x + width, y + height - safeRadius);
    c.quadraticCurveTo(
      x + width,
      y + height,
      x + width - safeRadius,
      y + height,
    );
    c.lineTo(x + safeRadius, y + height);
    c.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
    c.lineTo(x, y + safeRadius);
    c.quadraticCurveTo(x, y, x + safeRadius, y);
    c.closePath();
  }

  // The sheet's base pigment, paper grain, and fibers. It yields between
  // sections and grain batches, each outside a balanced save/restore, so a
  // sliced bake never spends a long stretch here.
  function* parchmentBaseSteps(c, day, shows) {
    c.clearRect(0, 0, WORLD.w, WORLD.h);
    const base = c.createLinearGradient(0, 0, 0, WORLD.h);
    // Desaturated verdigris pigment, with the same paper grain and engraved
    // marks as the land. The sea reads as a watercolor wash on the atlas.
    const sea = seasonalSeaPalette(day);
    base.addColorStop(0, sea[0]);
    base.addColorStop(0.5, sea[1]);
    base.addColorStop(1, sea[2]);
    c.fillStyle = base;
    c.fillRect(0, 0, WORLD.w, WORLD.h);
    const rnd = mulberry32(9917);
    c.save();
    for (let i = 0; i < 110; i++) {
      const x = rnd() * WORLD.w;
      const y = rnd() * WORLD.h;
      const radius = 120 + rnd() * 280;
      // Repeat pigment blooms over the seam, just like the land contours.
      if (!shows(x, y, radius)) continue;
      for (const offset of [-WORLD.w, 0, WORLD.w]) {
        const wash = c.createRadialGradient(
          x + offset,
          y,
          0,
          x + offset,
          y,
          radius,
        );
        wash.addColorStop(
          0,
          i % 3 ? "rgba(31,91,91,.10)" : "rgba(245,228,172,.16)",
        );
        wash.addColorStop(1, "rgba(134,169,148,0)");
        c.fillStyle = wash;
        c.fillRect(x + offset - radius, y - radius, radius * 2, radius * 2);
      }
    }
    for (let i = 0; i < 85; i++) {
      const x = rnd() * WORLD.w,
        y = rnd() * WORLD.h,
        rx = 18 + rnd() * 120,
        ry = 10 + rnd() * 72;
      const g = c.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
      g.addColorStop(0, `rgba(88,48,18,${0.02 + rnd() * 0.07})`);
      g.addColorStop(1, "rgba(88,48,18,0)");
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(x, y, rx, ry, rnd() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
    yield;
    for (let batch = 0; batch < PARCHMENT_GRAIN; batch += GRAIN_BATCH) {
      c.save();
      // Each fleck's opacity goes through globalAlpha: parsing a fresh colour
      // string for every one of these 26,000 flecks dominated the paper's cost.
      c.fillStyle = "rgb(70,42,20)";
      for (let i = batch; i < batch + GRAIN_BATCH; i++) {
        const x = rnd() * WORLD.w,
          y = rnd() * WORLD.h,
          a = 0.08 + rnd() * 0.34,
          w = 0.5 + rnd() * 1.7,
          h = 0.5 + rnd() * 1.7;
        if (!shows(x, y, 3)) continue;
        c.globalAlpha = 0.2 * a;
        c.fillRect(x, y, w, h);
      }
      c.restore();
      yield;
    }
    c.save();
    c.globalAlpha = 0.13;
    c.strokeStyle = "rgba(72,40,17,.55)";
    for (let i = 0; i < 1300; i++) {
      const x = rnd() * WORLD.w,
        y = rnd() * WORLD.h,
        len = 7 + rnd() * 32,
        rise = (rnd() - 0.5) * 2;
      if (!shows(x, y, 42)) continue;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + len, y + rise);
      c.stroke();
    }
    c.restore();
    yield;
    // The same weathered-skin photograph the opening scroll multiplies over
    // the chart, so the living map keeps the intro's physical material.
    if (parchmentTexture) {
      c.save();
      c.globalCompositeOperation = "multiply";
      c.globalAlpha = 0.36;
      const tileW = WORLD.w / 3;
      // An image element, or an ImageBitmap on the season worker.
      const tileH =
        tileW *
        ((parchmentTexture.naturalHeight ?? parchmentTexture.height) /
          (parchmentTexture.naturalWidth ?? parchmentTexture.width));
      const rows = Math.ceil(WORLD.h / tileH);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < 3; col++) {
          // Mirror alternate tiles so the photograph never shows a seam.
          const flipX = col % 2 === 1;
          const flipY = row % 2 === 1;
          c.save();
          c.translate(
            col * tileW + (flipX ? tileW : 0),
            row * tileH + (flipY ? tileH : 0),
          );
          c.scale(flipX ? -1 : 1, flipY ? -1 : 1);
          c.drawImage(parchmentTexture, 0, 0, tileW, tileH);
          c.restore();
        }
      }
      c.restore();
    }
    // Polar wear darkens north and south only. East and west remain seamless
    // because those chart edges touch when sailing around the globe.
    const polar = c.createLinearGradient(0, 0, 0, WORLD.h);
    polar.addColorStop(0, "rgba(49,24,8,.43)");
    polar.addColorStop(0.08, "rgba(75,39,14,.12)");
    polar.addColorStop(0.22, "rgba(75,39,14,0)");
    polar.addColorStop(0.78, "rgba(75,39,14,0)");
    polar.addColorStop(0.92, "rgba(75,39,14,.12)");
    polar.addColorStop(1, "rgba(49,24,8,.43)");
    c.fillStyle = polar;
    c.fillRect(0, 0, WORLD.w, WORLD.h);
  }
  function drawRhumbWeb(c, centers) {
    const rays = rhumbRayAngles(16);
    c.save();
    c.beginPath();
    c.rect(0, 38, WORLD.w, WORLD.h - 76);
    c.clip();
    for (const center of centers) {
      const offsets = [0];
      if (center.x - center.radius < 0) offsets.push(WORLD.w);
      if (center.x + center.radius > WORLD.w) offsets.push(-WORLD.w);
      for (const offset of offsets) {
        for (let index = 0; index < rays.length; index += 1) {
          const ink = rhumbInk(index);
          c.strokeStyle = `rgba(${ink.color},${center.major ? 0.22 : 0.15})`;
          c.lineWidth = center.major ? 1.1 : 0.9;
          c.beginPath();
          c.moveTo(center.x + offset, center.y);
          c.lineTo(
            center.x + offset + Math.cos(rays[index]) * center.radius,
            center.y + Math.sin(rays[index]) * center.radius,
          );
          c.stroke();
        }
      }
      if (!center.major) {
        // Blind centers leave a pinprick and a small star at their hub, the
        // way construction points show on surviving charts.
        c.strokeStyle = "rgba(58,44,26,.4)";
        c.lineWidth = 0.9;
        for (const angle of rhumbRayAngles(8)) {
          c.beginPath();
          c.moveTo(
            center.x + Math.cos(angle) * 4,
            center.y + Math.sin(angle) * 4,
          );
          c.lineTo(
            center.x + Math.cos(angle) * 11,
            center.y + Math.sin(angle) * 11,
          );
          c.stroke();
        }
        c.fillStyle = "rgba(58,44,26,.5)";
        c.beginPath();
        c.arc(center.x, center.y, 1.6, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }

  // Each island's terrain, planned once for every bake and for the renderers
  // that draw over the sheet. Yields after each island it plans.
  function* terrainPlanSteps() {
    const mountainLands = new Set([
      LAND_NAMES.thrymmSpires,
      LAND_NAMES.drazhmark,
      LAND_NAMES.veyrAshreach,
      LAND_NAMES.sivvynIsle,
      LAND_NAMES.thornvayle,
      LAND_NAMES.sythrenCoast,
      LAND_NAMES.orynthSteppe,
      LAND_NAMES.aurelmarch,
      LAND_NAMES.solvyrMarch,
      LAND_NAMES.verdantate,
      LAND_NAMES.stormvaneCrown,
      PORT_NAMES.ossuwhale,
      LAND_NAMES.rimevault,
    ]);

    for (const [li, l] of lands.entries()) {
      if (terrainPlans.has(li)) continue;
      const center = polygonCentroid(l.poly);
      const clearings = ports.map((port) => ({
        x: port.x + Math.round((center.x - port.x) / WORLD.w) * WORLD.w,
        y: port.y,
        rx: Math.max(48, port.name.length * 5.5),
        ry: 50,
      }));
      if (l.name)
        clearings.push({
          x: center.x,
          y: center.y - 8,
          rx: Math.max(45, l.name.length * 7),
          ry: 23,
        });
      const terrain = planTerrainIllustration(l.poly, 1349 + li * 97, {
        mountainous: mountainLands.has(l.name),
        biome: terrainBiome(l),
        clearings,
      });
      terrainPlans.set(li, terrain);
      terrainIslands[li] = {
        poly: coastOutlines[li],
        terrain,
        depth: coastFaceDepth(li, l.satellite) * MAP_TILT_TAN,
        shoreline: shorePlans[li],
      };
      riverPaths[li] = [...terrain.rivers, ...terrain.tributaries];
      riverBridges[li] = terrain.riverDetails.bridges;
      yield;
    }
  }

  // Whether an island, or the water washed around its coast, can show in the
  // rectangles being painted. The washes reach at most 150 world units out.
  function landShows(li, rects) {
    if (!rects) return true;
    const { left, right, top, bottom } = coastBounds[li];
    const reach = 160;
    return touchesRects(
      rects,
      WORLD,
      left - reach,
      top - reach,
      right + reach,
      bottom + terrainIslands[li].depth + reach,
    );
  }

  // The bake is a generator so the first, startup bake can pause between
  // sections and islands. Each `yield` marks a point where nothing is half
  // drawn outside a balanced save/restore on the sheet's own context.
  function buildMapLayer() {
    for (const step of mapLayerSteps()) void step;
  }

  //
  // With `rects` only what can show in them is drawn; the caller clips to
  // them. Every random draw is still taken, so they come out just as those
  // parts of a whole sheet would.
  function* mapLayerSteps(m = sheetContext, day = seasonDay, rects = null) {
    const shows = rects
      ? (x, y, reach) =>
          touchesRects(rects, WORLD, x - reach, y - reach, x + reach, y + reach)
      : () => true;
    m.setTransform(
      mapLayer.width / WORLD.w,
      0,
      0,
      mapLayer.height / WORLD.h,
      0,
      0,
    );
    yield* parchmentBaseSteps(m, day, shows);
    yield;
    const rnd = mulberry32(91);

    // Broad, translucent soundings make the open sea read as a set of basins
    // instead of a single flat wash. Repeat fields at the meridian seam.
    seaRegionLabels.forEach(([, x, y], index) => {
      const radius = 300 + ((index * 79) % 190);
      if (!shows(x, y, radius + 2)) return;
      const verticalScale = 0.58 + (index % 3) * 0.09;
      const offsets = [0];
      if (x - radius < 0) offsets.push(WORLD.w);
      if (x + radius > WORLD.w) offsets.push(-WORLD.w);
      for (const offset of offsets) {
        m.save();
        m.translate(x + offset, y);
        m.scale(1, verticalScale);
        const wash = m.createRadialGradient(0, 0, 10, 0, 0, radius);
        wash.addColorStop(0, "rgba(18,57,77,.32)");
        wash.addColorStop(0.48, "rgba(27,76,89,.17)");
        wash.addColorStop(1, "rgba(40,94,97,0)");
        m.fillStyle = wash;
        m.beginPath();
        m.arc(0, 0, radius, 0, Math.PI * 2);
        m.fill();
        m.strokeStyle = "rgba(38,79,82,.11)";
        m.lineWidth = 1.4;
        m.setLineDash([14, 11, 3, 12]);
        for (const ring of [0.55, 0.78]) {
          m.beginPath();
          m.ellipse(
            0,
            0,
            radius * ring,
            radius * ring,
            index * 0.13,
            0,
            Math.PI * 2,
          );
          m.stroke();
        }
        m.restore();
      }
    });

    yield;

    // sea glyphs and tiny ink specks
    for (let y = 55; y < WORLD.h - 40; y += 31) {
      for (
        let x = 45 + (Math.floor(y / 31) % 2) * 36;
        x < WORLD.w - 40;
        x += 76
      ) {
        if (onLand(x, y) || rnd() <= 0.11) continue;
        const glyphX = x + (rnd() - 0.5) * 18;
        const glyphY = y + (rnd() - 0.5) * 8;
        const size = 0.58 + rnd() * 0.55;
        const alpha = 0.1 + rnd() * 0.11;
        if (shows(glyphX, glyphY, 20))
          drawWaveGlyph(m, glyphX, glyphY, size, alpha);
      }
    }
    yield;
    roughSeas.forEach((sea, seaIndex) => {
      const seaRnd = mulberry32(8200 + seaIndex * 97);
      for (let i = 0; i < 155 * sea.strength; i++) {
        const theta = seaRnd() * Math.PI * 2;
        const radius = Math.sqrt(seaRnd());
        const x = sea.x + Math.cos(theta) * sea.rx * radius;
        const y = sea.y + Math.sin(theta) * sea.ry * radius;
        if (onLand(x, y)) continue;
        const size = 0.55 + seaRnd() * 0.75;
        const angle = sea.angle + (seaRnd() - 0.5) * 0.32;
        const alpha = 0.15 + seaRnd() * 0.14;
        if (shows(x, y, 36)) drawRoughWaterMark(m, x, y, size, angle, alpha);
      }
    });

    yield;

    // The portolan rhumb web: fine bearing lines radiating from the great
    // roses and from blind centers hidden out at sea, alternating vermillion
    // and viridian ink like Benincasa's charts. Land painted later covers the
    // lattice, so it reads across open water exactly as a navigator used it.
    drawRhumbWeb(
      m,
      createRhumbWeb(
        {
          width: WORLD.w,
          height: WORLD.h,
          anchors: [
            [WORLD.w * 0.36, WORLD.h * 0.1],
            [WORLD.w * 0.72, WORLD.h * 0.13],
            [WORLD.w * 0.94, WORLD.h * 0.88],
          ],
        },
        (x, y) => !onLand(x, y),
        4711,
      ),
    );

    yield;

    // Trade routes are generated with the same transform as their ports.
    merchantRoutePaths.forEach((route) => drawRoute(m, route.points, null));

    // shoals, bars, currents and hazards
    for (const values of worldShoals) {
      const [x, y, rx, ry] = values;
      // The label above a shoal can be wider than the shoal itself.
      if (shows(x, y, Math.max(rx, ry) + 200)) drawShoal(m, ...values);
    }
    worldCurrents.forEach((values) => drawCurrent(m, ...values));
    worldMonsters.forEach((values) => drawSeaMonster(m, ...values));

    yield;

    // small islets and reefs, visually rich but not collision obstacles
    for (let i = 0; i < 210; i++) {
      let x = rnd() * WORLD.w,
        y = rnd() * WORLD.h,
        guard = 0;
      while (
        (onLand(x, y) ||
          ports.some((p) => wrappedDistance(x, y, p.x, p.y) < 70)) &&
        guard++ < 20
      ) {
        x = rnd() * WORLD.w;
        y = rnd() * WORLD.h;
      }
      if (onLand(x, y)) continue;
      const size = 4 + rnd() * 8;
      if (shows(x, y, 24)) drawRock(m, x, y, size);
    }

    yield;

    // Latitude and longitude lines reinforce that this is an encircling world.
    m.save();
    m.strokeStyle = "rgba(62,45,26,.13)";
    m.lineWidth = 1;
    m.setLineDash([5, 12]);
    for (let x = 0; x <= WORLD.w; x += 800) {
      m.beginPath();
      m.moveTo(x, 35);
      m.lineTo(x, WORLD.h - 35);
      m.stroke();
    }
    for (let y = 400; y < WORLD.h; y += 400) {
      m.beginPath();
      m.moveTo(0, y);
      m.lineTo(WORLD.w, y);
      m.stroke();
    }
    // Gilded north and south borders with the chartmaker's tick divisions.
    // East and west stay bare because those edges touch when sailing.
    m.setLineDash([]);
    const gold = m.createLinearGradient(0, 0, WORLD.w, 0);
    gold.addColorStop(0, "#8a5f28");
    gold.addColorStop(0.18, "#c49b47");
    gold.addColorStop(0.5, "#9a7132");
    gold.addColorStop(0.82, "#c49b47");
    gold.addColorStop(1, "#8a5f28");
    m.strokeStyle = gold;
    m.lineWidth = 4.5;
    m.beginPath();
    m.moveTo(0, 24);
    m.lineTo(WORLD.w, 24);
    m.moveTo(0, WORLD.h - 24);
    m.lineTo(WORLD.w, WORLD.h - 24);
    m.stroke();
    m.strokeStyle = "rgba(55,32,16,.72)";
    m.lineWidth = 1.6;
    m.beginPath();
    m.moveTo(0, 33);
    m.lineTo(WORLD.w, 33);
    m.moveTo(0, WORLD.h - 33);
    m.lineTo(WORLD.w, WORLD.h - 33);
    m.stroke();
    m.strokeStyle = "rgba(56,34,17,.6)";
    m.lineWidth = 1;
    m.beginPath();
    for (let x = 0; x <= WORLD.w; x += 100) {
      const long = x % 500 === 0;
      m.moveTo(x, 15);
      m.lineTo(x, long ? 24 : 20);
      m.moveTo(x, WORLD.h - 15);
      m.lineTo(x, WORLD.h - (long ? 24 : 20));
    }
    m.stroke();
    m.restore();

    // Plan once, then lay sediment beneath every island so a plume can never
    // paint over a neighboring coast. Seasonal rebakes reuse the geometry.
    yield;
    yield* terrainPlanSteps();
    const shownLands = [...lands.entries()].filter(([li]) =>
      landShows(li, rects),
    );
    for (const [li, land] of shownLands) {
      const coastDepth = terrainIslands[li].depth;
      for (const offset of polygonWorldOffsets(land.poly, 100)) {
        m.save();
        m.translate(offset, 0);
        drawCoastalWater(m, coastOutlines[li], shorePlans[li], coastDepth);
        m.restore();
      }
      yield;
    }
    for (const [li, land] of lands.entries()) {
      for (const offset of polygonWorldOffsets(land.poly, 150)) {
        m.save();
        m.translate(offset, 0);
        drawRiverSediment(
          m,
          terrainPlans.get(li).riverDetails,
          terrainIslands[li].depth,
          shorePlans[li],
        );
        m.restore();
      }
      yield;
    }

    // Eroded shore silhouettes, material relief, and internal parchment texture
    for (const [li, l] of shownLands) {
      const coastDepth = terrainIslands[li].depth;
      const shoreline = shorePlans[li];
      const outline = coastOutlines[li];
      // Each coast falls from its raised top edge to its waterline: a wall of
      // stone, or a shelving beach. Back faces are hidden by the land surface drawn next.
      drawWrappedPolyPath(
        m,
        outline,
        (poly) => {
          // Use the same material plan as the shoreline and surf.
          const offset = poly[0][0] - outline[0][0];
          m.save();
          m.translate(offset, 0);
          drawCoastalFaces(m, shoreline, coastDepth);
          m.restore();
        },
        40,
      );
      drawWrappedPolyPath(m, outline, (poly) => {
        polyPath(m, poly);
        const top = Math.min(...poly.map(([, y]) => y));
        const bottom = Math.max(...poly.map(([, y]) => y));
        const pigment = m.createLinearGradient(0, top, 0, bottom);
        pigment.addColorStop(
          0,
          terrainPalette(
            terrainBiome(l),
            seasonalAppearance(day, terrainBiome(l)),
          ).paper,
        );
        pigment.addColorStop(
          1,
          seasonalLandColor(l.color, seasonalAppearance(day, terrainBiome(l))),
        );
        m.fillStyle = pigment;
        m.fill();
        // Hand-mixed pigment washes on some islands, the way late chartmakers
        // tinted their prize landfalls.
        const tint = islandTint(l.name, li);
        if (tint) {
          polyPath(m, poly);
          m.fillStyle = tint;
          m.fill();
        }
      });

      for (const offset of polygonWorldOffsets(l.poly)) {
        m.save();
        m.translate(offset, 0);
        drawCoastalLand(m, outline, shoreline);
        m.restore();
      }

      const terrain = terrainPlans.get(li);
      m.save();
      wrappedClipPath(m, outline);
      m.clip();
      for (const offset of polygonWorldOffsets(l.poly)) {
        m.save();
        m.translate(offset, 0);
        drawTerrainIllustration(
          m,
          terrain,
          seasonalAppearance(day, terrain.biome),
        );
        m.restore();
      }
      m.restore();
      for (const offset of polygonWorldOffsets(l.poly, 25)) {
        m.save();
        m.translate(offset, 0);
        drawRiverMouths(m, terrain.riverDetails, coastDepth, shoreline);
        m.restore();
      }
      yield;
    }

    ports.forEach((p) => drawPortIcon(m, p));

    // Geographic lettering is drawn separately so zoom can reveal it smoothly.
    for (const rose of COMPASS_ROSES)
      drawCompassRose(m, WORLD.w * rose.u, WORLD.h * rose.v, rose.radius);

    // title cartouche in the empty northwestern sea
    m.save();
    m.translate(
      titleCartouche?.x ?? WORLD.w * TITLE_CARTOUCHE.u,
      titleCartouche?.y ?? WORLD.h * TITLE_CARTOUCHE.v,
    );
    m.strokeStyle = "rgba(56,34,17,.55)";
    m.fillStyle = "rgba(222,195,135,.25)";
    m.lineWidth = 2;
    m.beginPath();
    roundedRectPath(m, -155, -52, 310, 112, 18);
    m.fill();
    m.stroke();
    m.strokeStyle = "rgba(196,155,71,.5)";
    m.lineWidth = 1;
    m.beginPath();
    const gilt = TITLE_CARTOUCHE.gilt;
    roundedRectPath(m, gilt.x, gilt.y, gilt.width, gilt.height, gilt.radius);
    m.stroke();
    // Each line shrinks to sit inside the gilt rule, since Georgia's metrics
    // vary by platform and the inscription carries the home port's name.
    const letteringWidth = gilt.width - 24;
    const fitLine = (text, style, size, y) => {
      const sized = fitLetteringSize(
        (s) => {
          m.font = `${style} ${s}px Georgia`;
          return m.measureText(text)?.width ?? 0;
        },
        size,
        letteringWidth,
      );
      m.font = `${style} ${sized}px Georgia`;
      m.fillText(text, 0, y);
    };
    m.fillStyle = "rgba(47,29,15,.78)";
    m.textAlign = "center";
    fitLine("THE ENCIRCLING WORLD", "700", 24, -8);
    fitLine("East and west meet beyond the First Meridian", "italic", 15, 17);
    const homePort = ports.find((port) => port.home);
    m.fillStyle = "rgba(84,60,32,.78)";
    fitLine(
      cartoucheInscription(homePort?.name || PORT_NAMES.orvessaQuay, 17),
      "italic",
      12.5,
      40,
    );
    m.restore();

    yield;

    // Physical wear sits over the ink: foxing blooms in the damp margins,
    // tide stains from an old soaking, drips of candle wax. Seeded so the
    // sheet reads as one surviving object.
    m.save();
    const sheet = { width: WORLD.w, height: WORLD.h };
    const foxingAnchors = [
      { x: 110, y: 150, spread: 62 },
      { x: WORLD.w - 80, y: 110, spread: 52 },
      { x: WORLD.w * 0.62, y: 190, spread: 70 },
      { x: WORLD.w * 0.38, y: WORLD.h - 160, spread: 64 },
      { x: 170, y: WORLD.h * 0.62, spread: 46 },
      { x: WORLD.w - 150, y: WORLD.h - 120, spread: 58 },
    ];
    for (const cluster of foxingClusters(911, foxingAnchors)) {
      for (const speckle of cluster.speckles) {
        m.fillStyle = `rgba(122,66,28,${speckle.alpha})`;
        m.beginPath();
        m.arc(
          cluster.x + speckle.dx,
          cluster.y + speckle.dy,
          speckle.r,
          0,
          Math.PI * 2,
        );
        m.fill();
      }
    }
    for (const stain of tidelines(sheet, 3391, 3)) {
      stain.rings.forEach((radius, ringIndex) => {
        const points = tidelineRingPoints(
          stain.x,
          stain.y,
          radius,
          stain.lobes,
          stain.wobble,
          stain.rotation,
        );
        m.beginPath();
        points.forEach(([px, py], index) =>
          index ? m.lineTo(px, py) : m.moveTo(px, py),
        );
        m.closePath();
        if (ringIndex === 0) {
          m.fillStyle = "rgba(112,66,26,.08)";
          m.fill();
        }
        m.strokeStyle = `rgba(96,54,22,${0.15 - ringIndex * 0.03})`;
        m.lineWidth = 2.6 - ringIndex * 0.7;
        m.stroke();
      });
    }
    for (const drop of waxDrops(sheet, 5153, 5)) {
      m.fillStyle = `rgba(232,206,142,${drop.alpha})`;
      m.beginPath();
      m.arc(drop.x, drop.y, drop.r, 0, Math.PI * 2);
      m.fill();
      m.strokeStyle = "rgba(120,86,38,.26)";
      m.lineWidth = 1;
      m.stroke();
      m.fillStyle = "rgba(255,240,200,.3)";
      m.beginPath();
      m.arc(
        drop.x - drop.r * 0.28,
        drop.y - drop.r * 0.3,
        drop.r * 0.32,
        0,
        Math.PI * 2,
      );
      m.fill();
    }
    m.restore();

    drawTatteredEdges(m);
  }

  // Steps the bake yields once the terrain is planned: the fixed sections,
  // sediment for every island, and two more for each island it paints.
  const MAP_LAYER_FIXED_STEPS =
    9 + 2 + Math.ceil(PARCHMENT_GRAIN / GRAIN_BATCH);
  async function runInSlices(steps, total, report) {
    const budgetMs = 40;
    let done = 0;
    let sliceStart = performance.now();
    for (const step of steps) {
      void step;
      done++;
      if (performance.now() - sliceStart < budgetMs) continue;
      report?.(Math.min(1, done / total));
      await yieldToBrowser();
      sliceStart = performance.now();
    }
    report?.(1);
  }

  // Flat washes of sea and land over the whole sheet, so a chart opened while
  // the rest of the world is still being painted shows its coastlines.
  function underpaintSheet(c, day) {
    c.setTransform(
      mapLayer.width / WORLD.w,
      0,
      0,
      mapLayer.height / WORLD.h,
      0,
      0,
    );
    c.fillStyle = seasonalSeaPalette(day)[1];
    c.fillRect(0, 0, WORLD.w, WORLD.h);
    // About as much as the soundings and paper grain darken the finished sea.
    c.fillStyle = "rgba(30,42,28,.38)";
    c.fillRect(0, 0, WORLD.w, WORLD.h);
    c.strokeStyle = "rgba(56,34,17,.5)";
    c.lineWidth = 2;
    lands.forEach((land, li) => {
      c.fillStyle = seasonalLandColor(
        land.color,
        seasonalAppearance(day, terrainBiome(land)),
      );
      drawWrappedPolyPath(c, coastOutlines[li], (poly) => {
        polyPath(c, poly);
        c.fill();
        c.stroke();
      });
    });
  }

  // Paints only `rects` of the live sheet, exactly as a whole bake would.
  function* rectSteps(rects) {
    if (!paintedRects) {
      underpaintSheet(sheetContext, seasonDay);
      paintedRects = [];
    }
    sheetContext.save();
    try {
      sheetContext.setTransform(
        mapLayer.width / WORLD.w,
        0,
        0,
        mapLayer.height / WORLD.h,
        0,
        0,
      );
      sheetContext.beginPath();
      for (const { left, top, right, bottom } of rects)
        sheetContext.rect(left, top, right - left, bottom - top);
      sheetContext.clip();
      yield* mapLayerSteps(sheetContext, seasonDay, rects);
      paintedRects.push(...rects);
    } finally {
      // Also when the whole sheet arrives first and the rest is abandoned.
      sheetContext.restore();
    }
  }
  // Call before painting the live sheet as a whole.
  function abandonExtension() {
    extension?.return();
    extension = null;
  }

  // Torn, deckled north and south sheet edges — the vellum ends even though
  // the world it charts wraps east to west.
  function drawTatteredEdges(c) {
    const points = tatteredEdge(808, { maxDepth: 15, biteDepth: 24 });
    const step = 8;
    const topEdge = (offset) => {
      c.beginPath();
      for (let x = 0; x <= WORLD.w + step; x += step) {
        const y = edgeDepthAt(points, x / WORLD.w) + offset;
        if (x === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
    };
    const bottomEdge = (offset) => {
      c.beginPath();
      for (let x = 0; x <= WORLD.w + step; x += step) {
        const y = WORLD.h - edgeDepthAt(points, x / WORLD.w) - offset;
        if (x === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
    };
    c.save();
    c.globalCompositeOperation = "destination-out";
    topEdge(0);
    c.lineTo(WORLD.w, -2);
    c.lineTo(0, -2);
    c.closePath();
    c.fill();
    bottomEdge(0);
    c.lineTo(WORLD.w, WORLD.h + 2);
    c.lineTo(0, WORLD.h + 2);
    c.closePath();
    c.fill();
    c.restore();
    c.save();
    c.strokeStyle = "rgba(76,44,18,.5)";
    c.lineWidth = 1.2;
    topEdge(0);
    c.stroke();
    bottomEdge(0);
    c.stroke();
    c.strokeStyle = "rgba(240,214,160,.38)";
    c.lineWidth = 0.8;
    topEdge(2.2);
    c.stroke();
    bottomEdge(2.2);
    c.stroke();
    c.restore();
  }

  if (yieldToBrowser) {
    await runInSlices(terrainPlanSteps(), lands.length, onProgress);
    await yieldToBrowser();
  } else buildMapLayer();
  const mountainShadows = createMountainShadowRendering({
    world: WORLD,
    lands: lands.map((land, index) => ({
      ...land,
      poly: coastOutlines[index],
    })),
    terrainPlans,
    ports,
    shorePlans,
    coastDepths: lands.map(
      (land, index) => coastFaceDepth(index, land.satellite) * MAP_TILT_TAN,
    ),
  });
  // A sliced bake paints a spare sheet, so the chart stays whole meanwhile.
  let bakeProbe = null;
  function startSeasonBake(day, key, inPlace) {
    if (inPlace) abandonExtension();
    if (!inPlace && seasonSheetBaker) return requestSeasonSheet(day, key);
    let target = sheetContext;
    let spare = null;
    if (!inPlace) {
      spare = document.createElement("canvas");
      spare.width = mapLayer.width;
      spare.height = mapLayer.height;
      target = spare.getContext("2d");
    }
    return {
      day,
      key,
      spare,
      steps: mapLayerSteps(target, day),
      // Drawing a 1x1 corner of the spare sheet makes the browser rasterize
      // the slice queued so far, spreading that work across frames instead
      // of leaving all of it for the final copy.
      finishQueuedWork() {
        if (!spare) return;
        bakeProbe ||= document.createElement("canvas");
        bakeProbe.width = bakeProbe.height = 1;
        bakeProbe.getContext("2d").drawImage(spare, 0, 0, 1, 1, 0, 0, 1, 1);
      },
    };
  }
  // A bake on the season worker: `sheet` holds its image once it arrives,
  // and `failed` is set if it cannot come.
  function requestSeasonSheet(day, key) {
    const bake = { day, key, sheet: null, failed: false };
    seasonSheetBaker.bake(day, game.regionalEconomy).then(
      (sheet) => {
        // A bake abandoned for one painted here is not needed any more.
        if (seasonBake === bake) bake.sheet = sheet;
        else sheet?.close?.();
      },
      () => {
        bake.failed = true;
      },
    );
    return bake;
  }
  function finishSeasonBake() {
    const { day, key, spare, sheet } = seasonBake;
    seasonBake = null;
    abandonExtension();
    const source = spare ?? sheet;
    if (source) {
      sheetContext.save();
      sheetContext.setTransform(1, 0, 0, 1, 0, 0);
      sheetContext.globalCompositeOperation = "copy";
      sheetContext.drawImage(source, 0, 0, mapLayer.width, mapLayer.height);
      sheetContext.restore();
      // Release the spare sheet's memory until the next season.
      if (spare) spare.width = spare.height = 0;
      else sheet.close?.();
    }
    seasonDay = day;
    seasonKey = key;
    paintedRects = null;
    terrainDetailRendering.invalidate();
  }

  return {
    mountainShadows,
    exploredCtx,
    exploredMask,
    FOG_MASK_SCALE,
    fogCanvas,
    fogCtx,
    mapLayer,
    // Sheet pixels per world unit; map a world rectangle through it before
    // reading a source rectangle out of `mapLayer`.
    chartScale: mapLayer.width / WORLD.w,
    drawTerrainDetails: (c, options, levels) =>
      terrainDetailRendering.draw(c, options, levels),
    updateTerrainDetails: (options) => terrainDetailRendering.update(options),
    riverPaths,
    riverBridges,
    minimapFog,
    minimapFogCtx,
    // The startup bake, in slices, for a chart created with `yieldToBrowser`.
    // Paints the season of the current game day: only the waters in `view`
    // (see chartView) when one is given, or else the whole sheet. After a
    // partial bake `updateSeason` paints the whole sheet, by the same path as
    // a season change, and swaps it in.
    async paintSheet(view = null, report = null) {
      seasonDay = game.day;
      seasonKey = seasonAtDay(seasonDay).key;
      const rects = view && sheetRects(view, WORLD, mapLayer);
      const painted = lands.filter((_, li) => landShows(li, rects));
      await runInSlices(
        rects ? rectSteps(rects) : mapLayerSteps(),
        MAP_LAYER_FIXED_STEPS + lands.length + painted.length * 2,
        report,
      );
    },
    // Keeps a partly painted sheet ahead of the ship until the whole one is
    // in. Once part of `near` is unpainted, that and the unpainted parts of
    // the views in `ahead` are painted for about `budgetMs` a call; if the ship gets there
    // first and part of `visible` is still unpainted, they are finished at
    // once. Returns true when that changed what `visible` shows.
    extendSheet({ visible, near, ahead, budgetMs }) {
      if (!paintedRects) return false;
      const unpainted = (view, done = paintedRects) =>
        sheetRects(view, WORLD, mapLayer, done);
      if (!extension) {
        if (!unpainted(near).length) return false;
        const rects = [];
        for (const view of [near, ...ahead])
          rects.push(...unpainted(view, [...paintedRects, ...rects]));
        extension = rectSteps(rects);
      }
      const late = unpainted(visible).length > 0;
      const started = performance.now();
      let done;
      do done = extension.next().done;
      while (!done && (late || performance.now() - started < budgetMs));
      if (done) extension = null;
      return late;
    },
    // Seasonal pigment steps reuse the deterministic terrain plans. Returns
    // true when the live sheet changed. Without a budget the sheet is rebuilt
    // in place at once. With `budgetMs`, the season worker paints the new
    // sheet, if there is one, and it is copied over the chart on the first
    // call after it arrives; otherwise the new season is painted onto a spare
    // sheet for about that long per call and copied over the chart when
    // complete, so no single frame pays for the whole bake. A season asked
    // for during a bake waits for it to finish, so slow devices still make
    // progress however quickly days pass.
    updateSeason(day = game.day, { budgetMs = Infinity } = {}) {
      const started = performance.now();
      let changed = false;
      for (;;) {
        if (!seasonBake) {
          const key = seasonAtDay(day).key;
          if (key === seasonKey && !paintedRects) {
            seasonDay = day;
            return changed;
          }
          seasonBake = startSeasonBake(day, key, budgetMs === Infinity);
        }
        if (!seasonBake.steps) {
          // On the season worker. Once it has failed, or when a call cannot
          // wait for it, the same season is painted here instead.
          if (!seasonBake.sheet) {
            if (!seasonBake.failed && budgetMs !== Infinity) return changed;
            if (seasonBake.failed) seasonSheetBaker = null;
            const { day: bakeDay, key } = seasonBake;
            seasonBake = startSeasonBake(bakeDay, key, budgetMs === Infinity);
            continue;
          }
        } else {
          let done;
          do done = seasonBake.steps.next().done;
          while (!done && performance.now() - started < budgetMs);
          if (!done) {
            seasonBake.finishQueuedWork();
            return changed;
          }
        }
        finishSeasonBake();
        changed = true;
        if (performance.now() - started >= budgetMs) return changed;
      }
    },
    // Paints the whole sheet for `day` in place at once, whatever season it
    // shows: the season worker's bake.
    bakeSheet(day) {
      seasonBake = null;
      abandonExtension();
      for (const step of mapLayerSteps(sheetContext, day)) void step;
      paintedRects = null;
      seasonDay = day;
      seasonKey = seasonAtDay(day).key;
      terrainDetailRendering.invalidate();
    },
  };
}
