// Season days follow the 48-day year: summer 13, autumn 25, winter 37.
import assert from "node:assert/strict";
import test from "node:test";
import { planTerrainIllustration } from "../src/core/terrain.js";
import { seasonalAppearance } from "../src/core/seasons.js";
import { terrainPalette } from "../src/terrain-rendering.js";
import {
  createTerrainDetailRendering,
  drawCliffDetails,
  drawTerrainDetails,
} from "../src/sculpted-terrain-rendering.js";
import { cliffFacePlans } from "../src/core/terrain-detail.js";

function recorder() {
  const calls = [];
  const stack = [];
  const c = new Proxy(
    {
      globalAlpha: 1,
      globalCompositeOperation: "source-over",
      save() {
        stack.push({
          alpha: this.globalAlpha,
          operation: this.globalCompositeOperation,
        });
      },
      restore() {
        const state = stack.pop();
        this.globalAlpha = state.alpha;
        this.globalCompositeOperation = state.operation;
      },
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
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
  return { c, calls };
}

const poly = [
  [0, 0],
  [620, 0],
  [620, 500],
  [0, 500],
];

test("sculpted detail covers every biome and season without changing geography or canvas state", () => {
  for (const biome of [
    "temperate",
    "alpine",
    "tropical",
    "arid",
    "volcanic",
    "marsh",
  ]) {
    const terrain = planTerrainIllustration(poly, 42, {
      mountainous: true,
      biome,
    });
    const original = structuredClone(terrain);
    for (const day of [1, 25, 49, 73])
      for (const fine of [false, true]) {
        const { c, calls } = recorder();
        c.globalAlpha = 0.7;
        const palette = terrainPalette(biome, seasonalAppearance(day, biome));
        drawCliffDetails(c, cliffFacePlans(poly, 20), fine);
        drawTerrainDetails(c, terrain, palette, fine);
        assert.equal(c.globalAlpha, 0.7);
        assert.equal(c.globalCompositeOperation, "source-over");
        assert.ok(calls.some((call) => call.method === "stroke"));
        const coordinates = calls
          .filter((call) =>
            [
              "moveTo",
              "lineTo",
              "ellipse",
              "quadraticCurveTo",
              "bezierCurveTo",
            ].includes(call.method),
          )
          .flatMap((call) => call.args);
        assert.ok(
          coordinates.every(Number.isFinite),
          `${biome}, day ${day}, fine ${fine}`,
        );
      }
    assert.deepEqual(terrain, original);
  }
});

test("detail plates cull distant islands, reuse art through zoom and world seams, and refresh seasonal colors in place", () => {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const { c, calls } = recorder();
      const canvas = { getContext: () => c, calls };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    const terrain = planTerrainIllustration(poly, 42, { mountainous: true });
    let day = 13;
    const renderer = createTerrainDetailRendering({
      world: { w: 4800, h: 3200 },
      islands: [{ poly, terrain, depth: 20 }],
      paletteFor: (biome) =>
        terrainPalette(biome, seasonalAppearance(day, biome)),
    });
    const { c, calls } = recorder();
    const options = {
      camera: { x: 310, y: 250, zoom: 0.7 },
      vw: 800,
      vh: 600,
      reducedMotion: true,
    };
    renderer.draw(c, options);
    assert.equal(
      canvases.length,
      0,
      "overview does not allocate fine-detail plates",
    );
    options.camera.zoom = 1.5;
    options.camera.y = 2000;
    renderer.draw(c, options);
    options.camera.y = 250;
    options.camera.x = 2000;
    renderer.draw(c, options);
    assert.equal(canvases.length, 0, "off-screen land is never baked");
    options.camera.x = 310;
    c.globalAlpha = 0.8;
    renderer.draw(c, options);
    assert.equal(canvases.length, 2);
    assert.equal(c.globalAlpha, 0.8);
    const firstDraw = calls.filter((call) => call.method === "drawImage");
    assert.equal(firstDraw.length, 2);
    assert.ok(firstDraw.every((call) => call.alpha === 0.8));
    const bakes = canvases[0].calls.length;
    options.camera.zoom = 1.1;
    renderer.draw(c, options);
    assert.equal(
      canvases[0].calls.length,
      bakes,
      "zoom only blends existing art",
    );
    options.camera.x += 4800;
    renderer.draw(c, options);
    const seamDraw = calls.filter((call) => call.method === "drawImage").at(-2);
    assert.equal(seamDraw.args[1], firstDraw[0].args[1] + 4800);
    assert.equal(
      canvases.length,
      2,
      "world copies share their original detail plate",
    );
    day = 37;
    renderer.invalidate();
    renderer.draw(c, options);
    assert.equal(
      canvases.length,
      2,
      "season changes repaint existing canvases",
    );
    assert.ok(canvases[0].calls.length > bakes);
    assert.ok(canvases[0].calls.some((call) => call.method === "clearRect"));
    options.detail = 0;
    const count = calls.length;
    renderer.draw(c, options);
    assert.equal(calls.length, count);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("detail cache releases the oldest distant plate when its pixel budget is exceeded", () => {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const { c } = recorder();
      const canvas = { getContext: () => c };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    const terrain = { biome: "temperate", ridges: [], ranges: [], groves: [] };
    const islands = [0, 1800, 3600].map((offset) => ({
      poly: [
        [offset, 0],
        [offset + 1000, 0],
        [offset + 1000, 1000],
        [offset, 1000],
      ],
      terrain,
      depth: 20,
    }));
    const renderer = createTerrainDetailRendering({
      world: { w: 6000, h: 3200 },
      islands,
      paletteFor: terrainPalette,
    });
    const { c } = recorder();
    for (const x of [500, 2300, 4100])
      renderer.draw(c, { camera: { x, y: 500, zoom: 1.5 }, vw: 600, vh: 600 });
    assert.equal(canvases.length, 6);
    assert.equal(canvases[0].width, 0);
    assert.equal(canvases[2].width, 0);
    assert.ok(canvases[4].width > 0);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("all visible islands share a bounded cache without repainting or evicting one another", () => {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const { c, calls } = recorder();
      const canvas = { getContext: () => c, calls };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    const terrain = { biome: "temperate", ridges: [], ranges: [], groves: [] };
    const islands = [0, 1350, 2700].map((offset) => ({
      poly: [
        [offset, 0],
        [offset + 1300, 0],
        [offset + 1300, 1400],
        [offset, 1400],
      ],
      terrain,
      depth: 20,
    }));
    const renderer = createTerrainDetailRendering({
      world: { w: 8000, h: 4000 },
      islands,
      paletteFor: terrainPalette,
    });
    const { c } = recorder();
    const frame = {
      camera: { x: 2000, y: 700, zoom: 1.5 },
      vw: 6000,
      vh: 2200,
      reducedMotion: true,
    };
    renderer.draw(c, frame);
    assert.equal(canvases.length, 6);
    assert.ok(
      canvases.reduce((sum, canvas) => sum + canvas.width * canvas.height, 0) <=
        8_000_000,
    );
    const counts = canvases.map((canvas) => canvas.calls.length);
    for (let i = 0; i < 5; i++) renderer.draw(c, frame);
    assert.deepEqual(
      canvases.map((canvas) => canvas.calls.length),
      counts,
      "stationary views reuse every visible plate",
    );
    assert.ok(canvases.every((canvas) => canvas.width > 0));
    renderer.draw(c, { ...frame, camera: { ...frame.camera, x: 10000 } });
    assert.deepEqual(
      canvases.map((canvas) => canvas.calls.length),
      counts,
      "wrapped views reuse the same plates",
    );
    renderer.invalidate();
    renderer.draw(c, frame);
    assert.ok(canvases.every((canvas, i) => canvas.calls.length > counts[i]));
    const seasonal = canvases.map((canvas) => canvas.calls.length);
    renderer.draw(c, frame);
    assert.deepEqual(
      canvases.map((canvas) => canvas.calls.length),
      seasonal,
    );
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("a cached caller advances the zoom fade every frame and paints at given levels", () => {
  const previous = globalThis.document;
  globalThis.document = {
    createElement() {
      const { c, calls } = recorder();
      return { getContext: () => c, calls };
    },
  };
  try {
    const terrain = planTerrainIllustration(poly, 42, { mountainous: true });
    const renderer = createTerrainDetailRendering({
      world: { w: 4800, h: 3200 },
      islands: [{ poly, terrain, depth: 20 }],
      paletteFor: (biome) =>
        terrainPalette(biome, seasonalAppearance(13, biome)),
    });
    const options = {
      camera: { x: 310, y: 250, zoom: 0.7 },
      vw: 800,
      vh: 600,
      time: 1000,
    };
    assert.equal(renderer.update(options).sculpting, 0, "overview hides it");
    options.camera.zoom = 1.5;
    const levels = [1110, 1220, 1330].map((time) =>
      renderer.update({ ...options, time }),
    );
    assert.ok(levels[0].sculpting > 0);
    assert.ok(levels[1].sculpting > levels[0].sculpting, "fading in");
    assert.ok(levels[2].sculpting > levels[1].sculpting);
    // Drawing at explicit levels paints them and leaves the fade alone.
    const { c, calls } = recorder();
    renderer.draw(c, options, { sculpting: 0.5, engraving: 0.25 });
    assert.deepEqual(
      calls
        .filter((call) => call.method === "drawImage")
        .map(({ alpha }) => alpha),
      [0.5, 0.25],
    );
    const next = renderer.update({ ...options, time: 1440 });
    assert.ok(next.sculpting > levels[2].sculpting);
    renderer.draw(c, options, { sculpting: 0, engraving: 1 });
    assert.equal(calls.length, 2, "nothing to sculpt draws nothing");
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("budgeted draws spread plate painting over frames and keep showing older plates meanwhile", () => {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const { c, calls } = recorder();
      const canvas = { getContext: () => c, calls };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    const terrain = { biome: "temperate", ridges: [], ranges: [], groves: [] };
    const islands = [0, 700, 1400, 2100].map((offset) => ({
      poly: [
        [offset, 0],
        [offset + 600, 0],
        [offset + 600, 600],
        [offset, 600],
      ],
      terrain,
      depth: 20,
    }));
    const renderer = createTerrainDetailRendering({
      world: { w: 8000, h: 4000 },
      islands,
      paletteFor: terrainPalette,
    });
    const { c, calls } = recorder();
    // Three islands in view; a zero budget paints exactly one per call.
    const frame = {
      camera: { x: 1000, y: 300, zoom: 1.5 },
      vw: 3000,
      vh: 1200,
      reducedMotion: true,
      budgetMs: 0,
    };
    const plates = () => calls.filter((call) => call.method === "drawImage");
    assert.equal(renderer.draw(c, frame), false);
    assert.equal(canvases.length, 2, "one island painted");
    assert.equal(plates().length, 2, "only painted plates are drawn");
    assert.equal(renderer.draw(c, frame), false);
    assert.equal(renderer.draw(c, frame), true, "all three are current");
    assert.equal(canvases.length, 6);
    const painted = canvases.map((canvas) => canvas.calls.length);
    assert.equal(renderer.draw(c, frame), true);
    assert.deepEqual(
      canvases.map((canvas) => canvas.calls.length),
      painted,
      "current plates are not painted again",
    );

    // One more island sailing into view paints only that island.
    const wider = { ...frame, camera: { ...frame.camera, x: 1350 } };
    assert.equal(renderer.draw(c, wider), true);
    assert.equal(canvases.length, 8);
    assert.deepEqual(
      canvases.slice(0, 6).map((canvas) => canvas.calls.length),
      painted,
      "the islands already in view keep their plates",
    );

    // A new season repaints one plate per call, drawing the old ones meanwhile.
    renderer.invalidate();
    calls.length = 0;
    assert.equal(renderer.draw(c, wider), false);
    assert.equal(plates().length, 8, "every island is still drawn");
    let frames = 2;
    while (!renderer.draw(c, wider)) frames++;
    assert.equal(frames, 4, "one call per island");
    assert.equal(canvases.length, 8, "repainted in place");
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});
