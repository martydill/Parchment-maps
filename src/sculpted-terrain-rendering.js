import { litPigment } from "./core/lighting.js";
import {
  cliffFacePlans,
  createTerrainDetailReveal,
  terrainDetailRasterScale,
  terrainDetailScaleStep,
} from "./core/terrain-detail.js";
import { MAP_TILT_COS } from "./core/projection.js";
import { shorelineCliffFaces } from "./core/shoreline.js";
import { terrainSilhouettes } from "./core/terrain.js";
import { treeStyle } from "./core/biomes.js";
import { drawPigmentGranulation } from "./shoreline-rendering.js";

function path(c, points, close = false) {
  c.beginPath();
  c.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) c.lineTo(point.x, point.y);
  if (close) c.closePath();
}

function clearTerrainSilhouette(c, { x, y, size: s, variant, kind }, biome) {
  const style = treeStyle(biome, variant);
  c.save();
  c.translate(x, y);
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = "#000";
  c.beginPath();
  if (kind === "peak") {
    c.moveTo(-s, s * 0.58);
    c.lineTo(-s * 0.61, s * 0.03);
    c.lineTo(-s * 0.4, -s * 0.24);
    c.lineTo(-s * 0.08, -s);
    c.lineTo(s * 0.4, -s * 0.25);
    c.lineTo(s * 0.52, -s * 0.33);
    c.lineTo(s, s * 0.58);
    c.closePath();
  } else if (style === "palm") {
    const top = -s * (0.85 + variant * 0.2);
    for (let side = -2; side <= 2; side++) {
      c.moveTo(s * 0.1, top);
      c.quadraticCurveTo(
        side * s * 0.48,
        top - s * 0.45,
        side * s * 0.48,
        top + s * 0.45,
      );
      c.quadraticCurveTo(side * s * 0.25, top - s * 0.06, s * 0.1, top);
      c.closePath();
    }
  } else if (style === "acacia") {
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
  } else if (style === "cypress") {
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
  } else if (style === "conifer") {
    for (let tier = 2; tier >= 0; tier--) {
      const yy = -s + tier * s * 0.29,
        half = s * (0.28 + tier * 0.1);
      c.moveTo(0, yy - s * 0.3);
      c.lineTo(half, yy + s * 0.34);
      c.lineTo(s * 0.09, yy + s * 0.22);
      c.lineTo(-half, yy + s * 0.34);
      c.closePath();
    }
  } else {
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
  }
  c.fill();
  c.restore();
}

export function drawSculptedRidge(c, ridge, palette) {
  for (const layer of ridge.layers) {
    const points = [...layer.spine, ...layer.foot];
    const top = Math.min(...points.map((point) => point.y));
    const bottom = Math.max(...points.map((point) => point.y));
    const pigment = c.createLinearGradient(0, top, 0, bottom);
    pigment.addColorStop(0, `rgba(${palette.wash},.84)`);
    pigment.addColorStop(0.32, `rgba(${palette.ground},.5)`);
    pigment.addColorStop(1, `rgba(${palette.ground},.04)`);
    path(c, points, true);
    c.fillStyle = pigment;
    c.fill();
    path(c, layer.spine);
    c.strokeStyle = `rgba(${palette.wash},.7)`;
    c.lineWidth = 1.05;
    c.stroke();
  }
}

function mountainDetail(c, peak, palette, fine) {
  const { x, y, size: s } = peak;
  c.save();
  c.translate(x, y);
  if (!fine) {
    // Broken planes follow the lit left face and the cool, receding right face.
    for (const [points, color] of [
      [
        [
          [-0.08, -0.94],
          [-0.4, -0.24],
          [-0.78, 0.34],
          [-0.31, 0.12],
        ],
        `rgba(${palette.wash},.27)`,
      ],
      [
        [
          [0.13, -0.08],
          [0.4, -0.25],
          [0.76, 0.3],
          [0.37, 0.16],
        ],
        "rgba(30,35,30,.28)",
      ],
      [
        [
          [-0.31, 0.12],
          [-0.78, 0.34],
          [-0.95, 0.56],
          [-0.05, 0.55],
        ],
        `rgba(${palette.ground},.18)`,
      ],
    ]) {
      path(
        c,
        points.map(([px, py]) => ({ x: px * s, y: py * s })),
        true,
      );
      c.fillStyle = color;
      c.fill();
    }
    const shade = c.createLinearGradient(-s * 0.1, -s * 0.4, s * 0.5, s * 0.55);
    shade.addColorStop(0, "rgba(52,45,34,.02)");
    shade.addColorStop(1, "rgba(31,39,35,.32)");
    path(
      c,
      [
        { x: s * 0.14, y: -s * 0.04 },
        { x: s * 0.43, y: s * 0.18 },
        { x: s * 0.7, y: s * 0.56 },
        { x: s * 0.08, y: s * 0.56 },
      ],
      true,
    );
    c.fillStyle = shade;
    c.fill();
  } else {
    c.lineWidth = 0.48;
    for (let line = 0; line < 9; line++) {
      const t = line / 9;
      c.strokeStyle =
        line % 3 ? "rgba(28,29,24,.36)" : `rgba(${palette.wash},.48)`;
      c.beginPath();
      c.moveTo(s * (0.15 + t * 0.22), s * (-0.04 + t * 0.39));
      c.lineTo(s * (0.25 + t * 0.3), s * (0.03 + t * 0.38));
      c.lineTo(s * (0.33 + t * 0.53), s * (0.13 + t * 0.39));
      c.stroke();
    }
    for (let spur = 0; spur < 4; spur++) {
      c.beginPath();
      c.moveTo(-s * (0.16 + spur * 0.08), s * (-0.62 + spur * 0.18));
      c.lineTo(-s * (0.26 + spur * 0.14), s * (-0.2 + spur * 0.16));
      c.lineTo(-s * (0.45 + spur * 0.13), s * (0.12 + spur * 0.13));
      c.strokeStyle = "rgba(69,56,36,.3)";
      c.stroke();
    }
  }
  c.restore();
}

function treeDetail(c, tree, biome, palette, fine) {
  const { x, y, size: s, variant } = tree;
  const style = treeStyle(biome, variant);
  c.save();
  c.translate(x, y);
  if (style === "acacia") {
    // Layered, wind-flattened canopy strata.
    c.strokeStyle = fine ? "rgba(48,52,26,.5)" : palette.leafLight;
    c.lineWidth = fine ? 0.45 : 0.8;
    for (let layer = 0; layer < (fine ? 3 : 2); layer++) {
      const yy = -s * (0.98 - layer * 0.08);
      const half = s * (0.55 - layer * 0.1);
      c.beginPath();
      c.moveTo(-half, yy);
      c.quadraticCurveTo(0, yy - s * 0.08, half, yy);
      c.stroke();
    }
  } else if (style === "cypress") {
    c.strokeStyle = fine ? "rgba(28,44,30,.5)" : palette.leafLight;
    c.lineWidth = fine ? 0.45 : 0.8;
    for (let strand = 0; strand < (fine ? 4 : 2); strand++) {
      const xx = s * (-0.1 + strand * 0.07);
      c.beginPath();
      c.moveTo(xx + s * 0.04, -s * 1.3);
      c.quadraticCurveTo(xx - s * 0.03, -s * 0.8, xx, -s * 0.3);
      c.stroke();
    }
  } else if (style === "conifer") {
    c.lineWidth = fine ? 0.45 : 0.85;
    for (let tier = 0; tier < 3; tier++) {
      const top = -s * 1.22 + tier * s * 0.29;
      c.strokeStyle = fine ? "rgba(28,46,33,.48)" : palette.leafLight;
      for (let needle = 0; needle < (fine ? 5 : 2); needle++) {
        const yy = top + s * (0.17 + needle * 0.065);
        c.beginPath();
        c.moveTo(0, yy);
        c.lineTo(
          (fine ? 1 : -1) * s * (0.13 + needle * 0.035 + tier * 0.06),
          yy + s * 0.13,
        );
        c.stroke();
      }
    }
  } else if (style === "palm") {
    c.strokeStyle = fine ? "rgba(29,52,30,.55)" : palette.leafLight;
    c.lineWidth = fine ? 0.45 : 0.8;
    const top = -s * (0.85 + variant * 0.2);
    for (let side = -2; side <= 2; side++) {
      c.beginPath();
      c.moveTo(s * 0.1, top);
      c.quadraticCurveTo(
        side * s * 0.35,
        top - s * 0.25,
        side * s * 0.42,
        top + s * 0.22,
      );
      c.stroke();
    }
  } else {
    // Small overlapping crowns give the existing forest clusters volume.
    c.globalAlpha *= 0.65;
    for (let lobe = 0; lobe < (fine ? 11 : 4); lobe++) {
      const angle = lobe * 2.4 + variant * 5;
      const radius = fine ? s * 0.06 : s * 0.23;
      const xx = Math.cos(angle) * s * (fine ? 0.44 : 0.28);
      const yy = -s * 0.72 + Math.sin(angle) * s * (fine ? 0.3 : 0.2);
      c.beginPath();
      c.ellipse(xx, yy, radius * 1.2, radius, -0.3, 0, Math.PI * 2);
      c.fillStyle = lobe % 3 === 0 ? "rgba(26,43,28,.24)" : palette.leafLight;
      c.fill();
    }
  }
  c.restore();
}

export function drawTerrainDetails(c, terrain, palette, fine = false) {
  c.save();
  c.lineJoin = "round";
  for (const ridge of terrain.ridges) {
    for (const layer of ridge.layers) {
      if (!fine) continue;
      for (let i = 0; i < layer.spine.length; i++) {
        const a = layer.spine[i],
          b = layer.foot[layer.foot.length - i - 1];
        c.beginPath();
        c.moveTo(a.x + 2, a.y + 2);
        c.quadraticCurveTo((a.x + b.x) / 2 + 2, (a.y + b.y) / 2, b.x, b.y - 2);
        c.strokeStyle = `rgba(${palette.ground},.34)`;
        c.lineWidth = 0.55;
        c.stroke();
      }
    }
  }
  const marks = terrainSilhouettes(terrain);
  // Remove rear engraving wherever a nearer silhouette overlaps it.
  for (const mark of marks) {
    clearTerrainSilhouette(c, mark, terrain.biome);
    if (mark.kind === "peak") mountainDetail(c, mark, palette, fine);
    else {
      treeDetail(c, mark, terrain.biome, palette, fine);
    }
  }
  c.restore();
}

export function drawCliffDetails(c, faces, fine = false) {
  c.save();
  for (const face of faces) {
    const { a, b, depth, normal, fissures, kind, drops = [1, 1] } = face;
    const footA = a.y + depth * drops[0],
      footB = b.y + depth * drops[1];
    c.save();
    path(c, [a, b, { x: b.x, y: footB }, { x: a.x, y: footA }], true);
    c.clip();
    if (kind) {
      // Material faces are already painted in the chart. At close zoom, add
      // sediment only; stacked contour and fissure strokes turn the coast into rails.
      if (fine) {
        c.globalAlpha *= 0.55;
        drawPigmentGranulation(
          c,
          [
            [a.x, a.y],
            [b.x, b.y],
            [b.x, footB],
            [a.x, footA],
          ],
          Math.floor(Math.hypot(b.x - a.x, b.y - a.y) * 127 + depth * 31),
          "#243e35",
          "#b9c1a5",
          10,
        );
      }
      c.restore();
      continue;
    }

    if (!fine) {
      const shade = c.createLinearGradient(
        0,
        Math.min(a.y, b.y),
        0,
        Math.max(a.y, b.y) + depth,
      );
      shade.addColorStop(0, litPigment("#c5ac7b", normal));
      shade.addColorStop(0.45, "rgba(90,74,53,.38)");
      shade.addColorStop(1, "rgba(26,34,31,.7)");
      c.fillStyle = shade;
      c.fill();
    }
    c.lineWidth = fine ? 0.55 : 0.85;
    for (let stratum = 1; stratum < (fine ? 8 : 4); stratum++) {
      const fraction = stratum / (fine ? 8 : 4);
      c.beginPath();
      c.moveTo(a.x, a.y + depth * fraction);
      c.bezierCurveTo(
        a.x + (b.x - a.x) * 0.3,
        a.y + (b.y - a.y) * 0.3 + depth * (fraction + 0.05),
        a.x + (b.x - a.x) * 0.7,
        a.y + (b.y - a.y) * 0.7 + depth * (fraction - 0.05),
        b.x,
        b.y + depth * fraction,
      );
      c.strokeStyle =
        stratum % 2 ? "rgba(242,222,179,.36)" : "rgba(33,35,28,.4)";
      c.stroke();
    }
    if (fine)
      for (const fissure of fissures) {
        c.beginPath();
        c.moveTo(fissure.x, fissure.y + 1);
        c.lineTo(
          fissure.x + 1.5,
          fissure.y + depth * (0.3 + fissure.variant * 0.2),
        );
        c.lineTo(
          fissure.x - 0.8,
          fissure.y + depth * (0.65 + fissure.variant * 0.3),
        );
        c.strokeStyle = "rgba(24,31,27,.55)";
        c.stroke();
      }
    c.restore();
  }
  c.restore();
}

// Detail plates are baked only for visible islands, with a bounded LRU cache.
// Zoom changes opacity; it never changes geometry or triggers a map rebuild.
export function createTerrainDetailRendering({ world, islands, paletteFor }) {
  const cache = new Map();
  const reveal = createTerrainDetailReveal();
  const scale = 1.5;
  const maxPixels = 8_000_000;
  const boundsCache = new WeakMap();
  let cachedPixels = 0;
  let revision = 0;
  function boundsFor(island) {
    if (!boundsCache.has(island)) {
      const xs = island.poly.map(([x]) => x),
        ys = island.poly.map(([, y]) => y);
      const left = Math.min(...xs),
        right = Math.max(...xs);
      const top = Math.min(...ys),
        bottom = Math.max(...ys) + island.depth;
      const x = Math.floor(left - 3),
        y = Math.floor(top - 3);
      boundsCache.set(island, {
        left,
        right,
        top,
        bottom,
        x,
        y,
        width: Math.ceil(right - x + 3),
        height: Math.ceil(bottom - y + 3),
      });
    }
    return boundsCache.get(island);
  }
  // A plate is current for this season and no larger than the budget allows.
  function current(plate, rasterScale) {
    return (
      plate && plate.revision === revision && plate.rasterScale <= rasterScale
    );
  }
  function bake(island, rasterScale) {
    let plate = cache.get(island);
    const { x, y, width, height } = boundsFor(island);
    if (!plate) {
      const layers = [
        document.createElement("canvas"),
        document.createElement("canvas"),
      ];
      plate = {
        x,
        y,
        width,
        height,
        layers,
        pixels: 0,
      };
    }
    cachedPixels -= plate.pixels;
    for (const canvas of plate.layers) {
      canvas.width = Math.ceil(width * rasterScale);
      canvas.height = Math.ceil(height * rasterScale);
    }
    plate.pixels = plate.layers[0].width * plate.layers[0].height * 2;
    plate.rasterScale = rasterScale;
    cachedPixels += plate.pixels;
    const faces = island.shoreline
      ? shorelineCliffFaces(island.shoreline, island.depth)
      : cliffFacePlans(island.poly, island.depth);
    const palette = paletteFor(island.terrain.biome);
    for (const [index, canvas] of plate.layers.entries()) {
      const c = canvas.getContext("2d");
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.setTransform(
        canvas.width / width,
        0,
        0,
        canvas.height / height,
        (-x * canvas.width) / width,
        (-y * canvas.height) / height,
      );
      drawCliffDetails(c, faces, index === 1);
      c.save();
      c.beginPath();
      island.poly.forEach(([px, py], point) =>
        point ? c.lineTo(px, py) : c.moveTo(px, py),
      );
      c.closePath();
      c.clip();
      // The island top hides cliff faces that project into concave coastlines.
      c.clearRect(x, y, width, height);
      drawTerrainDetails(c, island.terrain, palette, index === 1);
      c.restore();
    }
    plate.revision = revision;
    cache.set(island, plate);
    return plate;
  }
  return {
    invalidate() {
      revision++;
    },
    // Advances the zoom-driven fade and returns its levels. A caller that
    // caches the drawing still updates every frame so the fade keeps time.
    update({
      camera,
      detail = 1,
      time = performance.now(),
      reducedMotion = false,
    }) {
      return reveal.update(camera.zoom, detail, time, reducedMotion);
    },
    // Without `levels`, draws at the fade's state after this frame's update.
    // With `budgetMs`, plates that need painting are painted until that much
    // time has passed (at least one per call), islands without a plate first;
    // the rest keep showing their previous plate, or nothing, until a later
    // call. Returns false while any visible plate is still waiting.
    draw(c, options, levels = this.update(options)) {
      const { camera, vw, vh, budgetMs = Infinity } = options;
      if (levels.sculpting < 0.001) return true;
      const halfW = vw / (2 * camera.zoom),
        halfH = vh / (2 * camera.zoom * MAP_TILT_COS);
      const visible = [];
      let visibleArea = 0;
      for (const island of islands) {
        const bounds = boundsFor(island);
        const { left, right, top, bottom } = bounds;
        if (bottom < camera.y - halfH || top > camera.y + halfH) continue;
        const first = Math.ceil((camera.x - halfW - right - 3) / world.w);
        const last = Math.floor((camera.x + halfW - left + 3) / world.w);
        if (first > last) continue;
        visible.push({ island, first, last });
        visibleArea += bounds.width * bounds.height;
      }
      // Fit the entire visible working set, not only the last island. Otherwise
      // the LRU continually discards and repaints neighboring islands every frame.
      const rasterScale = terrainDetailScaleStep(
        terrainDetailRasterScale(visibleArea, maxPixels, scale),
        scale,
      );
      const pinned = new Set(visible.map(({ island }) => island));
      const due = visible
        .filter(({ island }) => !current(cache.get(island), rasterScale))
        .sort((a, b) => cache.has(a.island) - cache.has(b.island));
      const started = performance.now();
      let complete = true;
      for (const [index, { island }] of due.entries()) {
        if (index > 0 && performance.now() - started >= budgetMs) {
          complete = false;
          break;
        }
        bake(island, rasterScale);
      }
      c.save();
      const alpha = c.globalAlpha;
      for (const { island, first, last } of visible) {
        const plate = cache.get(island);
        if (!plate) continue;
        // Most recently drawn plates are the last to be released.
        cache.delete(island);
        cache.set(island, plate);
        for (let copy = first; copy <= last; copy++) {
          for (const [index, canvas] of plate.layers.entries()) {
            c.globalAlpha =
              alpha * (index ? levels.engraving : levels.sculpting);
            if (c.globalAlpha > 0)
              c.drawImage(
                canvas,
                plate.x + copy * world.w,
                plate.y,
                plate.width,
                plate.height,
              );
          }
        }
      }
      c.restore();
      for (const [island, plate] of cache) {
        if (cachedPixels <= maxPixels) break;
        if (pinned.has(island)) continue;
        cache.delete(island);
        cachedPixels -= plate.pixels;
        for (const canvas of plate.layers) canvas.width = canvas.height = 0;
      }
      return complete;
    },
  };
}
