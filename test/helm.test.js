import assert from "node:assert/strict";
import test from "node:test";
import { helmAdvice, ON_COURSE_DEGREES } from "../src/core/helm.js";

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
