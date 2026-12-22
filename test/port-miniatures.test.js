// Season days follow the 48-day year: summer 13, autumn 25, winter 37.
import assert from "node:assert/strict";
import test from "node:test";
import {
  createPortMiniatureCache,
  drawPortActivity,
  drawHarborBoats,
  drawDocksideFishingBoats,
  drawPortMiniature,
  drawTidalPierSupports,
  hasPortMiniature,
} from "../src/port-miniatures.js";
import { seasonalAppearance } from "../src/core/seasons.js";
import { sceneLighting } from "../src/core/lighting.js";
import { PORT_NAMES } from "../src/names.js";

function canvasContext() {
  const fills = [];
  const coordinates = [];
  const context = new Proxy(
    {
      createLinearGradient() {
        return { addColorStop() {} };
      },
      globalAlpha: 1,
      quadraticCurveTo(...values) {
        coordinates.push(values);
      },
      bezierCurveTo(...values) {
        coordinates.push(values);
      },
      ellipse(...values) {
        coordinates.push(values);
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
      moveTo(...values) {
        coordinates.push(values);
      },
      lineTo(...values) {
        coordinates.push(values);
      },
      arc(...values) {
        coordinates.push(values);
      },
      fillRect(...values) {
        coordinates.push(values);
      },
    },
    {
      get: (target, property) => target[property] ?? (() => {}),
      set(target, property, value) {
        if (property === "fillStyle") fills.push(value);
        target[property] = value;
        return true;
      },
    },
  );
  return { context, fills, coordinates };
}

test("tidal supports expose timber below fixed decks and follow each harbor heading", () => {
  const high = canvasContext();
  drawTidalPierSupports(high.context, PORT_NAMES.velquorin, 0);
  drawTidalPierSupports(high.context, "Unknown", 120000);
  assert.deepEqual(high.coordinates, []);
  const render = (time, heading, evolution, name = PORT_NAMES.velquorin) => {
    const target = canvasContext();
    drawTidalPierSupports(target.context, name, time, evolution, heading);
    return target.coordinates;
  };
  const low = render(120000);
  assert.ok(low.length > 0);
  assert.ok(low.flat().every(Number.isFinite));
  assert.notDeepEqual(low, render(60000));
  assert.notDeepEqual(low, render(120000, Math.PI / 2));
  assert.ok(
    render(120000, undefined, { level: 3 }, PORT_NAMES.orvessaQuay).length >
      render(120000, undefined, { level: 0 }, PORT_NAMES.orvessaQuay).length,
  );
  assert.deepEqual(low, render(360000));
});

test("foundry glow, sparks, and smoke use bounded palettes while animating", () => {
  const palettes = new Map([
    ["249,148,68", new Set()],
    ["255,183,86", new Set()],
    ["79,73,65", new Set()],
  ]);
  for (let frame = 0; frame < 150; frame++) {
    const { context, fills } = canvasContext();
    drawPortActivity(context, PORT_NAMES.drazhOvek, frame * 217, 1.5);
    for (const [rgb, colors] of palettes) {
      const matching = fills.filter((style) =>
        style.startsWith(`rgba(${rgb},`),
      );
      assert.equal(
        matching.length,
        rgb === "249,148,68" ? 1 : rgb === "255,183,86" ? 5 : 6,
      );
      matching.forEach((style) => colors.add(style));
    }
  }
  for (const colors of palettes.values())
    assert.ok(colors.size > 20 && colors.size <= 128);
});

test("port activity skips unknown ports and distant miniatures", () => {
  const { context, fills } = canvasContext();
  drawPortActivity(context, "Unknown", 1000, 2);
  drawPortActivity(context, PORT_NAMES.drazhOvek, 1000, 1);
  assert.deepEqual(fills, []);
});

test("a frame refreshes one stale harbor plate, and none stays stale for long", () => {
  const originalDocument = globalThis.document;
  const bakes = [];
  globalThis.document = {
    createElement: () => {
      const canvas = {
        getContext: () => {
          bakes.push(canvas);
          return canvasContext().context;
        },
      };
      return canvas;
    },
  };
  try {
    const ports = [
      PORT_NAMES.velquorin,
      PORT_NAMES.drazhOvek,
      PORT_NAMES.vesperport,
    ];
    const cache = createPortMiniatureCache();
    const { context } = canvasContext();
    const frame = (time) => {
      const before = bakes.length;
      cache.beginFrame(1);
      for (const name of ports)
        cache.draw(context, name, {}, undefined, sceneLighting(time));
      return bakes.length - before;
    };
    // New plates always bake, whatever the budget.
    assert.equal(frame(0.3), 3);
    // A light step refreshes the plates one per frame.
    assert.equal(frame(0.33), 1);
    assert.equal(frame(0.33), 1);
    assert.equal(frame(0.33), 1);
    assert.equal(frame(0.33), 0);
    // Light that changes every frame still reaches each plate within
    // three stale frames.
    const plates = bakes.slice(0, 3);
    const refreshed = new Map(plates.map((plate) => [plate, 0]));
    for (let index = 1; index <= 24; index++) {
      const start = bakes.length;
      frame(0.36 + index * 0.02);
      for (const plate of bakes.slice(start)) {
        assert.ok(index - refreshed.get(plate) <= 4);
        refreshed.set(plate, index);
      }
    }
    for (const index of refreshed.values()) assert.ok(index >= 21);
    // A fractional budget repaints one plate every few frames, in turn, and
    // light steps passed over while a plate waits cost nothing extra.
    const turns = [];
    for (let index = 0; index < 48; index++) {
      const start = bakes.length;
      cache.beginFrame(1 / 4);
      for (const name of ports)
        cache.draw(context, name, {}, undefined, sceneLighting(index * 0.02));
      assert.ok(bakes.length - start <= 1);
      turns.push(...bakes.slice(start).map((plate) => plates.indexOf(plate)));
    }
    assert.ok(turns.length >= 11 && turns.length <= 13, `${turns.length}`);
    for (let index = 3; index < turns.length; index++)
      assert.equal(turns[index], turns[index - 3]);
    assert.equal(new Set(turns.slice(0, 3)).size, 3);
    // A cache that never begins a frame keeps every plate current.
    const menu = createPortMiniatureCache(4);
    const before = bakes.length;
    for (const time of [0.3, 0.33, 0.36])
      for (const name of ports)
        menu.draw(context, name, {}, undefined, sceneLighting(time));
    assert.equal(bakes.length - before, 9);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("cached roof and dock accents follow the harbor heading and stay selective at night", () => {
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({ getContext: () => canvasContext().context }),
  };
  try {
    const cache = createPortMiniatureCache();
    const { context, coordinates } = canvasContext();
    const strokes = [];
    context.stroke = () => strokes.push(context.strokeStyle);
    cache.drawLights(context, "Unknown", sceneLighting(0));
    cache.drawLights(context, PORT_NAMES.velquorin, sceneLighting(0));
    assert.equal(strokes.length, 0);
    cache.draw(context, PORT_NAMES.velquorin);
    cache.drawLights(context, PORT_NAMES.velquorin, sceneLighting());
    assert.equal(strokes.length, 0);
    cache.drawLights(context, PORT_NAMES.velquorin, sceneLighting(0));
    assert.deepEqual(strokes, ["rgba(255,199,112,0.72)"]);
    assert.ok(
      coordinates.length > 4,
      "both docks and selected roofs catch light",
    );
    assert.ok(coordinates.flat().every(Number.isFinite));
    const originalEdges = structuredClone(coordinates);
    coordinates.length = 0;
    cache.draw(context, PORT_NAMES.velquorin, {}, Math.PI / 2);
    cache.drawLights(context, PORT_NAMES.velquorin, sceneLighting(0));
    assert.notDeepEqual(coordinates, originalEdges);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("a harbor at night shows lit panes and lamplight, and none by day", () => {
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({ getContext: () => canvasContext().context }),
  };
  try {
    const cache = createPortMiniatureCache();
    const name = PORT_NAMES.velquorin;
    const lights = (time) => {
      const { context, fills } = canvasContext();
      const images = [];
      context.drawImage = (image) => images.push(image);
      cache.draw(canvasContext().context, name, {}, 0, sceneLighting(time));
      cache.drawLights(context, name, sceneLighting(time), "halo");
      return { fills, images };
    };
    const night = lights(0);
    assert.ok(night.fills.some((fill) => /^rgba\(255,222,150,/.test(fill)));
    // The plate itself is lifted out of the dark, then each pane gets a halo.
    assert.notEqual(night.images[0], "halo");
    const halos = night.images.filter((image) => image === "halo").length;
    assert.ok(halos > 3 && halos === night.images.length - 1);
    const day = lights(0.5);
    assert.deepEqual([day.fills, day.images], [[], []]);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test("all harbor silhouettes and live activity render with finite coordinates", () => {
  for (const name of Object.values(PORT_NAMES)) {
    for (const heading of [-Math.PI, -0.34, Math.PI / 2]) {
      const { context, fills, coordinates } = canvasContext();
      assert.equal(hasPortMiniature(name), true);
      assert.equal(
        drawPortMiniature(
          context,
          name,
          { level: 3, foundries: true },
          heading,
        ),
        true,
      );
      drawPortActivity(context, name, 14000, 2, 0.3, heading, { level: 3 });
      assert.ok(fills.length > 40);
      assert.ok(coordinates.flat().every(Number.isFinite), name);
    }
  }
  assert.equal(drawPortMiniature(canvasContext().context, "Unknown"), false);
});

test("harbor architecture plates reuse artwork and refresh when development or heading changes", () => {
  const oldDocument = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const recording = canvasContext();
      const canvas = { ...recording, getContext: () => recording.context };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    const cache = createPortMiniatureCache();
    const { context } = canvasContext();
    assert.equal(cache.draw(context, "Unknown"), false);
    assert.equal(canvases.length, 0);
    cache.draw(context, PORT_NAMES.velquorin, { level: 0 });
    const first = canvases[0].fills.length;
    cache.draw(context, PORT_NAMES.velquorin, { level: 0 });
    assert.equal(canvases[0].fills.length, first);
    cache.draw(
      context,
      PORT_NAMES.velquorin,
      { level: 0 },
      undefined,
      undefined,
      undefined,
      120000,
    );
    assert.equal(
      canvases[0].fills.length,
      first,
      "tides reuse the architecture plate",
    );
    cache.draw(context, PORT_NAMES.velquorin, { level: 3 });
    const developed = canvases[0].fills.length;
    assert.ok(developed - first > first);
    cache.draw(context, PORT_NAMES.velquorin, { level: 3 }, Math.PI);
    assert.ok(canvases[0].fills.length > developed);
    const beforeNight = canvases[0].fills.length;
    cache.draw(
      context,
      PORT_NAMES.velquorin,
      { level: 3 },
      Math.PI,
      sceneLighting(0),
    );
    assert.ok(canvases[0].fills.length > beforeNight);
    assert.ok(canvases[0].fills.includes("rgba(12,24,48,0.16)"));
    const nightFills = canvases[0].fills.length;
    cache.draw(
      context,
      PORT_NAMES.velquorin,
      { level: 3 },
      Math.PI,
      sceneLighting(0.001),
    );
    assert.equal(canvases[0].fills.length, nightFills);
    assert.equal(
      canvases.length,
      1,
      "reuse the allocated plate when a skyline changes",
    );
    cache.draw(context, PORT_NAMES.mirelune);
    assert.equal(canvases.length, 2);
    cache.draw(
      context,
      PORT_NAMES.velquorin,
      { level: 3 },
      Math.PI,
      undefined,
      seasonalAppearance(1),
    );
    const spring = canvases[0].fills.length;
    cache.draw(
      context,
      PORT_NAMES.velquorin,
      { level: 3 },
      Math.PI,
      undefined,
      seasonalAppearance(2),
    );
    assert.equal(
      canvases[0].fills.length,
      spring,
      "reuse artwork within a season",
    );
    cache.draw(
      context,
      PORT_NAMES.velquorin,
      { level: 3 },
      Math.PI,
      undefined,
      seasonalAppearance(37),
    );
    assert.ok(
      canvases[0].fills.length > spring,
      "winter refreshes the same plate",
    );
    const winterDay = canvases[0].fills.length;
    cache.draw(
      context,
      PORT_NAMES.velquorin,
      { level: 3 },
      Math.PI,
      sceneLighting(0),
      seasonalAppearance(37),
    );
    assert.ok(canvases[0].fills.length > winterDay);
    assert.ok(canvases[0].fills.includes("rgba(12,24,48,0.16)"));
    const winterNight = canvases[0].fills.length;
    cache.draw(
      context,
      PORT_NAMES.velquorin,
      { level: 3 },
      Math.PI,
      sceneLighting(0),
      seasonalAppearance(38),
    );
    assert.equal(canvases[0].fills.length, winterNight);
    assert.equal(canvases.length, 2);
  } finally {
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
  }
});

test("seasonal harbor skylines and drifting foliage render in every climate and orientation", () => {
  for (const name of Object.values(PORT_NAMES)) {
    for (const [day, biome] of [
      [1, "temperate"],
      [25, "tropical"],
      [49, "temperate"],
      [73, "alpine"],
    ]) {
      const { context, fills, coordinates } = canvasContext();
      const season = seasonalAppearance(day, biome);
      assert.equal(
        drawPortMiniature(context, name, {}, Math.PI, undefined, season),
        true,
      );
      drawPortActivity(
        context,
        name,
        14000,
        2,
        0.3,
        Math.PI,
        {},
        undefined,
        season,
      );
      assert.ok(fills.length > 40);
      assert.ok(coordinates.flat().every(Number.isFinite), name);
    }
  }
  const spring = canvasContext();
  const winter = canvasContext();
  drawPortMiniature(
    spring.context,
    PORT_NAMES.orvessaQuay,
    {},
    -0.34,
    undefined,
    seasonalAppearance(1),
  );
  drawPortMiniature(
    winter.context,
    PORT_NAMES.orvessaQuay,
    {},
    -0.34,
    undefined,
    seasonalAppearance(37),
  );
  assert.notDeepEqual(spring.fills, winter.fills);
  assert.ok(
    winter.coordinates.length > spring.coordinates.length,
    "snow ridges follow the roof geometry",
  );
});

test("fishing fleets grow for the autumn run and shelter in winter without moving their harbor anchors", () => {
  const counts = [];
  for (const day of [37, 13, 25]) {
    const { context, coordinates } = canvasContext();
    drawHarborBoats(
      context,
      PORT_NAMES.eoswatch,
      14000,
      2,
      0.3,
      0,
      1,
      Math.PI,
      {},
      undefined,
      seasonalAppearance(day),
    );
    assert.ok(coordinates.flat().every(Number.isFinite));
    counts.push(coordinates.length);
  }
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2]);
  const { context, fills } = canvasContext();
  drawHarborBoats(context, "Unknown", 0, 2, 0, 0, 1);
  drawHarborBoats(context, PORT_NAMES.eoswatch, 0, 1, 0, 0, 1);
  assert.deepEqual(fills, []);
});

test("miniature light resets between menu and default chart rendering", () => {
  const day = canvasContext();
  const night = canvasContext();
  const restored = canvasContext();
  drawPortMiniature(day.context, PORT_NAMES.orvessaQuay);
  drawPortMiniature(
    night.context,
    PORT_NAMES.orvessaQuay,
    {},
    undefined,
    sceneLighting(0),
  );
  drawPortMiniature(restored.context, PORT_NAMES.orvessaQuay);
  assert.notDeepEqual(day.fills, night.fills);
  assert.deepEqual(
    day.fills.filter((fill) => typeof fill === "string"),
    restored.fills.filter((fill) => typeof fill === "string"),
  );
});

test("each named harbor keeps deterministic, distinct architectural geometry", () => {
  const signatures = new Set();
  for (const name of Object.values(PORT_NAMES)) {
    const first = canvasContext();
    const second = canvasContext();
    drawPortMiniature(first.context, name);
    // Drawing another town between frames must not leak its projection or seed.
    drawPortMiniature(
      canvasContext().context,
      PORT_NAMES.mirravel,
      {},
      Math.PI,
    );
    drawPortMiniature(second.context, name);
    assert.deepEqual(second.coordinates, first.coordinates, name);
    assert.deepEqual(
      second.fills.filter((fill) => typeof fill === "string"),
      first.fills.filter((fill) => typeof fill === "string"),
      name,
    );
    signatures.add(JSON.stringify(first.coordinates));
  }
  assert.equal(signatures.size, Object.values(PORT_NAMES).length);
});

test("inspection artwork can use a sharper plate without enlarging its chart footprint", () => {
  const oldDocument = globalThis.document;
  const canvases = [];
  const images = [];
  globalThis.document = {
    createElement() {
      const canvas = { getContext: () => canvasContext().context };
      canvases.push(canvas);
      return canvas;
    },
  };
  try {
    const context = { drawImage: (...args) => images.push(args.slice(1)) };
    createPortMiniatureCache().draw(context, PORT_NAMES.orvessaQuay);
    createPortMiniatureCache(4).draw(context, PORT_NAMES.orvessaQuay);
    assert.equal(canvases[1].width, canvases[0].width * 2);
    assert.equal(canvases[1].height, canvases[0].height * 2);
    assert.deepEqual(images[0], images[1]);
  } finally {
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
  }
});

test("painting boat limits bound busy fleets without changing the chart population", () => {
  const render = (limit) => {
    const { context, coordinates } = canvasContext();
    drawHarborBoats(
      context,
      PORT_NAMES.eoswatch,
      14000,
      2,
      0,
      0,
      1,
      undefined,
      { level: 3 },
      undefined,
      seasonalAppearance(25),
      limit,
    );
    return coordinates.length;
  };
  assert.equal(render(0), 0);
  assert.equal(render(2), render(1) * 2);
  assert.ok(render(undefined) > render(2));
});

test("dockside fishing stations use each port's pier and skip other harbor activities", () => {
  const positions = new Set();
  for (const name of [
    PORT_NAMES.mirravel,
    PORT_NAMES.eoswatch,
    PORT_NAMES.ossuwhale,
  ]) {
    const { context, coordinates } = canvasContext();
    drawDocksideFishingBoats(context, name, 14000);
    assert.ok(coordinates.length > 0);
    assert.ok(coordinates.flat().every(Number.isFinite));
    positions.add(JSON.stringify(coordinates));
  }
  assert.equal(positions.size, 3);
  const { context, coordinates } = canvasContext();
  drawDocksideFishingBoats(context, "Unknown", 14000);
  drawDocksideFishingBoats(context, PORT_NAMES.heliovar, 14000);
  assert.deepEqual(coordinates, []);
});
