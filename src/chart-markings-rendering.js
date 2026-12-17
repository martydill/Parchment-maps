import {
  alignToDevicePixel,
  MAP_TILT_COS,
  pixelAlignedMapOrigin,
} from "./core/projection.js";
import { anchorMapLabels } from "./core/label-layout.js";
import { labelZoomOpacity, penInkDensity } from "./core/cartography.js";
import { hashString } from "./core/math.js";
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
    // Anchored to the same pixel-aligned origin as the chart beneath, so a
    // name keeps its place against its town as the camera drifts.
    const origin = pixelAlignedMapOrigin(
      camera.x,
      camera.y,
      z,
      view.vw,
      view.vh,
      view.DPR,
    );
    const labels = ports
      .filter(
        (port) =>
          isWorldCircleInViewport(port.x, port.y, 90, z) &&
          isWorldPointExplored(port.x, port.y),
      )
      .map((port) => ({
        id: port.name,
        x: origin.x + nearestWrappedX(port.x, camera.x) * z,
        y: origin.y + port.y * z * MAP_TILT_COS,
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
      const destination = label.port.name === game.navigation.destination;
      drawInkedPortName(c, label, destination);
    }
    c.restore();
  }

  // Port names lettered in iron-gall ink on the chart itself, rather than
  // on tags: a vermilion capital, the quill thinning between dips, and a
  // pen stroke beneath in the port's own colour. A pale halo of scraped
  // paper keeps the name readable over coasts and woods. The label box
  // from placedPortLabels is unchanged, so placement and taps still match.
  const portInk = new Map();
  function drawInkedPortName(c, label, destination) {
    const name = label.id;
    if (!portInk.has(name))
      portInk.set(name, penInkDensity(name.length, hashString(name)));
    const ink = portInk.get(name);
    const size = label.priority >= 20 ? 16 : 15;
    const body = `600 ${size}px Georgia`;
    const initial = `600 ${Math.round(size * 1.3)}px Georgia`;
    c.font = initial;
    const first = c.measureText(name[0]).width;
    c.font = body;
    const rest = [...name.slice(1)].map((glyph) => c.measureText(glyph).width);
    const total = first + rest.reduce((sum, width) => sum + width, 0);
    // Whole device pixels: the name is rasterized alike from frame to frame.
    const cx = alignToDevicePixel(label.x + label.width / 2, view.DPR);
    const cy = alignToDevicePixel(label.y + label.height / 2, view.DPR);
    const glyphs = [{ text: name[0], font: initial, x: cx - total / 2, y: cy }];
    let x = cx - total / 2 + first;
    rest.forEach((width, index) => {
      glyphs.push({ text: name[index + 1], font: body, x, y: cy + 1 });
      x += width;
    });
    const alpha = c.globalAlpha;
    c.textAlign = "left";
    c.lineJoin = "round";
    // Halo every glyph first, so no halo covers a neighbour's ink.
    c.strokeStyle = "rgba(238,224,186,.82)";
    c.lineWidth = 4;
    for (const glyph of glyphs) {
      c.font = glyph.font;
      c.strokeText(glyph.text, glyph.x, glyph.y);
    }
    glyphs.forEach((glyph, index) => {
      c.font = glyph.font;
      c.fillStyle = index ? "#3a2617" : "#a8381f";
      c.globalAlpha = alpha * (index ? ink[index] : 1);
      c.fillText(glyph.text, glyph.x, glyph.y);
    });
    c.globalAlpha = alpha;
    // A pen stroke under the name: the port's colour, doubled in vermilion
    // for the harbour the captain is bound for.
    const left = cx - total / 2 + first * 0.6;
    const right = cx + total / 2;
    const base = cy + size * 0.62;
    c.lineCap = "round";
    c.strokeStyle = destination ? "#a8381f" : portAccentColor(label.port);
    c.lineWidth = destination ? 1.6 : 1.2;
    c.beginPath();
    c.moveTo(left, base + 1);
    c.quadraticCurveTo((left + right) / 2, base - 2, right + 6, base + 2);
    c.stroke();
    if (destination) {
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(left + 8, base + 4.5);
      c.quadraticCurveTo((left + right) / 2, base + 2, right, base + 5);
      c.stroke();
    }
    c.textAlign = "center";
  }

  return {
    drawAnimatedRoughSeas,
    drawNavigationalHazards,
    drawPortLabels,
    drawTradingPostFlag,
    placedPortLabels,
  };
}
