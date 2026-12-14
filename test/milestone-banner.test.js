import assert from "node:assert/strict";
import test from "node:test";
import {
  createMilestoneBanner,
  MILESTONE_BANNER_MS,
} from "../src/ui/milestone-banner.js";

function banner() {
  const listeners = {};
  const timers = new Map();
  let nextTimer = 1;
  const element = {
    hidden: true,
    offsetWidth: 0,
    addEventListener: (name, callback) => (listeners[name] = callback),
  };
  const titleElement = { textContent: "" };
  const detailElement = { textContent: "" };
  const api = createMilestoneBanner({
    element,
    titleElement,
    detailElement,
    setTimer: (callback, ms) => {
      const id = nextTimer++;
      timers.set(id, { callback, ms });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
  });
  return { api, element, titleElement, detailElement, listeners, timers };
}

test("a milestone shows its title card and hides after a spell", () => {
  const { api, element, titleElement, detailElement, timers } = banner();
  api.celebrate({ title: "First Delivery", detail: "Paid." });
  assert.equal(element.hidden, false);
  assert.equal(titleElement.textContent, "First Delivery");
  assert.equal(detailElement.textContent, "Paid.");
  assert.equal(timers.size, 1);
  const [{ callback, ms }] = timers.values();
  assert.equal(ms, MILESTONE_BANNER_MS);
  callback();
  assert.equal(element.hidden, true);
});

test("a click dismisses the card and clears its timer", () => {
  const { api, element, listeners, timers } = banner();
  api.celebrate({ title: "Trusted Carrier" });
  listeners.click();
  assert.equal(element.hidden, true);
  assert.equal(timers.size, 0);
});

test("a second milestone replaces the first and restarts the timer", () => {
  const { api, titleElement, detailElement, timers } = banner();
  api.celebrate({ title: "First Delivery", detail: "Paid." });
  api.celebrate({ title: "Trusted Carrier" });
  assert.equal(titleElement.textContent, "Trusted Carrier");
  assert.equal(detailElement.textContent, "");
  assert.equal(timers.size, 1);
});

test("no milestone shows nothing", () => {
  const { api, element, timers } = banner();
  api.celebrate(null);
  assert.equal(element.hidden, true);
  assert.equal(timers.size, 0);
});
