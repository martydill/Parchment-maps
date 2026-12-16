import assert from "node:assert/strict";
import test from "node:test";
import {
  AMMUNITION,
  BOARDING_RANGE,
  BROADSIDE_VICTORIES,
  DISENGAGE_RANGE,
  GUN_LEAD_SKILL,
  MAX_DUEL_SECONDS,
  MAX_GUN_TRAIN,
  bearingSide,
  broadsideGunCount,
  broadsideReadout,
  broadsideResult,
  createBroadsideState,
  effectiveSpeedLimit,
  enemyBroadsideGuns,
  holdsWeatherGauge,
  openingEnemyStation,
  restoreBroadsideState,
  pointOfSailFactor,
  sideAngle,
  stepBroadside,
  ENEMY_ROUTE_SECONDS,
  ENEMY_STALL_SECONDS,
  KEDGE_SPEED,
  STRANDED_SEARCH_RADIUS,
  nearestOpenWater,
} from "../src/core/broadside.js";
import { COMBAT_ENEMY_PROFILES } from "../src/core/operations.js";

const STEP = 1 / 60;

function duel(overrides = {}) {
  return createBroadsideState({
    seed: 11,
    windAngle: 0,
    strength: 1,
    profile: COMBAT_ENEMY_PROFILES.privateers,
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: 0, y: 200, angle: 0 },
    playerStats: { maxSpeed: 175, turnRate: 2.7, defense: 1 },
    morale: 60,
    ...overrides,
  });
}

function runUntilOutcome(state, policy, options = {}, limit = 60 * 300) {
  for (let frame = 0; frame < limit && !state.outcome; frame++)
    stepBroadside(state, policy(state), STEP, options);
  return state;
}

function gunnerPolicy(state) {
  const { player, enemy } = state;
  const dx = enemy.x - player.x;
  const dy = enemy.y - player.y;
  const distance = Math.hypot(dx, dy);
  const bearing = Math.atan2(dy, dx);
  const bears = bearingSide(player, enemy, Infinity);
  return {
    desiredAngle:
      bearing -
      Math.PI / 2 +
      (distance > 200 ? 0.5 : distance < 120 ? -0.5 : 0),
    power: 1,
    fire: bears.offBeam < 0.3 && distance < 290 ? bears.side : null,
    ammo: distance < 130 ? "grape" : "round",
  };
}

test("point of sail favors a beam reach and nearly stalls head to wind", () => {
  assert.equal(pointOfSailFactor(Math.PI / 2, 0), 1);
  assert.ok(Math.abs(pointOfSailFactor(0, 0) - 0.82) < 1e-9);
  assert.ok(Math.abs(pointOfSailFactor(Math.PI, 0) - 0.3) < 1e-9);
  assert.ok(pointOfSailFactor(Math.PI * 0.75, 0) < 1);
  assert.ok(pointOfSailFactor(Math.PI * 0.75, 0) > 0.3);
  assert.equal(
    pointOfSailFactor(-Math.PI / 2, 0),
    pointOfSailFactor(Math.PI / 2, 0),
  );
});

test("port lies to the left of the heading and starboard to the right", () => {
  assert.equal(sideAngle(0, "port"), -Math.PI / 2);
  assert.equal(sideAngle(0, "starboard"), Math.PI / 2);
  const ship = { x: 0, y: 0, angle: 0 };
  assert.equal(bearingSide(ship, { x: 0, y: -100 }, Infinity).side, "port");
  assert.equal(bearingSide(ship, { x: 0, y: 100 }, Infinity).side, "starboard");
  assert.ok(bearingSide(ship, { x: 100, y: 0 }, Infinity).offBeam > 1.5);
});

test("the weather gauge belongs to the ship upwind of its opponent", () => {
  const upwind = { x: 0, y: 0 };
  const downwind = { x: 200, y: 0 };
  assert.equal(holdsWeatherGauge(upwind, downwind, 0, Infinity), true);
  assert.equal(holdsWeatherGauge(downwind, upwind, 0, Infinity), false);
  assert.equal(holdsWeatherGauge(upwind, { x: 0, y: 200 }, 0, Infinity), false);
  assert.equal(holdsWeatherGauge(upwind, upwind, 0, Infinity), false);
});

test("distances and gauge account for the wrapping world", () => {
  const near = { x: 990, y: 0, angle: 0 };
  const across = { x: 10, y: 0 };
  assert.equal(holdsWeatherGauge(near, across, 0, 1000), true);
  const state = duel({
    worldWidth: 1000,
    player: { x: 990, y: 0, angle: Math.PI / 2 },
    enemy: { x: 30, y: 0, angle: Math.PI / 2 },
  });
  assert.ok(broadsideReadout(state).distance < 50);
});

test("guns grow with armament and shrink with a battered weapons deck", () => {
  assert.equal(broadsideGunCount(0, 100), 5);
  assert.equal(broadsideGunCount(2, 100), 7);
  assert.equal(broadsideGunCount(0, 0), 3);
  assert.equal(broadsideGunCount(20, 100), 9);
  assert.equal(broadsideGunCount(-4, 0), 3);
  assert.equal(broadsideGunCount(undefined, undefined), 5);
});

test("damaged rigging and a head wind both cut speed", () => {
  const state = duel();
  const fresh = effectiveSpeedLimit(state.player, Math.PI / 2);
  state.player.rigging = state.player.maxRigging / 2;
  assert.ok(effectiveSpeedLimit(state.player, Math.PI / 2) < fresh);
  assert.ok(effectiveSpeedLimit(state.player, Math.PI) < fresh);
});

test("ship condition, morale, and strength shape the opening state", () => {
  const veteran = duel({ morale: 100, components: { hull: 100 } });
  const battered = duel({
    morale: 0,
    components: { hull: 5, rigging: 40, weapons: 0 },
  });
  assert.ok(veteran.player.crew > battered.player.crew);
  // There is no floor: a battered hull enters the duel as it is.
  assert.equal(battered.player.hull, 5);
  assert.equal(duel({ components: { hull: 0 } }).player.hull, 1);
  assert.equal(battered.player.rigging, 40);
  assert.ok(veteran.player.guns > battered.player.guns);
  const heavy = duel({ strength: 3, profile: COMBAT_ENEMY_PROFILES.boarders });
  assert.ok(heavy.enemy.hull > veteran.enemy.hull);
  assert.ok(heavy.enemy.guns > veteran.enemy.guns);
  assert.equal(heavy.boarders, true);
  assert.equal(veteran.boarders, false);
  assert.equal(duel({ strength: 9 }).strength, 3);
  const officer = duel({ gunnery: 2 });
  assert.ok(officer.player.reloadTime < veteran.player.reloadTime);
  assert.ok(officer.player.accuracy > duel({ morale: 60 }).player.accuracy);
});

test("the readout reports player condition against a fully repaired ship", () => {
  const worn = duel({ components: { hull: 77, rigging: 64 } });
  const opening = broadsideReadout(worn);
  assert.equal(opening.player.hull, 0.77);
  assert.equal(opening.player.rigging, 0.64);
  worn.player.hull -= 30;
  assert.equal(broadsideReadout(worn).player.hull, 0.47);
  // A badly holed hull reads as it is.
  assert.equal(
    broadsideReadout(duel({ components: { hull: 5 } })).player.hull,
    0.05,
  );
  // The enemy keeps reporting against its own starting strength.
  assert.equal(opening.enemy.hull, 1);
  // A sound ship still opens the duel at full bars.
  const sound = broadsideReadout(duel()).player;
  assert.equal(sound.hull, 1);
  assert.equal(sound.rigging, 1);
});

test("a broadside fires one ball per gun and must reload", () => {
  const state = duel();
  state.player.reload.starboard = 0;
  const { events } = stepBroadside(state, { fire: "starboard" }, STEP);
  const shots = state.shots.filter((shot) => shot.owner === "player");
  assert.equal(shots.length, state.player.guns);
  assert.ok(events.some((event) => event.type === "broadside"));
  assert.ok(state.player.reload.starboard > 0);
  const before = state.shots.length;
  stepBroadside(state, { fire: "starboard" }, STEP);
  assert.equal(
    state.shots.filter((shot) => shot.owner === "player").length,
    shots.length,
  );
  assert.ok(state.shots.length <= before + state.enemy.guns);
  const readout = broadsideReadout(state);
  assert.equal(readout.player.ready.starboard, false);
  assert.ok(readout.player.reload.starboard < 0.1);
});

test("a battery aimed at a target on the beam lands hits", () => {
  const state = duel({ enemy: { x: 0, y: 150, angle: 0 } });
  state.player.reload.starboard = 0;
  state.enemy.reload = { port: 99, starboard: 99 };
  const hull = state.enemy.hull;
  stepBroadside(state, { fire: "starboard", power: 0 }, STEP);
  for (let frame = 0; frame < 60; frame++)
    stepBroadside(state, { power: 0 }, STEP);
  assert.ok(state.tally.playerHits > 0);
  assert.ok(state.enemy.hull < hull);
});

test("gun crews lead a crossing target within the arc of their ports", () => {
  // The same seed gives the same scatter, so any change in aim is the lead.
  const volley = (enemy, accuracy) => {
    const state = duel({ enemy: { x: 0, y: 200, angle: 0, ...enemy } });
    state.enemy.speed = enemy.speed ?? 0;
    if (accuracy) state.player.accuracy = accuracy;
    state.player.reload.starboard = 0;
    stepBroadside(state, { fire: "starboard", power: 0 }, 0);
    return state.shots
      .filter((shot) => shot.owner === "player")
      .map((shot) => Math.atan2(shot.vy, shot.vx));
  };
  const still = volley({});
  const crossing = volley({ speed: 100 });
  const lead = crossing[0] - still[0];
  // Aim falls ahead of a target sailing across the line of fire.
  assert.ok(lead < 0);
  for (let gun = 0; gun < still.length; gun++)
    assert.ok(Math.abs(crossing[gun] - still[gun] - lead) < 1e-9);
  const ideal = Math.atan2(200, (100 * 200) / 460) - Math.PI / 2;
  const accuracy = duel().player.accuracy;
  assert.ok(Math.abs(lead - ideal * accuracy * GUN_LEAD_SKILL) < 0.01);
  // A sharper crew leads closer to the ideal.
  const sharp = volley({ speed: 100 }, 0.95)[0] - volley({}, 0.95)[0];
  assert.ok(Math.abs(sharp) > Math.abs(lead));
  // The ports limit how far the guns can be trained.
  const fast = volley({ speed: 400 })[0] - still[0];
  assert.ok(Math.abs(fast) <= MAX_GUN_TRAIN * accuracy * GUN_LEAD_SKILL + 1e-9);
  // A target far off the beam is fired at without any lead.
  const astern = volley({ x: -500, y: 120, speed: 100 })[0];
  const asternStill = volley({ x: -500, y: 120 })[0];
  assert.ok(Math.abs(astern - asternStill) < 1e-9);
});

test("ammunition shapes the damage each hit deals", () => {
  const damageFrom = (ammo) => {
    const state = duel({ enemy: { x: 0, y: 100, angle: 0 } });
    state.player.reload.starboard = 0;
    state.enemy.reload = { port: 99, starboard: 99 };
    const start = { ...state.enemy };
    stepBroadside(state, { ammo, fire: "starboard", power: 0 }, STEP);
    for (let frame = 0; frame < 40; frame++)
      stepBroadside(state, { power: 0 }, STEP);
    return {
      hull: start.hull - state.enemy.hull,
      rigging: start.rigging - state.enemy.rigging,
      crew: start.crew - state.enemy.crew,
    };
  };
  const round = damageFrom("round");
  const chain = damageFrom("chain");
  const grape = damageFrom("grape");
  assert.ok(round.hull > chain.hull && round.hull > grape.hull);
  assert.ok(chain.rigging > round.rigging && chain.rigging > grape.rigging);
  assert.ok(grape.crew > round.crew && grape.crew > chain.crew);
  assert.ok(AMMUNITION.round.range > AMMUNITION.grape.range);
});

test("shots that miss fall short as splashes", () => {
  const state = duel({ enemy: { x: 0, y: -520, angle: 0 } });
  state.player.reload.port = 0;
  state.enemy.reload = { port: 99, starboard: 99 };
  const splashes = [];
  splashes.push(
    ...stepBroadside(state, { fire: "port", power: 0 }, STEP).events,
  );
  for (let frame = 0; frame < 60; frame++)
    splashes.push(...stepBroadside(state, { power: 0 }, STEP).events);
  assert.equal(
    splashes.filter((event) => event.type === "splash").length,
    state.player.guns,
  );
  assert.equal(state.tally.playerHits, 0);
});

test("the same seed and commands replay an identical duel", () => {
  const first = runUntilOutcome(duel({ seed: 42 }), gunnerPolicy);
  const second = runUntilOutcome(duel({ seed: 42 }), gunnerPolicy);
  assert.equal(first.outcome, second.outcome);
  assert.equal(first.elapsed, second.elapsed);
  assert.deepEqual(first.tally, second.tally);
  assert.equal(first.enemy.hull, second.enemy.hull);
});

test("disciplined gunnery usually defeats a light raider", () => {
  let victories = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const state = runUntilOutcome(duel({ seed }), gunnerPolicy);
    if (BROADSIDE_VICTORIES.has(state.outcome)) victories++;
  }
  assert.ok(victories >= 9, `won ${victories} of 12`);
});

test("a passive captain is boarded by a heavy raider", () => {
  const state = runUntilOutcome(
    duel({
      strength: 3,
      profile: COMBAT_ENEMY_PROFILES.boarders,
      enemy: { x: 0, y: 160, angle: Math.PI },
    }),
    () => ({ power: 0.3 }),
  );
  assert.equal(state.outcome, "boarded");
});

test("running before a pursuing raider opens the range to escape", () => {
  const state = runUntilOutcome(
    duel({ windAngle: Math.PI / 2, enemy: { x: -260, y: 0, angle: 0 } }),
    () => ({ desiredAngle: 0, power: 1 }),
  );
  assert.equal(state.outcome, "escaped");
  assert.ok(broadsideReadout(state).distance > DISENGAGE_RANGE);
});

test("grappled ships fight hand to hand until one crew breaks", () => {
  const state = duel({ enemy: { x: 10, y: 0, angle: 0 } });
  state.enemy.reload = { port: 99, starboard: 99 };
  state.enemy.maxSpeed = 0;
  state.enemy.crew = 20;
  const { events } = stepBroadside(state, { power: 0 }, STEP);
  assert.ok(events.some((event) => event.type === "grapple"));
  runUntilOutcome(state, () => ({ power: 0 }), {}, 60 * 30);
  assert.equal(state.outcome, "captured");

  const losing = duel({ enemy: { x: 10, y: 0, angle: 0 } });
  losing.enemy.reload = { port: 99, starboard: 99 };
  losing.enemy.maxSpeed = 0;
  losing.player.crew = 20;
  losing.enemy.crew = 140;
  runUntilOutcome(losing, () => ({ power: 0 }), {}, 60 * 30);
  assert.equal(losing.outcome, "boarded");
});

test("separating ships slip the grapnels", () => {
  const state = duel({ enemy: { x: 10, y: 0, angle: 0 } });
  stepBroadside(state, { power: 0 }, STEP);
  assert.ok(state.boarding > 0);
  state.enemy.y = 400;
  const events = [];
  for (let frame = 0; frame < 60; frame++)
    events.push(...stepBroadside(state, { power: 0 }, STEP).events);
  assert.equal(state.boarding, 0);
  // Cutting free is announced once, when the grapple fully lets go.
  assert.equal(events.filter((event) => event.type === "cutFree").length, 1);
});

test("a raider strikes once its hull is shattered, or sinks at zero", () => {
  const struck = duel();
  struck.enemy.hull = struck.enemy.maxHull * 0.2;
  struck.enemy.rigging = struck.enemy.maxRigging * 0.3;
  stepBroadside(struck, {}, STEP);
  assert.equal(struck.outcome, "struck");

  const sunk = duel();
  sunk.enemy.hull = 0;
  stepBroadside(sunk, {}, STEP);
  assert.equal(sunk.outcome, "sunk");

  const holed = duel();
  holed.player.hull = 0;
  holed.enemy.hull = 0;
  stepBroadside(holed, {}, STEP);
  // Losing your own ship comes first, even on a mutual exchange.
  assert.equal(holed.outcome, "holed");

  const crewless = duel();
  crewless.enemy.crew = 1;
  stepBroadside(crewless, {}, STEP);
  assert.equal(crewless.outcome, "struck");
});

test("a damaged raider with sound rigging breaks off and may escape", () => {
  const state = duel({ enemy: { x: 0, y: 500, angle: Math.PI / 2 } });
  state.enemy.hull = state.enemy.maxHull * 0.31;
  stepBroadside(state, { power: 0 }, STEP);
  assert.equal(state.enemyIntent, "flee");
  assert.equal(broadsideReadout(state).enemyIntent, "flee");
  runUntilOutcome(state, () => ({ power: 0 }));
  assert.equal(state.outcome, "drivenOff");
});

test("boarders close to board when their crew has the edge", () => {
  const state = duel({
    strength: 3,
    profile: COMBAT_ENEMY_PROFILES.boarders,
    enemy: { x: 0, y: 150, angle: 0 },
  });
  stepBroadside(state, { power: 0 }, STEP);
  assert.equal(state.enemyIntent, "board");
  assert.equal(state.enemy.ammo, "grape");
  state.enemy.crew = 10;
  state.enemy.hull = state.enemy.maxHull;
  stepBroadside(state, { power: 0 }, STEP);
  assert.notEqual(state.enemyIntent, "board");
});

test("the enemy switches shot to suit the range", () => {
  const close = duel({ strength: 2, enemy: { x: 0, y: 100, angle: 0 } });
  stepBroadside(close, { power: 0 }, STEP);
  assert.equal(close.enemy.ammo, "grape");
  const mid = duel({ strength: 2, enemy: { x: 0, y: 180, angle: 0 } });
  stepBroadside(mid, { power: 0 }, STEP);
  assert.equal(mid.enemy.ammo, "chain");
  const far = duel({ strength: 2, enemy: { x: 0, y: 280, angle: 0 } });
  stepBroadside(far, { power: 0 }, STEP);
  assert.equal(far.enemy.ammo, "round");
  const light = duel({ strength: 1, enemy: { x: 0, y: 180, angle: 0 } });
  stepBroadside(light, { power: 0 }, STEP);
  assert.equal(light.enemy.ammo, "round");
});

test("striking colors ends the duel immediately as a surrender", () => {
  const state = duel();
  const { events } = stepBroadside(state, { strike: true }, STEP);
  assert.equal(state.outcome, "surrendered");
  assert.deepEqual(events, [{ type: "outcome", outcome: "surrendered" }]);
  const after = stepBroadside(state, { fire: "port" }, STEP);
  assert.deepEqual(after.events, []);
  assert.equal(state.elapsed, 0);
});

test("land blocks movement and reports grounding", () => {
  const state = duel();
  state.player.speed = 80;
  const { events } = stepBroadside(state, { power: 1 }, STEP, {
    isOpen: (x) => x < 0.5,
  });
  assert.ok(events.some((event) => event.type === "aground"));
  assert.ok(state.player.x < 0.5);
  assert.ok(state.player.speed < 80);
});

test("with a bow clearance the hull stops short of the coast", () => {
  // The player starts at the origin heading east; land begins at x = 100.
  const isOpen = (x) => x < 100;
  const run = (bowClearance) => {
    const state = duel();
    state.player.speed = 80;
    for (let frame = 0; frame < 60 * 4; frame++)
      stepBroadside(state, { desiredAngle: 0, power: 1 }, STEP, {
        isOpen,
        bowClearance,
      });
    return state.player.x;
  };
  // The centre alone runs right up to the land; the bow holds it off.
  assert.ok(run(0) > 95, `centre-only hull reached ${run(0)}`);
  assert.ok(run(14) <= 86, `bow stopped the hull at ${run(14)}`);
});

test("a head-on grounding all but stops the ship", () => {
  const state = duel();
  state.player.speed = 80;
  const isOpen = (x) => x < 0.5;
  for (let frame = 0; frame < 60; frame++)
    stepBroadside(state, { desiredAngle: 0, power: 1 }, STEP, { isOpen });
  assert.ok(state.player.x < 0.5);
  assert.ok(state.player.speed < 20);
});

test("a ship blocked by the coast glances along it instead of sticking", () => {
  // Open water is a channel running north-east, 40 wide; the player holds a
  // heading due east, into the channel's southern bank.
  const isOpen = (x, y) => Math.abs(y - x) < 20;
  const state = duel({ enemy: { x: -400, y: -400, angle: 0 } });
  state.player.speed = 120;
  let grounded = false;
  for (let frame = 0; frame < 60 * 4; frame++) {
    const { events } = stepBroadside(
      state,
      { desiredAngle: 0, power: 1 },
      STEP,
      { isOpen },
    );
    grounded ||= events.some((event) => event.type === "aground");
    assert.ok(isOpen(state.player.x, state.player.y));
  }
  assert.ok(grounded);
  assert.ok(state.player.x > 60, `made ${state.player.x} along the channel`);
});

test("a blocked ship glances toward the side its helm is turning", () => {
  for (const [desiredAngle, expectSign] of [
    [0.3, 1],
    [-0.3, -1],
  ]) {
    const state = duel({ enemy: { x: -400, y: -400, angle: 0 } });
    state.player.speed = 120;
    state.player.turnRate = 0;
    stepBroadside(state, { desiredAngle, power: 1 }, STEP, {
      isOpen: (x) => x < 0.5,
    });
    assert.equal(Math.sign(state.player.y), expectSign);
  }
});

test("a ship boxed in on every side stops", () => {
  const state = duel({ enemy: { x: -400, y: -400, angle: 0 } });
  state.player.speed = 80;
  const isOpen = (x, y) => Math.hypot(x, y) < 0.1;
  stepBroadside(state, { desiredAngle: 0, power: 1 }, STEP, { isOpen });
  assert.equal(state.player.x, 0);
  assert.equal(state.player.y, 0);
  assert.ok(state.player.speed <= 80 * 0.25 + 1);
});

test("a player ship stranded on a peninsula never sails further across it", () => {
  // Open water west of x = 100; the ship starts ashore at x = 140 heading
  // east (further inland) at the duel's default power, with nobody at the helm.
  const isOpen = (x) => x < 100;
  const state = duel({
    player: { x: 140, y: 0, angle: 0 },
    enemy: { x: -60, y: -300, angle: 0 },
  });
  state.player.speed = 60;
  let furthest = state.player.x;
  for (let frame = 0; frame < 60 * 12; frame++) {
    stepBroadside(state, { desiredAngle: 0, power: 0.85 }, STEP, { isOpen });
    furthest = Math.max(furthest, state.player.x);
  }
  assert.equal(furthest, 140);
  assert.ok(isOpen(state.player.x, state.player.y));
});

test("a stranded ship takes a helm step that brings it nearer the sea", () => {
  const isOpen = (x) => x < 100;
  const state = duel({
    player: { x: 140, y: 0, angle: Math.PI },
    enemy: { x: -60, y: -300, angle: 0 },
  });
  state.player.speed = 60;
  stepBroadside(state, { desiredAngle: Math.PI, power: 1 }, STEP, { isOpen });
  assert.ok(state.player.x < 140);
  assert.ok(140 - state.player.x > KEDGE_SPEED * STEP);
});

test("a ship stranded far from any water holds still", () => {
  const state = duel({
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: -60, y: -300, angle: 0 },
  });
  state.player.speed = 60;
  stepBroadside(state, { desiredAngle: 0, power: 1 }, STEP, {
    isOpen: () => false,
  });
  assert.equal(state.player.x, 0);
  assert.equal(state.player.y, 0);
  assert.ok(state.player.speed < 60 * 0.3);
});

test("nearestOpenWater finds the closest open point or reports none", () => {
  assert.deepEqual(
    nearestOpenWater(5, 5, () => true),
    { x: 5, y: 5, distance: 0 },
  );
  const found = nearestOpenWater(140, 0, (x) => x < 100);
  assert.ok(found.x < 100);
  assert.ok(found.distance >= 40 && found.distance < 50);
  assert.equal(
    nearestOpenWater(0, 0, () => false),
    null,
  );
  assert.equal(
    nearestOpenWater(0, 0, (x) => x > STRANDED_SEARCH_RADIUS + 50),
    null,
  );
});

test("a raider that starts the duel in the shallows works out to open water", () => {
  // Land everywhere east of x = 100; the raider spawns ashore at x = 160.
  const isOpen = (x) => x < 100;
  const state = duel({ enemy: { x: 160, y: 0, angle: 0 } });
  for (let frame = 0; frame < 60 * 8; frame++)
    stepBroadside(state, { power: 0 }, STEP, { isOpen });
  assert.ok(isOpen(state.enemy.x, state.enemy.y));
  assert.ok(state.enemy.x < 100);
});

test("ammo selection ignores unknown shot and invalid frame times", () => {
  const state = duel();
  stepBroadside(state, { ammo: "chain" }, STEP);
  assert.equal(state.player.ammo, "chain");
  stepBroadside(state, { ammo: "cannonade" }, Number.NaN);
  assert.equal(state.player.ammo, "chain");
  assert.equal(state.elapsed, STEP);
});

test("'bearing' fires whichever battery faces the enemy", () => {
  const state = duel({ enemy: { x: 0, y: -200, angle: 0 } });
  state.player.reload = { port: 0, starboard: 0 };
  const { events } = stepBroadside(state, { fire: "bearing", power: 0 }, STEP);
  const fired = events.find(
    (event) => event.type === "broadside" && event.owner === "player",
  );
  assert.equal(fired.side, "port");
  assert.equal(state.player.reload.starboard, 0);
});

test("a stalemate is called once the duel runs out of time", () => {
  const even = duel({ enemy: { x: 0, y: 500, angle: 0 } });
  even.elapsed = MAX_DUEL_SECONDS;
  stepBroadside(even, { power: 0 }, STEP);
  assert.equal(even.outcome, "escaped");
  const ahead = duel({ enemy: { x: 0, y: 500, angle: 0 } });
  ahead.elapsed = MAX_DUEL_SECONDS;
  ahead.enemy.hull = ahead.enemy.maxHull * 0.5;
  stepBroadside(ahead, { power: 0 }, STEP);
  assert.equal(ahead.outcome, "drivenOff");
});

test("results reward victories and charge for defeats", () => {
  const outcomes = {};
  for (const outcome of [
    "sunk",
    "struck",
    "captured",
    "drivenOff",
    "escaped",
    "boarded",
    "holed",
    "surrendered",
  ]) {
    const state = duel({ strength: 2 });
    state.outcome = outcome;
    outcomes[outcome] = broadsideResult(state, { coins: 200, cargoValue: 100 });
  }
  assert.ok(outcomes.captured.prizeValue > outcomes.struck.prizeValue);
  assert.ok(outcomes.struck.prizeValue > outcomes.sunk.prizeValue);
  assert.ok(outcomes.sunk.prizeValue > outcomes.drivenOff.prizeValue);
  assert.equal(outcomes.escaped.prizeValue, 0);
  for (const outcome of ["sunk", "struck", "captured", "drivenOff"]) {
    assert.equal(outcomes[outcome].victory, true);
    assert.ok(outcomes[outcome].moraleChange > 0);
    assert.equal(outcomes[outcome].coinsLost, 0);
  }
  assert.ok(outcomes.boarded.coinsLost > outcomes.surrendered.coinsLost);
  assert.ok(
    outcomes.boarded.cargoLossRisk > outcomes.surrendered.cargoLossRisk,
  );
  assert.ok(outcomes.boarded.moraleChange < outcomes.surrendered.moraleChange);
  assert.equal(outcomes.boarded.victory, false);
  // Holed below the waterline, the hull is gone and so is the ship.
  assert.ok(outcomes.holed.componentDamage.hull >= 100);
  assert.equal(outcomes.holed.victory, false);
  assert.ok(outcomes.holed.moraleChange < outcomes.boarded.moraleChange);
  for (const result of Object.values(outcomes))
    assert.equal(typeof result.description, "string");
});

test("results carry battle damage, casualties, and accuracy", () => {
  const state = duel();
  state.outcome = "struck";
  state.player.hull -= 20;
  state.player.rigging -= 10;
  state.player.crew = state.player.maxCrew / 2;
  state.tally.playerShotsFired = 20;
  state.tally.playerHits = 5;
  const result = broadsideResult(state, {
    coins: 0,
    cargoValue: 0,
    components: { weapons: 2 },
  });
  assert.equal(result.componentDamage.hull, 20);
  assert.equal(result.componentDamage.rigging, 10);
  assert.equal(result.componentDamage.weapons, 2);
  assert.equal(result.accuracy, 0.25);
  assert.equal(result.moraleChange, 9 - 6);

  const broke = duel();
  broke.outcome = "boarded";
  const penniless = broadsideResult(broke);
  assert.equal(penniless.coinsLost, 0);
  assert.equal(penniless.cargoLossRisk, 0);
  assert.equal(penniless.accuracy, 0);

  const unfinished = broadsideResult(duel());
  assert.equal(unfinished.outcome, "escaped");
});

test("the readout reports ranges, battery bearing, and boarding", () => {
  const state = duel({ enemy: { x: 0, y: 120, angle: 0 } });
  const readout = broadsideReadout(state);
  assert.equal(readout.bearingSide, "starboard");
  assert.equal(readout.inRange, true);
  assert.equal(readout.distance, 120);
  assert.equal(readout.player.hull, 1);
  assert.equal(readout.enemy.hull, 1);
  const ahead = broadsideReadout(duel({ enemy: { x: 800, y: 0, angle: 0 } }));
  assert.equal(ahead.bearingSide, null);
  assert.equal(ahead.inRange, false);
  assert.ok(BOARDING_RANGE < 60);
});

test("a duel tolerates missing stats, profile, and positions", () => {
  const state = createBroadsideState({
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: 0, y: 200, angle: 0 },
  });
  assert.equal(state.strength, 1);
  assert.equal(state.width, Infinity);
  assert.equal(state.boarders, false);
  assert.ok(state.player.maxSpeed > 60);
  assert.equal(state.player.guns, 5);
  const { events } = stepBroadside(state, { active: false }, STEP, {
    worldWidth: 4000,
  });
  assert.equal(state.width, 4000);
  assert.equal(state.player.speed, 0);
  // Letting go of the helm keeps the ship under the sail it was given.
  const cruising = createBroadsideState({
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: 0, y: 400, angle: 0 },
  });
  for (let i = 0; i < 60; i++)
    stepBroadside(cruising, { active: false, power: 0.85 }, STEP);
  assert.ok(cruising.player.speed > 0);
  assert.equal(cruising.player.angle, 0);
  assert.ok(Array.isArray(events));
  const odd = createBroadsideState({
    seed: Number.NaN,
    strength: "heavy",
    roughness: 4,
    morale: "steady",
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: 0, y: 200, angle: 0 },
  });
  assert.equal(odd.strength, 1);
  assert.equal(odd.roughness, 1);
  assert.ok(odd.rng > 0);
});

test("every raider sails slower than the player's own ship", () => {
  for (const playerSpeed of [120, 175, 240])
    for (const profile of Object.values(COMBAT_ENEMY_PROFILES))
      for (const strength of [1, 2, 3]) {
        const state = duel({
          strength,
          profile,
          playerStats: { maxSpeed: playerSpeed, turnRate: 2.7 },
        });
        assert.ok(state.enemy.maxSpeed < state.player.maxSpeed);
        assert.ok(state.enemy.turnRate < state.player.turnRate);
      }
  const nimble = duel({ profile: COMBAT_ENEMY_PROFILES.cutters });
  const slow = duel({ profile: COMBAT_ENEMY_PROFILES.smugglers });
  assert.ok(nimble.enemy.maxSpeed > slow.enemy.maxSpeed);
  const heavy = duel({ strength: 3 });
  const armed = duel({ strength: 2 });
  assert.ok(heavy.enemy.maxSpeed < armed.enemy.maxSpeed);
});

test("openingEnemyStation leaves a raider already at gunnery range alone", () => {
  const enemy = { x: 300, y: 0, angle: 1 };
  assert.deepEqual(
    openingEnemyStation({ player: { x: 0, y: 0, angle: 0 }, enemy }),
    enemy,
  );
});

test("openingEnemyStation pushes a raider at the rail out along its bearing", () => {
  const station = openingEnemyStation({
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: 10, y: 0, angle: 0 },
  });
  assert.ok(Math.abs(station.x - 240) < 1e-9);
  assert.ok(Math.abs(station.y) < 1e-9);
  assert.ok(Math.abs(station.angle - Math.PI / 2) < 1e-9);
});

test("openingEnemyStation sweeps other bearings in a narrow channel", () => {
  // Only water to the south (positive y) is open: a channel running north-south
  // blocked on the raider's eastern bearing.
  const station = openingEnemyStation({
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: 5, y: 0, angle: 0 },
    isOpen: (x, y) => Math.abs(x) < 40 && y > 0,
  });
  assert.ok(Math.hypot(station.x, station.y) >= 120);
  assert.ok(station.y > 0 && Math.abs(station.x) < 40);
});

test("openingEnemyStation skips open water hidden behind a headland", () => {
  // Open water lies east beyond a headland (x > 100) and south in plain
  // sight; only the southern station has a clear line to the player.
  const behindHeadland = (to) => to.x > 100;
  const station = openingEnemyStation({
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: 10, y: 0, angle: 0 },
    clearPath: (from, to) => !behindHeadland(to),
  });
  assert.ok(!behindHeadland(station));
  assert.ok(Math.hypot(station.x, station.y) >= 200);
  // With no water in sight at all, any open water still beats the rail.
  const hemmed = openingEnemyStation({
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: 10, y: 0, angle: 0 },
    clearPath: () => false,
  });
  assert.ok(Math.abs(hemmed.x - 240) < 1e-9);
});

test("openingEnemyStation uses the player's heading when hulls overlap and wraps the world", () => {
  const overlap = openingEnemyStation({
    player: { x: 0, y: 0, angle: 0 },
    enemy: { x: 0, y: 0, angle: 0 },
  });
  assert.ok(Math.abs(Math.atan2(overlap.y, overlap.x) - 1) < 1e-9);
  const wrapped = openingEnemyStation({
    player: { x: 995, y: 0, angle: 0 },
    enemy: { x: 5, y: 0, angle: 0 },
    worldWidth: 1000,
  });
  assert.ok(Math.abs(wrapped.x - (995 + 240)) < 1e-9);
});

test("openingEnemyStation keeps the raider where it is when no sea room exists", () => {
  const enemy = { x: 5, y: 5, angle: 2 };
  assert.deepEqual(
    openingEnemyStation({
      player: { x: 0, y: 0, angle: 0 },
      enemy,
      isOpen: () => false,
      bearingSteps: 0,
    }),
    enemy,
  );
});

// A bay open only to the west; the player waits in open water to the east.
// Land fills 40 < x < 80 across the bay mouth and the bay's walls at
// 60 < |y| < 120, so a raider heading straight for the player stalls inside.
const bayIsOpen = (x, y) =>
  x < -60 || Math.abs(y) > 120 || x > 80 || (x < 40 && Math.abs(y) < 60);
const bayRoute = () => [
  [-100, 0],
  [-100, -160],
  [300, -160],
  [420, 0],
];
const inBay = (ship) => ship.x > -60 && ship.x < 40 && Math.abs(ship.y) < 60;

function sailBay(options, seconds = 30) {
  const state = duel({
    player: { x: 420, y: 0, angle: 0 },
    enemy: { x: 0, y: 0, angle: 0 },
  });
  let maxX = state.enemy.x;
  for (let frame = 0; frame < 60 * seconds && !state.outcome; frame++) {
    stepBroadside(state, { power: 0 }, STEP, { isOpen: bayIsOpen, ...options });
    maxX = Math.max(maxX, state.enemy.x);
  }
  return { state, maxX };
}

test("a raider stalled in a bay stays pinned without a sea route", () => {
  const { state, maxX } = sailBay({}, 12);
  assert.ok(inBay(state.enemy));
  assert.ok(maxX < 40);
  assert.equal(state.enemyRoute, null);
});

test("a stalled raider follows a sea route out of the bay toward the player", () => {
  let calls = 0;
  const { maxX } = sailBay({
    routeToward: (from, to) => {
      calls++;
      assert.ok(inBay(from));
      assert.equal(to.x, 420);
      return [[Number.NaN, 0], ...bayRoute()];
    },
  });
  assert.ok(calls >= 1);
  assert.ok(maxX > 80, `raider reached x ${maxX}`);
});

test("a raider drops its detour once clear water opens to the player", () => {
  const state = duel({
    player: { x: 420, y: 0, angle: 0 },
    enemy: { x: 0, y: 0, angle: 0 },
  });
  state.enemyRoute = { points: [{ x: -100, y: 0 }], age: 0 };
  stepBroadside(state, { power: 0 }, STEP, { clearPath: () => true });
  assert.equal(state.enemyRoute, null);
});

test("detours expire, and a failed route search leaves the raider's plan", () => {
  const state = duel({
    player: { x: 420, y: 0, angle: 0 },
    enemy: { x: 0, y: 0, angle: 0 },
  });
  state.enemyRoute = { points: [{ x: -2000, y: 0 }], age: ENEMY_ROUTE_SECONDS };
  stepBroadside(state, { power: 0 }, STEP);
  assert.equal(state.enemyRoute, null);
  // A route that is reached at once is spent immediately.
  state.enemyRoute = {
    points: [{ x: state.enemy.x, y: state.enemy.y }],
    age: 0,
  };
  stepBroadside(state, { power: 0 }, STEP);
  assert.equal(state.enemyRoute, null);
  // No route found: the stall timer resets and the raider keeps its own plan.
  const { state: unrouted } = sailBay({ routeToward: () => null }, 3);
  assert.equal(unrouted.enemyRoute, null);
  assert.ok(unrouted.enemyStalled < ENEMY_STALL_SECONDS);
});

test("fleeing or grappled raiders do not ask for a route", () => {
  for (const setup of [
    (state) => (state.enemyIntent = "flee"),
    (state) => (state.boarding = 0.5),
  ]) {
    const state = duel({
      player: { x: 420, y: 0, angle: 0 },
      enemy: { x: 0, y: 0, angle: 0 },
    });
    setup(state);
    state.enemyStalled = ENEMY_STALL_SECONDS;
    state.enemyRoute = null;
    let asked = false;
    stepBroadside(state, { power: 0 }, STEP, {
      isOpen: () => false,
      routeToward: () => {
        asked = true;
        return bayRoute();
      },
    });
    assert.equal(asked, false);
    // An existing detour is abandoned too.
    state.enemyRoute = { points: [{ x: -100, y: 0 }], age: 0 };
    stepBroadside(state, { power: 0 }, STEP);
    assert.equal(state.enemyRoute, null);
  }
});

test("a saved duel resumes where it stood after a round trip through JSON", () => {
  const state = duel();
  runUntilOutcome(state, gunnerPolicy, {}, 90);
  state.player.ammo = "chain";
  state.player.hull = 41;
  state.enemy.rigging = 17;
  state.shots.push({ id: 99, x: 1, y: 2 });
  const restored = restoreBroadsideState(
    JSON.parse(JSON.stringify(state)),
    5000,
  );
  assert.equal(restored.width, 5000);
  assert.equal(restored.player.hull, 41);
  assert.equal(restored.enemy.rigging, 17);
  assert.equal(restored.player.ammo, "chain");
  assert.equal(restored.elapsed, state.elapsed);
  assert.equal(restored.rng, state.rng);
  assert.deepEqual(restored.player.reload, state.player.reload);
  assert.deepEqual(restored.shots, []);
  assert.equal(restored.outcome, null);
  // The restored duel keeps running to a result.
  runUntilOutcome(restored, gunnerPolicy);
  assert.ok(restored.outcome);
});

test("saved duels with an outcome or malformed ships are discarded", () => {
  assert.equal(restoreBroadsideState(null), null);
  assert.equal(restoreBroadsideState("bad"), null);
  assert.equal(restoreBroadsideState({ ...duel(), outcome: "sunk" }), null);
  assert.equal(restoreBroadsideState({ ...duel(), player: null }), null);
  const broken = JSON.parse(JSON.stringify(duel()));
  broken.enemy.hull = null;
  assert.equal(restoreBroadsideState(broken), null);
});

test("restored duels repair missing optional fields", () => {
  const saved = JSON.parse(JSON.stringify(duel()));
  delete saved.player.reload;
  saved.player.ammo = "cannonballs";
  for (const key of [
    "elapsed",
    "rng",
    "windAngle",
    "roughness",
    "strength",
    "boarding",
    "enemyIntent",
    "enemyStalled",
    "nextShotId",
    "tally",
  ])
    delete saved[key];
  const restored = restoreBroadsideState(saved);
  assert.equal(restored.width, Infinity);
  assert.deepEqual(restored.player.reload, { port: 0, starboard: 0 });
  assert.equal(restored.player.ammo, "round");
  assert.equal(restored.elapsed, 0);
  assert.equal(restored.strength, 1);
  assert.equal(restored.enemyIntent, "engage");
  assert.equal(restored.nextShotId, 1);
  assert.deepEqual(restored.tally, {
    playerShotsFired: 0,
    playerHits: 0,
    enemyShotsFired: 0,
    enemyHits: 0,
  });
});

test("raider broadsides grow with strength and match the duel", () => {
  assert.deepEqual([1, 2, 3].map(enemyBroadsideGuns), [4, 6, 8]);
  assert.equal(enemyBroadsideGuns(9), 8);
  assert.equal(enemyBroadsideGuns("x"), 4);
  for (const strength of [1, 2, 3])
    assert.equal(duel({ strength }).enemy.guns, enemyBroadsideGuns(strength));
});

test("striking colors with an empty hold costs a small purse instead", () => {
  const state = duel({ strength: 2 });
  state.outcome = "surrendered";
  const empty = broadsideResult(state, { coins: 200, cargoValue: 0 });
  assert.ok(empty.coinsLost > 0);
  assert.equal(empty.cargoLossRisk, 0);
  assert.match(empty.description, /hold empty/);
  const broke = broadsideResult(state, { coins: 0, cargoValue: 0 });
  assert.equal(broke.coinsLost, 0);
  assert.match(broke.description, /strongbox empty/);
  const laden = broadsideResult(state, { coins: 200, cargoValue: 80 });
  assert.equal(laden.coinsLost, 0);
  assert.ok(laden.cargoLossRisk > 0);
});
