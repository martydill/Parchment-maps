import { clamp, normalizeAngle, wrappedDelta } from "./math.js";
import { nearestOpenHeading } from "./sailing.js";
import { surrenderedEmptyHold } from "./operations.js";

// A real-time broadside duel. Everything here is deterministic: the same
// seed, inputs, and frame times always produce the same shots and outcome,
// so tests and seeded automation can replay a fight exactly.

export const AMMUNITION = Object.freeze({
  round: Object.freeze({
    id: "round",
    label: "Round shot",
    short: "Round",
    description: "Long reach. Smashes the hull.",
    range: 300,
    damage: Object.freeze({ hull: 6, rigging: 1, crew: 1 }),
  }),
  chain: Object.freeze({
    id: "chain",
    label: "Chain shot",
    short: "Chain",
    description: "Medium reach. Tears rigging to slow the enemy.",
    range: 220,
    damage: Object.freeze({ hull: 1, rigging: 6, crew: 0.5 }),
  }),
  grape: Object.freeze({
    id: "grape",
    label: "Grapeshot",
    short: "Grape",
    description: "Short reach. Sweeps the deck and thins the crew.",
    range: 145,
    damage: Object.freeze({ hull: 0.5, rigging: 1, crew: 6 }),
  }),
});

const BROADSIDE_SIDES = Object.freeze(["port", "starboard"]);
const SHOT_SPEED = 460;
const SHIP_HIT_RADIUS = 24;
export const BOARDING_RANGE = 34;
export const DISENGAGE_RANGE = 600;
const BASE_RELOAD = 4.2;
export const MAX_DUEL_SECONDS = 240;
const WEATHER_GAUGE_DOT = 0.3;
// Raiders sail as a share of the player's own combat speed, so every hull,
// from a nimble cutter to an armed merchantman, can choose its range. Heavy
// boarding ships are the slowest; fast-cutter crews close most of the gap.
const ENEMY_SPEED_SHARE = Object.freeze([0.82, 0.86, 0.78]);
const MAX_ENEMY_SPEED_SHARE = 0.92;

// Outcomes in which the player kept the ship and drove the enemy off.
export const BROADSIDE_VICTORIES = Object.freeze(
  new Set(["sunk", "struck", "captured", "drivenOff"]),
);

function seedInt(seed) {
  const value = Math.floor(Math.abs(Number(seed) || 0) * 2654435761) >>> 0;
  return value || 0x9e3779b9;
}

function nextRandom(state) {
  // Mulberry32: tiny, fast, and reproducible across engines.
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Fraction of top speed available on a heading relative to the wind. The wind
// angle points where the wind blows toward: 0 offset is running downwind, a
// half turn is sailing head to wind and nearly stalls.
export function pointOfSailFactor(heading, windAngle) {
  const offset = Math.abs(normalizeAngle(heading - windAngle));
  if (offset <= Math.PI / 2) return 0.82 + 0.18 * Math.sin(offset);
  const upwind = (offset - Math.PI / 2) / (Math.PI / 2);
  return 1 - 0.7 * Math.pow(upwind, 1.6);
}

export function sideAngle(heading, side) {
  return heading + (side === "port" ? -Math.PI / 2 : Math.PI / 2);
}

function deltaX(to, from, worldWidth) {
  return Number.isFinite(worldWidth) && worldWidth > 0
    ? wrappedDelta(to, from, worldWidth)
    : to - from;
}

function vectorBetween(from, to, worldWidth) {
  const dx = deltaX(to.x, from.x, worldWidth);
  const dy = to.y - from.y;
  return { dx, dy, distance: Math.hypot(dx, dy) };
}

// A ship holds the weather gauge when its opponent lies downwind of it.
export function holdsWeatherGauge(from, to, windAngle, worldWidth) {
  const { dx, dy, distance } = vectorBetween(from, to, worldWidth);
  if (distance < 1) return false;
  const dot = (dx * Math.cos(windAngle) + dy * Math.sin(windAngle)) / distance;
  return dot > WEATHER_GAUGE_DOT;
}

// Which broadside, if either, bears on a target, and how far off the beam it
// lies in radians.
export function bearingSide(from, to, worldWidth) {
  const { dx, dy } = vectorBetween(from, to, worldWidth);
  const bearing = Math.atan2(dy, dx);
  let best = null;
  for (const side of BROADSIDE_SIDES) {
    const offBeam = Math.abs(
      normalizeAngle(bearing - sideAngle(from.angle, side)),
    );
    if (!best || offBeam < best.offBeam) best = { side, offBeam };
  }
  return best;
}

// Guns per broadside: armament upgrades and gunnery officers add guns, and a
// battered weapons deck loses them.
// Guns a side on a raider of the given strength (1 to 3).
export function enemyBroadsideGuns(strength = 1) {
  return 2 + clamp(Math.floor(Number(strength) || 1), 1, 3) * 2;
}

export function broadsideGunCount(defense = 0, weapons = 100) {
  const armament = Math.max(0, Number(defense) || 0);
  const condition = clamp(Number(weapons ?? 100), 0, 100);
  return clamp(Math.round(3 + armament + condition / 50), 2, 9);
}

const FULL_CONDITION = 100;

function vessel({
  x,
  y,
  angle,
  hull,
  rigging,
  crew,
  maxSpeed,
  turnRate,
  guns,
  accuracy,
  reloadTime,
}) {
  return {
    x,
    y,
    angle,
    speed: 0,
    hull: clamp(hull, 1, 140),
    rigging: clamp(rigging, 1, 140),
    crew: clamp(crew, 1, 140),
    maxHull: clamp(hull, 1, 140),
    maxRigging: clamp(rigging, 1, 140),
    maxCrew: clamp(crew, 1, 140),
    maxSpeed,
    turnRate,
    guns,
    accuracy: clamp(accuracy, 0.05, 0.95),
    reloadTime,
    reload: { port: 0, starboard: 0 },
    reloadFull: { port: reloadTime, starboard: reloadTime },
    ammo: "round",
  };
}

// Where the enemy opens a duel. A raider that caught us at the rail is moved
// out to gunnery range so the first exchange is not an instant boarding. The
// search starts on the raider's own bearing and sweeps outward around the
// ship, so a narrow channel still finds sea room on some side.
export function openingEnemyStation({
  player,
  enemy,
  worldWidth = Infinity,
  isOpen = () => true,
  // Whether open water joins the two ships in a straight line. A station
  // across a headland is open water too, but the duel would open with the
  // raider out of reach behind the land.
  clearPath = () => true,
  minDistance = 200,
  reaches = [240, 200, 160, 120],
  bearingSteps = 12,
}) {
  const dx = Number.isFinite(worldWidth)
    ? wrappedDelta(enemy.x, player.x, worldWidth)
    : enemy.x - player.x;
  const dy = enemy.y - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance >= minDistance) return { ...enemy };
  const base = distance > 1 ? Math.atan2(dy, dx) : player.angle + 1;
  const step = (Math.PI * 2) / Math.max(1, bearingSteps);
  const station = (reach, index) => {
    // 0, +1, -1, +2, -2, ... steps away from the original bearing.
    const offset = Math.ceil(index / 2) * (index % 2 ? 1 : -1) * step;
    const bearing = base + offset;
    return {
      x: player.x + Math.cos(bearing) * reach,
      y: player.y + Math.sin(bearing) * reach,
      angle: bearing + Math.PI / 2,
    };
  };
  // Prefer water in plain sight; only a coast hemmed in on every side falls
  // back to any open water at all.
  for (const reachable of [true, false])
    for (const reach of reaches)
      for (let index = 0; index < bearingSteps; index++) {
        const candidate = station(reach, index);
        if (
          isOpen(candidate.x, candidate.y) &&
          (!reachable || clearPath(player, candidate))
        )
          return candidate;
      }
  return { ...enemy };
}

export function createBroadsideState({
  seed = 0,
  windAngle = 0,
  roughness = 0,
  worldWidth = Infinity,
  player,
  enemy,
  strength = 1,
  profile = {},
  playerStats = {},
  morale = 50,
  components = {},
  gunnery = 0,
}) {
  const tier = clamp(Math.floor(Number(strength) || 1), 1, 3);
  const defense = Math.max(0, Number(playerStats.defense) || 0);
  const weapons = clamp(Number(components.weapons ?? 100), 0, 100);
  const moraleValue = clamp(Number(morale) || 0, 0, 100);
  const fightModifier = Number(profile.fightModifier) || 0;
  const playerSpeed = Math.max(
    60,
    (Number(playerStats.maxSpeed) || 175) * 0.62,
  );
  const enemySpeedShare = clamp(
    ENEMY_SPEED_SHARE[tier - 1] - (Number(profile.fleeModifier) || 0) * 0.5,
    0.7,
    MAX_ENEMY_SPEED_SHARE,
  );
  const state = {
    elapsed: 0,
    rng: seedInt(seed),
    width: Number(worldWidth) || Infinity,
    windAngle,
    roughness: clamp(Number(roughness) || 0, 0, 1),
    strength: tier,
    boarding: 0,
    outcome: null,
    enemyIntent: "engage",
    // Seconds the raider has spent pressed against land, and the sea route it
    // follows around a headland once a stall has lasted long enough.
    enemyStalled: 0,
    enemyRoute: null,
    shots: [],
    nextShotId: 1,
    tally: {
      playerShotsFired: 0,
      playerHits: 0,
      enemyShotsFired: 0,
      enemyHits: 0,
    },
    player: vessel({
      ...player,
      // A battered ship enters the duel battered: there is no floor, so a
      // holed hull can be sent to the bottom.
      hull: clamp(Number(components.hull ?? 100), 1, 100),
      rigging: clamp(Number(components.rigging ?? 100), 20, 100),
      crew: 55 + moraleValue * 0.45,
      maxSpeed: playerSpeed,
      turnRate: Math.max(0.6, (Number(playerStats.turnRate) || 2.7) * 0.55),
      guns: broadsideGunCount(defense, weapons),
      accuracy: 0.55 + Math.min(0.3, gunnery * 0.12) + moraleValue / 600,
      reloadTime: clamp(BASE_RELOAD - gunnery * 0.45, 2.4, BASE_RELOAD),
    }),
    enemy: vessel({
      ...enemy,
      hull: 45 + tier * 22,
      rigging: 50 + tier * 15,
      crew: 55 + tier * 14 + fightModifier * 50,
      maxSpeed: playerSpeed * enemySpeedShare,
      turnRate: 1.05 + (tier === 1 ? 0.2 : 0),
      guns: enemyBroadsideGuns(tier),
      accuracy: 0.38 + tier * 0.06 + fightModifier * 0.3,
      reloadTime: BASE_RELOAD + 0.8 - tier * 0.35,
    }),
    boarders: Boolean(
      profile.id === "boarders" || profile.id === "desperate" || tier === 3,
    ),
  };
  state.player.reload = { port: 1.2, starboard: 1.2 };
  state.player.reloadFull = { port: 1.2, starboard: 1.2 };
  state.enemy.reload = { port: 2.4, starboard: 2.4 };
  state.enemy.reloadFull = { port: 2.4, starboard: 2.4 };
  return state;
}

export function effectiveSpeedLimit(ship, windAngle) {
  const rig = 0.35 + 0.65 * (ship.rigging / ship.maxRigging);
  return ship.maxSpeed * pointOfSailFactor(ship.angle, windAngle) * rig;
}

// `bow` is how far ahead of the hull's centre the bow is probed for land, as
// on the open chart: without it a ship sailing head-on into a coast parks
// half its drawn length on the land before its centre touches it.
function steerShip(ship, desiredAngle, power, dt, windAngle, isOpen, bow = 0) {
  const diff = normalizeAngle(desiredAngle - ship.angle);
  const maxTurn = ship.turnRate * dt;
  ship.angle = normalizeAngle(ship.angle + clamp(diff, -maxTurn, maxTurn));
  const target = effectiveSpeedLimit(ship, windAngle) * clamp(power, 0, 1);
  const rate = target > ship.speed ? 0.9 : 1.6;
  ship.speed += (target - ship.speed) * Math.min(1, rate * dt);
  const nx = ship.x + Math.cos(ship.angle) * ship.speed * dt;
  const ny = ship.y + Math.sin(ship.angle) * ship.speed * dt;
  if (!isOpen(ship.x, ship.y)) return workFree(ship, nx, ny, dt, isOpen);
  const clear = (x, y, heading) =>
    isOpen(x, y) &&
    (bow <= 0 ||
      isOpen(x + Math.cos(heading) * bow, y + Math.sin(heading) * bow));
  if (clear(nx, ny, ship.angle)) {
    ship.x = nx;
    ship.y = ny;
    return false;
  }
  if (!slideAlongCoast(ship, desiredAngle, dt, clear)) ship.speed *= 0.25;
  return true;
}

// Furthest a stranded ship looks for open water, in world units.
export const STRANDED_SEARCH_RADIUS = 240;
const STRANDED_SEARCH_STEP = 8;
const STRANDED_SEARCH_BEARINGS = 24;
// How fast the crew warps a stranded hull toward open water when the helm
// would not take it there, in world units per second.
export const KEDGE_SPEED = 18;

/**
 * Nearest open water to a point, found by probing widening rings around it.
 * Returns `{ x, y, distance }`, the point itself when it is already open, or
 * null when no open water lies within `maxRadius`.
 */
export function nearestOpenWater(
  x,
  y,
  isOpen,
  maxRadius = STRANDED_SEARCH_RADIUS,
) {
  if (isOpen(x, y)) return { x, y, distance: 0 };
  for (
    let radius = STRANDED_SEARCH_STEP;
    radius <= maxRadius;
    radius += STRANDED_SEARCH_STEP
  ) {
    for (let i = 0; i < STRANDED_SEARCH_BEARINGS; i++) {
      const angle = (i / STRANDED_SEARCH_BEARINGS) * Math.PI * 2;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius;
      if (isOpen(px, py)) return { x: px, y: py, distance: radius };
    }
  }
  return null;
}

// A ship that starts a duel inside the shallows (a spawn on the coast) must
// still be able to work back out to open water, but never further across the
// land: it takes the helm's step only when that step reaches open water or
// draws nearer to it, and otherwise the crew warps the hull toward the sea.
function workFree(ship, nx, ny, dt, isOpen) {
  const exit = nearestOpenWater(ship.x, ship.y, isOpen);
  if (!exit) {
    ship.speed *= 0.25;
    return true;
  }
  const before = Math.hypot(exit.x - ship.x, exit.y - ship.y);
  const after = Math.hypot(exit.x - nx, exit.y - ny);
  if (isOpen(nx, ny) || after < before) {
    ship.x = nx;
    ship.y = ny;
    return false;
  }
  const step = Math.min(before, KEDGE_SPEED * dt);
  ship.x += ((exit.x - ship.x) / before) * step;
  ship.y += ((exit.y - ship.y) / before) * step;
  ship.speed *= 0.25;
  return true;
}

// Largest angle off the bow a ship blocked by the coast may glance along it.
const COAST_SLIDE_MAX = (75 * Math.PI) / 180;
const COAST_SLIDE_STEP = (15 * Math.PI) / 180;

// A ship whose bow meets the coast glances along it, as on the open chart,
// instead of stopping dead: otherwise only the one heading that matches a
// narrow channel exactly could ever leave it. It keeps way in proportion to
// how squarely it struck, so a head-on grounding still all but stops it.
function slideAlongCoast(ship, desiredAngle, dt, isOpen) {
  const distance = ship.speed * dt;
  if (!(distance > 0)) return false;
  // Glance first toward the side the helm is asking for.
  const side = normalizeAngle(desiredAngle - ship.angle) < 0 ? -1 : 1;
  for (
    let offset = COAST_SLIDE_STEP;
    offset <= COAST_SLIDE_MAX + 1e-9;
    offset += COAST_SLIDE_STEP
  ) {
    const share = Math.cos(offset);
    for (const sign of [side, -side]) {
      const heading = ship.angle + sign * offset;
      const x = ship.x + Math.cos(heading) * distance * share;
      const y = ship.y + Math.sin(heading) * distance * share;
      if (!isOpen(x, y, ship.angle)) continue;
      ship.x = x;
      ship.y = y;
      ship.speed *= Math.max(0.25, 1 - (1 - share) * 6 * dt);
      return true;
    }
  }
  return false;
}

// Gun captains train their pieces ahead of a moving target, as far as the
// ports allow. Shot carries the firing ship's own way, so the lead is taken
// against the target's motion relative to the shooter. Better gunners judge
// it more closely.
export const MAX_GUN_TRAIN = 0.4;
// Share of the ideal lead a perfectly accurate crew takes.
export const GUN_LEAD_SKILL = 0.6;
function gunLead(state, ship, target, direction) {
  const { dx, dy, distance } = vectorBetween(ship, target, state.width);
  const flight = distance / SHOT_SPEED;
  const vx =
    Math.cos(target.angle) * target.speed - Math.cos(ship.angle) * ship.speed;
  const vy =
    Math.sin(target.angle) * target.speed - Math.sin(ship.angle) * ship.speed;
  const aim = Math.atan2(dy + vy * flight, dx + vx * flight);
  const train = normalizeAngle(aim - direction);
  if (Math.abs(train) > MAX_GUN_TRAIN * 2) return 0;
  return (
    clamp(train, -MAX_GUN_TRAIN, MAX_GUN_TRAIN) * ship.accuracy * GUN_LEAD_SKILL
  );
}

function fireBroadside(state, owner, side, events) {
  const ship = state[owner];
  if (ship.reload[side] > 0) return false;
  const ammo = AMMUNITION[ship.ammo] || AMMUNITION.round;
  const target = owner === "player" ? state.enemy : state.player;
  const gauge = holdsWeatherGauge(ship, target, state.windAngle, state.width);
  const reach = ammo.range * (gauge ? 1.15 : 1);
  const crewFactor = 0.55 + 0.45 * (ship.crew / ship.maxCrew);
  const spreadBase =
    0.04 +
    (1 - ship.accuracy) * 0.16 +
    state.roughness * 0.06 -
    (gauge ? 0.02 : 0);
  const direction = sideAngle(ship.angle, side);
  const forward = { x: Math.cos(ship.angle), y: Math.sin(ship.angle) };
  const lead = gunLead(state, ship, target, direction);
  for (let gun = 0; gun < ship.guns; gun++) {
    const along = (gun / (ship.guns - 1) - 0.5) * 26;
    const angle = direction + lead + (nextRandom(state) - 0.5) * 2 * spreadBase;
    const travel = reach * (0.88 + nextRandom(state) * 0.18);
    state.shots.push({
      id: state.nextShotId++,
      owner,
      ammo: ammo.id,
      x: ship.x + forward.x * along + Math.cos(direction) * 10,
      y: ship.y + forward.y * along + Math.sin(direction) * 10,
      vx: Math.cos(angle) * SHOT_SPEED + Math.cos(ship.angle) * ship.speed,
      vy: Math.sin(angle) * SHOT_SPEED + Math.sin(ship.angle) * ship.speed,
      life: travel / SHOT_SPEED,
      age: 0,
    });
  }
  ship.reload[side] = ship.reloadTime / crewFactor;
  ship.reloadFull[side] = ship.reload[side];
  state.tally[`${owner}ShotsFired`] += ship.guns;
  events.push({
    type: "broadside",
    owner,
    side,
    x: ship.x,
    y: ship.y,
    angle: direction,
    guns: ship.guns,
  });
  return true;
}

function applyHit(state, shot, target, events) {
  const ammo = AMMUNITION[shot.ammo] || AMMUNITION.round;
  const scale = 0.85 + nextRandom(state) * 0.3;
  const hull = ammo.damage.hull * scale;
  const rigging = ammo.damage.rigging * scale;
  const crew = ammo.damage.crew * scale;
  target.hull = Math.max(0, target.hull - hull);
  target.rigging = Math.max(0, target.rigging - rigging);
  target.crew = Math.max(0, target.crew - crew);
  state.tally[`${shot.owner}Hits`] += 1;
  events.push({
    type: "hit",
    owner: shot.owner,
    ammo: shot.ammo,
    x: shot.x,
    y: shot.y,
    damage: { hull, rigging, crew },
  });
}

function advanceShots(state, dt, events) {
  const remaining = [];
  for (const shot of state.shots) {
    shot.x += shot.vx * dt;
    shot.y += shot.vy * dt;
    shot.age += dt;
    const target = shot.owner === "player" ? state.enemy : state.player;
    const { distance } = vectorBetween(shot, target, state.width);
    if (distance <= SHIP_HIT_RADIUS) {
      applyHit(state, shot, target, events);
      continue;
    }
    if (shot.age >= shot.life) {
      events.push({ type: "splash", owner: shot.owner, x: shot.x, y: shot.y });
      continue;
    }
    remaining.push(shot);
  }
  state.shots = remaining;
}

// A raider whose short lookahead leaves it nosing into a bay or headland
// for this long asks for a sea route to the player and follows it.
export const ENEMY_STALL_SECONDS = 0.6;
// A route is abandoned after this long so the raider re-plans from where
// the duel has moved to.
export const ENEMY_ROUTE_SECONDS = 8;
const ROUTE_WAYPOINT_REACH = 45;

// Heading toward the next waypoint of the raider's detour, dropping
// waypoints as they are reached and the route once it is spent or stale.
function enemyRouteHeading(state, dt) {
  const route = state.enemyRoute;
  if (!route) return null;
  route.age += dt;
  while (
    route.points.length &&
    vectorBetween(state.enemy, route.points[0], state.width).distance <
      ROUTE_WAYPOINT_REACH
  )
    route.points.shift();
  if (!route.points.length || route.age > ENEMY_ROUTE_SECONDS) {
    state.enemyRoute = null;
    return null;
  }
  const { dx, dy } = vectorBetween(state.enemy, route.points[0], state.width);
  return Math.atan2(dy, dx);
}

// Track how long the raider has been stuck and, past the threshold, ask the
// caller's navigation for a way round. Fleeing raiders only want sea room.
function updateEnemyStall(state, blocked, step, options) {
  const stalled = blocked || state.enemy.speed < 2;
  state.enemyStalled = stalled
    ? (state.enemyStalled || 0) + step
    : Math.max(0, (state.enemyStalled || 0) - step);
  if (
    state.enemyStalled < ENEMY_STALL_SECONDS ||
    state.enemyRoute ||
    state.enemyIntent === "flee" ||
    state.boarding > 0 ||
    typeof options.routeToward !== "function"
  )
    return;
  state.enemyStalled = 0;
  const points = options.routeToward(state.enemy, state.player);
  if (Array.isArray(points) && points.length)
    state.enemyRoute = {
      points: points
        .map((point) => ({ x: Number(point[0]), y: Number(point[1]) }))
        .filter((point) => Number.isFinite(point.x + point.y)),
      age: 0,
    };
}

function enemyPlan(state, isOpen, dt, options = {}) {
  const enemy = state.enemy;
  const player = state.player;
  const { dx, dy, distance } = vectorBetween(enemy, player, state.width);
  const bearing = Math.atan2(dy, dx);
  const ammoRange = AMMUNITION[enemy.ammo].range;
  const hullShare = enemy.hull / enemy.maxHull;
  const crewEdge = enemy.crew / Math.max(1, player.crew);
  const riggingShare = enemy.rigging / enemy.maxRigging;
  if (hullShare < 0.32 && riggingShare > 0.55 && state.enemyIntent !== "flee")
    state.enemyIntent = "flee";
  else if (
    state.enemyIntent === "engage" &&
    state.boarders &&
    crewEdge > 1.15 &&
    distance < 190
  )
    state.enemyIntent = "board";
  else if (state.enemyIntent === "board" && crewEdge < 0.95)
    state.enemyIntent = "engage";

  if (state.enemyIntent === "board") enemy.ammo = "grape";
  else if (distance < AMMUNITION.grape.range * 0.9) enemy.ammo = "grape";
  else if (player.rigging / player.maxRigging > 0.6 && state.strength > 1)
    enemy.ammo = distance < AMMUNITION.chain.range * 0.9 ? "chain" : "round";
  else enemy.ammo = "round";

  let desired;
  let power = 1;
  if (state.enemyIntent === "flee") desired = bearing + Math.PI;
  else if (state.boarding > 0) {
    // Lie alongside once the grapnels bite.
    desired = player.angle;
    power = clamp(
      player.speed / Math.max(1, effectiveSpeedLimit(enemy, state.windAngle)),
      0,
      1,
    );
  } else if (state.enemyIntent === "board") {
    desired = bearing;
    if (distance < 110)
      power = clamp(
        (player.speed + 25) /
          Math.max(1, effectiveSpeedLimit(enemy, state.windAngle)),
        0.2,
        1,
      );
  } else if (distance > ammoRange * 1.25) desired = bearing;
  else {
    // Hold the target on the nearer beam, closing or opening the range.
    const preferred = ammoRange * 0.72;
    const options = [bearing - Math.PI / 2, bearing + Math.PI / 2];
    const beam = options.reduce((best, option) =>
      Math.abs(normalizeAngle(option - enemy.angle)) <
      Math.abs(normalizeAngle(best - enemy.angle))
        ? option
        : best,
    );
    const towardSign = Math.sign(normalizeAngle(bearing - beam)) || 1;
    const correction = clamp((distance - preferred) / preferred, -0.7, 0.7);
    desired = beam + towardSign * correction;
    power = distance < preferred * 0.6 ? 0.7 : 1;
  }
  // Following a detour around land: keep to it until clear water opens
  // toward the player, then fight on the usual plan.
  if (state.enemyRoute) {
    const clear =
      typeof options.clearPath === "function" &&
      options.clearPath(enemy, player);
    const detour =
      state.enemyIntent === "flee" || state.boarding > 0 || clear
        ? null
        : enemyRouteHeading(state, dt);
    if (detour === null) state.enemyRoute = null;
    else {
      desired = detour;
      power = 1;
    }
  }
  const heading = nearestOpenHeading({
    x: enemy.x,
    y: enemy.y,
    preferAngle: desired,
    isOpen,
    lookaheads: [enemy.speed * dt + 40, enemy.speed * dt + 16],
  });
  return { desired: Number.isFinite(heading) ? heading : desired, power };
}

function enemyGunnery(state, events) {
  const enemy = state.enemy;
  if (state.enemyIntent === "flee") return;
  const { distance } = vectorBetween(enemy, state.player, state.width);
  const bears = bearingSide(enemy, state.player, state.width);
  const reach = AMMUNITION[enemy.ammo].range;
  if (bears.offBeam < 0.42 && distance < reach * 1.02)
    fireBroadside(state, "enemy", bears.side, events);
}

function advanceBoarding(state, dt, events) {
  const { distance } = vectorBetween(state.player, state.enemy, state.width);
  const relative = Math.abs(state.player.speed - state.enemy.speed);
  if (distance > BOARDING_RANGE || relative > 70) {
    const wasGrappled = state.boarding > 0;
    state.boarding = Math.max(0, state.boarding - dt * 0.6);
    if (wasGrappled && state.boarding === 0) events.push({ type: "cutFree" });
    return;
  }
  if (state.boarding === 0) events.push({ type: "grapple" });
  state.boarding = Math.min(1, state.boarding + dt * 0.5);
  if (state.boarding < 1) return;
  const player = state.player;
  const enemy = state.enemy;
  const playerBlow = (player.crew / 100) * (0.9 + nextRandom(state) * 0.4);
  const enemyBlow = (enemy.crew / 100) * (0.9 + nextRandom(state) * 0.4);
  enemy.crew = Math.max(0, enemy.crew - playerBlow * 14 * dt);
  player.crew = Math.max(0, player.crew - enemyBlow * 14 * dt);
  player.speed *= 1 - Math.min(1, dt * 2);
  enemy.speed *= 1 - Math.min(1, dt * 2);
}

function decideOutcome(state) {
  const { player, enemy } = state;
  const { distance } = vectorBetween(player, enemy, state.width);
  const melee = state.boarding >= 1;
  if (player.hull <= 0) return "holed";
  if (enemy.hull <= 0) return "sunk";
  if (melee && enemy.crew <= enemy.maxCrew * 0.25) return "captured";
  if (player.hull <= 8 || player.crew <= player.maxCrew * 0.2) return "boarded";
  if (!melee && enemy.crew <= enemy.maxCrew * 0.22) return "struck";
  if (enemy.hull <= enemy.maxHull * 0.3 && state.enemyIntent !== "flee")
    return "struck";
  if (distance > DISENGAGE_RANGE)
    return state.enemyIntent === "flee" ? "drivenOff" : "escaped";
  if (state.elapsed >= MAX_DUEL_SECONDS)
    return enemy.hull / enemy.maxHull < player.hull / player.maxHull
      ? "drivenOff"
      : "escaped";
  return null;
}

// Advance the duel. `command` carries the player's helm (desiredAngle and
// power, as from the sailing input), an optional `fire` side, an optional
// `ammo` choice, and `strike: true` to haul down the colors.
export function stepBroadside(state, command = {}, dt = 0, options = {}) {
  const events = [];
  if (state.outcome) return { state, events };
  const step = clamp(Number(dt) || 0, 0, 0.1);
  const isOpen = options.isOpen || (() => true);
  if (options.worldWidth) state.width = Number(options.worldWidth);
  if (command.ammo && AMMUNITION[command.ammo])
    state.player.ammo = command.ammo;
  if (command.strike) {
    state.outcome = "surrendered";
    events.push({ type: "outcome", outcome: state.outcome });
    return { state, events };
  }
  state.elapsed += step;
  for (const ship of [state.player, state.enemy])
    for (const side of BROADSIDE_SIDES)
      ship.reload[side] = Math.max(0, ship.reload[side] - step);

  const helm = Number.isFinite(command.desiredAngle)
    ? command.desiredAngle
    : state.player.angle;
  // A released helm holds the current heading under whatever sail the
  // caller sets; with no sail given it means sail is struck.
  const power = clamp(
    Number(command.power ?? (command.active === false ? 0 : 1)) || 0,
    0,
    1,
  );
  if (
    steerShip(
      state.player,
      helm,
      power,
      step,
      state.windAngle,
      isOpen,
      Math.max(0, Number(options.bowClearance) || 0),
    )
  )
    events.push({ type: "aground", owner: "player" });
  const plan = enemyPlan(state, isOpen, step, options);
  const enemyBlocked = steerShip(
    state.enemy,
    plan.desired,
    plan.power,
    step,
    state.windAngle,
    isOpen,
  );
  updateEnemyStall(state, enemyBlocked, step, options);

  if (command.fire === "port" || command.fire === "starboard")
    fireBroadside(state, "player", command.fire, events);
  else if (command.fire === "bearing") {
    const bears = bearingSide(state.player, state.enemy, state.width);
    fireBroadside(state, "player", bears.side, events);
  }
  enemyGunnery(state, events);
  advanceShots(state, step, events);
  advanceBoarding(state, step, events);
  state.outcome = decideOutcome(state);
  if (state.outcome) events.push({ type: "outcome", outcome: state.outcome });
  return { state, events };
}

export function broadsideReadout(state) {
  const { player, enemy } = state;
  const { distance } = vectorBetween(player, enemy, state.width);
  const bears = bearingSide(player, enemy, state.width);
  const ammo = AMMUNITION[player.ammo];
  return {
    distance,
    inRange: distance <= ammo.range,
    bearingSide: bears.offBeam < 0.42 ? bears.side : null,
    weatherGauge: holdsWeatherGauge(
      player,
      enemy,
      state.windAngle,
      state.width,
    ),
    enemyGauge: holdsWeatherGauge(enemy, player, state.windAngle, state.width),
    sailFactor: pointOfSailFactor(player.angle, state.windAngle),
    boarding: state.boarding,
    enemyIntent: state.enemyIntent,
    // The player's hull and rigging enter the duel at their current ship
    // condition, so report them against a fully repaired ship. This keeps the
    // duel bars in step with the ship condition shown everywhere else.
    player: {
      hull: player.hull / FULL_CONDITION,
      rigging: player.rigging / FULL_CONDITION,
      crew: player.crew / player.maxCrew,
      reload: {
        port: 1 - player.reload.port / player.reloadFull.port,
        starboard: 1 - player.reload.starboard / player.reloadFull.starboard,
      },
      ready: {
        port: player.reload.port <= 0,
        starboard: player.reload.starboard <= 0,
      },
    },
    enemy: {
      hull: enemy.hull / enemy.maxHull,
      rigging: enemy.rigging / enemy.maxRigging,
      crew: enemy.crew / enemy.maxCrew,
    },
  };
}

const OUTCOME_TEXT = Object.freeze({
  sunk: "Your broadsides holed the raider below the waterline and she went down.",
  struck:
    "Battered and bleeding, the raiders struck their colors and surrendered their hold.",
  captured: "Your boarders cleared the raider's deck and seized her strongbox.",
  drivenOff:
    "The raider broke off with shattered timbers and fled over the horizon.",
  escaped: "You opened the range and left the raider behind.",
  boarded: "The raiders swept across your deck and took what they wanted.",
  holed:
    "The raider's broadsides holed your hull below the waterline and she began to settle.",
  surrendered:
    "You struck your colors. The raiders came aboard and spared the crew and the strongbox.",
});

// Convert a finished duel into the same consequence shape the rest of the
// game applies after any sea encounter.
export function broadsideResult(
  state,
  { coins = 0, cargoValue = 0, components = {} } = {},
) {
  const outcome = state.outcome || "escaped";
  const strength = state.strength;
  const availableCoins = Math.max(0, Math.floor(Number(coins) || 0));
  const { player } = state;
  const lost = (current, max) => Math.max(0, Math.round(max - current));
  const crewLossShare = 1 - player.crew / player.maxCrew;
  const hullLost = lost(player.hull, player.maxHull);
  const componentDamage = {
    hull: hullLost,
    rigging: lost(player.rigging, player.maxRigging),
    weapons: Math.round(state.tally.playerShotsFired * 0.08 + hullLost * 0.15),
  };
  const weaponsLeft = Number(components.weapons ?? 100);
  componentDamage.weapons = Math.min(componentDamage.weapons, weaponsLeft);
  const casualtyMorale = Math.round(crewLossShare * 12);
  const value = Math.max(0, Number(cargoValue) || 0);
  const base = {
    outcome,
    description: OUTCOME_TEXT[outcome],
    victory: BROADSIDE_VICTORIES.has(outcome),
    componentDamage,
    moraleChange: 0,
    coinsLost: 0,
    cargoLossRisk: 0,
    prizeValue: 0,
    // The share of the crew's fighting strength lost, for the wounds it left.
    crewCasualtyShare: Math.max(0, Math.min(1, crewLossShare)),
    accuracy: state.tally.playerShotsFired
      ? state.tally.playerHits / state.tally.playerShotsFired
      : 0,
    duration: state.elapsed,
  };
  if (outcome === "sunk") {
    base.moraleChange = 7 - casualtyMorale;
    base.prizeValue = Math.round(4 + strength * 5);
  } else if (outcome === "struck") {
    base.moraleChange = 9 - casualtyMorale;
    base.prizeValue = Math.round(10 + strength * 10 + value * 0.1);
  } else if (outcome === "captured") {
    base.moraleChange = 10 - casualtyMorale;
    base.prizeValue = Math.round(14 + strength * 12 + value * 0.12);
  } else if (outcome === "drivenOff") {
    base.moraleChange = 4 - casualtyMorale;
    base.prizeValue = Math.round(2 + strength * 3);
  } else if (outcome === "escaped") {
    base.moraleChange = 2 - casualtyMorale;
  } else if (outcome === "holed") {
    base.componentDamage.hull = Math.max(hullLost, 100);
    base.moraleChange = -12 - strength * 2 - casualtyMorale;
  } else if (outcome === "boarded") {
    base.moraleChange = -8 - strength * 2 - casualtyMorale;
    base.coinsLost = Math.min(availableCoins, 10 + strength * 8);
    base.cargoLossRisk = value ? 0.45 + strength * 0.1 : 0;
  } else {
    // Striking the colors: as at the encounter's opening, raiders take a
    // share of any cargo and leave the strongbox, or a small purse instead.
    base.moraleChange = -4 - casualtyMorale;
    base.coinsLost = value ? 0 : Math.min(availableCoins, 7 + strength * 6);
    base.cargoLossRisk = value ? 0.35 + strength * 0.08 : 0;
    if (!value) base.description = surrenderedEmptyHold(base.coinsLost);
  }
  return base;
}

const SAVED_VESSEL_NUMBERS = Object.freeze([
  "x",
  "y",
  "angle",
  "speed",
  "hull",
  "rigging",
  "crew",
  "maxHull",
  "maxRigging",
  "maxCrew",
  "maxSpeed",
  "turnRate",
  "guns",
  "accuracy",
  "reloadTime",
]);

function restoreSavedVessel(value) {
  if (!value || typeof value !== "object") return null;
  if (!SAVED_VESSEL_NUMBERS.every((key) => Number.isFinite(value[key])))
    return null;
  const vesselState = Object.fromEntries(
    SAVED_VESSEL_NUMBERS.map((key) => [key, value[key]]),
  );
  for (const key of ["reload", "reloadFull"]) {
    const timers = value[key] || {};
    vesselState[key] = Object.fromEntries(
      BROADSIDE_SIDES.map((side) => [
        side,
        Math.max(0, Number(timers[side]) || 0),
      ]),
    );
  }
  vesselState.ammo = AMMUNITION[value.ammo] ? value.ammo : "round";
  return vesselState;
}

// A duel saved mid-fight (the page closed or reloaded while the guns were
// out) resumes exactly where it stood, so reloading can neither erase the
// damage taken nor reopen the flee and parley choices. Anything malformed,
// or a duel that already has an outcome, is discarded.
export function restoreBroadsideState(value, worldWidth = Infinity) {
  if (!value || typeof value !== "object" || value.outcome) return null;
  const player = restoreSavedVessel(value.player);
  const enemy = restoreSavedVessel(value.enemy);
  if (!player || !enemy) return null;
  const finite = (number, fallback = 0) =>
    Number.isFinite(number) ? number : fallback;
  const tally = value.tally || {};
  return {
    elapsed: clamp(finite(value.elapsed), 0, MAX_DUEL_SECONDS),
    rng: finite(value.rng) >>> 0,
    width: Number(worldWidth) || Infinity,
    windAngle: finite(value.windAngle),
    roughness: clamp(finite(value.roughness), 0, 1),
    strength: clamp(Math.floor(finite(value.strength, 1)), 1, 3),
    boarding: Math.max(0, finite(value.boarding)),
    outcome: null,
    enemyIntent:
      typeof value.enemyIntent === "string" ? value.enemyIntent : "engage",
    enemyStalled: Math.max(0, finite(value.enemyStalled)),
    // A detour is replanned from the restored positions when it is needed.
    enemyRoute: null,
    // Shots in flight are lost with the page; both batteries keep their
    // reload timers, so nobody gains a free volley.
    shots: [],
    nextShotId: Math.max(1, Math.floor(finite(value.nextShotId, 1))),
    tally: {
      playerShotsFired: Math.max(0, finite(tally.playerShotsFired)),
      playerHits: Math.max(0, finite(tally.playerHits)),
      enemyShotsFired: Math.max(0, finite(tally.enemyShotsFired)),
      enemyHits: Math.max(0, finite(tally.enemyHits)),
    },
    player,
    enemy,
    boarders: Boolean(value.boarders),
  };
}
