import assert from "node:assert/strict";
import test from "node:test";
import { createDepthRendering } from "../src/depth-rendering.js";
import { sceneLighting } from "../src/core/lighting.js";
import { MAP_TILT_COS } from "../src/core/projection.js";

test("the distance wash preserves a transparent, projected focus and reuses its surface", () => {
  const originalDocument = globalThis.document;
  const transforms = [];
  const stops = [];
  const gradients = [];
  const copies = [];
  const states = [];
  const wash = {
    globalCompositeOperation: "source-over",
    setTransform: (...args) => transforms.push(args),
    clearRect() {},
    fillRect() {},
    drawImage: (...args) => copies.push(args),
    createRadialGradient(...args) {
      gradients.push(args);
      return { addColorStop: (...stop) => stops.push(stop) };
    },
    save() {
      states.push(this.globalCompositeOperation);
    },
    restore() {
      this.globalCompositeOperation = states.pop();
    },
  };
  const layer = { getContext: () => wash };
  let allocations = 0;
  globalThis.document = {
    createElement: () => {
      allocations++;
      return layer;
    },
  };
  try {
    const renderer = createDepthRendering();
    const blits = [];
    let depth = 0;
    const c = {
      canvas: { width: 1282, height: 962 },
      save() {
        depth++;
      },
      restore() {
        depth--;
      },
      drawImage: (...args) => blits.push(args),
    };
    const options = {
      width: 641,
      height: 481,
      zoom: 1,
      ship: { x: -20, y: 150 },
      lighting: sceneLighting(),
    };
    renderer.draw(c, options);
    assert.equal(layer.width, Math.ceil(641 * 0.3));
    assert.equal(layer.height, Math.ceil(481 * 0.3));
    assert.deepEqual(copies[0], [c.canvas, 0, 0, layer.width, layer.height]);
    assert.deepEqual(blits[0], [layer, 0, 0, 641, 481]);
    assert.equal(c.imageSmoothingEnabled, true);
    assert.equal(
      c.imageSmoothingQuality,
      "low",
      "blurred pigment uses inexpensive upscaling",
    );
    assert.deepEqual(transforms[1], [0.3, 0, 0, 0.3 * MAP_TILT_COS, -6, 45]);
    assert.equal(
      gradients[0][2],
      230,
      "the immediate coast is excluded from the wash",
    );
    assert.deepEqual(stops[0], [0, "rgba(0,0,0,1)"]);
    assert.deepEqual(stops.at(-1), [1, "rgba(0,0,0,0)"]);
    assert.equal(wash.globalCompositeOperation, "source-over");
    renderer.draw(c, {
      ...options,
      width: 390,
      height: 844,
      maskScale: 0.2,
      zoom: 0.4,
      ship: { x: 195, y: 422 },
      lighting: sceneLighting(0),
    });
    assert.equal(layer.width, 78);
    assert.equal(layer.height, 169);
    assert.equal(wash.filter, "none");
    assert.equal(gradients[1][2], 110);
    assert.equal(allocations, 1);
    assert.equal(depth, 0);
    assert.equal(states.length, 0);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("the distance wash limits scene copies while refreshing view changes", (t) => {
  const originalDocument = globalThis.document;
  let copies = 0;
  let blits = 0;
  const wash = new Proxy(
    {
      drawImage() {
        copies++;
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
    },
    { get: (target, key) => target[key] ?? (() => {}) },
  );
  globalThis.document = {
    createElement: () => ({ getContext: () => wash }),
  };
  t.after(() => {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  });
  const renderer = createDepthRendering();
  const target = {
    canvas: {},
    save() {},
    restore() {},
    drawImage() {
      blits++;
    },
  };
  const frame = {
    width: 800,
    height: 600,
    zoom: 1,
    camera: { x: 100, y: 200 },
    ship: { x: 400, y: 300 },
    lighting: sceneLighting(0),
    time: 1000,
  };
  renderer.draw(target, frame);
  frame.time = 1016;
  frame.camera.x++;
  frame.ship.x++;
  frame.ship.y++;
  renderer.draw(target, frame);
  assert.equal(copies, 1, "a nearby frame reuses the scene copy");
  assert.equal(blits, 2, "the wash remains visible on every frame");
  frame.time = 1034;
  renderer.draw(target, frame);
  assert.equal(copies, 2, "the moving background updates at 30 Hz");
  for (const change of [
    () => (frame.camera.x += 2.1),
    () => (frame.camera.y += 3 / MAP_TILT_COS),
    () => (frame.camera.x -= 5000),
    () => frame.width++,
    () => frame.height++,
    () => (frame.zoom = 0.7),
    () => (frame.maskScale = 0.2),
    () => (frame.ship.x += 2.1),
    () => (frame.ship.y += 2.1),
    () => (frame.time = 0),
  ]) {
    const before = copies;
    frame.time++;
    change();
    renderer.draw(target, frame);
    assert.equal(copies, before + 1, "changed scenes update immediately");
  }
  // Twilight changes the light a little on every frame; it waits for the
  // 30 Hz refresh instead of recopying the scene on each one.
  frame.lighting = sceneLighting(0.73);
  frame.time += 16;
  renderer.draw(target, frame);
  const settled = copies;
  frame.lighting = sceneLighting(0.74, 1);
  frame.time += 16;
  renderer.draw(target, frame);
  assert.equal(copies, settled, "drifting light waits for the interval");
  frame.time += 18;
  renderer.draw(target, frame);
  assert.equal(copies, settled + 1, "the interval picks up the new light");
});
