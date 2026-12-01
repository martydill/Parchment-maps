import assert from "node:assert/strict";
import test from "node:test";

import { sceneLighting } from "../src/core/lighting.js";
import { paperLight } from "../src/core/paper-relief.js";
import { createPaperReliefRendering } from "../src/paper-relief-rendering.js";

function mockCanvas() {
  const calls = [];
  const state = [];
  const c = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalCompositeOperation: "source-over",
    save() {
      state.push(this.globalCompositeOperation);
    },
    restore() {
      this.globalCompositeOperation = state.pop();
    },
    createPattern(source, repeat) {
      calls.push(["pattern", repeat]);
      return {
        setTransform: (matrix) => calls.push(["patternScale", matrix.a]),
      };
    },
    createRadialGradient() {
      return { addColorStop: () => {} };
    },
    fillRect: (...args) => calls.push(["fillRect", ...args]),
    beginPath() {},
    moveTo: (x, y) => calls.push(["moveTo", x, y]),
    lineTo() {},
    arc: (x, y) => calls.push(["arc", x, y]),
    fill: () => calls.push(["fill"]),
    stroke() {
      calls.push(["stroke", c.globalCompositeOperation]);
    },
    roundRect: (x) => calls.push(["roundRect", x]),
    rect: (x) => calls.push(["rect", x]),
  };
  return { c, calls, depth: () => state.length };
}

let tileWrites = 0;
globalThis.DOMMatrix = class {
  scale(value) {
    return { a: value };
  }
};
globalThis.document = {
  createElement: () => ({
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: () => tileWrites++,
    }),
  }),
};

const renderer = createPaperReliefRendering({
  worldWidth: 4800,
  worldHeight: 3200,
});
const bounds = { left: 0, right: 4800, top: 0, bottom: 3200 };
const eye = { x: 400, y: 260, z: 600 };

test("paper relief bakes its tile once per light bucket and fills the view", () => {
  const before = tileWrites;
  const noon = paperLight(sceneLighting(0.5, 0, 1));
  const r = mockCanvas();
  renderer.draw(r.c, { light: noon, bounds, eye });
  renderer.draw(r.c, { light: noon, bounds, eye });
  assert.equal(tileWrites - before, 1);
  assert.ok(r.calls.some((call) => call[0] === "fillRect" && call[3] === 4800));
  const scale = r.calls.find((call) => call[0] === "patternScale")[1];
  assert.ok(
    Math.abs(4800 / (scale * 128) - Math.round(4800 / (scale * 128))) < 1e-9,
  );
  renderer.draw(r.c, {
    light: paperLight(sceneLighting(0.73, 0, 1)),
    bounds,
    eye,
  });
  assert.equal(tileWrites - before, 2);
  assert.equal(r.depth(), 0);
  assert.equal(r.c.globalCompositeOperation, "source-over");
});

test("folds and gilt repeat across wrapped world copies", () => {
  const noon = paperLight(sceneLighting(0.5, 0, 1));
  const single = mockCanvas();
  renderer.draw(single.c, { light: noon, bounds, eye, copies: [0] });
  const double = mockCanvas();
  renderer.draw(double.c, { light: noon, bounds, eye, copies: [0, 4800] });
  const count = (r, name) => r.calls.filter((call) => call[0] === name).length;
  assert.equal(count(double, "moveTo"), count(single, "moveTo") * 2);
  assert.ok(count(single, "stroke") > 0);
  assert.ok(double.calls.some((call) => call[0] === "arc" && call[1] > 4800));
  assert.ok(single.calls.some((call) => call[0] === "roundRect"));
  assert.ok(
    single.calls.some((call) => call[0] === "stroke" && call[1] === "lighter"),
  );
});

test("relief is skipped when switched off or unlit, and old canvases use rect", () => {
  const noon = paperLight(sceneLighting(0.5, 0, 1));
  const r = mockCanvas();
  renderer.draw(r.c, { light: noon, bounds, eye, relief: 0 });
  renderer.draw(r.c, { light: { ...noon, intensity: 0 }, bounds, eye });
  renderer.draw(r.c, { light: null, bounds, eye });
  assert.deepEqual(r.calls, []);
  const legacy = mockCanvas();
  legacy.c.roundRect = undefined;
  renderer.draw(legacy.c, { light: noon, bounds, eye });
  assert.ok(legacy.calls.some((call) => call[0] === "rect"));
  assert.ok(!legacy.calls.some((call) => call[0] === "roundRect"));
  const noGilt = mockCanvas();
  renderer.draw(noGilt.c, { light: noon, bounds });
  assert.ok(!noGilt.calls.some((call) => call[0] === "arc"));
});
