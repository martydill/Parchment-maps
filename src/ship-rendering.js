import { sampleShipMotion } from "./core/seascape.js";
import { getShipModelProfile } from "./core/ship-models.js";
import { shipHalo } from "./core/ship-presence.js";
import { MAP_TILT_TAN } from "./core/projection.js";
import { sceneLighting } from "./core/lighting.js";
import {
  smokePuffRender,
  splinterFlecks,
  createSmokeTrail,
  updateSmokeTrail,
} from "./core/ship-damage.js";
import { clamp, wrappedDelta } from "./core/math.js";
import {
  BIOLUMINESCENT_RGB,
  bioluminescentTwinkle,
} from "./core/bioluminescence.js";
import { createAlphaPalette } from "./style-palette.js";
import { createRadialStamp } from "./radial-stamp.js";
import { drawBowWater } from "./bow-water-rendering.js";
import { printShipPalette } from "./core/print-ship.js";
import { drawPrintShip } from "./print-ship-rendering.js";

export { getShipModelProfile as shipDrawProfile } from "./core/ship-models.js";

const sternFoamStyle = createAlphaPalette("255,248,213", 0, 0.4, 128);
const sternCrestStyle = createAlphaPalette("255,249,218", 0, 0.2, 128);
const splinterPitchStyle = createAlphaPalette("46,30,17", 0.14, 0.72, 64);
const splinterWoodStyle = createAlphaPalette("171,124,66", 0.14, 0.76, 64);
const eddyGlowStyle = createAlphaPalette(BIOLUMINESCENT_RGB, 0, 0.3, 48);
const eddySpeckStyle = createAlphaPalette(BIOLUMINESCENT_RGB, 0, 0.85, 96);

// Presentation-only per-vessel state: smoke trails and the one-shot patch
// spawn animation. Keys are the persistent vessel objects the callers pass.
const smokeTrails = new WeakMap();

let smokeStamp = null;
function getSmokeStamp() {
  if (!smokeStamp) {
    smokeStamp = createRadialStamp({
      stops: [
        [0, "rgba(209,204,194,0.9)"],
        [0.5, "rgba(146,142,136,0.42)"],
        [1, "rgba(118,114,108,0)"],
      ],
      size: 64,
    });
  }
  return smokeStamp;
}

const haloStamps = new Map();
function getHaloStamp([r, g, b]) {
  const key = `${r},${g},${b}`;
  if (!haloStamps.has(key))
    haloStamps.set(
      key,
      createRadialStamp({
        stops: [
          [0, `rgba(${key},1)`],
          [0.35, `rgba(${key},0.55)`],
          [0.7, `rgba(${key},0.16)`],
          [1, `rgba(${key},0)`],
        ],
        size: 128,
      }),
    );
  return haloStamps.get(key);
}

// A faint warm glow on the chart around the player's ship, as if a candle
// were held over it. Screen keeps the glow from darkening the ink beneath.
export function drawShipHalo(c, x, y, lighting = sceneLighting()) {
  const halo = shipHalo(lighting);
  if (!(halo.alpha > 0.004)) return;
  const radius = halo.radius;
  c.save();
  c.globalCompositeOperation = "screen";
  c.globalAlpha = halo.alpha;
  c.drawImage(
    getHaloStamp(halo.color),
    x - radius,
    y - radius,
    radius * 2,
    radius * 2,
  );
  c.restore();
}

function drawHullWater(
  c,
  profile,
  motion,
  heading,
  z,
  bioluminescence,
  windX,
  windY,
  seed,
) {
  const strength = motion.wake;
  if (strength < 0.02) return;
  const beam = profile.beam;
  const length = profile.length;
  c.save();
  c.rotate(heading);
  c.lineCap = "round";

  drawBowWater(c, profile, motion, windX, windY, seed);

  // Uneven foam flecks mark the disturbed water behind the stern.
  for (let fleck = 0; fleck < 11; fleck++) {
    const distance = (fleck + Math.sin(fleck * 3.9) * 0.3) / 11;
    const cross = Math.sin(fleck * 9.13) * beam * (0.38 + distance * 0.48);
    const x = cross + motion.flutter * 0.25;
    const y = length * (0.48 + distance * 0.65);
    c.fillStyle = sternFoamStyle(strength * (0.18 + (1 - distance) * 0.22));
    c.beginPath();
    c.ellipse(
      x,
      y,
      0.65 + (fleck % 3) * 0.38,
      0.4 + (fleck % 4) * 0.2,
      0,
      0,
      Math.PI * 2,
    );
    c.fill();
    if (fleck % 4 === 0) {
      c.strokeStyle = sternCrestStyle(strength * (0.2 - distance * 0.08));
      c.lineWidth = 0.9 / z;
      c.beginPath();
      c.moveTo(x - 2.2, y + 0.8);
      c.quadraticCurveTo(x, y - 2.3, x + 2.9, y + 0.7);
      c.stroke();
    }
  }
  if (bioluminescence && bioluminescence.strength > 0.01)
    drawHullBioluminescence(c, profile, bioluminescence, strength);
  c.restore();
}

// In the luminous seas the hull's own churn wakes the plankton: specks cling
// to both bow-wave shoulders and scatter through the stern eddy around one
// soft pool astern. Screen composite keeps the teal out of the hull ink, and
// each speck keeps its own slow twinkle, flaring as it brightens.
function drawHullBioluminescence(c, profile, bioluminescence, strength) {
  const glow = bioluminescence.strength;
  const t = bioluminescence.time;
  const phase = bioluminescence.phase || 0;
  const beam = profile.beam;
  const length = profile.length;
  c.save();
  c.globalCompositeOperation = "screen";
  const speck = (x, y, radius, alpha) => {
    c.fillStyle = eddySpeckStyle(alpha);
    c.beginPath();
    c.ellipse(x, y, radius, radius * 0.72, 0, 0, Math.PI * 2);
    c.fill();
  };
  for (const side of [-1, 1]) {
    for (let fleck = 0; fleck < 3; fleck++) {
      const spread = (fleck + Math.sin(fleck * 3.3 + side) * 0.3) / 3;
      const twinkle = bioluminescentTwinkle(
        t,
        phase + fleck * 1.9 + side * 3.1,
      );
      if (twinkle < 0.3) continue;
      speck(
        side * (beam * (0.52 + spread * 0.55) + strength * 1.5),
        -length * (0.47 - spread * 0.3),
        0.4 + twinkle * 0.85,
        glow * twinkle * 0.85,
      );
    }
  }
  c.fillStyle = eddyGlowStyle(glow * 0.2);
  c.beginPath();
  c.ellipse(0, length * 0.62, beam * 1.35, length * 0.34, 0, 0, Math.PI * 2);
  c.fill();
  for (let fleck = 0; fleck < 5; fleck++) {
    const spread = (fleck + Math.sin(fleck * 2.7 + phase) * 0.25) / 5;
    const twinkle = bioluminescentTwinkle(t, phase + fleck * 2.63 + 0.7);
    if (twinkle < 0.3) continue;
    speck(
      Math.sin(fleck * 7.31 + phase) * beam * (0.35 + spread * 0.5),
      length * (0.5 + spread * 0.62),
      0.45 + twinkle * 0.95,
      glow * twinkle * 0.78,
    );
  }
  c.restore();
}

// Wood chips and torn timbers float in the ship's wake after a battering.
// Positions are deterministic; animation time only streams them slowly aft.
function drawSplinterFlecks(
  c,
  profile,
  heading,
  z,
  motion,
  damage,
  time,
  seed,
) {
  const flecks = splinterFlecks(seed, damage.splinters);
  if (!flecks.length) return;
  // The hull's clock freezes under reduced motion, and the chips follow it.
  const t = Number(motion.time ?? time) || 0;
  c.save();
  c.rotate(heading);
  for (const fleck of flecks) {
    const drift = (t * 0.05 + fleck.phase) % 0.45;
    const wobble = 0.5 + 0.5 * Math.sin(t * 1.2 + fleck.phase * 7);
    const x =
      fleck.side * profile.beam * fleck.athwart +
      Math.sin(t * 0.6 + fleck.phase * 9) * 0.9 +
      motion.flutter * 0.3;
    const y = (fleck.along * 1.3 - drift + 0.22) * profile.length;
    c.fillStyle = fleck.fresh
      ? splinterWoodStyle(0.22 + wobble * 0.32)
      : splinterPitchStyle(0.2 + wobble * 0.36);
    c.beginPath();
    c.ellipse(
      x,
      y,
      fleck.size * 1.5,
      fleck.size * 0.55,
      fleck.spin + wobble * 0.6,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
  c.restore();
}

// Thin smoke streaming from a critically holed hull. The trail lives in world
// space and is keyed to the persistent vessel so it survives across frames.
function drawShipSmokeTrail(
  c,
  damageKey,
  x,
  y,
  z,
  environment = {},
  damage = null,
) {
  if (!damageKey || !damage?.smoke || environment.reducedMotion) return;
  const time = environment.time ?? 0;
  let trail = smokeTrails.get(damageKey);
  if (!trail) {
    trail = createSmokeTrail();
    smokeTrails.set(damageKey, trail);
  }
  const puffs = updateSmokeTrail(trail, {
    x,
    y,
    smoke: damage.smoke,
    time,
  });
  if (!puffs.length) return;
  const worldWidth = environment.worldWidth ?? 0;
  const daylight = environment.lighting?.daylight ?? 1;
  const stamp = getSmokeStamp();
  c.save();
  for (const puff of puffs) {
    const render = smokePuffRender(puff, environment);
    const px = worldWidth
      ? x + wrappedDelta(render.x, x, worldWidth)
      : render.x;
    const py = render.y - render.z * MAP_TILT_TAN;
    const size = render.radius * 2.2;
    c.globalAlpha = clamp(render.alpha * (0.5 + daylight * 0.5), 0, 1);
    c.drawImage(stamp, px - size / 2, py - size / 2, size, size);
  }
  c.restore();
}

function drawShipModel(
  c,
  vesselClass,
  seed,
  color,
  x,
  y,
  heading,
  z,
  windX = 0,
  windY = 0,
  motion = sampleShipMotion(),
  lighting = sceneLighting(),
  isPlayer = false,
  damage = null,
  damageKey = null,
  time = 0,
  bioluminescence = null,
  identity = null,
) {
  const profile = getShipModelProfile(vesselClass, seed);
  // The player's livery and earned honors; merchant hulls pass neither.
  const livery = identity?.livery || null;
  const honors = identity?.honors || null;
  if (livery?.trim) color = livery.trim;
  // A holed hull lists to one side and settles lower into the water.
  if (damage)
    motion = {
      ...motion,
      roll: motion.roll + damage.heel,
      heave: motion.heave - damage.settle,
    };
  c.save();
  c.translate(x, y);
  drawHullWater(
    c,
    profile,
    motion,
    heading,
    z,
    bioluminescence,
    windX,
    windY,
    seed,
  );
  if (damage?.splinters > 0)
    drawSplinterFlecks(c, profile, heading, z, motion, damage, time, seed);
  drawPrintShip(c, {
    profile,
    drawHeading: heading,
    palette: printShipPalette(profile, { color, livery, honors }),
    seed,
    windX,
    windY,
    motion,
    tear: damage?.tear ?? 0,
    patch: damageKey ? (damage?.patch ?? 0) : 0,
    honors,
    lighting,
    isPlayer,
  });
  c.restore();
}

// The hull eddy glow is presentation-only state: strength 0..1 from the
// caller's region lookup, a shimmer clock already zeroed for reduced motion,
// and the vessel's seed so each hull scatters its colonies differently.
function hullBioluminescence(environment) {
  const strength = environment.bioluminescence;
  if (!(strength > 0.01)) return null;
  return {
    strength,
    time: environment.time ?? 0,
    phase: (environment.seed ?? 0) * 2.399963,
  };
}

export function drawMerchantShip(
  c,
  merchant,
  z = 1,
  renderX = merchant.x,
  environment = {},
) {
  const angle = merchant.angle || 0;
  const damage = merchant.damage || null;
  const damageKey = merchant.damageKey || null;
  const motion = sampleShipMotion({
    time: 0,
    speed: merchant.speed || 0,
    ...environment,
    seed: merchant.idNum || 0,
  });
  motion.time = environment.reducedMotion ? 0 : (environment.time ?? 0);
  motion.reducedMotion = environment.reducedMotion;
  const relativeWind = (environment.windAngle || 0) - angle;
  const lighting = { ...sceneLighting(), ...environment.lighting };
  drawShipModel(
    c,
    merchant.vesselClass,
    merchant.idNum,
    merchant.color || "#a83f2f",
    renderX,
    merchant.y,
    angle + Math.PI / 2,
    z,
    Math.sin(relativeWind) * motion.billow,
    -Math.cos(relativeWind) * motion.billow,
    motion,
    lighting,
    false,
    damage,
    damageKey,
    environment.time ?? 0,
    hullBioluminescence({ ...environment, seed: merchant.idNum || 0 }),
  );
  // Smoke climbs from the deck and drifts astern, so it renders above the
  // hull while the oldest puffs fall away behind it.
  if (damage?.smoke)
    drawShipSmokeTrail(
      c,
      damageKey,
      renderX,
      merchant.y,
      z,
      environment,
      damage,
    );
}

export function drawShip(
  c,
  x,
  y,
  angle,
  windAngle = 0,
  windStrength = 0,
  vesselClass = "cutter",
  z = 1,
  environment = {},
) {
  const relativeWind = windAngle - angle;
  const damage = environment.damage || null;
  const damageKey = environment.damageKey || null;
  const clock = environment.time ?? performance.now() / 1000;
  const motion = {
    ...sampleShipMotion({
      time: clock,
      ...environment,
      windStrength,
    }),
    // Deck hands sample the same frozen clock the hull does.
    time: environment.reducedMotion ? 0 : clock,
    reducedMotion: environment.reducedMotion,
  };
  const lighting = { ...sceneLighting(), ...environment.lighting };
  c.save();
  c.translate(x, y);
  const playerScale = 1.82;
  c.scale(playerScale, playerScale);
  drawShipModel(
    c,
    vesselClass,
    0,
    "#b84a30",
    0,
    0,
    angle + Math.PI / 2,
    z / playerScale,
    Math.sin(relativeWind) * motion.billow,
    -Math.cos(relativeWind) * motion.billow,
    motion,
    lighting,
    true,
    damage,
    damageKey,
    environment.time ?? 0,
    hullBioluminescence(environment),
    environment.livery || environment.honors
      ? {
          livery: environment.livery || null,
          honors: environment.honors || null,
        }
      : null,
  );
  c.restore();
  // Smoke climbs from the deck and drifts astern, drawn in the caller's
  // transform so its sizes match the merchant fleet's smoke.
  if (damage?.smoke)
    drawShipSmokeTrail(c, damageKey, x, y, z, environment, damage);
}
