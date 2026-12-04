import { clamp, wrappedDelta } from "./math.js";
import { nearestOpenHeading } from "./sailing.js";

// A chasing raider is a little slower than a well-handled merchantman under
// full sail, so escaping takes attention rather than luck.
export const RAIDER_CHASE_SPEED = 128;
export const RAIDER_GIVE_UP_DISTANCE = 650;

export function createSeaRaidState() {
  return { raider: null, checkedThisVoyage: false, duel: null };
}

export function normalizeSeaRaidState(value) {
  const fresh = createSeaRaidState();
  if (!value || typeof value !== "object") return fresh;
  const raider = value.raider;
  const validRaider =
    raider &&
    ["patrol", "chase"].includes(raider.mode) &&
    [raider.x, raider.y, raider.angle, raider.seed].every(Number.isFinite);
  return {
    checkedThisVoyage: Boolean(value.checkedThisVoyage),
    raider: validRaider
      ? {
          x: raider.x,
          y: raider.y,
          angle: raider.angle,
          seed: raider.seed,
          attackStrength: clamp(Math.floor(raider.attackStrength || 1), 1, 3),
          mode: raider.mode,
        }
      : null,
    duel: normalizeSavedDuel(value.duel),
  };
}

// A broadside duel in progress when the voyage was saved. The duel state
// itself is validated when it is restored, against the world it sails in.
function normalizeSavedDuel(duel) {
  if (
    !duel ||
    typeof duel !== "object" ||
    !duel.state ||
    typeof duel.state !== "object" ||
    !Number.isFinite(duel.seed) ||
    !duel.stats ||
    typeof duel.stats !== "object"
  )
    return null;
  return {
    state: duel.state,
    attackStrength: clamp(Math.floor(duel.attackStrength || 1), 1, 3),
    seed: duel.seed,
    stats: duel.stats,
  };
}

export function raidChance({
  risk = 0.2,
  cargoValue = 0,
  deterrence = 1,
  shelter = 1,
}) {
  const chance = clamp(
    (0.12 + risk * 1.15 + cargoValue / 600) * deterrence,
    0.08,
    0.7,
  );
  return chance * clamp(Number(shelter) || 0, 0, 1);
}

// Raiders grow bolder as a captain's name spreads. A new captain meets only
// light raiders; armed corsairs follow after a week or a few deliveries, and
// heavy boarding ships once the captain is established.
export const RAIDER_STRENGTH_RAMP = Object.freeze([
  Object.freeze({ strength: 3, day: 16, deliveries: 10 }),
  Object.freeze({ strength: 2, day: 8, deliveries: 4 }),
]);

export function maxRaiderStrength({ day = 1, completedContracts = 0 } = {}) {
  const today = Number(day) || 1;
  const deliveries = Number(completedContracts) || 0;
  for (const step of RAIDER_STRENGTH_RAMP)
    if (today >= step.day || deliveries >= step.deliveries)
      return step.strength;
  return 1;
}

// Turn a roll from 0 to 1 into a raider strength the captain's progress
// allows, spread evenly across the allowed strengths.
export function rollRaiderStrength(roll, progress = {}) {
  const max = maxRaiderStrength(progress);
  const value = clamp(Number(roll) || 0, 0, 0.999999);
  return 1 + Math.floor(value * max);
}

// How much of the ordinary raid chance applies. The first passage, before
// any delivery, is left alone so a new captain can learn to sail; the rest of
// the opening days see raiders half as often.
export const FIRST_DAYS_RAID_SHELTER = 0.5;
export function earlyRaidShelter({
  day = 1,
  completedContracts = 0,
  graceDays = 6,
} = {}) {
  const today = Number(day) || 1;
  const deliveries = Number(completedContracts) || 0;
  if (today >= graceDays) return 1;
  if (deliveries < 1) return 0;
  return FIRST_DAYS_RAID_SHELTER;
}

export function spawnRaider({
  player,
  worldWidth,
  isOpen,
  seed,
  attackStrength = 1,
}) {
  const side = Math.sin(seed * 2.31) >= 0 ? 1 : -1;
  const forward = { x: Math.cos(player.angle), y: Math.sin(player.angle) };
  const cross = { x: -forward.y, y: forward.x };
  for (const lateral of [side * 110, -side * 110, side * 210, -side * 210, 0]) {
    const x = player.x + forward.x * 760 + cross.x * lateral;
    const y = player.y + forward.y * 760 + cross.y * lateral;
    if (!isOpen(x, y)) continue;
    const towardPlayer = Math.atan2(
      player.y - y,
      wrappedDelta(player.x, x, worldWidth),
    );
    return {
      x,
      y,
      angle: towardPlayer,
      seed,
      attackStrength: clamp(Math.floor(attackStrength), 1, 3),
      mode: "patrol",
    };
  }
  return null;
}

export function advanceRaider({
  raider,
  player,
  dt,
  worldWidth,
  sightRange,
  hasSight,
  isOpen,
}) {
  const next = { ...raider };
  const dx = wrappedDelta(player.x, next.x, worldWidth);
  const dy = player.y - next.y;
  const distance = Math.hypot(dx, dy);
  let event = null;
  if (next.mode === "patrol" && distance <= sightRange && hasSight) {
    next.mode = "chase";
    event = "spotted";
  }
  if (next.mode === "chase") {
    if (distance <= 34) return { raider: null, event: "caught" };
    if (distance > RAIDER_GIVE_UP_DISTANCE)
      return { raider: null, event: "escaped" };
    const target = Math.atan2(dy, dx);
    const turn = Math.atan2(
      Math.sin(target - next.angle),
      Math.cos(target - next.angle),
    );
    next.angle += clamp(turn, -2.2 * dt, 2.2 * dt);
  } else if (distance > 1150) {
    return { raider: null, event: "passed" };
  }
  const speed = next.mode === "chase" ? RAIDER_CHASE_SPEED : 44;
  const heading = nearestOpenHeading({
    x: next.x,
    y: next.y,
    preferAngle: next.angle,
    isOpen,
    lookaheads: [speed * dt + 20, speed * dt + 8],
  });
  next.angle = heading;
  const x = next.x + Math.cos(heading) * speed * dt;
  const y = next.y + Math.sin(heading) * speed * dt;
  if (isOpen(x, y)) {
    next.x = x;
    next.y = y;
  }
  return { raider: next, event };
}
