// Live lighting of the chart as a physical sheet: fiber relief, fold creases,
// and gold-leaf glints, all answering the scene's sun or moon. The math lives
// in core/paper-relief.js; this module only owns canvases and strokes.
import {
  COMPASS_HUB_RATIO,
  COMPASS_ROSES,
  TITLE_CARTOUCHE,
  foldCreases,
} from "./core/chart-decor.js";
import {
  PAPER_TILE_SIZE,
  domeGlint,
  foldRelief,
  leafMirrorPoint,
  leafSheen,
  nearestOnRectOutline,
  paperHeightField,
  paperLightKey,
  paperTileWorldSize,
  primaryFold,
  shadePaperTile,
} from "./core/paper-relief.js";

const CREASE_SEED = 6067;

// `titleCartouche` is the cartouche's centre in world units, as placed on the
// baked map; it defaults to the preferred corner.
export function createPaperReliefRendering({
  worldWidth,
  worldHeight,
  titleCartouche = null,
}) {
  const heights = paperHeightField(PAPER_TILE_SIZE, 4211);
  const tileWorld = paperTileWorldSize(worldWidth, 72);
  const folds = [
    primaryFold(worldWidth, worldHeight),
    ...foldCreases(worldWidth, worldHeight, CREASE_SEED).map((crease) => ({
      kind: "quadratic",
      depth: 0.7,
      points: [
        [crease.x0, crease.y0],
        [crease.cx, crease.cy],
        [crease.x1, crease.y1],
      ],
    })),
  ].filter(Boolean);
  const roses = COMPASS_ROSES.map((rose) => ({
    x: worldWidth * rose.u,
    y: worldHeight * rose.v,
    hub: rose.radius * COMPASS_HUB_RATIO,
    radius: rose.radius,
  }));
  const cartoucheCentre = titleCartouche || {
    x: worldWidth * TITLE_CARTOUCHE.u,
    y: worldHeight * TITLE_CARTOUCHE.v,
  };
  const cartouche = {
    x: cartoucheCentre.x + TITLE_CARTOUCHE.gilt.x,
    y: cartoucheCentre.y + TITLE_CARTOUCHE.gilt.y,
    width: TITLE_CARTOUCHE.gilt.width,
    height: TITLE_CARTOUCHE.gilt.height,
    radius: TITLE_CARTOUCHE.gilt.radius,
  };

  let tile = null;
  let tileCtx = null;
  let pattern = null;
  let patternOwner = null;
  let bakedKey = "";
  let bakedRelief = -1;

  function bake(c, light, relief) {
    const key = paperLightKey(light);
    if (key === bakedKey && relief === bakedRelief && patternOwner === c)
      return pattern;
    if (!tile) {
      tile = document.createElement("canvas");
      tile.width = tile.height = PAPER_TILE_SIZE;
      tileCtx = tile.getContext("2d");
    }
    if (!tileCtx) return null;
    const image = tileCtx.createImageData(PAPER_TILE_SIZE, PAPER_TILE_SIZE);
    image.data.set(shadePaperTile(heights, PAPER_TILE_SIZE, light, { relief }));
    tileCtx.putImageData(image, 0, 0);
    pattern = c.createPattern(tile, "repeat");
    pattern?.setTransform?.(new DOMMatrix().scale(tileWorld / PAPER_TILE_SIZE));
    patternOwner = c;
    bakedKey = key;
    bakedRelief = relief;
    return pattern;
  }

  function drawFibers(c, light, bounds, relief) {
    const fill = bake(c, light, relief);
    if (!fill) return;
    c.fillStyle = fill;
    c.fillRect(
      bounds.left,
      bounds.top,
      bounds.right - bounds.left,
      bounds.bottom - bounds.top,
    );
  }

  // Each face of a fold is one continuous offset polyline per layer, so the
  // translucent strokes never double up where segments meet.
  function drawFolds(c, light, copies, zoom, relief) {
    const band = 16;
    c.lineCap = "butt";
    c.lineJoin = "round";
    for (const fold of folds) {
      const segments = foldRelief(fold, light);
      if (!segments.length) continue;
      for (const [key, sign] of [
        ["right", 1],
        ["left", -1],
      ]) {
        const mean =
          segments.reduce((sum, segment) => sum + segment[key], 0) /
          segments.length;
        const alpha = Math.min(0.32, Math.abs(mean) * relief);
        if (alpha < 0.008) continue;
        const [r, g, b] = mean > 0 ? light.highlight : light.shadow;
        for (const [width, fade, reach] of [
          [band, 0.4, band * 0.5],
          [band * 0.5, 0.65, band * 0.26],
          [Math.max(1.2 / zoom, band * 0.3), 1, band * 0.18],
        ]) {
          c.strokeStyle = `rgba(${r},${g},${b},${(alpha * fade).toFixed(3)})`;
          c.lineWidth = width;
          c.beginPath();
          for (const offset of copies) {
            const first = segments[0];
            c.moveTo(
              first.x0 + offset + first.nx * sign * reach,
              first.y0 + first.ny * sign * reach,
            );
            for (const segment of segments)
              c.lineTo(
                segment.x1 + offset + segment.nx * sign * reach,
                segment.y1 + segment.ny * sign * reach,
              );
          }
          c.stroke();
        }
      }
    }
  }

  function glintGradient(c, x, y, radius, intensity, warmth) {
    const gradient = c.createRadialGradient(x, y, 0, x, y, radius);
    const core = Math.round(236 - warmth * 18);
    gradient.addColorStop(
      0,
      `rgba(255,${core + 12},${core - 40},${intensity})`,
    );
    gradient.addColorStop(
      0.35,
      `rgba(242,${core - 20},${core - 110},${intensity * 0.45})`,
    );
    gradient.addColorStop(1, "rgba(214,160,64,0)");
    return gradient;
  }

  function drawGilt(c, light, copies, eye) {
    c.globalCompositeOperation = "lighter";
    for (const offset of copies) {
      const localEye = { x: eye.x - offset, y: eye.y, z: eye.z };
      for (const rose of roses) {
        const glint = domeGlint(rose, rose.hub, light, localEye);
        if (!glint || glint.intensity < 0.02) continue;
        c.fillStyle = glintGradient(
          c,
          glint.x + offset,
          glint.y,
          glint.radius * 2.4,
          glint.intensity * 0.9,
          light.warmth,
        );
        c.beginPath();
        c.arc(rose.x + offset, rose.y, rose.hub * 1.05, 0, Math.PI * 2);
        c.fill();
      }
      const mirror = leafMirrorPoint(light, localEye);
      if (!mirror) continue;
      const spot = nearestOnRectOutline(mirror, cartouche);
      const sheen = leafSheen(spot, mirror, light, 520);
      if (sheen < 0.02) continue;
      c.strokeStyle = glintGradient(
        c,
        spot.x + offset,
        spot.y,
        110,
        sheen * 0.75,
        light.warmth,
      );
      c.lineWidth = 2;
      c.beginPath();
      const { x, y, width, height, radius } = cartouche;
      if (c.roundRect) c.roundRect(x + offset, y, width, height, radius);
      else c.rect(x + offset, y, width, height);
      c.stroke();
    }
    c.globalCompositeOperation = "source-over";
  }

  return {
    // Call inside the world transform, after the chart and its lettering.
    draw(c, { light, bounds, copies = [0], zoom = 1, relief = 1, eye }) {
      if (!(relief > 0) || !(light?.intensity > 0.02)) return;
      c.save();
      drawFibers(c, light, bounds, relief);
      drawFolds(c, light, copies, zoom, relief);
      if (eye) drawGilt(c, light, copies, eye);
      c.restore();
    },
  };
}
