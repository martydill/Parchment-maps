import { MAP_TILT_COS } from "./core/projection.js";
import { lands } from "./world-data.js";
import { seasonalAppearance } from "./core/seasons.js";

export function createFogRendering(deps) {
  const {
    WORLD,
    blurredHorizonCtx,
    blurredHorizonMask,
    buildVisibilityPolygon,
    camera,
    ctx,
    exploredMask,
    fogCadence,
    fogCanvas,
    fogCtx,
    fogGrain,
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
    if (
      !fogCadence.shouldRender(time, {
        x: camera.x * camera.zoom,
        y: camera.y * camera.zoom * MAP_TILT_COS,
        width: view.vw,
        height: view.vh,
        key: `${camera.zoom}:${visibility.revision}:${view.revealedVisibilityRevision}:${season.key}`,
        drift: Math.round(lighting.daylight * 100),
        tick: view.renderTick,
      })
    ) {
      ctx.drawImage(fogCanvas, 0, 0, view.vw, view.vh);
      return;
    }
    const f = fogCtx;
    const scale = view.graphics.maskScale;
    const width = Math.ceil(view.vw * scale),
      height = Math.ceil(view.vh * scale);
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

    f.setTransform(
      fogCanvas.width / view.vw,
      0,
      0,
      fogCanvas.height / view.vh,
      0,
      0,
    );
    f.clearRect(0, 0, view.vw, view.vh);
    const wash = f.createLinearGradient(0, 0, 0, view.vh);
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
    f.fillRect(0, 0, view.vw, view.vh);
    // Engraved paper grain over the unexplored water; lower tiers lighten or
    // skip the pass entirely.
    if (view.graphics.grainAlpha > 0) {
      f.globalAlpha = view.graphics.grainAlpha;
      f.fillStyle = fogGrain;
      f.fillRect(0, 0, view.vw, view.vh);
      f.globalAlpha = 1;
    }

    const z = camera.zoom;
    mistRendering.draw(f, {
      camera,
      vw: view.vw,
      vh: view.vh,
      time: reducedMotion.matches ? 0 : time,
      scale: fogCanvas.width / view.vw,
    });
    if (
      blurredHorizonMask.width !== width ||
      blurredHorizonMask.height !== height
    ) {
      blurredHorizonMask.width = width;
      blurredHorizonMask.height = height;
    }
    blurredHorizonCtx.setTransform(1, 0, 0, 1, 0, 0);
    blurredHorizonCtx.clearRect(0, 0, width, height);
    // Feather the reveal at half scale; an outlined polygon would recreate the
    // bright halo. Blurring the 0.5x mask is ~8x cheaper than full-viewport blur.
    blurredHorizonCtx.filter = "blur(14px)";
    blurredHorizonCtx.drawImage(horizonMask, 0, 0);

    f.save();
    f.globalCompositeOperation = "destination-out";
    f.drawImage(blurredHorizonMask, 0, 0, view.vw, view.vh);
    // Recover crisp relief near the vessel without revealing unsurveyed water:
    // the unblurred visibility mask bounds this extra removal of nearby haze.
    blurredHorizonCtx.filter = "none";
    blurredHorizonCtx.clearRect(0, 0, width, height);
    blurredHorizonCtx.drawImage(horizonMask, 0, 0);
    blurredHorizonCtx.globalCompositeOperation = "destination-in";
    const shipX = (view.vw / 2 + (ship.x - camera.x) * z) * scale;
    const shipY =
      (view.vh / 2 + (ship.y - camera.y) * z * MAP_TILT_COS) * scale;
    const clarityRadius = 210 * z * scale;
    const clarity = blurredHorizonCtx.createRadialGradient(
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
    blurredHorizonCtx.fillStyle = clarity;
    blurredHorizonCtx.fillRect(0, 0, width, height);
    blurredHorizonCtx.globalCompositeOperation = "source-over";
    f.drawImage(blurredHorizonMask, 0, 0, view.vw, view.vh);
    f.restore();

    ctx.drawImage(fogCanvas, 0, 0, view.vw, view.vh);
  }

  return { punchCurrentVisibility, renderFog };
}
