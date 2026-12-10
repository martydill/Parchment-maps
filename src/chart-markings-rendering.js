import { MAP_TILT_COS } from "./core/projection.js";
import { anchorMapLabels } from "./core/label-layout.js";
import { labelZoomOpacity } from "./core/cartography.js";
import { ports, roughSeas } from "./world-data.js";

export function createChartMarkingsRendering(ctx) {
  const {
    camera,
    game,
    isWorldCircleInViewport,
    isWorldPointExplored,
    nearestWrappedX,
    pointCurrentlyVisible,
    portAccentColor,
    portLabelWidth,
    roughSeaCrestStyle,
    roughSeaParticles,
    roughSeaShadowStyle,
    session,
    ship,
    view,
    wrappedDistance,
  } = ctx;
  // The captain's house flag over a trading post they founded.
  function drawTradingPostFlag(c, time) {
    const flutter = Math.sin(time * 3.1) * 1.4;
    c.save();
    c.translate(18, -8);
    c.strokeStyle = "#3a2618";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, -26);
    c.stroke();
    c.fillStyle = "#8a2f24";
    c.strokeStyle = "#e0bd6e";
    c.lineWidth = 0.9;
    c.beginPath();
    c.moveTo(0, -26);
    c.quadraticCurveTo(7, -24 + flutter, 14, -21 + flutter);
    c.lineTo(0, -16);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }

  function drawAnimatedRoughSeas(c, time, z, particleScale = 1) {
    c.save();
    c.lineCap = "round";
    for (let seaIndex = 0; seaIndex < roughSeas.length; seaIndex++) {
      const sea = roughSeas[seaIndex];
      if (!isWorldCircleInViewport(sea.x, sea.y, Math.max(sea.rx, sea.ry), z))
        continue;
      const nearestX = nearestWrappedX(sea.x, camera.x);
      const particles = roughSeaParticles[seaIndex];
      if (!particles || particles.length === 0) continue;

      // Particle arrays are seeded shuffles, so a deterministic prefix subsample
      // keeps the same look at reduced counts.
      const count = Math.round(particles.length * particleScale);
      for (let i = 0; i < count; i++) {
        const particle = particles[i];
        const phase = time * particle.speed + particle.phaseOffset;
        const x = nearestX + particle.baseX + Math.cos(phase) * particle.swell;
        const y =
          sea.y +
          particle.baseY +
          Math.sin(phase * 1.35) * particle.swell * 0.45;
        const crest = (Math.sin(phase) + 1) * 0.5;
        const cos = particle.cosScale;
        const sin = particle.sinScale;

        // First stroke
        c.strokeStyle = roughSeaCrestStyle(0.1 + crest * 0.2);
        c.lineWidth = (1.2 + crest) / z;
        const c1y = -7 - crest * 3;
        const c2y = -2 - crest * 2;
        c.beginPath();
        c.moveTo(x - 15 * cos - 3 * sin, y - 15 * sin + 3 * cos);
        c.quadraticCurveTo(
          x - 8 * cos - c1y * sin,
          y - 8 * sin + c1y * cos,
          x - 1 * cos - 1 * sin,
          y - 1 * sin + 1 * cos,
        );
        c.quadraticCurveTo(
          x + 6 * cos - 9 * sin,
          y + 6 * sin + 9 * cos,
          x + 14 * cos - c2y * sin,
          y + 14 * sin + c2y * cos,
        );
        c.stroke();

        // Second stroke
        c.strokeStyle = roughSeaShadowStyle(0.12 + crest * 0.11);
        c.lineWidth = 1 / z;
        c.beginPath();
        c.moveTo(x - 10 * cos - 8 * sin, y - 10 * sin + 8 * cos);
        c.quadraticCurveTo(
          x - 3 * cos - 4 * sin,
          y - 3 * sin + 4 * cos,
          x + 4 * cos - 8 * sin,
          y + 4 * sin + 8 * cos,
        );
        c.quadraticCurveTo(
          x + 10 * cos - 12 * sin,
          y + 10 * sin + 12 * cos,
          x + 16 * cos - 7 * sin,
          y + 16 * sin + 7 * cos,
        );
        c.stroke();
      }
    }
    c.restore();
  }

  function drawNavigationalHazards(c, z) {
    c.save();
    for (const sea of roughSeas) {
      if (!isWorldCircleInViewport(sea.x, sea.y, Math.max(sea.rx, sea.ry), z))
        continue;
      const x = nearestWrappedX(sea.x, camera.x);
      c.beginPath();
      c.ellipse(x, sea.y, sea.rx, sea.ry, 0, 0, Math.PI * 2);
      c.fillStyle = "rgba(40, 64, 70, .16)";
      c.fill();
      c.strokeStyle = "rgba(218, 233, 218, .6)";
      c.lineWidth = 2 / z;
      c.setLineDash([12 / z, 11 / z]);
      c.stroke();
    }
    c.setLineDash([]);
    c.restore();
  }

  // Where this frame's port names sit on screen. Captions drawn earlier in
  // the frame (ship names, site notes) read it to keep out of their way.
  let portLabelLayout = null;
  function placedPortLabels(c, z) {
    // Worked out once per rendered frame; outside the frame loop, each time.
    const key = Number.isFinite(view.renderTick) ? view.renderTick : null;
    if (key !== null && portLabelLayout?.key === key)
      return portLabelLayout.placed;
    c.save();
    c.font = "700 14px Georgia";
    const labels = ports
      .filter(
        (port) =>
          isWorldCircleInViewport(port.x, port.y, 90, z) &&
          isWorldPointExplored(port.x, port.y),
      )
      .map((port) => ({
        id: port.name,
        x: view.vw / 2 + (nearestWrappedX(port.x, camera.x) - camera.x) * z,
        y: view.vh / 2 + (port.y - camera.y) * z * MAP_TILT_COS,
        width: portLabelWidth(c, port.name),
        height: 26,
        priority:
          (port.name === game.navigation.destination ? 100 : 0) +
          (port === session.nearPort ? 30 : 0) +
          (port.home ? 20 : 0) +
          (pointCurrentlyVisible(port.x, port.y) ? 10 : 0),
        port,
      }));
    // Keep a port's name off the player's hull when she lies at its quay.
    const shipHalf = Math.max(14, 24 * z);
    const shipBox = {
      x:
        view.vw / 2 +
        (nearestWrappedX(ship.x, camera.x) - camera.x) * z -
        shipHalf,
      y: view.vh / 2 + (ship.y - camera.y) * z * MAP_TILT_COS - shipHalf * 0.75,
      width: shipHalf * 2,
      height: shipHalf * 1.5,
    };
    const placed = anchorMapLabels(labels, view.vw, view.vh, [shipBox]);
    c.restore();
    portLabelLayout = { key, placed };
    return placed;
  }

  function drawPortLabels(c, z, labelZoom) {
    const placed = placedPortLabels(c, z);
    c.save();
    c.font = "700 14px Georgia";
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (const label of placed) {
      const distance = wrappedDistance(
        ship.x,
        ship.y,
        label.port.x,
        label.port.y,
      );
      const dim = z >= 1.08 && distance > 200 && label.priority < 20;
      const reveal =
        label.priority >= 20 ? 1 : labelZoomOpacity(labelZoom, "port");
      c.globalAlpha =
        reveal * (dim ? 0.53 : label.priority >= 10 ? 0.98 : 0.82);
      c.fillStyle =
        label.port.name === game.navigation.destination
          ? "rgba(255,234,185,.98)"
          : "rgba(239,220,175,.94)";
      c.strokeStyle = portAccentColor(label.port);
      c.lineWidth = label.priority >= 30 ? 1.6 : 1;
      c.beginPath();
      c.roundRect(label.x, label.y, label.width, label.height, 5);
      c.fill();
      c.stroke();
      c.fillStyle = portAccentColor(label.port);
      c.fillRect(label.x + 5, label.y + 5, 3, label.height - 10);
      c.fillStyle = "#302318";
      c.fillText(
        label.id,
        label.x + label.width / 2 + 3,
        label.y + label.height / 2 + 1,
      );
    }
    c.restore();
  }

  return {
    drawAnimatedRoughSeas,
    drawNavigationalHazards,
    drawPortLabels,
    drawTradingPostFlag,
    placedPortLabels,
  };
}
