import assert from "node:assert/strict";
import test from "node:test";
import { createCloudShadowRendering } from "../src/sunlight-rendering.js";
import { createMountainShadowRendering } from "../src/mountain-shadow-rendering.js";
import { planShoreline } from "../src/core/shoreline.js";
import { sceneLighting } from "../src/core/lighting.js";
import { MAP_TILT_COS } from "../src/core/projection.js";

function recorder() {
  const calls = [];
  const stack = [];
  const context = new Proxy(
    {
      globalAlpha: 0.8,
      globalCompositeOperation: "source-over",
      transform: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
      getTransform() {
        return this.transform;
      },
      save() {
        stack.push([this.globalAlpha, this.globalCompositeOperation]);
      },
      restore() {
        [this.globalAlpha, this.globalCompositeOperation] = stack.pop();
      },
      createRadialGradient(...args) {
        calls.push({ method: "radial", args });
        return {
          addColorStop: (...args) => calls.push({ method: "stop", args }),
        };
      },
      createLinearGradient(...args) {
        calls.push({ method: "linear", args });
        return {
          addColorStop: (...args) => calls.push({ method: "stop", args }),
        };
      },
    },
    {
      get(target, key) {
        return (
          target[key] ??
          ((...args) =>
            calls.push({
              method: key,
              args,
              alpha: target.globalAlpha,
              operation: target.globalCompositeOperation,
            }))
        );
      },
    },
  );
  return { context, calls };
}

// The world transform the game applies before drawing mountain shading.
function drawInView(renderer, c, options) {
  const { camera, vw, vh } = options;
  c.transform = {
    a: camera.zoom,
    b: 0,
    c: 0,
    d: camera.zoom * MAP_TILT_COS,
    e: vw / 2 - camera.x * camera.zoom,
    f: vh / 2 - camera.y * camera.zoom * MAP_TILT_COS,
  };
  renderer.draw(c, options);
}

// Mountain shading paints its plates into cached images (one per sun bucket
// on show), which alone clear themselves before painting.
const isCache = (canvas) =>
  canvas.calls.some((call) => call.method === "clearRect");

function withCanvases(run) {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const { context, calls } = recorder();
      const canvas = { getContext: () => context, calls };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    run(canvases);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

test("cloud stamps are baked once, cull distant patches, cover repeated worlds, and restore canvas state", () =>
  withCanvases((canvases) => {
    const renderer = createCloudShadowRendering({ w: 4800, h: 3200 });
    const { context: c, calls } = recorder();
    const options = {
      camera: { x: 2400, y: 1600, zoom: 1 },
      vw: 10000,
      vh: 6400,
      time: 1000,
      lighting: sceneLighting(),
    };
    renderer.draw(c, { ...options, reducedMotion: true });
    assert.equal(canvases.length, 0);
    renderer.draw(c, options);
    assert.equal(canvases.length, 1);
    assert.equal(
      canvases[0].calls.filter((call) => call.method === "radial").length,
      5,
    );
    const draws = calls.filter((call) => call.method === "drawImage");
    assert.ok(draws.length > 24);
    assert.ok(
      draws.every(
        (call) =>
          call.operation === "multiply" &&
          call.alpha > 0 &&
          call.alpha <= 0.8 * 0.09,
      ),
    );
    assert.ok(
      draws.flatMap((call) => call.args.slice(1)).every(Number.isFinite),
    );
    assert.equal(c.globalAlpha, 0.8);
    assert.equal(c.globalCompositeOperation, "source-over");
    const bakes = canvases[0].calls.length;
    renderer.draw(c, { ...options, time: 2000 });
    assert.equal(canvases[0].calls.length, bakes);
    const before = calls.length;
    renderer.draw(c, {
      ...options,
      vw: 10,
      vh: 10,
      camera: { x: 0, y: 0, zoom: 1 },
    });
    assert.equal(
      calls.length,
      before,
      "empty viewport incurs no image drawing",
    );
    renderer.draw(c, { ...options, lighting: sceneLighting(0) });
    assert.equal(calls.length, before);
  }));

test("coastal glazes and mountain penumbras share cached sun phases and wrap without rebuilding", () =>
  withCanvases((canvases) => {
    const poly = [
      [0, 0],
      [200, 0],
      [200, 200],
      [140, 200],
      [140, 60],
      [60, 60],
      [60, 200],
      [0, 120],
    ];
    const renderer = createMountainShadowRendering({
      world: { w: 1000, h: 1000 },
      lands: [{ poly }],
      terrainPlans: new Map([
        [
          0,
          {
            hills: [{ x: 30, y: 30, size: 10 }],
            ranges: [{ peaks: [{ x: 170, y: 45, size: 14 }] }],
          },
        ],
      ]),
      shorePlans: [planShoreline(poly, 17, "volcanic")],
      coastDepths: [20],
      ports: [{ x: 50, y: 40 }],
    });
    assert.equal(canvases.length, 0, "plates are painted on first use");
    // Dawn and dusk views between them paint all four sun phases.
    const warm = recorder().context;
    for (const time of [0.3, 0.7])
      drawInView(renderer, warm, {
        camera: { x: 100, y: 100, zoom: 1 },
        vw: 600,
        vh: 500,
        lighting: sceneLighting(time),
      });
    const plates = () => canvases.filter((canvas) => !isCache(canvas));
    const caches = canvases.filter(isCache);
    assert.equal(plates().length, 4);
    assert.equal(canvases.length, 6, "and share two cached images");
    assert.ok(
      plates().some((canvas) =>
        canvas.calls.some((call) => call.method === "radial"),
      ),
    );
    assert.ok(
      plates().some((canvas) =>
        canvas.calls.some(
          (call) =>
            call.method === "stop" &&
            String(call.args[1]).startsWith("rgba(255,184,100,"),
        ),
      ),
    );
    const bakes = plates().map((canvas) => canvas.calls.length);
    const { context: c, calls } = recorder();
    const options = {
      camera: { x: 100, y: 100, zoom: 1 },
      vw: 600,
      vh: 500,
      lighting: sceneLighting(0.5),
    };
    const painted = (draw) => {
      const marks = caches.map((cache) => cache.calls.length);
      draw();
      return caches.flatMap((cache, index) =>
        cache.calls
          .slice(marks[index])
          .filter((call) => call.method === "drawImage"),
      );
    };
    const first = painted(() => drawInView(renderer, c, options));
    assert.equal(first.length, 1, "the dusk image of a shared bucket is kept");
    assert.equal(
      calls.filter((call) => call.method === "drawImage").length,
      2,
      "the view composites the two images of its sun phases",
    );
    assert.equal(
      painted(() => drawInView(renderer, c, options)).length,
      0,
      "a still view reuses it",
    );
    const seam = painted(() =>
      drawInView(renderer, c, {
        ...options,
        camera: { ...options.camera, x: 1100 },
      }),
    );
    assert.equal(seam[0].args[1], first[0].args[1] + 1000);
    // A view wider than the world shows three copies in two sun phases.
    assert.equal(
      painted(() =>
        drawInView(renderer, c, {
          ...options,
          vw: 2200,
          lighting: sceneLighting(0.73),
        }),
      ).length,
      6,
    );
    const before = calls.length;
    drawInView(renderer, c, {
      ...options,
      camera: { ...options.camera, y: 800 },
    });
    drawInView(renderer, c, { ...options, lighting: sceneLighting(0) });
    assert.equal(calls.length, before);
    assert.deepEqual(
      plates().map((canvas) => canvas.calls.length),
      bakes,
    );
    assert.equal(c.globalAlpha, 0.8);
    assert.equal(c.globalCompositeOperation, "source-over");
  }));
