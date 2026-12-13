import { clamp, normalizeAngle } from "./math.js";

// How a square-and-fore-and-aft merchant rig answers the wind. Angles are in
// radians; the wind angle points where the wind blows toward (as everywhere
// else in the game), so a heading equal to it is running dead before the
// wind and a heading opposite it is pointing straight into the wind's eye.

const DEG = Math.PI / 180;
// Within this many degrees of the wind's eye the sails cannot fill.
export const IRONS_ANGLE = 32 * DEG;
// The closest a well-trimmed rig points while still drawing fully.
export const CLOSE_HAULED_ANGLE = 48 * DEG;

// Drive (share of the hull's top speed) by angle from the wind's eye. Head to
// wind keeps a little steerage way so a becalmed captain is never stuck, but
// tacking through close-hauled boards always makes better way to windward.
const DRIVE_TABLE = [
  [0, 0.26],
  [IRONS_ANGLE, 0.26],
  [CLOSE_HAULED_ANGLE, 0.74],
  [65 * DEG, 0.88],
  [90 * DEG, 1],
  [130 * DEG, 1.1],
  [155 * DEG, 1.04],
  [180 * DEG, 0.88],
];

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

/** Drive at an angle from the wind's eye (0 head to wind, π running). */
export function sailDrive(fromEye) {
  const angle = clamp(Math.abs(Number(fromEye) || 0), 0, Math.PI);
  for (let i = 1; i < DRIVE_TABLE.length; i++) {
    const [a1, d1] = DRIVE_TABLE[i];
    if (angle > a1) continue;
    const [a0, d0] = DRIVE_TABLE[i - 1];
    const t = a1 === a0 ? 0 : (angle - a0) / (a1 - a0);
    return d0 + (d1 - d0) * smoothstep(t);
  }
  return DRIVE_TABLE.at(-1)[1];
}

/** How much the canvas shakes empty: 1 in irons, easing to 0 close-hauled. */
export function sailLuff(fromEye) {
  const angle = Math.abs(Number(fromEye) || 0);
  if (angle <= IRONS_ANGLE) return 1;
  if (angle >= CLOSE_HAULED_ANGLE) return 0;
  return 1 - (angle - IRONS_ANGLE) / (CLOSE_HAULED_ANGLE - IRONS_ANGLE);
}

/** Wind pressure as a multiplier on drive: light airs 0.85, a full gale 1.15. */
export function windPressure(windStrength) {
  const wind = clamp(((Number(windStrength) || 0) - 0.08) / 0.14, 0, 1);
  return 0.85 + wind * 0.3;
}

export function pointOfSailName(fromEye) {
  const angle = Math.abs(fromEye);
  if (angle <= IRONS_ANGLE) return "in irons";
  if (angle < 62 * DEG) return "close-hauled";
  if (angle < 80 * DEG) return "close reach";
  if (angle < 110 * DEG) return "beam reach";
  if (angle < 155 * DEG) return "broad reach";
  return "running";
}

/**
 * The ship's point of sail. `tack` is +1 with the wind coming over the
 * starboard side (starboard tack) and -1 over the port side; it flips when the bow crosses
 * the wind's eye (a tack) or the wind dead astern (a gybe). `roughness` adds
 * a following-sea surge when running before a strong wind.
 */
export function pointOfSail(
  heading,
  windAngle,
  { windStrength = 0.15, roughness = 0 } = {},
) {
  const offset = normalizeAngle((Number(heading) || 0) - (windAngle || 0));
  const fromEye = Math.PI - Math.abs(offset);
  const pressure = windPressure(windStrength);
  // Before the wind in a big sea the hull surfs the following swell.
  const running = clamp((fromEye - 130 * DEG) / (50 * DEG), 0, 1);
  const surge =
    running *
    clamp(((Number(windStrength) || 0) - 0.12) / 0.1, 0, 1) *
    (0.06 + clamp(Number(roughness) || 0, 0, 1) * 0.1);
  const drive = sailDrive(fromEye);
  return {
    fromEye,
    tack: offset >= 0 ? 1 : -1,
    name: pointOfSailName(fromEye),
    drive,
    luff: sailLuff(fromEye),
    pressure,
    surge,
    // Fraction of hull speed the sails can hold on this heading.
    limit: drive * pressure + surge,
  };
}

/**
 * Speed after the sails have had their say for `dt` seconds. Above the
 * heading's limit the hull keeps its way and bleeds it off gradually, which is
 * what lets a ship carry her momentum through a smart tack; slow through the
 * wind's eye and she falls into irons.
 */
export function settleSailSpeed(speed, maxSpeed, trim, dt) {
  const limit = Math.max(0, maxSpeed) * trim.limit;
  if (speed <= limit) return speed;
  // A luffing sail is pure drag: way comes off faster than on a slack sheet.
  const rate = 0.55 + trim.luff * 0.45;
  return limit + (speed - limit) * Math.exp(-rate * Math.max(0, dt));
}

/**
 * Rudder authority: a hull without way on her answers the helm sluggishly.
 * Only in irons does this bite, so getting under way from anchor and ordinary
 * steering stay brisk.
 */
export function helmAuthority(trim, speedRatio) {
  const way = clamp(Number(speedRatio) || 0, 0, 1);
  return 1 - trim.luff * 0.62 * (1 - Math.min(1, way / 0.45));
}

// Below this share of top speed in irons, the ship is "caught" in irons.
const CAUGHT_SPEED = 0.18;
const CAUGHT_SECONDS = 1.6;
// A clean tack crosses the eye fast and keeps most of its way.
const CLEAN_TACK_SECONDS = 1.3;
const CLEAN_TACK_RETAINED = 0.62;

export function createTackState() {
  return {
    tack: 0,
    inIrons: false,
    ironsTime: 0,
    entrySpeed: 0,
    caught: false,
  };
}

/**
 * Tracks the helm through tacks and gybes. Returns the next state and an
 * event, or null: "tack" (with `clean`), "gybe", "caught" (stalled in irons),
 * or "fell-off" (bore away on the same tack without coming about).
 */
export function updateTackState(previous, trim, speed, maxSpeed, dt) {
  const state = { ...(previous ?? createTackState()) };
  const ratio = maxSpeed > 0 ? speed / maxSpeed : 0;
  const irons = trim.luff >= 1;
  let event = null;
  if (irons) {
    if (!state.inIrons) {
      state.inIrons = true;
      state.ironsTime = 0;
      state.entrySpeed = ratio;
      state.caught = false;
    }
    state.ironsTime += Math.max(0, dt);
    if (
      !state.caught &&
      state.ironsTime >= CAUGHT_SECONDS &&
      ratio < CAUGHT_SPEED
    ) {
      state.caught = true;
      event = { type: "caught" };
    }
    // The tack is settled only once the sails fill on the far side.
    return { state, event };
  }
  if (state.inIrons) {
    state.inIrons = false;
    if (state.tack !== 0 && trim.tack !== state.tack) {
      const retained = state.entrySpeed > 0 ? ratio / state.entrySpeed : 0;
      event = {
        type: "tack",
        clean:
          !state.caught &&
          state.ironsTime <= CLEAN_TACK_SECONDS &&
          retained >= CLEAN_TACK_RETAINED,
        seconds: state.ironsTime,
        retained,
      };
    } else if (state.tack !== 0) event = { type: "fell-off" };
  } else if (state.tack !== 0 && trim.tack !== state.tack) {
    // Crossing the stern rather than the eye: the boom slams across. A
    // step long enough to swing clean through the eye is a (fast) tack.
    event =
      trim.fromEye > Math.PI / 2
        ? { type: "gybe", hard: ratio > 0.55 && trim.pressure > 1 }
        : { type: "tack", clean: true, seconds: 0, retained: 1 };
  }
  state.tack = trim.tack;
  return { state, event };
}

/**
 * The look of the rig at speed: heel to leeward with the wind on the beam,
 * strain in the canvas, and how hard the bow throws spray.
 */
export function sailPresentation(trim, speedRatio) {
  const way = clamp(Number(speedRatio) || 0, 0, 1.2);
  // Heel peaks with the wind abeam and fades running or luffing.
  const beam = Math.sin(clamp(trim.fromEye, 0, Math.PI));
  const press = (1 - trim.luff) * (trim.pressure - 0.6);
  return {
    // Positive rolls toward starboard; lean away from the wind.
    heel: -trim.tack * beam * press * 0.34 * (0.45 + 0.55 * Math.min(1, way)),
    strain: clamp((1 - trim.luff) * way * trim.pressure - 0.55, 0, 0.6) / 0.6,
    luff: trim.luff,
    spray: clamp((way - 0.45) / 0.55, 0, 1) * (0.6 + 0.4 * trim.pressure),
  };
}

/**
 * Camera weight: leads the bow with speed, swings toward the inside of a
 * turn, and pulls back as a storm builds. Presentation only; `dt` in seconds.
 */
export function updateCameraFeel(
  previous,
  {
    heading = 0,
    turnRate = 0,
    speedRatio = 0,
    storm = 0,
    dt = 0,
    reducedMotion = false,
  } = {},
) {
  const prev = previous ?? { x: 0, y: 0, zoom: 1, turn: 0 };
  if (reducedMotion) return { x: 0, y: 0, zoom: 1, turn: 0 };
  const step = Math.max(0, Math.min(0.25, Number(dt) || 0));
  const ease = (rate) => 1 - Math.exp(-rate * step);
  const way = clamp(Number(speedRatio) || 0, 0, 1.2);
  const turn = prev.turn + (clamp(turnRate, -3, 3) - prev.turn) * ease(3.2);
  const ahead = 54 * way;
  // Swing into the turn by up to ~40 world units at speed.
  const into = clamp(turn / 1.8, -1, 1) * 40 * (0.35 + 0.65 * Math.min(1, way));
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const tx = cos * ahead - sin * into;
  const ty = sin * ahead + cos * into;
  const targetZoom = 1 - clamp(Number(storm) || 0, 0, 1) * 0.16;
  return {
    x: prev.x + (tx - prev.x) * ease(1.6),
    y: prev.y + (ty - prev.y) * ease(1.6),
    zoom: prev.zoom + (targetZoom - prev.zoom) * ease(0.7),
    turn,
  };
}

// Hits and groundings: trauma drives the screen shake (squared, so small
// knocks stay small) and hit-stop freezes the action for a few frames.
export function createImpactState() {
  return { trauma: 0, hitstop: 0 };
}

export function addImpact(state, strength, { hitstop = 0 } = {}) {
  const amount = clamp(Number(strength) || 0, 0, 1);
  const base = state ?? createImpactState();
  return {
    trauma: clamp(base.trauma + amount, 0, 1),
    hitstop: Math.max(base.hitstop, clamp(Number(hitstop) || 0, 0, 0.2)),
  };
}

/** Real (wall-clock) seconds pass; returns the next state and whether the
 * action is held this frame. */
export function tickImpact(state, dt) {
  const seconds = Math.max(0, Number(dt) || 0);
  const held = state.hitstop > 0;
  return {
    state: {
      trauma: Math.max(0, state.trauma - seconds * 1.5),
      hitstop: Math.max(0, state.hitstop - seconds),
    },
    held,
  };
}

/** Screen-space shake in CSS pixels at `time` milliseconds. */
export function impactShake(
  state,
  time,
  { reducedMotion = false, max = 14 } = {},
) {
  if (reducedMotion || !state || state.trauma <= 0) return { x: 0, y: 0 };
  const amount = state.trauma * state.trauma * max;
  const t = Number(time) || 0;
  return {
    x: amount * (Math.sin(t * 0.083) * 0.6 + Math.sin(t * 0.191 + 1.3) * 0.4),
    y: amount * (Math.cos(t * 0.097) * 0.6 + Math.sin(t * 0.173 + 2.1) * 0.4),
  };
}

/** How hard a grounding hits, from the speed the hull carried into it. */
export function groundingImpact(speed, maxSpeed) {
  const ratio = maxSpeed > 0 ? clamp(speed / maxSpeed, 0, 1.2) : 0;
  if (ratio < 0.16) return null;
  return {
    trauma: clamp(0.25 + ratio * 0.6, 0, 0.85),
    hitstop: ratio > 0.4 ? 0.05 + ratio * 0.04 : 0,
  };
}
