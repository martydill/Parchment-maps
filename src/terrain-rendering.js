import { planRiverDetails } from "./core/rivers.js";
import { drawRiverChannels, drawRiverSettlements } from "./river-rendering.js";
import { LIGHT_DIRECTION } from "./core/lighting.js";
import { mixSeasonColor } from "./core/seasons.js";
import { drawSculptedRidge } from "./sculpted-terrain-rendering.js";
import { drawPigmentGranulation } from "./shoreline-rendering.js";
import { grainTileCell, planGrainTile } from "./core/shoreline.js";
import { terrainSilhouettes } from "./core/terrain.js";
import { biomeTraits, treeStyle } from "./core/biomes.js";
import { drawLandCover } from "./land-cover-rendering.js";

// Tree crowns share one pre-granulated tile per pigment pair. A world holds
// thousands of trees; painting 65 grains under two clips for every crown
// (five times over for a palm) dominated the chart bake on phones. Each crown
// now fills one cell of a cached pattern: one clip and one fill.
const TREE_GRAIN_TILE = planGrainTile({ size: 10, count: 65 });
// Tile pixels per world unit: crisp for crowns up to twice the reference size
// on the full-resolution sheet.
const TREE_GRAIN_RESOLUTION = 3;
const TREE_GRAIN_CACHE_LIMIT = 48;
const treeGrainTiles = new Map();
const treeGrainPatterns = new WeakMap();

function createTileCanvas(width, height) {
  const { OffscreenCanvas } = globalThis;
  if (typeof OffscreenCanvas === "function")
    return new OffscreenCanvas(width, height);
  // Older Safari has no OffscreenCanvas; a detached DOM canvas works there.
  if (typeof HTMLCanvasElement === "function") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

function paintTreeGrainTile(ground, light) {
  const tile = TREE_GRAIN_TILE;
  const scale = TREE_GRAIN_RESOLUTION;
  const canvas = createTileCanvas(
    Math.ceil(tile.width * scale),
    Math.ceil(tile.height * scale),
  );
  const c = canvas?.getContext("2d");
  if (!c) return null;
  c.scale(scale, scale);
  for (const cell of tile.cells) {
    // Grains near a box edge overhang it, as they did under the crown clip.
    c.save();
    c.beginPath();
    c.rect(cell.x, cell.y, tile.cellWidth, tile.cellHeight);
    c.clip();
    for (const grain of cell.grains) {
      c.globalAlpha = grain.alpha;
      c.fillStyle = grain.light ? light : ground;
      c.fillRect(grain.x, grain.y, grain.radius * 1.6, grain.radius);
    }
    c.restore();
  }
  return canvas;
}

// Returns null where patterns are unavailable (tests, very old browsers);
// callers then granulate the crown grain by grain as before.
function treeGrainPattern(c, ground, light) {
  if (typeof c.createPattern !== "function") return null;
  const key = `${ground}|${light}`;
  let patterns = treeGrainPatterns.get(c);
  if (!patterns) treeGrainPatterns.set(c, (patterns = new Map()));
  if (patterns.has(key)) return patterns.get(key);
  let tile = treeGrainTiles.get(key);
  if (!tile) {
    tile = paintTreeGrainTile(ground, light);
    // Without a canvas to paint into, granulate grain by grain this time.
    if (!tile) return null;
    // Seasons shift pigments; keep only the most recent pairs.
    if (treeGrainTiles.size >= TREE_GRAIN_CACHE_LIMIT)
      treeGrainTiles.delete(treeGrainTiles.keys().next().value);
    treeGrainTiles.set(key, tile);
  }
  const pattern = c.createPattern(tile, "no-repeat") ?? null;
  if (patterns.size >= TREE_GRAIN_CACHE_LIMIT)
    patterns.delete(patterns.keys().next().value);
  patterns.set(key, pattern);
  return pattern;
}

const palettes = {
  temperate: {
    paper: "#b2ac78",
    leaf: "#657044",
    leafLight: "#a7ac75",
    ground: "67,87,46",
    wash: "227,202,135",
  },
  alpine: {
    paper: "#b8b8a0",
    leaf: "#596b58",
    leafLight: "#b8c4a1",
    ground: "62,85,75",
    wash: "222,225,204",
  },
  tropical: {
    paper: "#adb77c",
    leaf: "#527047",
    leafLight: "#a7bb70",
    ground: "54,94,50",
    wash: "204,217,139",
  },
  volcanic: {
    paper: "#b09a7d",
    leaf: "#666044",
    leafLight: "#aea278",
    ground: "91,69,49",
    wash: "179,139,105",
  },
  arid: {
    paper: "#cbb17a",
    leaf: "#797048",
    leafLight: "#bcb075",
    ground: "120,97,52",
    wash: "237,196,125",
  },
  marsh: {
    paper: "#a9b494",
    leaf: "#637657",
    leafLight: "#adb88a",
    ground: "58,94,77",
    wash: "184,210,171",
  },
  woodland: {
    paper: "#a3a872",
    leaf: "#4f6a3c",
    leafLight: "#98ad68",
    ground: "48,78,40",
    wash: "206,210,140",
  },
  boreal: {
    paper: "#a2ab8f",
    leaf: "#3f5e4a",
    leafLight: "#8ea58a",
    ground: "44,70,58",
    wash: "196,208,180",
  },
  tundra: {
    paper: "#bdbca8",
    leaf: "#5f6e5c",
    leafLight: "#bcc4ad",
    ground: "92,98,82",
    wash: "226,226,212",
  },
  savanna: {
    paper: "#c9b874",
    leaf: "#6f723c",
    leafLight: "#c0b86c",
    ground: "118,102,50",
    wash: "232,206,120",
  },
  mediterranean: {
    paper: "#c2b682",
    leaf: "#5c6c46",
    leafLight: "#aeb582",
    ground: "92,92,58",
    wash: "232,212,150",
  },
  moorland: {
    paper: "#ae9f86",
    leaf: "#5b6347",
    leafLight: "#a59e7c",
    ground: "84,70,68",
    wash: "205,184,172",
  },
};

const hexFromRgb = (color) =>
  "#" +
  color
    .split(",")
    .map((value) => Number(value).toString(16).padStart(2, "0"))
    .join("");
const rgbFromHex = (color) =>
  [1, 3, 5]
    .map((offset) => parseInt(color.slice(offset, offset + 2), 16))
    .join(",");

export function seasonalLandColor(base, season) {
  return mixSeasonColor(
    mixSeasonColor(
      mixSeasonColor(base, "#b1c991", season.growth * 0.45),
      "#c4a16e",
      season.dryness * 0.65,
    ),
    "#e3eae3",
    season.snow * 0.92,
  );
}

export function terrainPalette(biome, season) {
  const base = palettes[biome] || palettes.temperate;
  if (!season) return base;
  return {
    ...base,
    paper: seasonalLandColor(base.paper, season),
    ground: rgbFromHex(seasonalLandColor(hexFromRgb(base.ground), season)),
    wash: rgbFromHex(seasonalLandColor(hexFromRgb(base.wash), season)),
    leaf: mixSeasonColor(base.leaf, season.leaf, 0.8),
    leafLight: mixSeasonColor(base.leafLight, season.leafLight, 0.8),
  };
}

function drawRidge(c, { a, b, width, layers }, palette) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length,
    ny = dx / length;
  if (layers) drawSculptedRidge(c, { layers }, palette);
  // Parallel engraved contours tie individual summits into one landform.
  for (const side of [-1, 1]) {
    for (const level of [1, 1.55, 2.1]) {
      const spread = width * side * level;
      c.beginPath();
      c.moveTo(a.x + nx * spread, a.y + ny * spread + 8);
      c.quadraticCurveTo(
        (a.x + b.x) / 2 + nx * spread * 0.7,
        (a.y + b.y) / 2 + ny * spread * 0.7 + 6,
        b.x + nx * spread,
        b.y + ny * spread + 8,
      );
      c.strokeStyle = `rgba(66,53,32,${0.23 / level})`;
      c.lineWidth = 0.85;
      c.stroke();
    }
  }
  c.beginPath();
  c.moveTo(a.x, a.y - a.size * 0.55);
  c.lineTo(b.x, b.y - b.size * 0.55);
  c.lineTo(b.x - LIGHT_DIRECTION.x * width, b.y - LIGHT_DIRECTION.y * width);
  c.lineTo(a.x - LIGHT_DIRECTION.x * width, a.y - LIGHT_DIRECTION.y * width);
  c.closePath();
  c.fillStyle = "rgba(53,43,29,.28)";
  c.fill();
  c.strokeStyle = "rgba(62,48,28,.32)";
  c.lineWidth = 0.7;
  for (let along = 0; along < length; along += 6) {
    const t = along / length;
    const x = a.x + dx * t,
      y = a.y + dy * t;
    c.beginPath();
    c.moveTo(x + LIGHT_DIRECTION.x * 4, y + LIGHT_DIRECTION.y * 4);
    c.lineTo(
      x - LIGHT_DIRECTION.x * width * 0.9,
      y - LIGHT_DIRECTION.y * width * 0.9,
    );
    c.stroke();
  }
}

function granulateTree(c, size, variant, palette) {
  c.save();
  // The active crown path excludes gaps between fronds and fir tiers.
  c.clip();
  const ground = `rgb(${palette.ground})`;
  const pattern = treeGrainPattern(c, ground, palette.leafLight);
  if (pattern) {
    // Map the chosen cell onto this crown's box, scaled to the crown size.
    const tile = TREE_GRAIN_TILE;
    const cell = grainTileCell(tile, variant);
    const pixels = TREE_GRAIN_RESOLUTION;
    const scale = size / tile.size / pixels;
    c.scale(scale, scale);
    c.translate(
      (-tile.size - cell.x) * pixels,
      (-tile.size * 1.5 - cell.y) * pixels,
    );
    c.fillStyle = pattern;
    c.fillRect(
      cell.x * pixels,
      cell.y * pixels,
      tile.cellWidth * pixels,
      tile.cellHeight * pixels,
    );
    c.restore();
    return;
  }
  drawPigmentGranulation(
    c,
    [
      [-size, -size * 1.5],
      [size, -size * 1.5],
      [size, 0],
      [-size, 0],
    ],
    Math.floor(variant * 65535),
    ground,
    palette.leafLight,
    65,
  );
  c.restore();
}

function drawTree(c, tree, biome, season) {
  const { x, y, size: s, variant } = tree;
  const style = treeStyle(biome, variant);
  const palette = terrainPalette(biome, season);
  if (season && season.autumn) {
    palette.leaf =
      style === "conifer"
        ? (palettes[biome] || palettes.temperate).leaf
        : mixSeasonColor(
            palette.leaf,
            variant > 0.65 ? "#a04d39" : "#ce943d",
            season.autumn * 0.55,
          );
  }
  c.save();
  c.translate(x, y);
  c.fillStyle = "rgba(26,38,25,.25)";
  c.beginPath();
  c.ellipse(
    -LIGHT_DIRECTION.x * s * 0.5,
    -LIGHT_DIRECTION.y * s * 0.5,
    s * 0.68,
    s * 0.23,
    0,
    0,
    Math.PI * 2,
  );
  c.fill();
  c.fillStyle = "rgba(25,34,22,.26)";
  c.beginPath();
  c.ellipse(0, s * 0.13, s * 0.35, s * 0.13, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = "rgba(46,43,28,.78)";
  c.lineWidth = 0.8;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(0, s * 0.24);
  c.lineTo(s * 0.1, -s * 0.9);
  c.stroke();
  const foliage = c.createLinearGradient(
    -s * 0.55,
    -s * 1.3,
    s * 0.55,
    -s * 0.15,
  );
  foliage.addColorStop(0, palette.leafLight);
  foliage.addColorStop(0.38, palette.leaf);
  foliage.addColorStop(1, hexFromRgb(palette.ground));
  if (style === "palm") {
    const top = -s * (0.85 + variant * 0.2);
    for (let side = -2; side <= 2; side++) {
      c.beginPath();
      c.moveTo(s * 0.1, top);
      c.quadraticCurveTo(
        side * s * 0.48,
        top - s * 0.45,
        side * s * 0.48,
        top + s * 0.45,
      );
      c.quadraticCurveTo(side * s * 0.25, top - s * 0.06, s * 0.1, top);
      c.fillStyle = side < 0 ? palette.leafLight : palette.leaf;
      c.fill();
      c.stroke();
      granulateTree(c, s, variant, palette);
    }
  } else if (style === "acacia") {
    // Flat-topped savanna crowns over a forked trunk.
    c.beginPath();
    c.moveTo(s * 0.08, -s * 0.55);
    c.lineTo(-s * 0.35, -s * 0.82);
    c.moveTo(s * 0.08, -s * 0.6);
    c.lineTo(s * 0.45, -s * 0.84);
    c.stroke();
    c.beginPath();
    c.moveTo(-s * 0.8, -s * 0.8);
    c.bezierCurveTo(
      -s * 0.62,
      -s * 1.12,
      s * 0.62,
      -s * 1.14,
      s * 0.85,
      -s * 0.82,
    );
    c.bezierCurveTo(
      s * 0.42,
      -s * 0.7,
      -s * 0.42,
      -s * 0.68,
      -s * 0.8,
      -s * 0.8,
    );
    c.closePath();
    c.fillStyle = foliage;
    c.fill();
    c.stroke();
    granulateTree(c, s, variant, palette);
    c.beginPath();
    c.moveTo(-s * 0.55, -s * 0.92);
    c.quadraticCurveTo(0, -s * 1.08, s * 0.5, -s * 0.95);
    c.strokeStyle = palette.leafLight;
    c.stroke();
  } else if (style === "cypress") {
    // Tall, narrow flame-shaped evergreens of the wine coasts.
    c.beginPath();
    c.moveTo(s * 0.06, -s * 1.5);
    c.bezierCurveTo(
      s * 0.34,
      -s * 1.05,
      s * 0.3,
      -s * 0.38,
      s * 0.13,
      -s * 0.12,
    );
    c.lineTo(-s * 0.08, -s * 0.12);
    c.bezierCurveTo(
      -s * 0.26,
      -s * 0.4,
      -s * 0.24,
      -s * 1.05,
      s * 0.06,
      -s * 1.5,
    );
    c.closePath();
    c.fillStyle = foliage;
    c.fill();
    c.stroke();
    granulateTree(c, s, variant, palette);
    c.beginPath();
    c.moveTo(s * 0.02, -s * 1.38);
    c.quadraticCurveTo(-s * 0.16, -s * 0.8, -s * 0.04, -s * 0.22);
    c.strokeStyle = palette.leafLight;
    c.stroke();
  } else if (style === "conifer") {
    for (let tier = 2; tier >= 0; tier--) {
      const yy = -s + tier * s * 0.29;
      const half = s * (0.28 + tier * 0.1);
      c.beginPath();
      c.moveTo(0, yy - s * 0.3);
      c.lineTo(half, yy + s * 0.34);
      c.lineTo(s * 0.09, yy + s * 0.22);
      c.lineTo(-half, yy + s * 0.34);
      c.closePath();
      c.fillStyle = foliage;
      c.fill();
      c.stroke();
      granulateTree(c, s, variant, palette);
      c.beginPath();
      c.moveTo(0, yy - s * 0.22);
      c.lineTo(-half * 0.75, yy + s * 0.23);
      c.strokeStyle = palette.leafLight;
      c.stroke();
      c.strokeStyle = "rgba(46,43,28,.78)";
    }
  } else {
    c.beginPath();
    c.moveTo(-s * 0.55, -s * 0.25);
    c.bezierCurveTo(-s, -s * 0.55, -s * 0.65, -s, -s * 0.3, -s * 0.92);
    c.bezierCurveTo(
      -s * 0.25,
      -s * 1.4,
      s * 0.45,
      -s * 1.3,
      s * 0.48,
      -s * 0.83,
    );
    c.bezierCurveTo(s, -s * 0.84, s * 0.95, -s * 0.25, s * 0.4, -s * 0.18);
    c.closePath();
    c.fillStyle = foliage;
    c.fill();
    c.stroke();
    granulateTree(c, s, variant, palette);
    c.beginPath();
    c.moveTo(-s * 0.5, -s * 0.4);
    c.bezierCurveTo(-s * 0.75, -s * 0.65, -s * 0.32, -s * 0.92, 0, -s * 0.9);
    c.strokeStyle = palette.leafLight;
    c.lineWidth = 1.1;
    c.stroke();
    c.beginPath();
    c.moveTo(s * 0.18, -s * 0.26);
    c.lineTo(s * 0.45, -s * 0.56);
    c.strokeStyle = "rgba(40,49,29,.38)";
    c.stroke();
  }
  if (season && biomeTraits(biome).climate !== "warm") {
    // Stable tree variants keep flowering crowns in the same grove each year.
    if (season.blossoms > 0 && variant > 0.35 && style === "broadleaf") {
      c.save();
      c.globalAlpha *= season.blossoms;
      for (let flower = 0; flower < 7; flower++) {
        const angle = flower * 2.4 + variant * 5;
        c.fillStyle = flower % 2 ? "#f2d0ce" : "#fff0df";
        c.beginPath();
        c.arc(
          Math.cos(angle) * s * 0.43,
          -s * 0.72 + Math.sin(angle) * s * 0.4,
          s * 0.16,
          0,
          Math.PI * 2,
        );
        c.fill();
      }
      c.restore();
    }
    if (season.snow > 0) {
      c.save();
      c.globalAlpha *= season.snow;
      c.strokeStyle = "#edf3ef";
      c.lineWidth = s * 0.18;
      c.beginPath();
      if (style === "conifer") {
        for (let tier = 0; tier < 3; tier++) {
          const yy = -s + tier * s * 0.29;
          c.moveTo(-s * (0.23 + tier * 0.08), yy + s * 0.22);
          c.lineTo(0, yy - s * 0.19);
        }
      } else {
        c.moveTo(-s * 0.6, -s * 0.7);
        c.quadraticCurveTo(-s * 0.3, -s * 1.2, s * 0.35, -s * 1.03);
      }
      c.stroke();
      c.restore();
    }
  }
  c.restore();
}
function drawMountain(c, x, y, s, biome, season) {
  c.save();
  c.translate(x, y);
  const summit = -s * 0.08;
  c.fillStyle = "rgba(32,30,23,.27)";
  c.beginPath();
  c.ellipse(
    -LIGHT_DIRECTION.x * s * 0.65,
    -LIGHT_DIRECTION.y * s * 0.9,
    s,
    s * 0.27,
    0,
    0,
    Math.PI * 2,
  );
  c.fill();
  const litFace = c.createLinearGradient(-s * 0.7, -s, s * 0.1, s * 0.6);
  litFace.addColorStop(0, "rgba(250,230,178,.82)");
  litFace.addColorStop(1, "rgba(181,159,111,.48)");
  c.fillStyle = litFace;
  c.beginPath();
  c.moveTo(-s, s * 0.58);
  c.lineTo(-s * 0.61, s * 0.03);
  c.lineTo(-s * 0.4, -s * 0.24);
  c.lineTo(summit, -s);
  c.lineTo(s * 0.13, -s * 0.08);
  c.lineTo(s * 0.08, s * 0.58);
  c.closePath();
  c.fill();
  drawPigmentGranulation(
    c,
    [
      [-s, s * 0.58],
      [-s * 0.61, s * 0.03],
      [-s * 0.4, -s * 0.24],
      [summit, -s],
      [s * 0.13, -s * 0.08],
      [s * 0.08, s * 0.58],
    ],
    Math.floor(s * 931),
    "#726947",
    "#f7e6b4",
    125,
  );
  const shadedFace = c.createLinearGradient(0, -s, s, s * 0.6);
  shadedFace.addColorStop(0, "rgba(88,76,53,.56)");
  shadedFace.addColorStop(1, "rgba(45,40,30,.68)");
  c.fillStyle = shadedFace;
  c.beginPath();
  c.moveTo(summit, -s);
  c.lineTo(s * 0.4, -s * 0.25);
  c.lineTo(s * 0.52, -s * 0.33);
  c.lineTo(s, s * 0.58);
  c.lineTo(s * 0.08, s * 0.58);
  c.lineTo(s * 0.13, -s * 0.08);
  c.closePath();
  c.fill();
  drawPigmentGranulation(
    c,
    [
      [summit, -s],
      [s * 0.4, -s * 0.25],
      [s * 0.52, -s * 0.33],
      [s, s * 0.58],
      [s * 0.08, s * 0.58],
      [s * 0.13, -s * 0.08],
    ],
    Math.floor(s * 1499),
    "#253b35",
    "#b7b397",
    150,
  );
  c.strokeStyle = "rgba(43,33,21,.72)";
  c.lineWidth = Math.max(1.2, s * 0.045);
  c.beginPath();
  c.moveTo(-s, s * 0.58);
  c.lineTo(-s * 0.61, s * 0.03);
  c.lineTo(-s * 0.4, -s * 0.24);
  c.lineTo(summit, -s);
  c.lineTo(s * 0.4, -s * 0.25);
  c.lineTo(s * 0.52, -s * 0.33);
  c.lineTo(s, s * 0.58);
  c.stroke();
  c.beginPath();
  c.moveTo(summit, -s);
  c.lineTo(s * 0.13, -s * 0.08);
  c.lineTo(s * 0.08, s * 0.58);
  c.stroke();
  c.strokeStyle = "rgba(238,223,180,.62)";
  c.beginPath();
  c.moveTo(-s * 0.25, -s * 0.43);
  c.lineTo(summit, -s);
  c.lineTo(s * 0.25, -s * 0.43);
  c.stroke();
  c.strokeStyle = "rgba(38,31,22,.35)";
  c.lineWidth = 0.8;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.moveTo(s * (0.18 + i * 0.05), s * (-0.02 + i * 0.12));
    c.lineTo(s * (0.45 + i * 0.12), s * (0.16 + i * 0.12));
    c.stroke();
  }
  const snowcaps = biomeTraits(biome).snowcaps;
  if (snowcaps || season?.snow > 0) {
    c.save();
    c.globalAlpha *= snowcaps ? 1 : season.snow;
    c.beginPath();
    c.moveTo(summit, -s);
    c.lineTo(s * 0.3, -s * 0.42);
    c.lineTo(s * 0.08, -s * 0.55);
    c.lineTo(-s * 0.03, -s * 0.35);
    c.lineTo(-s * 0.16, -s * 0.56);
    c.lineTo(-s * 0.32, -s * 0.42);
    c.closePath();
    c.fillStyle = "rgba(240,242,230,.9)";
    c.fill();
    c.restore();
  } else if (biome === "volcanic") {
    c.beginPath();
    c.ellipse(summit, -s * 0.86, s * 0.18, s * 0.07, 0, 0, Math.PI * 2);
    c.fillStyle = "#635347";
    c.fill();
    c.strokeStyle = "rgba(219,173,119,.75)";
    c.stroke();
  }
  c.strokeStyle = "rgba(46,38,27,.28)";
  c.lineWidth = 0.65;
  for (let line = 0; line < 6; line++) {
    const t = line / 6;
    c.beginPath();
    c.moveTo(s * (0.12 + t * 0.34), s * (-0.08 + t * 0.55));
    c.lineTo(s * (0.3 + t * 0.57), s * (0.13 + t * 0.38));
    c.stroke();
  }
  c.restore();
}
function terrainWash(c, x, y, rx, ry, angle, color, opacity) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(rx, ry);
  const wash = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  wash.addColorStop(0, `rgba(${color},${opacity})`);
  wash.addColorStop(0.5, `rgba(${color},${opacity * 0.45})`);
  wash.addColorStop(1, `rgba(${color},0)`);
  c.fillStyle = wash;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}
export function drawTerrainIllustration(c, terrain, season) {
  c.save();
  c.lineJoin = "round";
  const palette = terrainPalette(terrain.biome, season);
  const plainsStyle = biomeTraits(terrain.biome).plains;
  drawLandCover(c, terrain.cover, season);
  for (const ridge of terrain.ridges) drawRidge(c, ridge, palette);
  for (const plain of terrain.plains) {
    terrainWash(c, plain.x, plain.y, 60, 35, plain.angle, palette.wash, 0.22);
    c.save();
    c.translate(plain.x, plain.y);
    c.rotate(plain.angle);
    c.strokeStyle = "rgba(61,53,32,.25)";
    c.lineWidth = 0.9;
    for (let i = -1; i <= 1; i++) {
      c.beginPath();
      if (plainsStyle === "dune") {
        c.moveTo(-17 + i * 3, i * 7);
        c.bezierCurveTo(-5, i * 7 - 12, 7, i * 7 - 8, 20, i * 7 + 2);
      } else if (plainsStyle === "reed") {
        c.moveTo(-17, i * 6 + 4);
        c.lineTo(18, i * 6 + 4);
        c.moveTo(i * 6, 0);
        c.lineTo(i * 6 - 2, -10);
        c.moveTo(i * 6, 0);
        c.lineTo(i * 6 + 3, -7);
      } else if (plainsStyle === "scree") {
        c.moveTo(i * 6 - 3, 4);
        c.lineTo(i * 6, -2);
        c.lineTo(i * 6 + 4, 3);
      } else {
        c.moveTo(i * 5 - 4, 3);
        c.quadraticCurveTo(i * 5, -2, i * 5 + 5, 1);
      }
      c.stroke();
    }
    if (season && season.blossoms > 0) {
      c.save();
      c.globalAlpha *= season.blossoms * 0.8;
      for (let flower = 0; flower < 11; flower++) {
        c.fillStyle = flower % 3 ? "#f2d0ce" : "#fff0cf";
        c.beginPath();
        c.arc(
          Math.sin(flower * 2.4) * 22,
          Math.cos(flower * 1.7) * 13,
          1.4,
          0,
          Math.PI * 2,
        );
        c.fill();
      }
      c.restore();
    }
    c.restore();
  }
  for (const hill of terrain.hills) {
    terrainWash(
      c,
      hill.x - LIGHT_DIRECTION.x * hill.size * 0.4,
      hill.y - LIGHT_DIRECTION.y * hill.size * 0.4,
      hill.size * 1.5,
      hill.size * 0.8,
      -0.2,
      "54,46,28",
      0.29,
    );
    terrainWash(
      c,
      hill.x + LIGHT_DIRECTION.x * hill.size * 0.4,
      hill.y + LIGHT_DIRECTION.y * hill.size * 0.4,
      hill.size,
      hill.size * 0.6,
      -0.2,
      season ? palette.wash : "235,215,159",
      0.34,
    );
    c.strokeStyle = "rgba(63,50,31,.27)";
    c.lineWidth = 1;
    c.save();
    c.translate(hill.x, hill.y);
    c.scale(hill.size, hill.size);
    c.lineWidth = 1 / hill.size;
    c.beginPath();
    c.moveTo(-1, 0.2);
    c.bezierCurveTo(-0.5, -0.6, 0.15, -0.85, 0.95, 0.12);
    c.stroke();
    c.strokeStyle = "rgba(63,50,31,.15)";
    c.beginPath();
    c.moveTo(-0.65, 0.45);
    c.bezierCurveTo(-0.1, 0.15, 0.65, 0.2, 1.2, 0.48);
    c.stroke();
    c.restore();
  }
  for (const range of terrain.ranges) {
    for (const peak of range.peaks) {
      terrainWash(
        c,
        peak.x - LIGHT_DIRECTION.x * 24,
        peak.y - LIGHT_DIRECTION.y * 24,
        peak.size * 2.4,
        peak.size * 1.7,
        range.angle,
        "47,38,24",
        0.24,
      );
      terrainWash(
        c,
        peak.x + LIGHT_DIRECTION.x * 20,
        peak.y + LIGHT_DIRECTION.y * 20,
        peak.size * 1.7,
        peak.size * 1.4,
        range.angle,
        season ? palette.wash : "218,196,139",
        0.16,
      );
    }
  }
  for (const river of terrain.rivers) {
    for (let i = 0; i < river.length - 1; i++) {
      const a = river[i],
        b = river[i + 1];
      terrainWash(
        c,
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
        Math.hypot(b.x - a.x, b.y - a.y) + 24,
        30,
        Math.atan2(b.y - a.y, b.x - a.x),
        season ? palette.ground : "216,211,146",
        0.19,
      );
    }
  }
  const riverDetails =
    terrain.riverDetails ??
    planRiverDetails([], terrain.rivers, terrain.tributaries);
  drawRiverChannels(c, riverDetails, season);
  for (const grove of terrain.groves) {
    terrainWash(
      c,
      grove.x,
      grove.y,
      grove.radius * 1.15,
      grove.radius * 0.85,
      -0.15,
      palette.ground,
      0.3,
    );
  }
  for (const grove of terrain.groves) {
    const boundary = Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * Math.PI * 2;
      return [
        grove.x + Math.cos(angle) * grove.radius * 0.8,
        grove.y + Math.sin(angle) * grove.radius * 0.6,
      ];
    });
    drawPigmentGranulation(
      c,
      boundary,
      Math.floor(grove.radius * 2311),
      `rgb(${palette.ground})`,
      palette.leafLight,
      220,
    );
  }
  const silhouettes = terrainSilhouettes(terrain);
  for (const mark of silhouettes) {
    if (mark.kind === "peak")
      drawMountain(c, mark.x, mark.y, mark.size, terrain.biome, season);
    else drawTree(c, mark, terrain.biome, season);
  }
  drawRiverSettlements(c, riverDetails, season);
  c.restore();
}
