import assert from "node:assert/strict";
import test from "node:test";
import {
  createHarborPilot,
  helmAdvice,
  ON_COURSE_DEGREES,
  PILOT_CLEAR_DISTANCE,
  PILOT_POWER,
  PILOT_SECONDS,
  pilotStep,
} from "../src/core/helm.js";

const deg = (degrees) => (degrees * Math.PI) / 180;

test("helm advice says when the ship is on course", () => {
  const advice = helmAdvice(deg(90), deg(90 + ON_COURSE_DEGREES));
  assert.equal(advice.onCourse, true);
  assert.equal(advice.side, 0);
  assert.match(advice.text, /^on course/);
});

test("helm advice names the side and how hard to turn", () => {
  assert.deepEqual(helmAdvice(0, deg(30)), {
    side: 1,
    offBy: 30,
    onCourse: false,
    text: "ease right",
  });
  assert.equal(helmAdvice(0, deg(-30)).text, "ease left");
  assert.equal(helmAdvice(0, deg(90)).text, "turn right");
  assert.equal(helmAdvice(0, deg(-120)).text, "turn left");
  assert.equal(helmAdvice(0, deg(170)).text, "come about, hard right");
  assert.equal(helmAdvice(0, deg(-170)).text, "come about, hard left");
});

test("helm advice takes the short way round across the wrap", () => {
  const advice = helmAdvice(deg(170), deg(-170));
  assert.equal(advice.text, "ease right");
  assert.equal(advice.offBy, 20);
});

test("helm advice without a course gives no words", () => {
  for (const course of [undefined, NaN, Infinity]) {
    const advice = helmAdvice(0, course);
    assert.equal(advice.text, "");
    assert.equal(advice.onCourse, false);
  }
});

test("the harbor pilot steers along the course at half sail", () => {
  const pilot = createHarborPilot(10, 20);
  assert.deepEqual(pilot, { remaining: PILOT_SECONDS, fromX: 10, fromY: 20 });
  const idle = { active: false, desiredAngle: 0, power: 0 };
  const step = pilotStep(pilot, idle, { heading: 1.2, distance: 50, dt: 1 });
  assert.equal(step.released, null);
  assert.equal(step.pilot.remaining, PILOT_SECONDS - 1);
  assert.equal(step.input.active, true);
  assert.equal(step.input.desiredAngle, 1.2);
  assert.equal(step.input.power, PILOT_POWER);
  // The pilot never changes the input it was given.
  assert.equal(idle.active, false);
});

test("the captain's helm dismisses the pilot", () => {
  const input = { active: true, desiredAngle: 2, power: 1 };
  const step = pilotStep(createHarborPilot(0, 0), input, { heading: 0 });
  assert.equal(step.pilot, null);
  assert.equal(step.input, input);
  assert.equal(step.released, "captain");
});

test("the pilot hands over in the roads of the harbor she was bound for", () => {
  const idle = { active: false, desiredAngle: 0, power: 0 };
  const step = pilotStep(createHarborPilot(0, 0), idle, {
    heading: 0.5,
    distance: 40,
    dt: 1,
    arrived: true,
  });
  // She sails on the captain's own (idle) helm, so she can lose way and moor.
  assert.deepEqual(step, { pilot: null, input: idle, released: "arrived" });
  // The captain's own helm still counts first.
  const input = { active: true, desiredAngle: 2, power: 1 };
  assert.equal(
    pilotStep(createHarborPilot(0, 0), input, { heading: 0, arrived: true })
      .released,
    "captain",
  );
});

test("the pilot lets go once clear, out of time, or without a course", () => {
  const idle = { active: false };
  const pilot = createHarborPilot("x", null);
  assert.deepEqual([pilot.fromX, pilot.fromY], [0, 0]);
  assert.equal(
    pilotStep(pilot, idle, { heading: 0, distance: PILOT_CLEAR_DISTANCE })
      .released,
    "clear",
  );
  assert.equal(
    pilotStep(pilot, idle, { heading: 0, dt: PILOT_SECONDS }).released,
    "clear",
  );
  assert.equal(pilotStep(pilot, idle, { heading: NaN }).released, "course");
  // Clear of the harbor but mid-turn, the pilot keeps the wheel.
  const turning = pilotStep(pilot, idle, {
    heading: 0,
    shipAngle: Math.PI / 2,
    distance: PILOT_CLEAR_DISTANCE,
    dt: 1,
  });
  assert.equal(turning.released, null);
  assert.equal(turning.input.desiredAngle, 0);
  // Out of time, it lets go however she lies.
  assert.equal(
    pilotStep(pilot, idle, {
      heading: 0,
      shipAngle: Math.PI / 2,
      dt: PILOT_SECONDS,
    }).released,
    "clear",
  );
  const none = pilotStep(null, idle, { heading: 0 });
  assert.deepEqual(none, { pilot: null, input: idle, released: null });
  // A negative or bad dt never adds time.
  assert.equal(
    pilotStep(pilot, idle, { heading: 0, dt: -5 }).pilot.remaining,
    PILOT_SECONDS,
  );
  assert.equal(
    pilotStep(pilot, idle, { heading: 0, dt: "bad" }).pilot.remaining,
    PILOT_SECONDS,
  );
});
