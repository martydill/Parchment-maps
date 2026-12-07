import { sceneLighting } from "./core/lighting.js";
import { portLayerOffset, portScenePalette } from "./core/port-scene.js";
import { harborProfile } from "./core/harbors.js";
import { getHarborLayout } from "./harbor-layouts.js";
import { drawHarborSkyline } from "./harbor-skyline-rendering.js";
import {
  createPortMiniatureCache,
  drawHarborBoats,
  drawPortActivity,
  drawDocksideFishingBoats,
} from "./port-miniatures.js";
import { choosePlateHeading, opaqueBounds } from "./core/port-illustrations.js";

const captions = {
  quays: "Merchant houses & the old exchange",
  citadel: "The citadel & fortified anchorage",
  lighthouse: "The beacon & mariners’ quarter",
  foundry: "Foundries & the working waterfront",
  terraces: "The upper city & waterfront bazaar",
  windmills: "Windmills & the grain wharves",
  canals: "Canal houses & the bridge district",
  fishing: "Net lofts & the fishing station",
  marsh: "Reed houses & the timber walkways",
  tropical: "Palm gardens & the spice market",
  monastery: "The abbey & pilgrims’ landing",
};

function noise(index, seed) {
  const value = Math.sin(index * 127.1 + seed * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

// Keep only the current port and size for each panel; removed panels can be
// collected along with their artwork. Lighting and animation do not affect it.
const staticHarborLayers = new WeakMap();
// Ridge paths extend 16 pixels past the panel. Preserve those edges when
// pointer parallax shifts the cached image back into view.
const RIDGE_PADDING = 18;

function harborLayers(surface, name) {
  const { width, height } = surface;
  const cached = staticHarborLayers.get(surface);
  if (
    cached?.name === name &&
    cached.width === width &&
    cached.height === height
  )
    return cached;
  const seed = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  const grain = cached?.grain ?? surface.ownerDocument.createElement("canvas");
  grain.width = width;
  grain.height = height;
  const g = grain.getContext("2d");
  for (let mark = 0; mark < 1800; mark++) {
    const x = noise(mark, seed) * width,
      y = noise(mark + 1900, seed) * height;
    g.fillStyle = mark % 3 ? "rgba(94,70,38,.035)" : "rgba(255,249,222,.25)";
    g.fillRect(x, y, 0.5 + noise(mark, 5) * 2, 0.5 + noise(mark, 9));
  }
  const ridges =
    cached?.ridges ?? surface.ownerDocument.createElement("canvas");
  ridges.width = width + RIDGE_PADDING * 2;
  ridges.height = height + RIDGE_PADDING * 2;
  const r = ridges.getContext("2d");
  r.translate(RIDGE_PADDING, RIDGE_PADDING);
  for (let ridge = 0; ridge < 3; ridge++) {
    r.beginPath();
    r.moveTo(0, height * 0.63);
    for (let x = 0; x <= width + 16; x += 16) {
      const y =
        height * (0.51 + ridge * 0.042) +
        Math.sin((x / width) * 9 + seed + ridge * 0.6) * height * 0.045 +
        Math.sin((x / width) * 23 + ridge) * height * 0.012;
      r.lineTo(x, y);
    }
    r.lineTo(width, height * 0.75);
    r.lineTo(0, height * 0.75);
    r.closePath();
    r.fillStyle = [
      "rgba(143,153,119,.10)",
      "rgba(143,153,119,.13)",
      "rgba(143,153,119,.17)",
    ][ridge];
    r.fill();
    r.strokeStyle = "rgba(114,112,80,.18)";
    r.lineWidth = 0.8;
    r.stroke();
  }
  const layers = { name, width, height, seed, grain, ridges };
  staticHarborLayers.set(surface, layers);
  return layers;
}

function compass(c, x, y, radius) {
  c.save();
  c.translate(x, y);
  c.strokeStyle = "#937d59";
  c.fillStyle = "#937d59";
  c.lineWidth = 0.7;
  c.globalAlpha = 0.45;
  c.beginPath();
  c.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
  c.stroke();
  for (let ray = 0; ray < 8; ray++) {
    const angle = (ray * Math.PI) / 4 - Math.PI / 2;
    const length = radius * (ray % 2 ? 0.62 : 1);
    c.beginPath();
    c.moveTo(Math.cos(angle) * length, Math.sin(angle) * length);
    c.lineTo(
      Math.cos(angle + 0.7) * radius * 0.17,
      Math.sin(angle + 0.7) * radius * 0.17,
    );
    c.lineTo(0, 0);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(Math.cos(angle) * length, Math.sin(angle) * length);
    c.lineTo(
      Math.cos(angle - 0.7) * radius * 0.17,
      Math.sin(angle - 0.7) * radius * 0.17,
    );
    c.lineTo(0, 0);
    c.closePath();
    c.stroke();
  }
  c.font = `${radius * 0.28}px Georgia`;
  c.textAlign = "center";
  c.fillText("N", 0, -radius * 1.18);
  c.restore();
}

// The chart draws each town at one heading to follow its coast; on an atlas
// plate a town strung along a coast can then stand on end. Each plate keeps
// the chart's heading unless the town reads far wider turned a quarter, and
// remembers the town's footprint so it can be set on a headland.
const PLATE_DEFAULT_HEADING = -0.34;
const PLATE_PROBE_SIZE = 224;
const plateFrames = new Map();
let plateProbe = null;
function plateFrame(document, name, fishing) {
  const cached = plateFrames.get(name);
  if (cached) return cached;
  const fallback = { heading: PLATE_DEFAULT_HEADING, bounds: null };
  // The miniature cache bakes onto the page's own canvases; without a page
  // (or pixel access) the plate keeps the chart's framing.
  if (typeof globalThis.document === "undefined") return fallback;
  plateProbe ??= createPortMiniatureCache(1);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PLATE_PROBE_SIZE;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (typeof c?.getImageData !== "function") return fallback;
  const headings = fishing
    ? [PLATE_DEFAULT_HEADING]
    : [
        PLATE_DEFAULT_HEADING,
        PLATE_DEFAULT_HEADING - Math.PI / 2,
        PLATE_DEFAULT_HEADING + Math.PI / 2,
      ];
  const candidates = [];
  for (const heading of headings) {
    c.clearRect(0, 0, PLATE_PROBE_SIZE, PLATE_PROBE_SIZE);
    c.save();
    c.translate(112, 136);
    const drawn = plateProbe.draw(c, name, {}, heading);
    c.restore();
    if (!drawn) break;
    const box = opaqueBounds(
      c.getImageData(0, 0, PLATE_PROBE_SIZE, PLATE_PROBE_SIZE),
    );
    if (box)
      candidates.push({
        heading,
        bounds: { ...box, x: box.x - 112, y: box.y - 136 },
      });
  }
  const frame = choosePlateHeading(candidates) ?? fallback;
  plateFrames.set(name, frame);
  return frame;
}

// A broad headland under the town, sloping down into the sea, so the town
// and its trees stand on ground instead of floating over the hills.
function drawHeadland(c, bounds, cx, cy, scale, coastY, palette, seed) {
  const left = cx + bounds.x * scale;
  const right = cx + (bounds.x + bounds.width) * scale;
  const span = right - left;
  const top = cy + (bounds.y + bounds.height * 0.1) * scale;
  const base = Math.max(coastY + 10, cy + (bounds.y + bounds.height) * scale);
  const shoulder = (base - top) * 0.9;
  c.save();
  c.beginPath();
  c.moveTo(left - span * 0.32, base + 4);
  c.bezierCurveTo(
    left - span * 0.14,
    base - shoulder * 0.2,
    left - span * 0.1,
    top,
    left + span * 0.05,
    top,
  );
  const steps = 8;
  for (let step = 1; step <= steps; step++) {
    const x = left + span * 0.05 + ((span * 0.9) / steps) * step;
    const y = top + Math.sin(step * 1.7 + seed) * (base - top) * 0.035;
    c.lineTo(x, y);
  }
  c.bezierCurveTo(
    right + span * 0.1,
    top,
    right + span * 0.14,
    base - shoulder * 0.2,
    right + span * 0.32,
    base + 4,
  );
  c.closePath();
  const fill = c.createLinearGradient(0, top, 0, base + 4);
  fill.addColorStop(0, palette.land);
  fill.addColorStop(0.75, palette.shore);
  fill.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = fill;
  c.fill();
  c.restore();
}

// City and atlas panels share the chart's cached architecture; the surrounding
// ink contours and dry watercolor make it read as an illustrated atlas plate.
export function drawHarborPlate(
  surface,
  port,
  {
    art,
    evolution = {},
    time = 0,
    windAngle = 0,
    lighting = sceneLighting(),
    season,
    pointer = {},
    reducedMotion = false,
    ship,
    drawPlayerShip,
  },
) {
  const c = surface.getContext("2d");
  const width = surface.width,
    height = surface.height;
  const { seed, grain, ridges } = harborLayers(surface, port.name);
  const profile = harborProfile(port.name);
  const composition = getHarborLayout(port.name)?.composition;
  const palette = portScenePalette(lighting, season);
  const clock = reducedMotion ? 0 : time;
  const layer = (depth, draw) => {
    const offset = portLayerOffset(pointer, depth, reducedMotion);
    c.save();
    c.translate((offset.x * width) / 720, (offset.y * height) / 380);
    draw();
    c.restore();
  };
  c.clearRect(0, 0, width, height);
  c.save();
  const paper = c.createLinearGradient(0, 0, width, height);
  paper.addColorStop(0, palette.paperSky);
  paper.addColorStop(0.5, palette.paperHorizon);
  paper.addColorStop(1, palette.paperSea);
  c.fillStyle = paper;
  c.fillRect(0, 0, width, height);
  c.drawImage(grain, 0, 0);
  layer(0.3, () => c.drawImage(ridges, -RIDGE_PADDING, -RIDGE_PADDING));
  layer(0.5, () =>
    drawHarborSkyline(c, port.name, width, height, palette, lighting),
  );
  layer(0.7, () => {
    const coastY = height * 0.69;
    const sea = c.createLinearGradient(0, coastY - 24, 0, height);
    sea.addColorStop(0, "rgba(113,152,143,0)");
    sea.addColorStop(0.18, "rgba(113,152,143,.24)");
    sea.addColorStop(1, "rgba(113,152,143,.08)");
    c.fillStyle = sea;
    c.beginPath();
    c.moveTo(0, coastY);
    c.bezierCurveTo(
      width * 0.25,
      coastY - height * 0.03,
      width * 0.3,
      height * 0.84,
      width * 0.5,
      coastY + height * 0.06,
    );
    c.bezierCurveTo(
      width * 0.75,
      coastY,
      width * 0.8,
      coastY - height * 0.06,
      width,
      coastY - height * 0.015,
    );
    c.lineTo(width, height);
    c.lineTo(0, height);
    c.closePath();
    c.fill();
    c.save();
    c.clip();
    for (let row = 0; row < 20; row++) {
      for (let col = 0; col < 18; col++) {
        const random = noise(row * 20 + col, seed);
        const x = ((col + random * 0.5) * width) / 18;
        const y = coastY + row * height * 0.015 + random * 5;
        c.strokeStyle =
          row % 3 ? "rgba(78,112,105,.22)" : "rgba(255,248,216,.65)";
        c.lineWidth = row % 3 ? 0.65 : 1.1;
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(
          x + 8,
          y - 1.5,
          x + 14,
          y + 1.5,
          x + 22 + random * 16,
          y,
        );
        c.stroke();
      }
    }
    c.restore();
  });
  const scale = Math.min(width / 205, height / 175);
  const frame = plateFrame(
    surface.ownerDocument,
    port.name,
    composition?.focus === "fishing",
  );
  layer(1, () => {
    if (frame.bounds)
      drawHeadland(
        c,
        frame.bounds,
        width * 0.5,
        height * 0.57,
        scale,
        height * 0.69,
        palette,
        seed,
      );
    c.save();
    c.translate(width * 0.5, height * 0.57);
    c.scale(scale, scale);
    art.draw(c, port.name, evolution, frame.heading, lighting, season, clock);
    drawPortActivity(
      c,
      port.name,
      clock,
      2,
      windAngle,
      frame.heading,
      evolution,
      lighting,
      season,
    );
    drawDocksideFishingBoats(
      c,
      port.name,
      clock,
      evolution,
      lighting,
      season,
      windAngle,
    );
    c.restore();
  });
  if (composition?.focus !== "fishing")
    layer(1.7, () => {
      for (const [x, y, outward, boatScale] of [[0.77, 0.76, -1, 0.8]]) {
        c.save();
        c.translate(width * x, height * y);
        c.scale(scale * boatScale * 0.65, scale * boatScale * 0.65);
        drawHarborBoats(
          c,
          port.name,
          clock,
          2,
          windAngle,
          outward,
          0,
          undefined,
          evolution,
          lighting,
          season,
          1,
        );
        c.restore();
      }
    });
  if (ship && drawPlayerShip)
    layer(1.4, () => {
      drawPlayerShip(
        c,
        {
          ...ship,
          x:
            ship.x * width +
            ((ship.x + 0.12) / 0.81) * (height * 0.28 - width * 0.19),
          y: (ship.y - 0.18) * height,
          scale: (ship.scale * height) / 380,
        },
        lighting,
        clock,
      );
    });
  compass(c, width * 0.1, height * 0.26, height * 0.057);
  c.strokeStyle = "rgba(116,91,53,.32)";
  c.lineWidth = 0.8;
  c.strokeRect(18, 18, width - 36, height - 36);
  for (const [x, y, signX, signY] of [
    [25, 25, 1, 1],
    [width - 25, 25, -1, 1],
    [25, height - 25, 1, -1],
    [width - 25, height - 25, -1, -1],
  ]) {
    c.beginPath();
    c.moveTo(x, y + signY * 24);
    c.lineTo(x, y);
    c.lineTo(x + signX * 24, y);
    c.stroke();
  }
  c.textAlign = "center";
  c.fillStyle = "#846d4d";
  c.font = `italic ${height * 0.019}px Georgia`;
  c.fillText(
    composition?.title ??
      captions[profile?.kind] ??
      "The old town & merchant anchorage",
    width / 2,
    height * 0.925,
  );
  c.restore();
}
