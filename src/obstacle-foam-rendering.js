import {
  createObstacleFlow,
  createObstacleFoam,
} from "./core/obstacle-foam.js";
import { nearestWrapped, clamp } from "./core/math.js";
import { createAlphaPalette } from "./style-palette.js";

// Every opacity step is one more stroke per pass. Steps this coarse move no
// pixel of a rendered frame more than 2 of 255 from two or three times as
// many: the filaments are thin and the troughs faint.
const foamInk = createAlphaPalette("250,247,221", 0, 0.65, 24);
const waterInk = createAlphaPalette("30,90,91", 0, 0.14, 8);

export function createObstacleFoamRendering({ WORLD, coasts, currents }) {
  const coastObstacles = coasts.flatMap(({ poly, waterline, shoreline }) => [
    {
      poly: waterline,
      kind: shoreline.every((s) => s.kind === "marsh") ? "marsh" : "rock",
    },
    { poly, kind: "solid" },
  ]);
  // The flow field covers every coast in the world and takes a noticeable
  // share of startup on a phone. Build it when foam is first drawn, so the
  // empty harbor list set at creation and the real one set moments later
  // cost one build instead of two.
  let simulation = null;
  let harborObstacles = [];
  let masks = [];
  const shades = new Map();
  function ensureSimulation() {
    simulation ??= createObstacleFoam(
      createObstacleFlow(
        [...coastObstacles, ...harborObstacles],
        WORLD.w,
        currents,
      ),
      WORLD.w,
    );
    return simulation;
  }
  function setHarbors(harbors) {
    harborObstacles = harbors;
    simulation = null;
    masks = harbors.map(({ poly }) => {
      const mask = new Path2D();
      mask.rect(-WORLD.w, -WORLD.h, WORLD.w * 3, WORLD.h * 3);
      poly.forEach(([x, y], index) =>
        index ? mask.lineTo(x, y) : mask.moveTo(x, y),
      );
      mask.closePath();
      const xs = poly.map(([x]) => x),
        ys = poly.map(([, y]) => y);
      return {
        mask,
        x: poly[0][0],
        y: poly[0][1],
        left: Math.min(...xs),
        right: Math.max(...xs),
        top: Math.min(...ys),
        bottom: Math.max(...ys),
      };
    });
  }
  // Drawn bounds of every filament, four numbers each, reused between frames.
  const reaches = [];
  function filamentBounds(particles, camera) {
    let count = 0;
    for (const p of particles) {
      if (p.trail.length < 2) continue;
      const offset = nearestWrapped(p.x, camera.x, WORLD.w) - p.x;
      let left = p.x,
        right = p.x,
        top = p.y,
        bottom = p.y;
      for (const point of p.trail) {
        if (point.x < left) left = point.x;
        else if (point.x > right) right = point.x;
        if (point.y < top) top = point.y;
        else if (point.y > bottom) bottom = point.y;
      }
      reaches[count++] = left + offset;
      reaches[count++] = right + offset;
      reaches[count++] = top;
      reaches[count++] = bottom;
    }
    return count;
  }
  return {
    setHarbors,
    // True once the flow field exists; it is built on the first draw.
    get ready() {
      return simulation !== null;
    },
    draw(
      c,
      { camera, time, roughness, windAngle, detail, view, reducedMotion },
    ) {
      const particles = ensureSimulation().update(reducedMotion ? 0 : time, {
        view,
        roughness,
        windAngle,
        detail,
      });
      c.save();
      // Each clip costs a mask the size of the layer, yet a footprint that no
      // filament comes near masks nothing, so clip only with those some
      // filament's bounds reach, widened by the widest stroke and a generous
      // antialiasing fringe.
      const bounded = filamentBounds(particles, camera);
      const fringe = 2.4 + 8 / (camera.zoom > 0.05 ? camera.zoom : 0.05);
      for (const { mask, x, y, left, right, top, bottom } of masks) {
        const offset = nearestWrapped(x, camera.x, WORLD.w) - x;
        if (
          x + offset < view.left - 100 ||
          x + offset > view.right + 100 ||
          y < view.top - 100 ||
          y > view.bottom + 100
        )
          continue;
        let reached = false;
        for (let i = 0; i < bounded && !reached; i += 4)
          reached =
            reaches[i] <= right + offset + fringe &&
            reaches[i + 1] >= left + offset - fringe &&
            reaches[i + 2] <= bottom + fringe &&
            reaches[i + 3] >= top - fringe;
        if (!reached) continue;
        c.translate(offset, 0);
        c.clip(mask, "evenodd");
        c.translate(-offset, 0);
      }
      c.lineCap = "round";
      c.lineJoin = "round";
      // A quiet blue trough seats the luminous broken filaments in the water.
      // Both passes follow retained world-space history, including old gusts.
      // Each pass uses one pigment at quantized opacities, so filaments that
      // share an opacity are stroked together: one stroke per shade rather
      // than per particle. Same-colored source-over strokes commute, so the
      // regrouping keeps the layering.
      for (const underpaint of [true, false]) {
        c.lineWidth = underpaint ? 2.4 : clamp(0.65 / camera.zoom, 0.5, 1.15);
        shades.clear();
        for (const p of particles) {
          if (p.trail.length < 2) continue;
          const fade = Math.min(1, p.age / 0.6) * (1 - p.age / p.life) ** 1.4;
          const ink = underpaint ? waterInk : foamInk;
          const alpha = fade * (underpaint ? 0.12 : 0.35 + p.grain * 0.3);
          // A parcel just born or nearly spent rounds to a style that
          // paints nothing; leave it out rather than stroke it invisibly.
          if (alpha < ink.visibleFrom) continue;
          const style = ink(alpha);
          let shade = shades.get(style);
          if (!shade) shades.set(style, (shade = []));
          shade.push(p);
        }
        for (const [style, group] of shades) {
          c.strokeStyle = style;
          c.beginPath();
          for (const p of group) {
            const offset = nearestWrapped(p.x, camera.x, WORLD.w) - p.x;
            for (let i = 0; i < p.trail.length; i++) {
              const point = p.trail[i];
              // Broken tails keep the effect organic instead of drawing contours.
              if (i === 0 || (!underpaint && i === 3 && p.grain > 0.45))
                c.moveTo(point.x + offset, point.y);
              else c.lineTo(point.x + offset, point.y);
            }
            c.lineTo(p.x + offset, p.y);
          }
          c.stroke();
        }
      }
      shades.clear();
      c.restore();
    },
  };
}
