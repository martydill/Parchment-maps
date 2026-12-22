import { clamp, normalizeAngle } from "./math.js";
import { SAILING_SECONDS_PER_DAY } from "./voyage-time.js";

// How far ahead of the hull's centre (in world units) the bow is checked for
// land; about half of the drawn bow, so narrow channels stay navigable.
export const SHIP_BOW_CLEARANCE = 14;

const BASE_WORLD_SPEED = 175;
// The baseline cutter's waterline: BASE_WORLD_SPEED is its hull speed.
const BASELINE_WATERLINE_FT = 45;
const NAUTICAL_MILES_PER_LEAGUE = 3;

export function hullSpeedKnots(waterlineLengthFt) {
  return 1.34 * Math.sqrt(Math.max(0, waterlineLengthFt));
}

// Knots share one scale with leagues and the voyage calendar, so a ship that
// covers more world distance per second always reads faster. A longer
// waterline must not inflate the readout on its own: it already shows up in
// the class's world speed.
export function shipSpeedKnots(worldSpeed) {
  return (
    (Math.abs(Number(worldSpeed) || 0) / BASE_WORLD_SPEED) *
    hullSpeedKnots(BASELINE_WATERLINE_FT)
  );
}

// Distances shown to the player use the same scale as the knots readout and
// the voyage calendar: one sailing day of SAILING_SECONDS_PER_DAY simulated
// seconds is 24 hours, so a ship at BASE_WORLD_SPEED covers its hull speed in
// nautical miles every hour.
export const WORLD_UNITS_PER_LEAGUE =
  (BASE_WORLD_SPEED * NAUTICAL_MILES_PER_LEAGUE * SAILING_SECONDS_PER_DAY) /
  (24 * hullSpeedKnots(BASELINE_WATERLINE_FT));

export function worldDistanceToLeagues(distance) {
  const value = Math.max(0, Number(distance) || 0) / WORLD_UNITS_PER_LEAGUE;
  return Math.round(value);
}

// A distance as words: "1 league", "16 leagues".
export function leaguesText(distance) {
  const leagues = worldDistanceToLeagues(distance);
  return `${leagues} league${leagues === 1 ? "" : "s"}`;
}

const HELM_KEYS = new Set([
  "arrowleft",
  "arrowright",
  "arrowup",
  "arrowdown",
  "a",
  "d",
  "w",
  "s",
]);

// Keys that steer the ship. Buttons and links ignore them, so they can still
// reach the helm while a HUD button holds focus (e.g. after a panel closes).
export function isHelmKey(key) {
  return typeof key === "string" && HELM_KEYS.has(key.toLowerCase());
}

export function readSailingInput(keys, input, currentAngle) {
  let dx = input.x;
  let dy = input.y;
  let power = input.power;
  let keyboardX = 0;
  let keyboardY = 0;

  if (keys.has("arrowleft") || keys.has("a")) keyboardX--;
  if (keys.has("arrowright") || keys.has("d")) keyboardX++;
  if (keys.has("arrowup") || keys.has("w")) keyboardY--;
  if (keys.has("arrowdown") || keys.has("s")) keyboardY++;

  const keyboardActive = keyboardX !== 0 || keyboardY !== 0;
  if (keyboardActive) {
    const length = Math.hypot(keyboardX, keyboardY);
    dx = keyboardX / length;
    dy = keyboardY / length;
    power = 1;
  }

  if (power < 0.14) {
    return {
      active: false,
      desiredAngle: currentAngle,
      power: 0,
      keyboardActive,
    };
  }
  return {
    active: true,
    desiredAngle: Math.atan2(dy, dx),
    power: Math.min(1, power),
    keyboardActive,
  };
}

export function edgeInwardVector(y, worldHeight, recoveryZone) {
  let inwardY = 0;
  let strength = 0;
  if (y < recoveryZone) {
    const topStrength = (recoveryZone - y) / recoveryZone;
    inwardY += topStrength;
    strength = Math.max(strength, topStrength);
  }
  if (y > worldHeight - recoveryZone) {
    const bottomStrength = (y - (worldHeight - recoveryZone)) / recoveryZone;
    inwardY -= bottomStrength;
    strength = Math.max(strength, bottomStrength);
  }
  return {
    x: 0,
    y: inwardY ? Math.sign(inwardY) : 0,
    strength: clamp(strength, 0, 1),
  };
}

export function limitOutwardWind(
  windX,
  windY,
  y,
  worldHeight,
  mapMargin,
  recoveryZone,
) {
  const top = clamp((y - mapMargin) / (recoveryZone - mapMargin), 0, 1);
  const bottom = clamp(
    (worldHeight - mapMargin - y) / (recoveryZone - mapMargin),
    0,
    1,
  );
  if (windY < 0) windY *= top;
  if (windY > 0) windY *= bottom;
  return { x: windX, y: windY };
}

/**
 * Find the heading nearest to `preferAngle` whose lookahead point is open
 * water. Used to recover a ship that has nosed into the shallows: rather than
 * freezing it against the coast (where wind drift keeps biasing the next step
 * back onto land), the caller rotates the bow toward this heading and nudges
 * the hull along it so the ship can actually get back to open water.
 *
 * Headings are sampled in order of increasing angular distance from the
 * preferred angle, so a player pointing at a clear gap keeps it. If nothing is
 * open at the first lookahead, shorter lookaheads are tried so a ship wedged
 * tight against a concave coast can still find the way out. Returns
 * `preferAngle` unchanged only when every sample is blocked (a fully boxed-in
 * position, which the coastline data does not produce).
 */
export function nearestOpenHeading({
  x,
  y,
  preferAngle = 0,
  isOpen,
  lookaheads = [40, 22, 10],
  steps = 24,
}) {
  const step = (Math.PI * 2) / steps;
  const offsets = [0];
  for (let i = 1; i <= steps / 2; i++) offsets.push(i, -i);
  for (const lookahead of lookaheads) {
    let best = null;
    let bestDelta = Infinity;
    for (const off of offsets) {
      const angle = preferAngle + off * step;
      if (
        isOpen(x + Math.cos(angle) * lookahead, y + Math.sin(angle) * lookahead)
      ) {
        const delta = Math.abs(normalizeAngle(angle - preferAngle));
        if (delta < bestDelta) {
          bestDelta = delta;
          best = angle;
        }
      }
    }
    if (best !== null) return best;
  }
  return preferAngle;
}

/**
 * Recover a ship that has nosed into the shallows. Given the hull's current
 * (open-water) position and the blocked step it was about to take, return an
 * open-water heading to point the bow at and a position with clear water ahead.
 *
 * The heading is searched off the seaward normal — the direction back from the
 * blocked point toward the hull — so it pushes the ship off a straight coast
 * and threads it out of a bay instead of grinding along the shore. For each
 * candidate heading (nearest to seaward first) the hull is marched along it,
 * moving only onto open-water cells, until it has `standoff` pixels of clear
 * water both ahead and astern. Astern is the landward side, so that standoff is
 * what keeps wind drift on the next open-water frame from immediately pushing
 * the hull back onto the coast.
 *
 * On a concave coast or a pinch between islands a heading may never clear
 * astern. There the march must not keep grinding past the open water onto land
 * (which traps the hull onshore for good): it takes the furthest-along open
 * cell that still has clear water ahead, so the ship can always build way on
 * the next frame. Headings are ranked by how much open water lies ahead, so
 * recovery threads out through the gap with the most sea room rather than the
 * first gap that merely looks open at one lookahead. The returned position is
 * always open water — the only way to reach the no-candidate fallback is a
 * position boxed in on every side, which the coastline data does not produce.
 */
export function recoverFromShallows({
  x,
  y,
  blockedX,
  blockedY,
  isOpen,
  standoff = 24,
  step = 6,
  maxSteps = 22,
  spread = 24,
}) {
  const seaward = Math.atan2(y - blockedY, x - blockedX);
  const angStep = (Math.PI * 2) / spread;
  const offsets = [0];
  for (let i = 1; i <= spread / 2; i++) offsets.push(i, -i);

  let best = null;
  for (const off of offsets) {
    const heading = seaward + off * angStep;
    const hx = Math.cos(heading);
    const hy = Math.sin(heading);
    let cx = x;
    let cy = y;
    let standoffMet = false;
    let lastAheadClear = null;
    for (let i = 0; i < maxSteps; i++) {
      const aheadOpen = isOpen(cx + hx * standoff, cy + hy * standoff);
      // The hull only ever sits on open cells (the start is open by contract,
      // and every advance below is gated on isOpen), so a clear-ahead sample
      // here means this cell is a valid place to leave the hull.
      if (aheadOpen) lastAheadClear = { x: cx, y: cy, i };
      const asternOpen = isOpen(cx - hx * standoff, cy - hy * standoff);
      if (aheadOpen && asternOpen) {
        standoffMet = true;
        break;
      }
      const nx = cx + hx * step;
      const ny = cy + hy * step;
      if (!isOpen(nx, ny)) break; // heading runs aground — stop before land
      cx = nx;
      cy = ny;
    }
    if (!lastAheadClear) continue; // no clear water ahead along this heading
    const candidate = { ...lastAheadClear, heading, standoffMet };
    // Prefer a heading with full standoff; break ties toward the one that
    // marched furthest through open water (the most sea room to escape into).
    if (
      !best ||
      (candidate.standoffMet && !best.standoffMet) ||
      (candidate.standoffMet === best.standoffMet && candidate.i > best.i)
    ) {
      best = candidate;
    }
  }

  if (best) return { x: best.x, y: best.y, heading: best.heading };
  // Fully boxed in: hold the current open cell and point the bow seaward so
  // thrust can try to work the hull free. Never return an on-land position.
  return { x, y, heading: seaward };
}

/**
 * Where open sea lies from a point: of `rays` evenly spaced headings, the
 * one with the longest run of open water (out to `reach`), each run counted
 * with half of its two neighbours' so the bow points down the middle of a
 * channel rather than along one shore. Tells a captain at anchor which way
 * to sail out of a harbor, and one in shoal water which way to bear away.
 * Returns { heading, run }, or null when land closes every heading at once.
 */
export function openWaterHeading({
  x,
  y,
  isOpen,
  rays = 24,
  step = 16,
  reach = 640,
}) {
  const runs = Array.from({ length: rays }, (_, i) => {
    const heading = (i / rays) * Math.PI * 2;
    const dx = Math.cos(heading);
    const dy = Math.sin(heading);
    let run = 0;
    while (run < reach && isOpen(x + dx * (run + step), y + dy * (run + step)))
      run += step;
    return run;
  });
  let best = null;
  runs.forEach((run, i) => {
    if (!run) return;
    const score =
      run + (runs[(i + rays - 1) % rays] + runs[(i + 1) % rays]) / 2;
    if (!best || score > best.score)
      best = { heading: (i / rays) * Math.PI * 2, run, score };
  });
  return best && { heading: best.heading, run: best.run };
}

/**
 * How far ahead along a heading the first land lies, sounded every `step`
 * out to `lookahead`; null when the water is clear that far.
 */
export function landAhead({ x, y, heading, isOpen, lookahead, step = 8 }) {
  const dx = Math.cos(heading);
  const dy = Math.sin(heading);
  for (let distance = step; distance <= lookahead; distance += step)
    if (!isOpen(x + dx * distance, y + dy * distance)) return distance;
  return null;
}
