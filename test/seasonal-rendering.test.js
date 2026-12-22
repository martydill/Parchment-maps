// Season days follow the 48-day year: summer 13, autumn 25, winter 37.
import assert from "node:assert/strict";
import test from "node:test";
import { BIOME_IDS } from "../src/core/biomes.js";
import { createMapRendering } from "../src/rendering.js";
import { seasonalAppearance } from "../src/core/seasons.js";
import { planTerrainIllustration } from "../src/core/terrain.js";
import {
  drawTerrainIllustration,
  terrainPalette,
  seasonalLandColor,
} from "../src/terrain-rendering.js";
import { createSeasonalWorldRendering } from "../src/seasonal-world-rendering.js";

// With `keep: false` it only counts fills: a whole sheet's coordinates and
// colors run to millions of entries, too many to keep for several bakes.
function canvasRecorder({ keep = true } = {}) {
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
            keep &&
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
        if (keep && (property === "fillStyle" || property === "strokeStyle"))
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
  for (const biome of BIOME_IDS) {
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

test("a budgeted seasonal bake paints a spare sheet over many frames and swaps it in whole", async () => {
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
    const rendering = await createMapRendering({
      WORLD: { w: 4800, h: 3200 },
      game: { day: 1, regionalEconomy: {} },
      merchantRoutePaths: [],
    });
    const live = canvases[0];
    const copies = [];
    live.recorder.context.drawImage = (image) => copies.push(image);
    const liveFills = live.recorder.fillCount();
    const allocated = canvases.length;
    // A zero budget paints exactly one step per call.
    const bakeAutumn = (day) => {
      let calls = 1;
      while (!rendering.updateSeason(day, { budgetMs: 0 })) {
        assert.equal(live.recorder.fillCount(), liveFills, "chart untouched");
        assert.equal(copies.length, 0);
        calls++;
      }
      return calls;
    };
    const calls = bakeAutumn(25);
    assert.ok(calls > 20, `the bake spans many frames (${calls})`);
    const spare = canvases[allocated];
    assert.ok(spare.recorder.fillCount() > 0, "the spare sheet was painted");
    assert.deepEqual(copies, [spare], "copied over the chart once");
    assert.equal(spare.width, 0, "the spare sheet's memory is released");
    assert.equal(rendering.updateSeason(25, { budgetMs: 0 }), false);

    // Winter is asked for mid-bake, then the calendar returns to autumn: the
    // winter sheet still lands, then autumn is painted again.
    assert.equal(rendering.updateSeason(37, { budgetMs: 0 }), false);
    let landed = 0;
    for (let frame = 0; frame < 1000 && landed < 2; frame++)
      if (rendering.updateSeason(25, { budgetMs: 0 })) landed++;
    assert.equal(landed, 2);
    assert.equal(copies.length, 3);
    assert.equal(rendering.updateSeason(25, { budgetMs: 0 }), false);

    // An unbudgeted call finishes a bake under way at once.
    assert.equal(rendering.updateSeason(37, { budgetMs: 0 }), false);
    assert.equal(rendering.updateSeason(37), true);
    assert.equal(copies.length, 4);
    assert.equal(rendering.updateSeason(37), false);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

// A season worker stand-in whose bakes settle when the test says.
function manualSheetBaker() {
  const requests = [];
  return {
    requests,
    bake(day, regionalEconomy) {
      return new Promise((resolve, reject) =>
        requests.push({ day, regionalEconomy, resolve, reject }),
      );
    },
  };
}
const workerSheet = () => ({
  width: 4800,
  height: 3200,
  closed: 0,
  close() {
    this.closed++;
  },
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function withRecordingDocument(run) {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const recorder = canvasRecorder({ keep: false });
      const canvas = { getContext: () => recorder.context, recorder };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    await run(canvases);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

test("a budgeted season change waits for the season worker's sheet and copies it over the chart once", async () => {
  await withRecordingDocument(async (canvases) => {
    const baker = manualSheetBaker();
    const regionalEconomy = { Orvessa: { prosperity: 3 } };
    const rendering = await createMapRendering({
      WORLD: { w: 4800, h: 3200 },
      game: { day: 1, regionalEconomy },
      merchantRoutePaths: [],
      seasonSheetBaker: baker,
    });
    const live = canvases[0];
    const copies = [];
    live.recorder.context.drawImage = (...args) => copies.push(args);
    const liveFills = live.recorder.fillCount();
    const allocated = canvases.length;

    for (let frame = 0; frame < 5; frame++)
      assert.equal(rendering.updateSeason(25, { budgetMs: 4 }), false);
    assert.equal(baker.requests.length, 1, "one bake is asked for");
    assert.equal(baker.requests[0].day, 25);
    assert.equal(baker.requests[0].regionalEconomy, regionalEconomy);
    assert.equal(live.recorder.fillCount(), liveFills, "chart untouched");
    assert.equal(canvases.length, allocated, "no spare sheet on this thread");

    const sheet = workerSheet();
    baker.requests[0].resolve(sheet);
    await settle();
    assert.equal(rendering.updateSeason(25, { budgetMs: 4 }), true);
    assert.equal(copies.length, 1);
    assert.ok(copies[0][0] === sheet, "the worker's sheet is copied");
    assert.deepEqual(copies[0].slice(1), [0, 0, 4800, 3200]);
    assert.equal(sheet.closed, 1, "the worker's image is released");
    assert.equal(rendering.updateSeason(25, { budgetMs: 4 }), false);
    assert.equal(rendering.updateSeason(30, { budgetMs: 4 }), false);
    assert.equal(baker.requests.length, 1, "autumn is already shown");
  });
});

test("the chart paints a season itself when the season worker fails or cannot be waited for", async () => {
  await withRecordingDocument(async (canvases) => {
    const baker = manualSheetBaker();
    const rendering = await createMapRendering({
      WORLD: { w: 4800, h: 3200 },
      game: { day: 1, regionalEconomy: {} },
      merchantRoutePaths: [],
      seasonSheetBaker: baker,
    });
    const live = canvases[0];
    const copies = [];
    live.recorder.context.drawImage = (image) => copies.push(image);
    const allocated = canvases.length;

    // An unbudgeted call (step automation) paints in place at once, and the
    // sheet that arrives afterwards is released unused.
    assert.equal(rendering.updateSeason(25, { budgetMs: 4 }), false);
    const fills = live.recorder.fillCount();
    assert.equal(rendering.updateSeason(25), true);
    assert.ok(live.recorder.fillCount() > fills, "painted in place");
    const late = workerSheet();
    baker.requests[0].resolve(late);
    await settle();
    assert.equal(late.closed, 1);
    assert.equal(rendering.updateSeason(25, { budgetMs: 4 }), false);
    // Painting in place draws stamps onto the sheet, never a whole sheet.
    assert.ok(!copies.includes(late));
    copies.length = 0;

    // Once the worker fails, the season is painted here in slices, and later
    // seasons never ask the worker again.
    assert.equal(rendering.updateSeason(37, { budgetMs: 0 }), false);
    baker.requests[1].reject(new Error("worker failed"));
    await settle();
    let calls = 0;
    while (!rendering.updateSeason(37, { budgetMs: 0 })) calls++;
    assert.ok(calls > 20, `painted over many frames (${calls})`);
    // Compared by identity: the recording canvases answer every property,
    // which a deep comparison would follow without end.
    const spare = canvases[allocated];
    assert.equal(copies.length, 1);
    assert.ok(copies[0] === spare, "the spare sheet is copied over the chart");
    while (!rendering.updateSeason(1, { budgetMs: 0 }));
    assert.equal(baker.requests.length, 2);
  });
});

test("bakeSheet paints the whole sheet for any day in place, as the season worker does", async () => {
  await withRecordingDocument(async (canvases) => {
    const game = { day: 1, regionalEconomy: {} };
    const rendering = await createMapRendering({
      WORLD: { w: 4800, h: 3200 },
      game,
      merchantRoutePaths: [],
    });
    const live = canvases[0];
    const allocated = canvases.length;
    for (const day of [25, 25, 1]) {
      const fills = live.recorder.fillCount();
      rendering.bakeSheet(day);
      assert.ok(live.recorder.fillCount() > fills, `day ${day} painted`);
      assert.equal(rendering.updateSeason(day), false, "and shown as current");
    }
    assert.equal(canvases.length, allocated);
  });
});

test("the map bakes a parchment photograph passed up front into its first sheet", async () => {
  const previous = globalThis.document;
  const canvases = [];
  let texture = null;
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
    // An image element, and the ImageBitmap the season worker is sent.
    for (const photograph of [
      { naturalWidth: 1600, naturalHeight: 1200 },
      { width: 1600, height: 1200 },
    ]) {
      texture = photograph;
      drawn = 0;
      await createMapRendering({
        WORLD: { w: 4800, h: 3200 },
        game: { day: 1, regionalEconomy: {} },
        merchantRoutePaths: [],
        parchmentTexture: texture,
      });
      // Three mirrored columns of 1600 x 1200 tiles cover the 3200-high sheet.
      assert.equal(drawn, 9);
    }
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

test("a sliced startup bake yields to the browser, reports progress, and draws the same sheet", async () => {
  const realNow = performance.now;
  let clock = 0;
  // Every reading advances the clock past the slice budget, so the work
  // yields at every step boundary it offers.
  performance.now = () => (clock += 50);
  const planning = [];
  const painting = [];
  let yields = 0;
  try {
    const { rendering, sheet } = await bakeMap({
      yieldToBrowser: async () => {
        yields++;
      },
      onProgress: (fraction) => planning.push(fraction),
    });
    assert.equal(sheet.recorder.fillCount(), 0, "only planned so far");
    await rendering.paintSheet(null, (fraction) => painting.push(fraction));
    assert.ok(yields > 10, `expected many slices, saw ${yields}`);
    for (const progress of [planning, painting]) {
      assert.equal(progress.at(-1), 1);
      assert.ok(progress.every((value) => value > 0 && value <= 1));
      assert.ok(
        progress.every((value, i) => i === 0 || value >= progress[i - 1]),
      );
    }
    performance.now = realNow;
    const whole = await bakeMap();
    // Compared as one boolean: a diff of a whole sheet exhausts the memory.
    const drawn = sheet.recorder.coordinates;
    const expected = whole.sheet.recorder.coordinates;
    assert.equal(drawn.length, expected.length);
    assert.ok(drawn.every((value, i) => value === expected[i]));
    assert.equal(sheet.recorder.fillCount(), whole.sheet.recorder.fillCount());
  } finally {
    performance.now = realNow;
  }
});

test("a fast device finishes the startup bake without yielding mid-sheet", async () => {
  const realNow = performance.now;
  performance.now = () => 0;
  const progress = [];
  let yields = 0;
  try {
    const { rendering } = await bakeMap({
      yieldToBrowser: async () => {
        yields++;
      },
      onProgress: (fraction) => progress.push(fraction),
    });
    // One yield after planning so the page can paint before shadows are built.
    assert.equal(yields, 1);
    assert.deepEqual(progress, [1]);
    await rendering.paintSheet(null, (fraction) => progress.push(fraction));
  } finally {
    performance.now = realNow;
  }
  assert.equal(yields, 1);
  assert.deepEqual(progress, [1, 1]);
});

const harborView = { x: 900, y: 900, halfWidth: 300, halfHeight: 300 };
const viewAt = (x, y, half = 300) => ({
  x,
  y,
  halfWidth: half,
  halfHeight: half,
});

test("startup paints only the opening view, then the whole sheet lands like a season", async () => {
  await withRecordingDocument(async (canvases) => {
    const baker = manualSheetBaker();
    const game = { day: 1, regionalEconomy: {} };
    const rendering = await createMapRendering({
      WORLD: { w: 4800, h: 3200 },
      game,
      merchantRoutePaths: [],
      seasonSheetBaker: baker,
      yieldToBrowser: async () => {},
    });
    const live = canvases[0];
    let clips = [];
    live.recorder.context.rect = (...rect) => clips.push(rect);
    // The saved voyage is loaded between planning and painting.
    game.day = 25;
    await rendering.paintSheet(harborView);
    assert.deepEqual(clips[0], [600, 600, 600, 600], "clipped to the view");
    const opening = live.recorder.fillCount();

    const copies = [];
    live.recorder.context.drawImage = (image) => copies.push(image);
    const budget = { budgetMs: 4 };
    assert.equal(rendering.updateSeason(25, budget), false);
    assert.equal(baker.requests[0].day, 25, "the saved day's season");
    const sheet = workerSheet();
    baker.requests[0].resolve(sheet);
    await settle();
    assert.equal(rendering.updateSeason(25, budget), true);
    assert.ok(copies.at(-1) === sheet);
    assert.equal(sheet.closed, 1);
    assert.equal(rendering.updateSeason(25, budget), false, "whole now");
    assert.equal(baker.requests.length, 1);

    // With the sheet whole there is nothing left to extend.
    clips = [];
    const far = viewAt(3000, 1600);
    assert.equal(
      rendering.extendSheet({ visible: far, near: far, ahead: [], ...budget }),
      false,
    );
    assert.deepEqual(clips, []);
    rendering.bakeSheet(25);
    assert.ok(live.recorder.fillCount() - opening > opening);
  });
});

test("the partly painted sheet is extended ahead of the ship, or at once if it is late", async () => {
  await withRecordingDocument(async (canvases) => {
    const rendering = await createMapRendering({
      WORLD: { w: 4800, h: 3200 },
      game: { day: 1, regionalEconomy: {} },
      merchantRoutePaths: [],
      seasonSheetBaker: manualSheetBaker(),
      yieldToBrowser: async () => {},
    });
    const context = canvases[0].recorder.context;
    let clips = [];
    let depth = 0;
    context.rect = (...rect) => clips.push(rect);
    context.save = () => depth++;
    context.restore = () => depth--;
    await rendering.paintSheet(harborView);
    clips = [];
    const inside = viewAt(900, 900, 200);
    assert.equal(
      rendering.extendSheet({
        visible: inside,
        near: harborView,
        ahead: [viewAt(1500, 900)],
        budgetMs: 0,
      }),
      false,
      "nothing near is missing yet",
    );
    assert.deepEqual(clips, []);

    // Sailing east brings the edge near: only the unpainted strips are drawn.
    const east = {
      visible: viewAt(950, 900, 200),
      near: viewAt(950, 900),
      ahead: [viewAt(1100, 900)],
      budgetMs: 0,
    };
    let calls = 1;
    assert.equal(rendering.extendSheet(east), false);
    assert.deepEqual(clips.slice(0, 2), [
      [1200, 600, 50, 600],
      [1250, 600, 150, 600],
    ]);
    assert.ok(depth > 0, "still clipped between calls");
    while (depth > 0) {
      assert.equal(rendering.extendSheet(east), false);
      calls++;
    }
    assert.ok(calls > 20, `spread over frames (${calls})`);
    clips = [];
    assert.equal(rendering.extendSheet(east), false);
    assert.deepEqual(clips, [], "that stretch is painted");

    // A view that is already out of the painted waters is painted at once.
    const lost = viewAt(4700, 2400);
    const jump = { visible: lost, near: lost, ahead: [], budgetMs: 0 };
    assert.equal(rendering.extendSheet(jump), true);
    assert.equal(depth, 0);
    assert.equal(rendering.extendSheet(jump), false);

    // The whole sheet can arrive with an extension half painted.
    const next = viewAt(2600, 1600);
    rendering.extendSheet({
      visible: inside,
      near: next,
      ahead: [],
      budgetMs: 0,
    });
    assert.ok(depth > 0);
    assert.equal(rendering.updateSeason(1), true);
    assert.equal(depth, 0, "its clip is released before the sheet is painted");
  });
});

// Records fillRect calls with the fill style in force, plus pattern requests.
function fillRecorder({ patterns = false } = {}) {
  const rects = [];
  const patternSources = [];
  let clips = 0;
  const state = { fillStyle: null, globalAlpha: 1 };
  const context = new Proxy(state, {
    get(target, property) {
      if (property in target) return target[property];
      if (property === "fillRect")
        return (...args) => rects.push({ style: target.fillStyle, args });
      if (property === "clip") return () => clips++;
      if (property === "createPattern")
        return patterns
          ? (source) => {
              patternSources.push(source);
              return { pattern: patternSources.length, source };
            }
          : undefined;
      if (
        property === "createLinearGradient" ||
        property === "createRadialGradient"
      )
        return () => ({ addColorStop() {} });
      return () => {};
    },
    set(target, property, value) {
      target[property] = value;
      return true;
    },
  });
  return { context, rects, patternSources, clips: () => clips };
}

test("tree crowns fill from a cached grain tile instead of painting each grain", () => {
  const terrain = planTerrainIllustration(
    [
      [0, 0],
      [700, 0],
      [700, 600],
      [0, 600],
    ],
    77,
    { biome: "temperate" },
  );
  const trees = terrain.groves.reduce(
    (sum, grove) => sum + grove.trees.length,
    0,
  );
  assert.ok(trees > 20, `expected a forested island, got ${trees} trees`);
  const previous = globalThis.OffscreenCanvas;
  const tiles = [];
  globalThis.OffscreenCanvas = class {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this.recorder = fillRecorder();
      tiles.push(this);
    }
    getContext() {
      return this.recorder.context;
    }
  };
  try {
    const season = seasonalAppearance(13);
    const plain = fillRecorder();
    drawTerrainIllustration(plain.context, terrain, season);
    assert.equal(tiles.length, 0, "no tile without pattern support");

    const patterned = fillRecorder({ patterns: true });
    drawTerrainIllustration(patterned.context, terrain, season);
    const crownFills = patterned.rects.filter(
      ({ style }) => style && typeof style === "object" && "pattern" in style,
    );
    assert.ok(crownFills.length >= trees, "every crown fills from the tile");
    // Each crown's 65 grains become a single patterned fill; nothing else
    // about the illustration changes.
    assert.equal(
      plain.rects.length - (patterned.rects.length - crownFills.length),
      crownFills.length * 65,
    );
    assert.equal(
      plain.clips() - patterned.clips(),
      crownFills.length,
      "one clip per crown instead of two",
    );
    // One tile per pigment pair, painted once with every cell's grains, and
    // one pattern per pair for this context.
    assert.ok(tiles.length >= 1);
    assert.equal(patterned.patternSources.length, tiles.length);
    for (const tile of tiles) {
      assert.equal(tile.width, 240);
      assert.equal(tile.height, 180);
      assert.equal(tile.recorder.rects.length, 16 * 65);
    }
    // Each fill covers exactly one 20 x 15 crown cell of the 3x tile.
    for (const { args } of crownFills) {
      const [x, y, width, height] = args;
      assert.equal(width, 60);
      assert.equal(height, 45);
      assert.equal(x % 60, 0);
      assert.equal(y % 45, 0);
      assert.ok(x >= 0 && x < 240 && y >= 0 && y < 180);
    }
    const cells = new Set(
      crownFills.map(({ args }) => `${args[0]},${args[1]}`),
    );
    assert.ok(cells.size > 4, "neighboring trees use different cells");

    // A second sheet in the same season reuses the painted tiles.
    const again = fillRecorder({ patterns: true });
    const tileCount = tiles.length;
    drawTerrainIllustration(again.context, terrain, season);
    drawTerrainIllustration(again.context, terrain, season);
    assert.equal(tiles.length, tileCount, "tiles are painted once");
    assert.equal(
      again.patternSources.length,
      tileCount,
      "patterns are created once per context",
    );
  } finally {
    if (previous === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = previous;
  }
});
