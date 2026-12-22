import { createRadialStamp } from "./radial-stamp.js";
import { ports } from "./world-data.js";

export function createHarborLightRendering(ctx) {
  const {
    camera,
    chartPortArt,
    isWorldCircleInViewport,
    isWorldPointExplored,
    nearestWrappedX,
    pointCurrentlyVisible,
    portMiniaturePlacements,
    reducedMotion,
    seaRendering,
    view,
  } = ctx;
  let harborGlowStamp = null;

  function getHarborGlowStamp() {
    if (!harborGlowStamp) {
      harborGlowStamp = createRadialStamp({
        stops: [
          [0, "rgba(255,219,139,1)"],
          [1, "rgba(255,186,86,0)"],
        ],
        size: 64,
      });
    }
    return harborGlowStamp;
  }

  function drawHarborLights(c, lighting, z, time, roughness) {
    if (lighting.night < 0.12) return;
    const strength = lighting.night * (1 - lighting.storm * 0.2);
    const stamp = getHarborGlowStamp();
    const glowRadius = 11 / z;
    const harborLampStyle = `rgba(255,229,160,${strength * 0.88})`;
    const lamps = [];
    const baseAlpha = c.globalAlpha;
    c.save();
    for (const port of ports) {
      if (!isWorldCircleInViewport(port.x, port.y, 60, z)) continue;
      const inSight = pointCurrentlyVisible(port.x, port.y);
      const placement = portMiniaturePlacements.get(port.name);
      if (
        placement &&
        (isWorldPointExplored(placement.x, placement.y) ||
          isWorldPointExplored(port.x, port.y))
      ) {
        c.save();
        c.translate(nearestWrappedX(placement.x, camera.x), placement.y);
        c.scale(placement.scale, placement.scale);
        // A known harbor's practical lights carry through the coastal haze,
        // fainter for a town beyond the ship's own sight.
        c.globalAlpha = baseAlpha * (inSight ? 1 : 0.75);
        chartPortArt.drawLights(c, port.name, lighting, stamp);
        c.restore();
      }
      if (!inSight) continue;
      c.save();
      c.translate(nearestWrappedX(port.x, camera.x), port.y);
      c.globalAlpha = baseAlpha * strength * 0.42;
      for (const [x, y] of [
        [-22, -14],
        [-10, -21],
        [15, -15],
      ]) {
        c.drawImage(
          stamp,
          x - glowRadius,
          y - glowRadius,
          glowRadius * 2,
          glowRadius * 2,
        );
      }
      c.globalAlpha = baseAlpha;
      c.fillStyle = harborLampStyle;
      for (const [x, y] of [
        [-22, -14],
        [-10, -21],
        [15, -15],
      ]) {
        c.beginPath();
        c.arc(x, y, 1.35 / z, 0, Math.PI * 2);
        c.fill();
      }
      for (const [index, [x, y]] of [
        [-22, -14],
        [-10, -21],
        [15, -15],
      ].entries())
        lamps.push({
          x: port.x + x,
          y: port.y + y,
          index: index + port.x * 0.01,
        });
      c.restore();
    }
    c.restore();
    seaRendering.drawReflections(c, {
      camera,
      vw: view.vw,
      vh: view.vh,
      time,
      roughness,
      lighting,
      reducedMotion: reducedMotion.matches,
      lamps,
    });
  }

  return { drawHarborLights };
}
