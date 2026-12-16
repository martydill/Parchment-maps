import test from "node:test";
import assert from "node:assert/strict";
import { createWorldLayerCache } from "../src/world-layer-cache.js";
import { createRenderCadence } from "../src/core/render-quality.js";

function recordingContext(transform) {
  const calls = [];
  const states = [];
  const context = {
    calls,
    canvas: null,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    imageSmoothingEnabled: true,
    imageSmoothingQuality: "low",
    transform,
    getTransform() {
      return this.transform;
    },
    setTransform(...args) {
      calls.push(["setTransform", ...args]);
    },
    clearRect(...args) {
      calls.push(["clearRect", ...args]);
    },
    drawImage(image, ...args) {
      calls.push(["drawImage", image, ...args, this.globalAlpha]);
    },
    save() {
      states.push(this.globalAlpha);
    },
    restore() {
      this.globalAlpha = states.pop();
    },
  };
  return context;
}

function setup(t, cacheOptions = {}) {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const canvas = { width: 0, height: 0 };
      canvas.context = recordingContext();
      canvas.getContext = () => canvas.context;
      canvases.push(canvas);
      return canvas;
    },
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  const cache = createWorldLayerCache({ padding: 50, ...cacheOptions });
  const target = recordingContext({ a: 2, b: 0, c: 0, d: 1.5, e: 400, f: 300 });
  const views = [];
  const draw = (options = {}) => {
    const repainted = cache.draw(target, {
      zoom: 1,
      vw: 800,
      vh: 600,
      paint: (layer, view) => {
        views.push(view);
        layer.drawImage("art", 0, 0);
      },
      ...options,
    });
    return { repainted, blit: target.calls.at(-1) };
  };
  return { cache, target, canvases, views, draw };
}

test("a cached layer paints once through the target transform and copies on whole pixels", (t) => {
  const env = setup(t);
  env.target.globalAlpha = 0.6;
  const first = env.draw();
  assert.equal(first.repainted, true);
  const [canvas] = env.canvases;
  // Device pixels: an 800×600 CSS view at a pixel ratio of two, plus margins.
  assert.equal(canvas.width, 1800);
  assert.equal(canvas.height, 1400);
  assert.deepEqual(canvas.context.calls[0], ["setTransform", 1, 0, 0, 1, 0, 0]);
  assert.deepEqual(canvas.context.calls[1], ["clearRect", 0, 0, 1800, 1400]);
  assert.deepEqual(
    canvas.context.calls[2],
    ["setTransform", 2, 0, 0, 1.5, 500, 400],
    "the world is painted where the target would put it, plus the margin",
  );
  assert.deepEqual(canvas.context.calls[3], ["drawImage", "art", 0, 0, 0.6]);
  assert.deepEqual(env.views[0], { vw: 900, vh: 700 }, "culling covers it");
  assert.deepEqual(first.blit, [
    "drawImage",
    canvas,
    -100,
    -100,
    1800,
    1400,
    1,
  ]);
  assert.deepEqual(env.target.calls.at(-2), ["setTransform", 1, 0, 0, 1, 0, 0]);
  assert.equal(env.target.globalAlpha, 0.6, "the target's alpha is restored");

  assert.equal(env.draw().repainted, false, "a still view reuses the image");
  env.target.transform = { ...env.target.transform, e: 410.4, f: 290.6 };
  const panned = env.draw();
  assert.equal(panned.repainted, false);
  assert.deepEqual(panned.blit.slice(2, 4), [-90, -109]);
  assert.equal(env.canvases.length, 1);
});

test("a cached layer repaints for pans past its margin and for any change of projection", (t) => {
  const env = setup(t);
  env.draw();
  const base = env.target.transform;
  const changes = [
    () => (env.target.transform = { ...base, e: base.e + 101 }),
    () => (env.target.transform = { ...base, f: base.f - 101 }),
    () => (env.target.transform = { ...base, a: 2.2 }),
    () => (env.target.transform = { ...base, d: 1.2 }),
    () => (env.target.transform = { ...base, b: 0.1 }),
    () => (env.target.transform = { ...base, c: 0.1 }),
    () => (env.target.globalAlpha = 0.5),
  ];
  for (const change of changes) {
    env.target.transform = base;
    env.target.globalAlpha = 1;
    env.draw();
    change();
    assert.equal(env.draw().repainted, true);
  }
  env.target.transform = base;
  env.target.globalAlpha = 1;
  env.draw();
  assert.equal(env.draw({ vw: 801 }).repainted, true, "a resize repaints");
  assert.equal(env.draw({ key: "dusk" }).repainted, true, "a key repaints");
  assert.equal(env.draw({ key: "dusk" }).repainted, false);
  env.cache.invalidate();
  assert.equal(env.draw({ key: "dusk" }).repainted, true);
  assert.equal(env.canvases.length, 1, "the canvas is reused");
});

test("opacity fades the composite without repainting the image", (t) => {
  const env = setup(t);
  env.target.globalAlpha = 0.6;
  env.draw({ opacity: 0.25 });
  const faded = env.draw({ opacity: 0.75 });
  assert.equal(faded.repainted, false);
  assert.equal(faded.blit.at(-1), 0.75);
  assert.equal(env.target.globalAlpha, 0.6, "the target's alpha is restored");
});

test("soft layers use fewer pixels and scale up without snapping", (t) => {
  const env = setup(t);
  env.target.transform = { a: 2, b: 0, c: 0, d: 1.5, e: 400.25, f: 300 };
  const { blit } = env.draw({ resolution: 1 });
  const [canvas] = env.canvases;
  assert.equal(canvas.width, 900);
  assert.equal(canvas.height, 700);
  assert.deepEqual(canvas.context.calls[2], [
    "setTransform",
    1,
    0,
    0,
    0.75,
    250.125,
    200,
  ]);
  env.target.transform = { ...env.target.transform, e: 410.5 };
  const panned = env.draw({ resolution: 1 });
  assert.equal(panned.repainted, false);
  assert.deepEqual(panned.blit.slice(2, 6), [-89.75, -100, 1800, 1400]);
  assert.deepEqual(blit.slice(2, 6), [-100, -100, 1800, 1400]);
  // A resolution above the device's is no sharper than the device.
  env.draw({ resolution: 3 });
  assert.equal(canvas.width, 1800);
});

test("a cadence refreshes moving artwork, and changes reset it at once", (t) => {
  const env = setup(t);
  const cadence = createRenderCadence(1000 / 30, Infinity);
  const frame = (time, options = {}) =>
    env.draw({ cadence, time, drift: "calm", ...options }).repainted;
  assert.equal(frame(1000), true);
  assert.equal(frame(1016), false, "between refreshes the image is reused");
  assert.equal(frame(1034), true, "the interval repaints it");
  assert.equal(frame(1040, { key: "dusk" }), true, "a key change repaints");
  env.target.transform = { ...env.target.transform, e: 600 };
  assert.equal(frame(1045, { key: "dusk" }), true, "so does a long pan");
  // On a frozen clock, only a change of the drifting inputs repaints.
  assert.equal(frame(0, { key: "dusk" }), true);
  assert.equal(frame(0, { key: "dusk" }), false);
  assert.equal(frame(0, { key: "dusk", drift: "squall" }), true);
});

test("a scale-tolerant layer stretches through a gentle zoom, then repaints once settled", (t) => {
  const env = setup(t, { scaleTolerance: 0.1, settleDraws: 3 });
  const zoomTo = (factor) => {
    env.target.transform = {
      a: 2 * factor,
      b: 0,
      c: 0,
      d: 1.5 * factor,
      e: 400,
      f: 300,
    };
    return env.draw({ zoom: factor });
  };
  assert.equal(zoomTo(1).repainted, true);
  const [canvas] = env.canvases;
  // Zooming in 5% scales the image about the world origin; no repaint.
  const closer = zoomTo(1.05);
  assert.equal(closer.repainted, false);
  assert.equal(closer.blit[1], canvas);
  for (const [actual, expected] of closer.blit
    .slice(2, 6)
    .map((value, index) => [value, [-125, -120, 1890, 1470][index]]))
    assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);
  // Zooming out a little still covers the view.
  assert.equal(zoomTo(0.95).repainted, false);
  // Held still, the zoom settles and repaints sharp, then copies again.
  assert.equal(zoomTo(0.95).repainted, false);
  assert.equal(zoomTo(0.95).repainted, false);
  const settled = zoomTo(0.95);
  assert.equal(settled.repainted, true);
  assert.deepEqual(settled.blit.slice(2, 6), [-100, -100, 1800, 1400]);
  assert.equal(zoomTo(0.95).repainted, false);
  // Past the tolerance, or once the stretched image would leave a gap at the
  // edge of the view, the layer repaints at once.
  assert.equal(zoomTo(1.2).repainted, true);
  assert.equal(zoomTo(1.2 * 0.92).repainted, true);
  assert.equal(env.canvases.length, 1);
});

test("a scale-tolerant layer still repaints for rotation, keys and resizes", (t) => {
  const env = setup(t, { scaleTolerance: 0.1 });
  env.draw();
  env.target.transform = { ...env.target.transform, a: 2.1, b: 0.1 };
  assert.equal(env.draw({ zoom: 1.05 }).repainted, true);
  env.target.transform = { a: 2.1, b: 0, c: 0, d: 1.575, e: 400, f: 300 };
  assert.equal(env.draw({ zoom: 1.05 }).repainted, true, "unchanged b now");
  env.target.transform = { a: 2, b: 0, c: 0, d: 1.5, e: 400, f: 300 };
  assert.equal(env.draw({ key: "dusk" }).repainted, true);
  env.target.transform = { a: 2.1, b: 0, c: 0, d: 1.575, e: 400, f: 300 };
  assert.equal(env.draw({ zoom: 1.05, vw: 820 }).repainted, true);
});
