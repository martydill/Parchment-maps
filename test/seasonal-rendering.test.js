// Season days follow the 48-day year: summer 13, autumn 25, winter 37.
import assert from "node:assert/strict";
import test from "node:test";
import { createMapRendering } from "../src/rendering.js";
import { seasonalAppearance } from "../src/core/seasons.js";
import { planTerrainIllustration } from "../src/core/terrain.js";
import {
  drawTerrainIllustration,
  terrainPalette,
  seasonalLandColor,
} from "../src/terrain-rendering.js";
import { createSeasonalWorldRendering } from "../src/seasonal-world-rendering.js";

function canvasRecorder() {
  const colors = [];
  const coordinates = [];
  const stops = [];
  let fills = 0;
  const context = new Proxy(
    {
      globalAlpha: 1,
      createRadialGradient: () => ({
        addColorStop: (_position, color) => stops.push(color),
      }),
      createLinearGradient: () => ({
        addColorStop: (_position, color) => stops.push(color),
      }),
      fill: () => fills++,
    },
    {
      get: (target, property) =>
        target[property] ??
        ((...args) => {
          if (
            [
              "moveTo",
              "lineTo",
              "arc",
              "ellipse",
              "bezierCurveTo",
              "quadraticCurveTo",
            ].includes(property)
          )
            coordinates.push(...args);
        }),
      set(target, property, value) {
        if (property === "fillStyle" || property === "strokeStyle")
          colors.push(value);
        target[property] = value;
        return true;
      },
    },
  );
  return { context, colors, coordinates, stops, fillCount: () => fills };
}

test("forests blossom and gather snow without altering their terrain plan", () => {
  const terrain = planTerrainIllustration(
    [
      [0, 0],
      [600, 0],
      [600, 500],
      [0, 500],
    ],
    42,
    {
      biome: "temperate",
      mountainous: true,
    },
  );
  const original = structuredClone(terrain);
  const plates = [];
  for (const day of [1, 13, 25, 37]) {
    const recorder = canvasRecorder();
    drawTerrainIllustration(recorder.context, terrain, seasonalAppearance(day));
    assert.ok(recorder.coordinates.every(Number.isFinite));
    plates.push(recorder.colors);
  }
  assert.ok(plates[0].includes("#f2d0ce"));
  assert.ok(!plates[1].includes("#f2d0ce"));
  assert.ok(!plates[1].includes("#edf3ef"));
  assert.ok(plates[3].includes("#edf3ef"));
  assert.notDeepEqual(plates[1], plates[2]);
  assert.deepEqual(terrain, original);
  const summer = terrainPalette("temperate", seasonalAppearance(13));
  assert.notEqual(
    summer.paper,
    terrainPalette("temperate", seasonalAppearance(37)).paper,
  );
  assert.equal(
    terrainPalette("tropical", seasonalAppearance(37, "tropical")).paper,
    terrainPalette("tropical").paper,
  );
});

test("seasonal ground cover changes entire islands, bare hills, plains, and river valleys", () => {
  for (const biome of [
    "temperate",
    "alpine",
    "tropical",
    "arid",
    "volcanic",
    "marsh",
  ]) {
    const spring = terrainPalette(biome, seasonalAppearance(1, biome));
    const summer = terrainPalette(biome, seasonalAppearance(13, biome));
    assert.notEqual(spring.paper, summer.paper, biome);
    assert.notEqual(spring.wash, summer.wash, biome);
  }
  assert.equal(seasonalLandColor("#443322", seasonalAppearance(37)), "#d6dbd4");
  const terrain = {
    biome: "temperate",
    ridges: [],
    ranges: [],
    groves: [],
    tributaries: [],
    plains: [{ x: 100, y: 100, angle: 0 }],
    hills: [{ x: 200, y: 200, size: 20 }],
    rivers: [
      [
        { x: 100, y: 100 },
        { x: 200, y: 200 },
      ],
    ],
  };
  const spring = canvasRecorder();
  const winter = canvasRecorder();
  drawTerrainIllustration(spring.context, terrain, seasonalAppearance(1));
  drawTerrainIllustration(winter.context, terrain, seasonalAppearance(37));
  assert.ok(
    spring.colors.includes("#f2d0ce"),
    "meadows bloom without a forest or port",
  );
  assert.ok(
    winter.colors.includes("#f3f7f5"),
    "river ice follows the existing river",
  );
  assert.notDeepEqual(
    spring.stops,
    winter.stops,
    "hills and plains change their ground cover",
  );
});

test("seasonal weather renders over wilderness and open sea without any harbor data", () => {
  const world = { w: 1000, h: 700 };
  const lands = [
    {
      name: "Temperate wilderness",
      poly: [
        [200, 0],
        [600, 0],
        [600, 700],
        [200, 700],
      ],
    },
  ];
  const renderer = createSeasonalWorldRendering({ world, lands });
  const options = {
    camera: { x: 400, y: 350, zoom: 1 },
    vw: 500,
    vh: 400,
    time: 1000,
    day: 1,
    reducedMotion: false,
  };
  const spring = canvasRecorder();
  renderer.draw(spring.context, options);
  assert.ok(spring.fillCount() > 0);
  const summer = canvasRecorder();
  renderer.draw(summer.context, { ...options, day: 13 });
  assert.equal(summer.fillCount(), 0);
  const winter = canvasRecorder();
  renderer.draw(winter.context, {
    ...options,
    day: 37,
    camera: { ...options.camera, x: 900 },
  });
  assert.ok(
    winter.fillCount() > 0,
    "snow falls at sea away from land and ports",
  );
  assert.ok(winter.coordinates.every(Number.isFinite));
  assert.equal(renderer.biomeAt(900, 350), "temperate");
  const still = canvasRecorder();
  const later = canvasRecorder();
  renderer.draw(still.context, { ...options, day: 37, reducedMotion: true });
  renderer.draw(later.context, {
    ...options,
    day: 37,
    reducedMotion: true,
    time: 20000,
  });
  assert.deepEqual(still.coordinates, later.coordinates);
  const seam = canvasRecorder();
  renderer.draw(seam.context, {
    ...options,
    day: 37,
    reducedMotion: true,
    camera: { ...options.camera, x: 1400 },
  });
  assert.equal(seam.fillCount(), still.fillCount());
});

test("the map refreshes only for changed seasonal pigments and retains rivers and canvas allocations", async () => {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const recorder = canvasRecorder();
      const canvas = { getContext: () => recorder.context, recorder };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    const game = { day: 1, regionalEconomy: {} };
    const rendering = await createMapRendering({
      WORLD: { w: 4800, h: 3200 },
      game,
      merchantRoutePaths: [],
    });
    const count = canvases.length;
    const riverPaths = structuredClone(rendering.riverPaths);
    const fills = canvases[0].recorder.fillCount();
    assert.equal(rendering.updateSeason(), false);
    game.day = 2;
    assert.equal(rendering.updateSeason(), false);
    assert.equal(canvases[0].recorder.fillCount(), fills);
    assert.equal(
      rendering.updateSeason(73),
      true,
      "preview a season without changing the saved day",
    );
    assert.equal(game.day, 2);
    assert.ok(canvases[0].recorder.fillCount() > fills);
    assert.equal(canvases.length, count);
    assert.deepEqual(rendering.riverPaths, riverPaths);
    assert.equal(rendering.updateSeason(), true, "restore the voyage calendar");
    assert.equal(rendering.updateSeason(24), true);
    assert.equal(
      rendering.updateSeason(25),
      false,
      "the boundary already has next season's pigments",
    );
    assert.equal(rendering.updateSeason(49), true);
    assert.equal(
      rendering.updateSeason(145),
      false,
      "the calendar repeats without rebuilding identical art",
    );
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("the map bakes a parchment photograph passed up front into its first sheet", async () => {
  const previous = globalThis.document;
  const canvases = [];
  const texture = { naturalWidth: 1600, naturalHeight: 1200 };
  let drawn = 0;
  globalThis.document = {
    createElement() {
      const recorder = canvasRecorder();
      const context = new Proxy(recorder.context, {
        get: (target, property) =>
          property === "drawImage"
            ? (image) => {
                if (image === texture) drawn++;
              }
            : target[property],
      });
      const canvas = { getContext: () => context, recorder };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    await createMapRendering({
      WORLD: { w: 4800, h: 3200 },
      game: { day: 1, regionalEconomy: {} },
      merchantRoutePaths: [],
      parchmentTexture: texture,
    });
    // Three mirrored columns of 1600 x 1200 tiles cover the 3200-high sheet.
    assert.equal(drawn, 9);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

// Stubs document.createElement with recording canvases for one map bake.
async function bakeMap(options = {}) {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const recorder = canvasRecorder();
      const transforms = [];
      const context = new Proxy(recorder.context, {
        get: (target, property) =>
          property === "setTransform"
            ? (...args) => transforms.push(args)
            : target[property],
      });
      const canvas = { getContext: () => context, recorder, transforms };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    const rendering = await createMapRendering({
      WORLD: { w: 4800, h: 3200 },
      game: { day: 1, regionalEconomy: {} },
      merchantRoutePaths: [],
      ...options,
    });
    return { rendering, sheet: canvases[0] };
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

test("a phone-scale chart bakes a smaller sheet drawn through a matching transform", async () => {
  const { rendering, sheet } = await bakeMap({ chartScale: 0.6 });
  assert.equal(sheet.width, 2880);
  assert.equal(sheet.height, 1920);
  assert.equal(rendering.chartScale, 0.6);
  assert.deepEqual(sheet.transforms[0], [0.6, 0, 0, 0.6, 0, 0]);
  // World-space geometry is unchanged: the transform alone shrinks it.
  const full = await bakeMap();
  assert.deepEqual(sheet.recorder.coordinates, full.sheet.recorder.coordinates);
  assert.equal(full.sheet.width, 4800);
  assert.equal(full.rendering.chartScale, 1);
});

test("an out-of-range chart scale falls back to the full-resolution sheet", async () => {
  for (const chartScale of [0, -0.5, 1.5, Number.NaN, "0.5"]) {
    const { rendering, sheet } = await bakeMap({ chartScale });
    assert.equal(sheet.width, 4800);
    assert.equal(sheet.height, 3200);
    assert.equal(rendering.chartScale, 1);
  }
});

test("a sliced first bake yields to the browser, reports progress, and draws the same sheet", async () => {
  const realNow = performance.now;
  let clock = 0;
  // Every reading advances the clock past the slice budget, so the bake
  // yields at every step boundary it offers.
  performance.now = () => (clock += 50);
  const progress = [];
  let yields = 0;
  try {
    const sliced = await bakeMap({
      yieldToBrowser: async () => {
        yields++;
      },
      onProgress: (fraction) => progress.push(fraction),
    });
    assert.ok(yields > 10, `expected many slices, saw ${yields}`);
    assert.equal(progress.at(-1), 1);
    assert.ok(progress.every((value) => value > 0 && value <= 1));
    assert.ok(
      progress.every((value, i) => i === 0 || value >= progress[i - 1]),
    );
    performance.now = realNow;
    const whole = await bakeMap();
    assert.deepEqual(
      sliced.sheet.recorder.coordinates,
      whole.sheet.recorder.coordinates,
    );
    assert.equal(
      sliced.sheet.recorder.fillCount(),
      whole.sheet.recorder.fillCount(),
    );
  } finally {
    performance.now = realNow;
  }
});

test("a fast device finishes the sliced bake without yielding mid-sheet", async () => {
  const realNow = performance.now;
  performance.now = () => 0;
  const progress = [];
  let yields = 0;
  try {
    await bakeMap({
      yieldToBrowser: async () => {
        yields++;
      },
      onProgress: (fraction) => progress.push(fraction),
    });
  } finally {
    performance.now = realNow;
  }
  // One yield after the sheet so the page can paint before shadows are built.
  assert.equal(yields, 1);
  assert.deepEqual(progress, [1]);
});
