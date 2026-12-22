import assert from "node:assert/strict";
import test from "node:test";
import { createNotices } from "../src/ui/notices.js";

function fakeElement() {
  const classes = new Set();
  return {
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
    },
    dataset: {},
    style: {},
    textContent: "",
    offsetWidth: 0,
    offsetHeight: 20,
  };
}

function notices() {
  let clock = 0;
  const element = fakeElement();
  const api = createNotices({
    element,
    document: { getElementById: () => null },
    now: () => clock,
    panelIds: ["portPanel"],
  });
  return { api, element, advance: (ms) => (clock += ms) };
}

test("a delivery is held against routine news, which follows it", () => {
  const { api, element, advance } = notices();
  api.showMessage("2 contracts delivered. Earned 40 crowns.", 2);
  assert.equal(element.dataset.kind, "delivery");
  advance(100);
  api.showMessage("PORT NEWS: grain is dear.");
  assert.match(element.textContent, /delivered/);
  api.tickNotices(2.1);
  assert.equal(element.textContent, "PORT NEWS: grain is dear.");
  assert.ok(element.classList.contains("show"));
  api.tickNotices(3);
  assert.equal(element.classList.contains("show"), false);
});

test("queued notices show in turn, and hiding clears the timer", () => {
  const { api, element } = notices();
  api.showMessage("Under way.", 1);
  api.queueNotice("Dawn at sea.", 1);
  api.tickNotices(0.5);
  assert.equal(element.textContent, "Under way.");
  api.hideMessage();
  assert.equal(element.classList.contains("show"), false);
  api.tickNotices(0.01);
  assert.equal(element.textContent, "Dawn at sea.");
  assert.equal(api.openNoticePanel(), null);
});

test("an open panel moves the whole notice stack, not the notice alone", (t) => {
  globalThis.getComputedStyle = () => ({ display: "grid" });
  t.after(() => delete globalThis.getComputedStyle);
  const element = fakeElement();
  const stack = { style: {}, offsetHeight: 40 };
  const panel = {
    hidden: false,
    getClientRects: () => [{}],
    querySelector: () => null,
    firstElementChild: {
      getBoundingClientRect: () => ({ top: 200, bottom: 700 }),
    },
  };
  const api = createNotices({
    element,
    stack,
    document: { getElementById: (id) => (id === "portPanel" ? panel : null) },
    now: () => 0,
    viewHeight: () => 800,
    panelIds: ["portPanel"],
  });
  api.showMessage("Under way.");
  assert.equal(stack.style.bottom, "auto");
  assert.equal(stack.style.top, "80px");
  assert.equal(element.style.top, undefined);
});

test("standing sea conditions alone move the stack clear of a panel", (t) => {
  globalThis.getComputedStyle = () => ({ display: "grid" });
  t.after(() => delete globalThis.getComputedStyle);
  const element = fakeElement();
  let cards = [{ closest: () => null }];
  const stack = {
    style: {},
    offsetHeight: 40,
    querySelectorAll: () => cards,
  };
  const panel = {
    hidden: false,
    getClientRects: () => [{}],
    querySelector: () => null,
    firstElementChild: {
      getBoundingClientRect: () => ({ top: 200, bottom: 700 }),
    },
  };
  const api = createNotices({
    element,
    stack,
    document: { getElementById: (id) => (id === "portPanel" ? panel : null) },
    now: () => 0,
    viewHeight: () => 800,
    panelIds: ["portPanel"],
  });
  // No passing notice: the condition card is placed on the next tick.
  api.tickNotices(0.016);
  assert.equal(stack.style.bottom, "auto");
  assert.equal(stack.style.top, "80px");
  // Within the placement interval nothing is measured again.
  stack.style.top = "1px";
  api.tickNotices(0.05);
  assert.equal(stack.style.top, "1px");
  // A hidden card (the rail is hidden) leaves the stack at rest.
  cards = [{ closest: () => ({ hidden: true }) }];
  api.tickNotices(0.2);
  assert.equal(stack.style.top, "");
  assert.equal(stack.style.bottom, "");
});

test("a notice rises above the duel's controls and settles once they go", () => {
  const element = fakeElement();
  const stack = { style: {}, offsetHeight: 40, querySelectorAll: () => [] };
  let controls = { getBoundingClientRect: () => ({ top: 690 }) };
  const api = createNotices({
    element,
    stack,
    document: { getElementById: () => null },
    now: () => 0,
    viewHeight: () => 800,
    panelIds: ["portPanel"],
    floorControls: () => controls,
  });
  api.showMessage("CLEAR FOR ACTION · bring a battery to bear", 3.5);
  assert.equal(stack.style.bottom, "122px");
  controls = null;
  api.tickNotices(0.2);
  assert.equal(stack.style.bottom, "");
});

test("in a full-screen harbor a notice too tall for the header rests above the footer and any card", (t) => {
  globalThis.getComputedStyle = () => ({ display: "grid" });
  t.after(() => delete globalThis.getComputedStyle);
  const element = fakeElement();
  const stack = { style: {}, offsetHeight: 60 };
  const box = (top, bottom, extra = {}) => ({
    getBoundingClientRect: () => ({
      top,
      bottom,
      height: bottom - top,
      ...extra,
    }),
  });
  const footer = box(337, 390);
  const header = box(0, 52, { left: 0, right: 844 });
  const identity = box(10, 42);
  const stats = box(4, 48, { left: 560 });
  const panel = {
    hidden: false,
    getClientRects: () => [{}],
    querySelector: (selector) =>
      selector === ".port-header"
        ? {
            ...header,
            querySelector: (s) => (s === ".port-identity" ? identity : stats),
          }
        : selector === ".departure-bar"
          ? footer
          : null,
    firstElementChild: box(0, 390),
  };
  const banner = { hidden: false, ...box(230, 330) };
  const api = createNotices({
    element,
    stack,
    document: {
      getElementById: (id) => (id === "portPanel" ? panel : null),
      createRange: () => ({
        selectNodeContents() {},
        getBoundingClientRect: () => ({ right: 220 }),
      }),
    },
    now: () => 0,
    viewHeight: () => 390,
    panelIds: ["portPanel"],
    panelOverlays: () => [banner, null],
  });
  // The gap between name and purse is wide enough, but the notice wraps
  // taller than the 52px header there, so it is not left over the tabs.
  api.showMessage("Urgent dispatch delivered. Earned 92 crowns.");
  assert.equal(stack.style.maxWidth, "");
  assert.equal(stack.style.left, "");
  assert.equal(stack.style.top, `${230 - 60 - 6}px`);
  // Once the milestone card has gone, it rests on the departure bar.
  banner.hidden = true;
  api.tickNotices(0.3);
  assert.equal(stack.style.top, `${337 - 60 - 6}px`);
  // A notice that fits the header stays in its gap.
  stack.offsetHeight = 40;
  api.tickNotices(0.3);
  assert.notEqual(stack.style.left, "");
  assert.equal(stack.style.top, `${(52 - 40) / 2}px`);
});
