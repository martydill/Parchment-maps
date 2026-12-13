import assert from "node:assert/strict";
import test from "node:test";
import { createSailFeel } from "../src/game/sail-feel.js";
import { pointOfSail } from "../src/core/sail-trim.js";

function feel({
  reduced = false,
  storm = 0,
  roughness = 0,
  title = false,
} = {}) {
  const log = { cues: [], messages: [] };
  const camera = { x: 0, y: 0, zoom: 1 };
  const session = {};
  const ship = { angle: 0, speed: 175, maxSpeed: 175 };
  const sailFeel = createSailFeel({
    camera,
    currentStormArc: () => ({ build: storm }),
    currentWeather: () => ({ roughness }),
    encounterTitleShowing: () => title,
    playCue: (name) => log.cues.push(name),
    reducedMotion: { matches: reduced },
    restingZoom: () => 1.2,
    session,
    ship,
    showMessage: (text) => log.messages.push(text),
  });
  return { sailFeel, camera, session, ship, log };
}

test("the camera leads the bow and storms pull the zoom back", () => {
  const { sailFeel, camera } = feel({ storm: 1 });
  assert.equal(sailFeel.zoomFactor(), 1);
  let lead;
  for (let i = 0; i < 200; i++) lead = sailFeel.followCamera(0, 0.1);
  assert.ok(lead.x > 50);
  assert.ok(sailFeel.zoomFactor() < 0.86);
  assert.ok(Math.abs(camera.zoom - 1.2 * sailFeel.zoomFactor()) < 1e-9);
  // Rough water alone also counts as heavy weather.
  const rough = feel({ roughness: 0.9 });
  for (let i = 0; i < 200; i++) rough.sailFeel.followCamera(0, 0.1);
  assert.ok(rough.sailFeel.zoomFactor() < 0.86);
  const still = feel({ reduced: true, storm: 1 });
  assert.deepEqual(still.sailFeel.followCamera(2, 0.1), {
    x: 0,
    y: 0,
    zoom: 1,
    turn: 0,
  });
});

test("impacts hold the action, shake the view and sound a grounding", () => {
  const { sailFeel, log } = feel();
  assert.deepEqual(sailFeel.shakeOffset(500), { x: 0, y: 0 });
  sailFeel.onImpact(0.8, 0.08, "grounding");
  assert.deepEqual(log.cues, ["aground"]);
  const shake = sailFeel.shakeOffset(500);
  assert.ok(Math.hypot(shake.x, shake.y) > 0);
  assert.equal(sailFeel.tick(1 / 60), true);
  for (let i = 0; i < 10; i++) sailFeel.tick(1 / 60);
  assert.equal(sailFeel.tick(1 / 60), false);
  // Without a kind it is a plain hit: no grounding cue.
  sailFeel.onImpact(0.3);
  assert.deepEqual(log.cues, ["aground"]);
  // Reduced motion keeps the knock but never freezes the action.
  const calm = feel({ reduced: true });
  calm.sailFeel.onImpact(1, 0.1, "storm");
  assert.equal(calm.sailFeel.tick(1 / 60), false);
  assert.deepEqual(calm.sailFeel.shakeOffset(500), { x: 0, y: 0 });
  // Automated voyages stay deterministic and quiet.
  const auto = feel();
  auto.session.automation = {};
  auto.sailFeel.onImpact(1, 0.1, "grounding");
  auto.sailFeel.onSailEvent({ type: "caught" });
  assert.equal(auto.sailFeel.tick(1 / 60), false);
  assert.deepEqual(auto.log, { cues: [], messages: [] });
});

test("tacks, gybes and irons get a sound and a word from the crew, rarely", () => {
  const { sailFeel, log } = feel();
  sailFeel.onSailEvent({ type: "tack", clean: true });
  sailFeel.onSailEvent({ type: "tack", clean: true });
  assert.deepEqual(log.cues, ["sails", "sails"]);
  assert.equal(log.messages.length, 1);
  assert.match(log.messages[0], /^Smartly tacked/);
  sailFeel.onSailEvent({ type: "caught" });
  sailFeel.onSailEvent({ type: "caught" });
  assert.equal(log.messages.length, 2);
  assert.match(log.messages[1], /^IN IRONS/);
  // An untidy tack and bearing away say nothing.
  sailFeel.onSailEvent({ type: "tack", clean: false });
  sailFeel.onSailEvent({ type: "fell-off" });
  assert.equal(log.messages.length, 2);
  // The lines come back after a long spell.
  for (let i = 0; i < 250; i++) sailFeel.tick(1);
  sailFeel.onSailEvent({ type: "caught" });
  assert.equal(log.messages.length, 3);
  // A hard gybe knocks the view; a soft one only sounds.
  sailFeel.onSailEvent({ type: "gybe", hard: false });
  assert.deepEqual(sailFeel.shakeOffset(700), { x: 0, y: 0 });
  sailFeel.onSailEvent({ type: "gybe", hard: true });
  const shake = sailFeel.shakeOffset(700);
  assert.ok(Math.hypot(shake.x, shake.y) > 0);
  // A title card on screen holds the words back.
  const titled = feel({ title: true });
  titled.sailFeel.onSailEvent({ type: "caught" });
  titled.sailFeel.onSailEvent({ type: "tack", clean: true });
  assert.deepEqual(titled.log.messages, []);
});

test("the hull's presentation follows the point of sail while she moves", () => {
  const { sailFeel, session, ship } = feel();
  assert.equal(sailFeel.presentation(true), null);
  session.sailTrim = pointOfSail(Math.PI / 2, 0, { windStrength: 0.2 });
  assert.equal(sailFeel.presentation(false), null);
  const look = sailFeel.presentation(true);
  assert.ok(look.heel < 0 && look.spray > 0);
  ship.maxSpeed = 0;
  assert.equal(sailFeel.presentation(true).spray, 0);
  ship.maxSpeed = 0;
  sailFeel.followCamera(0, 0.1);
});
