import {
  createWrappedPolygonLookup,
  polygonCentroid,
} from "./core/geometry.js";
import {
  italicLettering,
  labelZoomOpacity,
  layoutPathGlyphs,
  letteringKey,
  letteringPoint,
  penInkDensity,
  regionalLettering,
  swashFlourishes,
} from "./core/cartography.js";
import { hashString } from "./core/math.js";
import { MAP_TILT_COS } from "./core/projection.js";
import { createWorldLayerCache } from "./world-layer-cache.js";

// Two inks, as on a hand-drawn chart: iron-gall for coasts and land, which
// browns as it ages, and a thinner sepia for water. Vermilion picks out the
// capitals of land names and the great seas.
const IRON_GALL = "#3a2617";
const SEPIA_WATER = "#4d4330";
const SEPIA_WARM = "#6b4f33";
const VERMILION = "#a8381f";
// Seas lettered at least this large earn a red capital and pen swashes.
const GREAT_SEA_SIZE = 30;

// Geography is planned once. Only opacity changes with zoom; panning never
// causes lettering to jump between placements or reshuffle its tracking.
export function createCartographicRendering({ lands, seas, worldWidth }) {
  const onLand = createWrappedPolygonLookup(
    lands.map((land) => land.poly),
    worldWidth,
  );
  const labels = lands
    .filter((land) => land.name)
    .map((land) => ({
      text: land.name.toUpperCase(),
      tier: "region",
      size: 22,
      rubric: true,
      path: regionalLettering(land.poly, polygonCentroid(land.poly)),
    }));
  seas.forEach(([text, x, y, size], index) => {
    const span = Math.min(820, text.length * size * 0.76);
    let best;
    let bestScore = Infinity;
    // Test the whole ribbon, including letter height, against the coasts.
    // Small shifts let a name follow its basin rather than cross an island.
    for (const dy of [0, -80, 80, -160, 160]) {
      for (const angle of [0, -0.16, 0.16]) {
        for (const bend of [-42, 42]) {
          const path = { x, y: y + dy, span, angle, bend };
          let score =
            Math.abs(dy) * 0.01 + Math.abs(angle) + (bend > 0 ? 0.05 : 0);
          for (let sample = 0; sample <= 16; sample++) {
            const point = letteringPoint(path, sample / 16);
            for (const edge of [-size / 2, size / 2])
              if (onLand(point.x, point.y + edge)) score += 10;
          }
          if (score < bestScore) {
            best = path;
            bestScore = score;
          }
        }
      }
    }
    labels.push({
      text: italicLettering(text),
      tier: "sea",
      size: size * 0.76,
      path: best,
      warm: index % 3 === 2,
      rubric: size >= GREAT_SEA_SIZE,
      swash: size >= GREAT_SEA_SIZE,
    });
  });
  let prepared = false;
  function prepare(c) {
    for (const label of labels) {
      // Land takes upright roman capitals; water a flowing italic.
      const face = (size) =>
        label.tier === "region"
          ? `600 ${size}px Georgia`
          : `italic ${size}px Georgia`;
      // A rubricated capital stands a little taller than its word.
      const initial = label.rubric ? 1.32 : 1;
      c.font = face(label.size);
      const widths = [...label.text].map((glyph) => c.measureText(glyph).width);
      if (label.rubric) {
        c.font = face(label.size * initial);
        widths[0] = c.measureText(label.text[0]).width;
      }
      // Long regional names shrink to fit small islands before tracking out.
      const ink = widths.reduce((sum, width) => sum + width, 0);
      // Italic lower case reads as a word only when set close; capitals
      // keep their wide, engraved spacing. Shorten the ribbon about its
      // middle so the name stays centered in its basin.
      if (label.tier === "sea") {
        label.basePath ??= label.path;
        const span = Math.min(label.basePath.span, ink * 1.22);
        label.path = {
          ...label.basePath,
          span,
          bend: (label.basePath.bend * span) / label.basePath.span,
        };
      }
      const scale = Math.min(1, (label.path.span * 0.84) / Math.max(1, ink));
      label.font = face(label.size * scale);
      label.initialFont = face(label.size * scale * initial);
      label.glyphs = layoutPathGlyphs(
        widths.map((width) => width * scale),
        label.path,
      );
      label.ink = penInkDensity(label.text.length, hashString(label.text));
      label.flourishes = label.swash
        ? swashFlourishes(label.path, label.size * scale)
        : [];
    }
    prepared = true;
  }
  // `relief` (from inkRelief in core/paper-relief.js) embosses each glyph:
  // a highlight edge toward the light and a shadow edge away from it.
  function draw(
    c,
    { zoom = 1, overview = false, copies = [0], bounds, relief = null } = {},
  ) {
    c.save();
    if (!prepared) prepare(c);
    const inheritedAlpha = c.globalAlpha;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineJoin = "round";
    c.lineWidth = 2.5;
    c.strokeStyle = "rgba(236,220,181,.65)";
    for (const label of labels) {
      c.globalAlpha =
        inheritedAlpha *
        (overview ? 1 : labelZoomOpacity(zoom, label.tier)) *
        (label.tier === "sea" ? 0.66 : 0.74);
      if (c.globalAlpha < 0.01) continue;
      const labelAlpha = c.globalAlpha;
      const ink =
        label.tier === "region"
          ? IRON_GALL
          : label.warm
            ? SEPIA_WARM
            : SEPIA_WATER;
      for (const offset of copies) {
        const radius =
          label.path.span / 2 + Math.abs(label.path.bend) + label.size;
        if (
          bounds &&
          (label.path.x + offset + radius < bounds.left ||
            label.path.x + offset - radius > bounds.right ||
            label.path.y + radius < bounds.top ||
            label.path.y - radius > bounds.bottom)
        )
          continue;
        if (label.flourishes.length) {
          c.save();
          c.globalAlpha = labelAlpha * 0.8;
          c.strokeStyle = ink;
          c.lineCap = "round";
          for (const swash of label.flourishes) {
            // A heavier pen stroke on the outward sweep, a hairline curl.
            c.lineWidth = Math.max(1, label.size * 0.07);
            c.beginPath();
            c.moveTo(swash.from.x + offset, swash.from.y);
            c.bezierCurveTo(
              swash.c1.x + offset,
              swash.c1.y,
              swash.c2.x + offset,
              swash.c2.y,
              swash.to.x + offset,
              swash.to.y,
            );
            c.stroke();
            c.lineWidth = Math.max(0.6, label.size * 0.035);
            c.beginPath();
            c.moveTo(swash.to.x + offset, swash.to.y);
            c.bezierCurveTo(
              swash.tail.c1.x + offset,
              swash.tail.c1.y,
              swash.tail.c2.x + offset,
              swash.tail.c2.y,
              swash.tail.to.x + offset,
              swash.tail.to.y,
            );
            c.stroke();
          }
          c.restore();
        }
        label.glyphs.forEach((glyph, index) => {
          const rubric = label.rubric && index === 0;
          c.save();
          c.font = rubric ? label.initialFont : label.font;
          c.fillStyle = rubric ? VERMILION : ink;
          // The quill runs dry across a word until the next dip.
          c.globalAlpha = labelAlpha * (rubric ? 1 : label.ink[index]);
          c.translate(glyph.x + offset, glyph.y);
          c.rotate(glyph.angle);
          c.strokeText(label.text[index], 0, 0);
          if (relief) {
            // Offsets are world-space; rotate them into the glyph frame.
            const cos = Math.cos(-glyph.angle);
            const sin = Math.sin(-glyph.angle);
            const glyphInk = c.fillStyle;
            for (const edge of [relief.shadow, relief.highlight]) {
              c.fillStyle = edge.color;
              c.fillText(
                label.text[index],
                edge.dx * cos - edge.dy * sin,
                edge.dx * sin + edge.dy * cos,
              );
            }
            c.fillStyle = glyphInk;
          }
          c.fillText(label.text[index], 0, 0);
          c.restore();
        });
      }
    }
    c.restore();
  }
  // The sailing view's lettering is kept in a padded image that pans with
  // the chart: drawn glyph by glyph, the names cost several hundred text
  // draws a frame. The image repaints when the view pans past its padding or
  // zooms, and when the zoom fade or the light visibly changes the lettering
  // (see letteringKey). `zoom` is the eased lettering zoom; `camera` and the
  // CSS viewport size give the view the image covers.
  const cache = createWorldLayerCache({ padding: 96 });
  return {
    invalidate() {
      prepared = false;
      cache.invalidate();
    },
    draw,
    drawCached(c, { zoom = 1, camera, vw, vh, copies = [0], relief = null }) {
      cache.draw(c, {
        zoom: camera.zoom,
        vw,
        vh,
        key: letteringKey(zoom, relief, camera.zoom),
        paint: (layer, view) => {
          const halfW = view.vw / (2 * camera.zoom);
          const halfH = view.vh / (2 * camera.zoom * MAP_TILT_COS);
          draw(layer, {
            zoom,
            copies,
            relief,
            bounds: {
              left: camera.x - halfW,
              right: camera.x + halfW,
              top: camera.y - halfH,
              bottom: camera.y + halfH,
            },
          });
        },
      });
    },
  };
}
