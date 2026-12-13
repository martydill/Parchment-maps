// Season days follow the 48-day year: summer 13, autumn 25, winter 37.
import test from "node:test";
import assert from "node:assert/strict";
import { createChartSprayRendering } from "../src/chart-spray-rendering.js";
import { createSeaIceRendering } from "../src/sea-ice-rendering.js";
import { createMountainShadowRendering } from "../src/mountain-shadow-rendering.js";
import { sceneLighting } from "../src/core/lighting.js";
import { LAND_NAMES } from "../src/names.js";
import { MAP_TILT_COS } from "../src/core/projection.js";

function recorder() {
  const calls = [];
  const stack = [];
  const c = new Proxy(
    {
      globalAlpha: 0.8,
      transform: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
      getTransform() {
        return this.transform;
      },
    },
    {
      get(target, key) {
        if (key in target) return target[key];
        if (key === "save") return () => stack.push({ alpha: c.globalAlpha });
        if (key === "restore")
          return () => {
            c.globalAlpha = stack.pop().alpha;
          };
        if (key === "createLinearGradient")
          return () => ({ addColorStop() {} });
        return (...args) => calls.push({ key, args, alpha: c.globalAlpha });
      },
    },
  );
  return { c, calls };
}

function withCanvases(callback) {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const canvas = {
        getContext: () => canvas.recorder.c,
        recorder: recorder(),
      };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    callback(canvases);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

const world = { w: 1000, h: 600 };
const lands = [
  {
    name: LAND_NAMES.rimevault,
    poly: [
      [300, 200],
      [500, 200],
      [500, 400],
      [300, 400],
    ],
  },
];
const options = {
  camera: { x: 400, y: 300, zoom: 1 },
  vw: 800,
  vh: 600,
  day: 42,
  time: 1000,
};

test("spray needs a grade IV tempest, remains on the paper while drying, and respects quality", () => {
  const renderer = createChartSprayRendering();
  const output = recorder();
  renderer.update(1, { stage: "brewing", grade: 4 });
  renderer.update(1, { stage: "tempest", grade: 3 });
  renderer.draw(output.c, options);
  assert.equal(output.calls.length, 0);
  renderer.update(1, { stage: "tempest", grade: 4 });
  renderer.draw(output.c, options);
  assert.ok(output.calls.some((call) => call.key === "fill"));
  assert.equal(output.c.globalAlpha, 0.8);
  const low = recorder();
  renderer.draw(low.c, { ...options, particleScale: 0.45 });
  assert.ok(low.calls.length < output.calls.length);
  renderer.update(20, { stage: "afterglow", grade: 1 });
  const marks = recorder();
  renderer.draw(marks.c, options);
  assert.ok(marks.calls.some((call) => call.key === "stroke"));
  assert.ok(!marks.calls.some((call) => call.key === "fill"));
  assert.ok(marks.calls.flatMap((call) => call.args).every(Number.isFinite));
});

test("winter rim and floe plates are cached, cull offscreen, and repeat across the meridian", () =>
  withCanvases((canvases) => {
    const renderer = createSeaIceRendering({
      world,
      lands,
      ports: [],
      biomeAt: () => "alpine",
    });
    const winter = recorder();
    renderer.draw(winter.c, options);
    const count = canvases.length;
    const images = winter.calls.filter((call) => call.key === "drawImage");
    assert.ok(images.length > 1);
    const again = recorder();
    renderer.draw(again.c, options);
    assert.equal(canvases.length, count);
    assert.deepEqual(again.calls, winter.calls);
    assert.equal(again.c.globalAlpha, 0.8);
    const seam = recorder();
    renderer.draw(seam.c, {
      ...options,
      camera: { ...options.camera, x: 1400 },
    });
    const wrapped = seam.calls.filter((call) => call.key === "drawImage");
    assert.equal(wrapped.length, images.length);
    assert.equal(wrapped[0].args[1], images[0].args[1] + world.w);
    const earlyWinter = recorder();
    renderer.draw(earlyWinter.c, { ...options, day: 37 });
    assert.equal(
      earlyWinter.calls.filter((call) => call.key === "drawImage").length,
      1,
      "frost precedes the pack ice",
    );
    const summer = recorder();
    renderer.draw(summer.c, { ...options, day: 13 });
    assert.equal(summer.calls.length, 0);
    assert.equal(renderer.at({ x: 100, y: 100 }, 13, 1000).exposure, 0);
    const floeDraw = winter.calls.find((call) => call.key === "translate");
    const position = { x: floeDraw.args[0], y: floeDraw.args[1] };
    assert.equal(renderer.at(position, 42, 1000).exposure, 1);
    assert.deepEqual(
      renderer.at({ ...position, x: position.x + world.w }, 42, 1000),
      renderer.at(position, 42, 1000),
    );
  }));

test("mountain shading paints sun buckets on first use and crossfades their cached images without repainting", () =>
  withCanvases((canvases) => {
    const terrainPlans = new Map([
      [
        0,
        {
          hills: [{ x: 350, y: 350, size: 14 }],
          ranges: [{ peaks: [{ x: 400, y: 300, size: 30 }] }],
        },
      ],
    ]);
    const renderer = createMountainShadowRendering({
      world,
      lands,
      terrainPlans,
      ports: [{ x: 450, y: 300 }],
    });
    assert.equal(canvases.length, 0, "nothing is painted before it is seen");
    // The world transform the game applies before drawing mountain shading.
    const draw = (lighting, camera = options.camera) => {
      const view = recorder();
      view.c.transform = {
        a: camera.zoom,
        b: 0,
        c: 0,
        d: camera.zoom * MAP_TILT_COS,
        e: options.vw / 2 - camera.x * camera.zoom,
        f: options.vh / 2 - camera.y * camera.zoom * MAP_TILT_COS,
      };
      renderer.draw(view.c, { ...options, camera, lighting });
      return view;
    };
    // Only the cached images clear themselves before painting.
    const isCache = (canvas) =>
      canvas.recorder.calls.some(({ key }) => key === "clearRect");
    const caches = () => canvases.filter(isCache);
    const plates = () => canvases.filter((canvas) => !isCache(canvas));
    const painted = (run) => {
      const marks = new Map(
        canvases.map((canvas) => [canvas, canvas.recorder.calls.length]),
      );
      const view = run();
      const draws = caches().flatMap((canvas) =>
        canvas.recorder.calls
          .slice(marks.get(canvas) ?? 0)
          .filter(({ key }) => key === "drawImage"),
      );
      const composites = view.calls.filter(({ key }) => key === "drawImage");
      return { view, draws, composites };
    };
    const night = draw(sceneLighting(0));
    assert.equal(night.calls.length, 0);
    assert.equal(canvases.length, 0, "a night view paints no plates");
    const distant = draw(sceneLighting(0.5), { x: 400, y: -1000, zoom: 1 });
    assert.equal(distant.calls.length, 0);
    assert.equal(canvases.length, 0, "an offscreen island paints no plates");
    const day = painted(() => draw(sceneLighting(0.5)));
    assert.equal(plates().length, 2, "midday paints its two sun buckets");
    assert.equal(caches().length, 2, "each bucket has its own image");
    assert.equal(day.draws.length, 2);
    assert.ok(
      day.draws.every(({ alpha }) => alpha === 0.8),
      "plates are painted at the view alpha",
    );
    assert.deepEqual(
      day.composites.map(({ alpha }) => alpha),
      [0.5, 0.5],
      "the view composites both images at their share of the mix",
    );
    assert.equal(day.view.c.globalAlpha, 0.8);
    const later = painted(() => draw(sceneLighting(0.55)));
    assert.equal(later.draws.length, 0, "a moving sun only fades the images");
    assert.equal(later.composites.length, 2);
    assert.ok(later.composites[0].alpha < 0.5);
    assert.ok(later.composites[1].alpha > 0.5);
    const dawn = painted(() => draw(sceneLighting(0.3)));
    assert.equal(dawn.draws.length, 1, "dawn keeps the shared bucket's image");
    assert.equal(plates().length, 3, "dawn reuses one bucket and adds one");
    assert.equal(caches().length, 2, "and hands it the spare image");
    draw(sceneLighting(0.5));
    assert.equal(plates().length, 3, "plates are never rebaked");
    const seam = painted(() =>
      draw(sceneLighting(0.5), { ...options.camera, x: 1400 }),
    );
    assert.equal(seam.draws[0].args[1], day.draws[0].args[1] + world.w);
    assert.equal(plates().length, 3, "another world copy reuses the plates");
  }));
