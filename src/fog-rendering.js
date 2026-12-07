import { MAP_TILT_COS } from "./core/projection.js";
import { lands } from "./world-data.js";
import { seasonalAppearance } from "./core/seasons.js";

// CSS pixels of fog painted beyond each screen edge, so the image can follow
// the camera between paints.
export const FOG_PADDING = 32;

export function createFogRendering(deps) {
  const {
    WORLD,
    blurredHorizonCtx,
    blurredHorizonMask,
    buildVisibilityPolygon,
    camera,
    clarityCtx,
    clarityMask,
    ctx,
    exploredMask,
    fogCadence,
    fogCanvas,
    fogCtx,
    fogGrain,
    fogGrainTile,
    game,
    horizonCtx,
    horizonMask,
    mistRendering,
    polygonPath,
    reducedMotion,
    seasonalWorldRendering,
    session,
    ship,
    view,
    visibility,
    visibilityLandGeometry,
    worldCopiesNear,
  } = deps;
  // The camera's projected position when the fog image was last painted.
  let painted = null;
  function punchCurrentVisibility(
    c,
    worldToTargetX,
    worldToTargetY,
    canonical = false,
    visual = false,
  ) {
    const points = visual ? visibility.visualPolygon : visibility.polygon;
    if (!points.length) return;
    const base = canonical ? Math.floor(ship.x / WORLD.w) * WORLD.w : 0;
    const offsets = canonical ? [-base - WORLD.w, -base, -base + WORLD.w] : [0];
    for (const offsetX of offsets) {
      c.save();
      polygonPath(c, points, worldToTargetX, worldToTargetY, offsetX);
      c.clip();
      const sx = (ship.x + offsetX) * worldToTargetX,
        sy = ship.y * worldToTargetY;
      const radius =
        visibility.radius * Math.min(worldToTargetX, worldToTargetY);
      const g = c.createRadialGradient(sx, sy, radius * 0.5, sx, sy, radius);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(0.72, "rgba(0,0,0,.98)");
      g.addColorStop(0.89, "rgba(0,0,0,.66)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
      c.restore();
    }
  }

  function updateVisualVisibility(time) {
    const points = visibility.polygon;
    if (!points.length) return;
    const previous = visibility.visualPolygon;
    const elapsed = Math.max(0, Math.min(100, time - visibility.visualTime));
    const mix = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / 140);
    const reset = previous.length !== points.length || elapsed > 100;
    visibility.visualPolygon = points.map((point, index) => {
      const dx = point.x - ship.x;
      const dy = point.y - ship.y;
      // Pull the painted edge slightly inward so it never reveals unseen water.
      const ripple =
        0.965 -
        0.017 * Math.sin(index * 0.23 + time * 0.00018) -
        0.012 * Math.sin(index * 0.61 - time * 0.00011);
      const distance = Math.hypot(dx, dy) || 1;
      const target = { x: ship.x + dx * ripple, y: ship.y + dy * ripple };
      if (
        reset ||
        Math.hypot(target.x - previous[index].x, target.y - previous[index].y) >
          180
      )
        return target;
      const previousRadius =
        ((previous[index].x - ship.x) * dx +
          (previous[index].y - ship.y) * dy) /
        distance;
      const radius = Math.min(
        distance * 0.995,
        Math.max(
          0,
          previousRadius + (distance * ripple - previousRadius) * mix,
        ),
      );
      return {
        x: ship.x + (dx / distance) * radius,
        y: ship.y + (dy / distance) * radius,
      };
    });
    visibility.visualTime = time;
  }

  function punchNearShoreTerrain(c) {
    if (!visibility.nearShoreLandIndices.length) return;
    c.save();
    c.globalAlpha = 0.38;
    c.fillStyle = "#000";
    for (const landIndex of visibility.nearShoreLandIndices) {
      const land = lands[landIndex];
      const center = visibilityLandGeometry[landIndex].center;
      const nearestOffset = Math.round((ship.x - center.x) / WORLD.w) * WORLD.w;
      for (const offset of [
        nearestOffset - WORLD.w,
        nearestOffset,
        nearestOffset + WORLD.w,
      ]) {
        c.save();
        c.beginPath();
        land.poly.forEach(([x, y], index) => {
          if (index) c.lineTo(x + offset, y);
          else c.moveTo(x + offset, y);
        });
        c.closePath();
        c.clip();
        polygonPath(c, visibility.terrainPolygon, 1, 1, offset);
        c.fill();
        c.restore();
      }
    }
    c.restore();
  }

  function renderFog(time, lighting) {
    if (!session.gameStarted) return;
    const season = seasonalAppearance(
      session.debugSeasonDay ?? game.day,
      seasonalWorldRendering.biomeAt(camera.x, camera.y),
    );
    buildVisibilityPolygon();
    updateVisualVisibility(time);
    const panX = camera.x * camera.zoom;
    const panY = camera.y * camera.zoom * MAP_TILT_COS;
    // Between paints the image is shifted with the camera, so it stays on the
    // chart; a pan past the padding, a zoom, or a new season repaints at once.
    // The visibility outline moves a little with every few units the ship
    // sails, so it refreshes at the cadence's 30 Hz like the drifting light.
    if (
      !painted ||
      Math.abs(panX - painted.x) > FOG_PADDING ||
      Math.abs(panY - painted.y) > FOG_PADDING
    )
      fogCadence.reset();
    if (
      !fogCadence.shouldRender(time, {
        x: 0,
        y: 0,
        width: view.vw,
        height: view.vh,
        key: `${camera.zoom}:${view.graphics.maskScale}:${season.key}`,
        drift: `${Math.round(lighting.daylight * 100)}:${visibility.revision}:${view.revealedVisibilityRevision}`,
        tick: view.renderTick,
      })
    ) {
      drawFogImage(panX, panY);
      return;
    }
    painted = { x: panX, y: panY };
    // The image covers the padded view: it is centered on the camera like the
    // screen, FOG_PADDING CSS pixels wider on every side.
    const paddedW = view.vw + FOG_PADDING * 2;
    const paddedH = view.vh + FOG_PADDING * 2;
    const f = fogCtx;
    const scale = view.graphics.maskScale;
    const width = fogCanvas.width,
      height = fogCanvas.height;
    if (horizonMask.width !== width || horizonMask.height !== height) {
      horizonMask.width = width;
      horizonMask.height = height;
    }
    const h = horizonCtx;
    h.setTransform(1, 0, 0, 1, 0, 0);
    h.clearRect(0, 0, width, height);
    h.save();
    h.translate(width / 2, height / 2);
    h.scale(camera.zoom * scale, camera.zoom * MAP_TILT_COS * scale);
    h.translate(-camera.x, -camera.y);
    // Previously surveyed water reads as a faded chart beneath the haze.
    h.globalAlpha = 0.78;
    for (const offset of worldCopiesNear(camera.x))
      h.drawImage(exploredMask, offset, 0, WORLD.w, WORLD.h);
    h.globalAlpha = 1;
    punchCurrentVisibility(h, 1, 1, false, true);
    punchNearShoreTerrain(h);
    h.restore();

    f.setTransform(width / paddedW, 0, 0, height / paddedH, 0, 0);
    f.clearRect(0, 0, paddedW, paddedH);
    // The wash spans the screen and extends its end colors into the padding.
    const wash = f.createLinearGradient(
      0,
      FOG_PADDING,
      0,
      FOG_PADDING + view.vh,
    );
    const sun = lighting.daylight;
    wash.addColorStop(
      0,
      `rgba(${104 + sun * 118 + season.autumn * 8 - season.snow * 8},${111 + sun * 91 + season.snow * 9},${99 + sun * 58 + season.snow * 43 - season.autumn * 12},${0.86 - sun * 0.07})`,
    );
    wash.addColorStop(
      0.55,
      `rgba(${118 + sun * 108 + season.autumn * 8 - season.snow * 8},${119 + sun * 87 + season.snow * 9},${99 + sun * 62 + season.snow * 43 - season.autumn * 12},${0.85 - sun * 0.07})`,
    );
    wash.addColorStop(
      1,
      `rgba(${95 + sun * 117 + season.autumn * 8 - season.snow * 8},${103 + sun * 88 + season.snow * 9},${88 + sun * 58 + season.snow * 43 - season.autumn * 12},${0.86 - sun * 0.07})`,
    );
    f.fillStyle = wash;
    f.fillRect(0, 0, paddedW, paddedH);
    // Engraved paper grain over the unexplored water; lower tiers lighten or
    // skip the pass entirely.
    if (view.graphics.grainAlpha > 0) {
      // The grain is anchored to the chart, so it pans with the shifted image
      // and stays put when the image is painted again.
      const tile = fogGrainTile.width;
      const originX = (((paddedW / 2 - panX) % tile) + tile) % tile;
      const originY = (((paddedH / 2 - panY) % tile) + tile) % tile;
      f.save();
      f.translate(originX, originY);
      f.globalAlpha = view.graphics.grainAlpha;
      f.fillStyle = fogGrain;
      f.fillRect(-originX, -originY, paddedW, paddedH);
      f.restore();
    }

    const z = camera.zoom;
    mistRendering.draw(f, {
      camera,
      vw: paddedW,
      vh: paddedH,
      time: reducedMotion.matches ? 0 : time,
      scale: width / paddedW,
    });
    // Feather the reveal from a half-size copy of the mask; an outlined
    // polygon would recreate the bright halo. Half the radius on a quarter of
    // the pixels gives the same feather for about an eighth of the blur work.
    const blurWidth = Math.max(1, Math.ceil(width / 2));
    const blurHeight = Math.max(1, Math.ceil(height / 2));
    if (
      blurredHorizonMask.width !== blurWidth ||
      blurredHorizonMask.height !== blurHeight
    ) {
      blurredHorizonMask.width = blurWidth;
      blurredHorizonMask.height = blurHeight;
    }
    blurredHorizonCtx.setTransform(1, 0, 0, 1, 0, 0);
    blurredHorizonCtx.clearRect(0, 0, blurWidth, blurHeight);
    blurredHorizonCtx.filter = "blur(7px)";
    blurredHorizonCtx.drawImage(horizonMask, 0, 0, blurWidth, blurHeight);
    blurredHorizonCtx.filter = "none";

    f.save();
    f.globalCompositeOperation = "destination-out";
    f.drawImage(blurredHorizonMask, 0, 0, paddedW, paddedH);
    // Recover crisp relief near the vessel without revealing unsurveyed water:
    // the unblurred visibility mask bounds this extra removal of nearby haze.
    if (clarityMask.width !== width || clarityMask.height !== height) {
      clarityMask.width = width;
      clarityMask.height = height;
    }
    clarityCtx.setTransform(1, 0, 0, 1, 0, 0);
    clarityCtx.clearRect(0, 0, width, height);
    clarityCtx.drawImage(horizonMask, 0, 0);
    clarityCtx.globalCompositeOperation = "destination-in";
    const shipX = (paddedW / 2 + (ship.x - camera.x) * z) * scale;
    const shipY =
      (paddedH / 2 + (ship.y - camera.y) * z * MAP_TILT_COS) * scale;
    const clarityRadius = 210 * z * scale;
    const clarity = clarityCtx.createRadialGradient(
      shipX,
      shipY,
      0,
      shipX,
      shipY,
      clarityRadius,
    );
    clarity.addColorStop(0, "rgba(0,0,0,.85)");
    clarity.addColorStop(0.38, "rgba(0,0,0,.65)");
    clarity.addColorStop(1, "rgba(0,0,0,0)");
    clarityCtx.fillStyle = clarity;
    clarityCtx.fillRect(0, 0, width, height);
    clarityCtx.globalCompositeOperation = "source-over";
    f.drawImage(clarityMask, 0, 0, paddedW, paddedH);
    f.restore();

    drawFogImage(panX, panY);
  }

  // Composites the fog image, shifted by the camera's pan since it was painted.
  function drawFogImage(panX, panY) {
    ctx.drawImage(
      fogCanvas,
      painted.x - panX - FOG_PADDING,
      painted.y - panY - FOG_PADDING,
      view.vw + FOG_PADDING * 2,
      view.vh + FOG_PADDING * 2,
    );
  }

  return { punchCurrentVisibility, renderFog };
}
