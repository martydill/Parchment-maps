import {
  COMPASS_ROSES,
  MARGIN_VESSELS,
  compassNeedleAngle,
  createCompassNeedle,
  ornamentBob,
  updateCompassNeedle,
  windGodBreath,
  windGodPlacement,
} from "./core/idle-ornaments.js";
import { nearestWrapped } from "./core/math.js";
import { MAP_TILT_COS } from "./core/projection.js";

const INK = "rgba(51,39,23,.68)";
const INK_DARK = "rgba(45,31,18,.8)";
const WASH = "rgba(86,74,42,.22)";

// Hand-inked sea serpent, as the static chart used to carry it, now drawn
// live so it can rise and settle in the swell with rings spreading round it.
function drawSeaMonster(c, x, y, s, bob) {
  c.save();
  c.translate(x, y + bob.lift);
  c.scale(s, s);
  drawWaterRings(c, bob.ripple, 40, 34);
  c.rotate(bob.tilt);
  c.strokeStyle = INK;
  c.fillStyle = WASH;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-35, 18);
  c.bezierCurveTo(-10, -18, 8, -24, 20, -2);
  c.bezierCurveTo(32, 20, 13, 33, -3, 25);
  c.bezierCurveTo(-18, 18, -14, 5, -4, 2);
  c.stroke();
  c.beginPath();
  c.moveTo(15, -3);
  c.quadraticCurveTo(34, -25, 45, -12);
  c.quadraticCurveTo(52, -3, 38, 5);
  c.stroke();
  c.beginPath();
  c.arc(37, -10, 2.3, 0, Math.PI * 2);
  c.fillStyle = INK_DARK;
  c.fill();
  c.beginPath();
  c.moveTo(42, -18);
  c.lineTo(48, -29);
  c.lineTo(50, -16);
  c.stroke();
  c.beginPath();
  c.moveTo(-10, 26);
  c.bezierCurveTo(-20, 43, -38, 45, -45, 31);
  c.stroke();
  c.restore();
}

// Engraved ripple rings: one opening ring per bob cycle, fading as it grows.
function drawWaterRings(c, ripple, width, y) {
  c.save();
  c.strokeStyle = "rgba(51,39,23,.4)";
  c.lineWidth = 1;
  for (const offset of [0, 0.5]) {
    const phase = (ripple + offset) % 1;
    c.globalAlpha = (1 - phase) * 0.8;
    c.beginPath();
    c.ellipse(
      0,
      y,
      width * (0.55 + phase * 0.7),
      4 + phase * 4,
      0,
      Math.PI * 0.08,
      Math.PI * 0.92,
    );
    c.stroke();
  }
  c.restore();
}

// A sketched three-master in the margin style: hull, three swelling sails,
// pennant streaming downwind, and hatched water at the waterline.
function drawMarginVessel(c, x, y, s, heading, windAngle, bob) {
  const facing = Math.cos(heading) < 0 ? -1 : 1;
  c.save();
  c.translate(x, y + bob.lift);
  c.scale(s * facing, s);
  drawWaterRings(c, bob.ripple, 30, 10);
  c.rotate(bob.tilt * facing);
  c.strokeStyle = INK;
  c.lineWidth = 1.6;
  c.lineJoin = "round";
  c.fillStyle = "rgba(118,82,44,.32)";
  c.beginPath();
  c.moveTo(-30, -2);
  c.lineTo(28, -2);
  c.quadraticCurveTo(24, 9, 12, 10);
  c.lineTo(-22, 10);
  c.quadraticCurveTo(-30, 6, -30, -2);
  c.fill();
  c.stroke();
  c.strokeStyle = "rgba(51,39,23,.45)";
  c.lineWidth = 0.8;
  c.beginPath();
  c.moveTo(-26, 3);
  c.lineTo(22, 3);
  c.stroke();
  // Masts and sails. Cloth bellies toward the wind's downwind side.
  const belly = Math.cos(windAngle - heading) * facing * 3.2 + 2.2;
  c.strokeStyle = INK;
  c.lineWidth = 1.3;
  c.fillStyle = "rgba(240,226,190,.55)";
  for (const [mast, height] of [
    [-14, 26],
    [0, 34],
    [14, 24],
  ]) {
    c.beginPath();
    c.moveTo(mast, -2);
    c.lineTo(mast, -2 - height);
    c.stroke();
    for (const [low, high] of [
      [0.18, 0.5],
      [0.56, 0.86],
    ]) {
      const top = -2 - height * high;
      const bottom = -2 - height * low;
      const half = 7 * (1 - low * 0.5);
      c.beginPath();
      c.moveTo(mast - half, top);
      c.lineTo(mast + half, top);
      c.quadraticCurveTo(
        mast + half + belly,
        (top + bottom) / 2,
        mast + half,
        bottom,
      );
      c.lineTo(mast - half, bottom);
      c.quadraticCurveTo(
        mast - half + belly,
        (top + bottom) / 2,
        mast - half,
        top,
      );
      c.fill();
      c.stroke();
    }
  }
  // Pennant streams downwind from the mainmast truck.
  const stream = Math.cos(windAngle) * facing;
  c.beginPath();
  c.moveTo(0, -36);
  c.quadraticCurveTo(stream * 6, -39 + bob.tilt * 30, stream * 11, -36);
  c.stroke();
  c.restore();
}

function drawCompassNeedle(c, x, y, radius, angle) {
  const length = radius * 0.62;
  c.save();
  c.translate(x, y);
  c.rotate(angle + Math.PI / 2);
  c.lineWidth = 0.9;
  c.strokeStyle = "rgba(42,28,16,.8)";
  // North half in vermilion, south half in blued steel.
  c.fillStyle = "rgba(156,48,36,.88)";
  c.beginPath();
  c.moveTo(0, -length);
  c.lineTo(radius * 0.05, 0);
  c.lineTo(-radius * 0.05, 0);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = "rgba(52,62,70,.82)";
  c.beginPath();
  c.moveTo(0, length * 0.82);
  c.lineTo(radius * 0.05, 0);
  c.lineTo(-radius * 0.05, 0);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = "rgba(196,158,82,.95)";
  c.beginPath();
  c.arc(0, 0, radius * 0.045, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.restore();
}

// A wind-god cartouche: an oval laurel frame around a puff-cheeked head,
// breath streaming out of the frame in the direction the wind blows.
export function drawWindGod(
  c,
  { x, y, facing, breath, radius = 26, alpha = 1 },
) {
  const flip = Math.cos(facing) < 0;
  c.save();
  c.globalAlpha = alpha;
  c.translate(x, y);
  // Face along the wind, but never upside down: mirror for westerly blows.
  if (flip) {
    c.scale(-1, 1);
    c.rotate(Math.PI - facing);
  } else c.rotate(facing);
  // Breath first, so the frame sits over its root: three engraved streams
  // from the lips that lengthen with the wind, then billowing puffs.
  c.lineCap = "round";
  const reach =
    radius * (1.6 + breath.strength * 1.6) * (0.75 + breath.inflate * 0.25);
  c.lineWidth = 1;
  for (const lane of [-1, 0, 1]) {
    c.strokeStyle = `rgba(62,48,30,${(0.28 + breath.strength * 0.3).toFixed(3)})`;
    c.beginPath();
    c.moveTo(radius * 0.9, radius * 0.16 + lane * radius * 0.08);
    c.bezierCurveTo(
      radius * 0.9 + reach * 0.35,
      radius * 0.16 + lane * radius * 0.3 - radius * 0.18,
      radius * 0.9 + reach * 0.7,
      radius * 0.16 + lane * radius * 0.45 + radius * 0.16,
      radius * 0.9 + reach,
      radius * 0.16 + lane * radius * 0.55,
    );
    c.stroke();
  }
  for (const puff of breath.puffs) {
    if (puff.alpha < 0.02) continue;
    const px = radius * 0.9 + puff.distance * radius * 3.6;
    const py = radius * 0.16 + puff.sway * radius * 0.3;
    const size = radius * 0.42 * puff.size;
    c.strokeStyle = `rgba(62,48,30,${Math.min(1, puff.alpha * 0.95).toFixed(3)})`;
    c.fillStyle = `rgba(250,240,214,${(puff.alpha * 0.7).toFixed(3)})`;
    c.lineWidth = 1.2;
    // A three-lobed cloud puff, inked on its leading edge.
    c.beginPath();
    c.arc(
      px - size * 0.55,
      py + size * 0.15,
      size * 0.6,
      Math.PI * 0.5,
      Math.PI * 1.6,
    );
    c.arc(px, py - size * 0.2, size * 0.7, Math.PI * 1.1, Math.PI * 1.95);
    c.arc(
      px + size * 0.5,
      py + size * 0.2,
      size * 0.55,
      Math.PI * 1.5,
      Math.PI * 2.5,
    );
    c.closePath();
    c.fill();
    c.stroke();
  }
  // Oval frame with a double ink rule and laurel ticks.
  c.fillStyle = "rgba(232,212,164,.92)";
  c.strokeStyle = "rgba(56,34,17,.75)";
  c.lineWidth = 1.6;
  c.beginPath();
  c.ellipse(0, 0, radius, radius * 0.86, 0, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.strokeStyle = "rgba(178,138,62,.8)";
  c.lineWidth = 1;
  c.beginPath();
  c.ellipse(0, 0, radius * 0.86, radius * 0.73, 0, 0, Math.PI * 2);
  c.stroke();
  c.strokeStyle = "rgba(56,34,17,.5)";
  for (let index = 0; index < 18; index++) {
    const angle = (index / 18) * Math.PI * 2;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    c.beginPath();
    c.moveTo(cos * radius * 0.88, sin * radius * 0.76);
    c.lineTo(cos * radius * 0.97 + sin * 2, sin * radius * 0.84 - cos * 2);
    c.stroke();
  }
  // The head in profile, looking downwind (+x).
  const inflate = breath.inflate;
  c.fillStyle = "rgba(226,190,150,.95)";
  c.strokeStyle = "rgba(56,34,17,.85)";
  c.lineWidth = 1.1;
  c.beginPath();
  c.ellipse(-radius * 0.08, 0, radius * 0.42, radius * 0.48, 0, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  // Puffed cheek swells with the inhale.
  c.fillStyle = "rgba(214,150,122,.85)";
  c.beginPath();
  c.ellipse(
    radius * 0.14,
    radius * 0.12,
    radius * (0.15 + inflate * 0.08),
    radius * (0.13 + inflate * 0.06),
    0,
    0,
    Math.PI * 2,
  );
  c.fill();
  c.stroke();
  // Pursed lips, nose, closed eye, brow.
  c.beginPath();
  c.ellipse(
    radius * (0.37 + inflate * 0.03),
    radius * 0.16,
    radius * 0.06,
    radius * 0.045,
    0,
    0,
    Math.PI * 2,
  );
  c.stroke();
  c.beginPath();
  c.moveTo(radius * 0.22, -radius * 0.12);
  c.quadraticCurveTo(
    radius * 0.4,
    -radius * 0.02,
    radius * 0.27,
    radius * 0.04,
  );
  c.stroke();
  c.beginPath();
  c.arc(
    radius * 0.08,
    -radius * 0.14,
    radius * 0.08,
    Math.PI * 0.15,
    Math.PI * 0.85,
  );
  c.stroke();
  c.beginPath();
  c.moveTo(-radius * 0.02, -radius * 0.26);
  c.quadraticCurveTo(
    radius * 0.1,
    -radius * 0.32,
    radius * 0.2,
    -radius * 0.24,
  );
  c.stroke();
  // Wind-tossed hair streams out behind the head.
  c.strokeStyle = "rgba(76,52,28,.8)";
  c.lineWidth = 1.2;
  for (let index = 0; index < 5; index++) {
    const start = -Math.PI * 0.55 - index * 0.32;
    const sx = Math.cos(start) * radius * 0.44 - radius * 0.08;
    const sy = Math.sin(start) * radius * 0.48;
    c.beginPath();
    c.moveTo(sx, sy);
    c.quadraticCurveTo(
      sx - radius * 0.22,
      sy + (index - 2) * radius * 0.05,
      sx - radius * (0.3 + breath.strength * 0.12),
      sy + (index - 2) * radius * 0.1,
    );
    c.stroke();
  }
  c.restore();
}

// The live ornament layer: monsters and margin ships drawn in world space
// (under the fog, so unexplored water keeps its secrets), needles over the
// inked roses, and the wind god in screen space along the upwind margin.
export function createOrnamentRendering({ world, monsters, isSea }) {
  const vessels = MARGIN_VESSELS.map((vessel, index) => ({
    ...vessel,
    x: world.w * vessel.u,
    y: world.h * vessel.v,
    seed: 11 + index * 3,
  })).filter((vessel) => isSea(vessel.x, vessel.y));
  const serpents = monsters.map(([x, y, scale], index) => ({
    x,
    y,
    scale,
    seed: index * 1.7 + 0.4,
  }));
  const roses = COMPASS_ROSES.map((rose, index) => ({
    x: world.w * rose.u,
    y: world.h * rose.v,
    radius: rose.radius,
    seed: index * 5 + 1,
    needle: createCompassNeedle(index * 5 + 1),
  }));
  let lastTime = null;

  const inView = (x, radius, camera, halfWidth) =>
    Math.abs(nearestWrapped(x, camera.x, world.w) - camera.x) <
    halfWidth + radius;

  return {
    // Seconds of presentation time; `kick` jostles every needle at once.
    update(time, { kick = 0, reducedMotion = false } = {}) {
      const dt = lastTime === null ? 0 : time - lastTime;
      lastTime = time;
      for (const rose of roses)
        rose.needle = updateCompassNeedle(rose.needle, {
          dt: dt > 0 && dt < 0.5 ? dt : 0,
          time,
          seed: rose.seed,
          kick: kick * (rose.seed % 2 ? 1 : -1),
          reducedMotion,
        });
    },
    drawWorld(c, { camera, vw, vh, time, windAngle, reducedMotion = false }) {
      const halfWidth = vw / (2 * camera.zoom);
      const halfHeight = vh / (2 * camera.zoom * MAP_TILT_COS);
      const visibleY = (y, radius) =>
        Math.abs(y - camera.y) < halfHeight + radius;
      for (const serpent of serpents) {
        if (
          !visibleY(serpent.y, 60) ||
          !inView(serpent.x, 60, camera, halfWidth)
        )
          continue;
        drawSeaMonster(
          c,
          nearestWrapped(serpent.x, camera.x, world.w),
          serpent.y,
          serpent.scale,
          ornamentBob(time, serpent.seed, { reducedMotion }),
        );
      }
      for (const vessel of vessels) {
        if (!visibleY(vessel.y, 50) || !inView(vessel.x, 50, camera, halfWidth))
          continue;
        drawMarginVessel(
          c,
          nearestWrapped(vessel.x, camera.x, world.w),
          vessel.y,
          vessel.scale,
          vessel.heading,
          windAngle,
          ornamentBob(time, vessel.seed, { reducedMotion }),
        );
      }
      for (const rose of roses) {
        if (
          !visibleY(rose.y, rose.radius) ||
          !inView(rose.x, rose.radius, camera, halfWidth)
        )
          continue;
        drawCompassNeedle(
          c,
          nearestWrapped(rose.x, camera.x, world.w),
          rose.y,
          rose.radius,
          compassNeedleAngle(rose.needle, time, {
            seed: rose.seed,
            reducedMotion,
          }),
        );
      }
    },
    drawWindGod(
      c,
      { vw, vh, time, windAngle, windStrength, reducedMotion = false, inset },
    ) {
      const compact = vw < 700;
      const placement = windGodPlacement(windAngle, {
        width: vw,
        height: vh,
        tilt: MAP_TILT_COS,
        inset: inset ?? {
          left: compact ? 44 : 72,
          right: compact ? 44 : 110,
          top: compact ? 360 : 250,
          bottom: compact ? 170 : 150,
        },
      });
      drawWindGod(c, {
        ...placement,
        radius: compact ? 22 : 30,
        alpha: 0.9,
        breath: windGodBreath(time, windStrength, { reducedMotion }),
      });
    },
  };
}
