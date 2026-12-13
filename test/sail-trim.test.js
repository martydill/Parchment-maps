import test from "node:test";
import assert from "node:assert/strict";
import {
  CLOSE_HAULED_ANGLE,
  IRONS_ANGLE,
  addImpact,
  createImpactState,
  createTackState,
  groundingImpact,
  helmAuthority,
  impactShake,
  pointOfSail,
  pointOfSailName,
  sailDrive,
  sailLuff,
  sailPresentation,
  settleSailSpeed,
  tickImpact,
  updateCameraFeel,
  updateTackState,
  windPressure,
} from "../src/core/sail-trim.js";

const DEG = Math.PI / 180;
const close = (actual, expected, epsilon = 1e-9) =>
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `${actual} is not within ${epsilon} of ${expected}`,
  );

test("drive peaks on a broad reach and stalls head to wind", () => {
  close(sailDrive(0), 0.26);
  close(sailDrive(IRONS_ANGLE), 0.26);
  close(sailDrive(CLOSE_HAULED_ANGLE), 0.74);
  close(sailDrive(90 * DEG), 1);
  close(sailDrive(130 * DEG), 1.1);
  close(sailDrive(Math.PI), 0.88);
  // Out-of-range and junk inputs are clamped, not extrapolated.
  close(sailDrive(-90 * DEG), 1);
  close(sailDrive(9), 0.88);
  close(sailDrive(Number.NaN), 0.26);
  // Monotonic from the eye to the broad reach.
  let previous = -Infinity;
  for (let angle = 0; angle <= 130; angle += 2) {
    const drive = sailDrive(angle * DEG);
    assert.ok(drive >= previous - 1e-12);
    previous = drive;
  }
});

test("tacking close-hauled makes better way to windward than pointing at the eye", () => {
  const direct = sailDrive(0);
  let best = 0;
  for (let angle = 35; angle <= 80; angle++)
    best = Math.max(best, sailDrive(angle * DEG) * Math.cos(angle * DEG));
  assert.ok(best > direct * 1.6, `${best} vs ${direct}`);
});

test("sails luff in irons and draw once close-hauled", () => {
  assert.equal(sailLuff(0), 1);
  assert.equal(sailLuff(IRONS_ANGLE), 1);
  assert.equal(sailLuff(CLOSE_HAULED_ANGLE), 0);
  assert.equal(sailLuff(Math.PI), 0);
  close(sailLuff((IRONS_ANGLE + CLOSE_HAULED_ANGLE) / 2), 0.5);
  assert.equal(sailLuff(-0.1), 1);
  assert.equal(sailLuff(undefined), 1);
});

test("wind pressure scales drive from light airs to a gale", () => {
  close(windPressure(0.08), 0.85);
  close(windPressure(0.22), 1.15);
  close(windPressure(0), 0.85);
  close(windPressure(9), 1.15);
  close(windPressure("x"), 0.85);
});

test("points of sail are named from the eye to dead astern", () => {
  assert.equal(pointOfSailName(0), "in irons");
  assert.equal(pointOfSailName(50 * DEG), "close-hauled");
  assert.equal(pointOfSailName(70 * DEG), "close reach");
  assert.equal(pointOfSailName(-95 * DEG), "beam reach");
  assert.equal(pointOfSailName(140 * DEG), "broad reach");
  assert.equal(pointOfSailName(175 * DEG), "running");
});

test("point of sail reads the heading against the wind on either tack", () => {
  // Wind blowing east (toward 0). Heading west is straight into the eye.
  const eye = pointOfSail(Math.PI, 0);
  close(eye.fromEye, 0);
  assert.equal(eye.name, "in irons");
  assert.equal(eye.luff, 1);
  const run = pointOfSail(0, 0);
  close(run.fromEye, Math.PI);
  assert.equal(run.name, "running");
  const starboard = pointOfSail(Math.PI / 2, 0);
  const port = pointOfSail(-Math.PI / 2, 0);
  assert.equal(starboard.tack, 1);
  assert.equal(port.tack, -1);
  close(starboard.drive, port.drive);
  assert.equal(starboard.name, "beam reach");
  // Wrapping headings and wind angles land on the same point of sail.
  close(
    pointOfSail(Math.PI / 2 + 4 * Math.PI, 2 * Math.PI).fromEye,
    starboard.fromEye,
  );
  // Defaults: no options and junk numbers still give a finite trim.
  const junk = pointOfSail(undefined, undefined);
  assert.ok(Number.isFinite(junk.limit));
});

test("running before a strong wind in a big sea surges past hull speed", () => {
  const calm = pointOfSail(0, 0, { windStrength: 0.1, roughness: 0 });
  assert.equal(calm.surge, 0);
  const gale = pointOfSail(0, 0, { windStrength: 0.22, roughness: 1 });
  assert.ok(gale.surge > 0.1);
  assert.ok(gale.limit > 1);
  // On a beam reach there is no following sea to surf.
  assert.equal(
    pointOfSail(Math.PI / 2, 0, { windStrength: 0.22, roughness: 1 }).surge,
    0,
  );
  // Junk options are tolerated.
  const junk = pointOfSail(0, 0, { windStrength: "x", roughness: "y" });
  assert.equal(junk.surge, 0);
});

test("way bleeds off gradually above the sails' limit, faster when luffing", () => {
  const reach = pointOfSail(Math.PI / 2, 0, { windStrength: 0.15 });
  // Below the limit, speed is left alone.
  assert.equal(settleSailSpeed(50, 175, reach, 0.1), 50);
  const irons = pointOfSail(Math.PI, 0);
  const limit = 175 * irons.limit;
  const after = settleSailSpeed(175, 175, irons, 0.5);
  assert.ok(after < 175 && after > limit);
  // A drawing sail sheds excess way more slowly than a luffing one.
  const drawing = { ...irons, luff: 0 };
  assert.ok(settleSailSpeed(175, 175, drawing, 0.5) > after);
  // No time, no change; negative time is ignored; no hull speed, no limit.
  assert.equal(settleSailSpeed(175, 175, irons, 0), 175);
  assert.equal(settleSailSpeed(175, 175, irons, -1), 175);
  assert.ok(settleSailSpeed(10, -5, irons, 100) < 1e-6);
});

test("a luffing ship with no way answers the helm sluggishly", () => {
  const irons = pointOfSail(Math.PI, 0);
  const reach = pointOfSail(Math.PI / 2, 0);
  close(helmAuthority(reach, 0), 1);
  close(helmAuthority(irons, 0), 0.38);
  close(helmAuthority(irons, 1), 1);
  assert.ok(helmAuthority(irons, 0.2) > 0.38 && helmAuthority(irons, 0.2) < 1);
  close(helmAuthority(irons, "x"), 0.38);
});

function sail(state, heading, speed, dt = 1 / 30) {
  return updateTackState(state, pointOfSail(heading, 0), speed, 175, dt);
}

test("a quick tack through the eye with way on is clean", () => {
  let { state, event } = sail(null, Math.PI - 60 * DEG, 160);
  assert.equal(event, null);
  assert.equal(state.tack, 1);
  // Into irons, carrying most of her speed.
  ({ state, event } = sail(state, Math.PI, 150, 0.4));
  assert.equal(event, null);
  assert.equal(state.inIrons, true);
  ({ state, event } = sail(state, Math.PI + 60 * DEG, 130, 0.1));
  assert.equal(event.type, "tack");
  assert.equal(event.clean, true);
  assert.equal(state.tack, -1);
  assert.equal(state.inIrons, false);
});

test("a slow tack is caught in irons and then comes about untidily", () => {
  let { state } = sail(createTackState(), Math.PI - 60 * DEG, 40);
  let event;
  ({ state, event } = sail(state, Math.PI, 20, 1));
  assert.equal(event, null);
  ({ state, event } = sail(state, Math.PI, 10, 1));
  assert.equal(event.type, "caught");
  // Caught only once per spell in irons.
  ({ state, event } = sail(state, Math.PI, 10, 1));
  assert.equal(event, null);
  ({ state, event } = sail(state, Math.PI + 60 * DEG, 20, 0.1));
  assert.equal(event.type, "tack");
  assert.equal(event.clean, false);
});

test("a tack that loses too much way is not clean", () => {
  let { state } = sail(null, Math.PI - 60 * DEG, 160);
  ({ state } = sail(state, Math.PI, 160, 0.3));
  const { event } = sail(state, Math.PI + 60 * DEG, 40, 0.1);
  assert.equal(event.type, "tack");
  assert.equal(event.clean, false);
  // Entering irons from rest: nothing retained to measure.
  let rest = sail(null, Math.PI - 60 * DEG, 0).state;
  rest = sail(rest, Math.PI, 0, 0.2).state;
  assert.equal(sail(rest, Math.PI + 60 * DEG, 0, 0.1).event.clean, false);
});

test("bearing away on the same tack, gybing, and a one-step tack are told apart", () => {
  let { state } = sail(null, Math.PI - 60 * DEG, 100);
  ({ state } = sail(state, Math.PI - 10 * DEG, 100));
  let event;
  ({ state, event } = sail(state, Math.PI - 70 * DEG, 100));
  assert.equal(event.type, "fell-off");
  // Gybe: cross dead downwind from one broad reach to the other.
  ({ state } = sail(state, 20 * DEG, 150));
  ({ state, event } = sail(state, -20 * DEG, 150));
  assert.equal(event.type, "gybe");
  // Strong wind and speed make it a hard gybe.
  const hard = updateTackState(
    state,
    pointOfSail(20 * DEG, 0, { windStrength: 0.22 }),
    150,
    175,
    1 / 30,
  );
  assert.equal(hard.event.type, "gybe");
  assert.equal(hard.event.hard, true);
  // A heading change that skips the irons band entirely still counts.
  ({ state } = sail(null, Math.PI - 55 * DEG, 100));
  ({ event } = sail(state, Math.PI + 55 * DEG, 100));
  assert.equal(event.type, "tack");
  assert.equal(event.clean, true);
  // A zero hull speed reads as no way at all.
  assert.equal(
    updateTackState(null, pointOfSail(0, 0), 10, 0, 0.1).state.tack,
    pointOfSail(0, 0).tack,
  );
  // Starting in irons with no known tack, then falling off: no event.
  let fresh = sail(null, Math.PI, 0).state;
  assert.equal(sail(fresh, Math.PI - 70 * DEG, 0).event, null);
  fresh = sail(null, Math.PI, 0, -1).state;
  assert.equal(fresh.ironsTime, 0);
});

test("presentation heels her to leeward and strains the canvas at speed", () => {
  const starboard = pointOfSail(Math.PI / 2, 0, { windStrength: 0.22 });
  const port = pointOfSail(-Math.PI / 2, 0, { windStrength: 0.22 });
  const fast = sailPresentation(starboard, 1);
  const otherSide = sailPresentation(port, 1);
  assert.ok(fast.heel < 0);
  close(otherSide.heel, -fast.heel);
  assert.ok(fast.strain > 0.5);
  assert.ok(fast.spray > 0.9);
  assert.equal(fast.luff, 0);
  // Slow ships barely heel, throw no spray and keep a slack sail.
  const slow = sailPresentation(starboard, 0.2);
  assert.ok(Math.abs(slow.heel) < Math.abs(fast.heel));
  assert.equal(slow.spray, 0);
  assert.equal(slow.strain, 0);
  // Running dead downwind, she stands upright.
  assert.ok(Math.abs(sailPresentation(pointOfSail(0, 0), 1).heel) < 1e-9);
  // In irons, the sails shake and nothing presses her over.
  const irons = sailPresentation(pointOfSail(Math.PI, 0), 1);
  assert.equal(irons.luff, 1);
  close(irons.heel, 0);
  assert.equal(irons.strain, 0);
  assert.equal(sailPresentation(starboard, "x").spray, 0);
});

test("the camera leads the bow, swings into turns and pulls back in storms", () => {
  let feel = updateCameraFeel(null, { heading: 0, speedRatio: 1, dt: 0.1 });
  for (let i = 0; i < 60; i++)
    feel = updateCameraFeel(feel, { heading: 0, speedRatio: 1, dt: 0.1 });
  close(feel.x, 54, 0.5);
  close(feel.y, 0, 1e-6);
  // Turning to starboard (clockwise on screen) swings the view that way.
  for (let i = 0; i < 60; i++)
    feel = updateCameraFeel(feel, {
      heading: 0,
      turnRate: 1.8,
      speedRatio: 1,
      dt: 0.1,
    });
  close(feel.y, 40, 0.5);
  close(feel.zoom, 1, 1e-6);
  for (let i = 0; i < 100; i++)
    feel = updateCameraFeel(feel, { storm: 1, dt: 0.1 });
  close(feel.zoom, 0.84, 0.01);
  close(feel.x, 0, 0.5);
  // Huge frames are capped, and reduced motion holds the camera still.
  const capped = updateCameraFeel(null, { heading: 0, speedRatio: 1, dt: 99 });
  assert.ok(capped.x < 54);
  assert.deepEqual(updateCameraFeel(feel, { reducedMotion: true }), {
    x: 0,
    y: 0,
    zoom: 1,
    turn: 0,
  });
  assert.deepEqual(updateCameraFeel(null), { x: 0, y: 0, zoom: 1, turn: 0 });
  assert.equal(
    updateCameraFeel(null, { dt: "x", speedRatio: "y", storm: "z" }).zoom,
    1,
  );
});

test("impacts shake the view, hold the action briefly and settle", () => {
  const rest = createImpactState();
  assert.deepEqual(impactShake(rest, 100), { x: 0, y: 0 });
  assert.deepEqual(impactShake(null, 100), { x: 0, y: 0 });
  let state = addImpact(rest, 0.8, { hitstop: 0.08 });
  assert.equal(state.trauma, 0.8);
  assert.equal(state.hitstop, 0.08);
  const shake = impactShake(state, 1234);
  assert.ok(Math.hypot(shake.x, shake.y) > 0);
  assert.ok(Math.abs(shake.x) <= 0.64 * 14 + 1e-9);
  assert.deepEqual(impactShake(state, 1234, { reducedMotion: true }), {
    x: 0,
    y: 0,
  });
  assert.deepEqual(impactShake(state, "x"), impactShake(state, 0));
  // Trauma stacks up to 1; hit-stop keeps the longer hold and is capped.
  state = addImpact(state, 0.6, { hitstop: 9 });
  assert.equal(state.trauma, 1);
  assert.equal(state.hitstop, 0.2);
  assert.equal(addImpact(null, "x").trauma, 0);
  assert.equal(addImpact(rest, 0.1, { hitstop: "x" }).hitstop, 0);
  let tick = tickImpact(state, 0.1);
  assert.equal(tick.held, true);
  close(tick.state.hitstop, 0.1);
  tick = tickImpact(tick.state, 0.2);
  assert.equal(tick.held, true);
  assert.equal(tick.state.hitstop, 0);
  tick = tickImpact(tick.state, 1);
  assert.equal(tick.held, false);
  assert.equal(tick.state.trauma, 0);
  assert.deepEqual(tickImpact(tick.state, "x").state, tick.state);
});

test("a grounding hits harder the more way the ship carried into it", () => {
  assert.equal(groundingImpact(10, 175), null);
  assert.equal(groundingImpact(50, 0), null);
  const gentle = groundingImpact(40, 175);
  assert.equal(gentle.hitstop, 0);
  const hard = groundingImpact(175, 175);
  assert.ok(hard.trauma > gentle.trauma);
  assert.ok(hard.hitstop > 0.05 && hard.hitstop <= 0.1);
  assert.ok(groundingImpact(9999, 175).trauma <= 0.85);
});
