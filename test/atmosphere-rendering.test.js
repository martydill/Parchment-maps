import assert from "node:assert/strict";
import test from "node:test";
import { sampleLighthouse } from "../src/core/seascape.js";

function canvasContext() {
  const calls = [];
  return new Proxy(
    {
      calls,
      createRadialGradient(...args) {
        calls.push(["createRadialGradient", ...args]);
        return {
          addColorStop: (...stop) => calls.push(["colorStop", ...stop]),
        };
      },
      createLinearGradient(...args) {
        calls.push(["createLinearGradient", ...args]);
        return { addColorStop() {} };
      },
    },
    {
      get(target, property) {
        return (
          target[property] ?? ((...args) => calls.push([property, ...args]))
        );
      },
      set(target, property, value) {
        if (typeof value === "string" || typeof value === "number")
          calls.push([property, value]);
        target[property] = value;
        return true;
      },
    },
  );
}

const canvases = [];
const previousDocument = globalThis.document;
globalThis.document = {
  createElement() {
    const context = canvasContext();
    const canvas = { width: 300, height: 150, getContext: () => context };
    canvases.push({ canvas, context });
    return canvas;
  },
};
let drawNightAtmosphere;
let lighthouseStrength;
try {
  ({ drawNightAtmosphere, lighthouseStrength } =
    await import("../src/atmosphere-rendering.js"));
} finally {
  if (previousDocument === undefined) delete globalThis.document;
  else globalThis.document = previousDocument;
}
const mask = canvases[0];
const paints = () =>
  mask.context.calls.filter(([name]) => name === "clearRect").length;

function options() {
  return {
    lighting: {
      night: 1,
      moon: 0.5,
      storm: 0,
      stars: 0,
      sunrise: 0,
      sunset: 0,
    },
    width: 641,
    height: 481,
    ship: { x: 320, y: 240, angle: 0 },
    lighthouses: [
      { x: 180, y: 200, index: 1 },
      { x: 500, y: 300, index: 2 },
    ],
    time: 1000,
    reducedMotion: false,
  };
}

test("a steady night view reuses mask pixels while beams keep rotating", () => {
  const context = canvasContext();
  const state = options();
  drawNightAtmosphere(context, state);
  const initialPaints = paints();
  const initialBeams = context.calls.filter(([name]) => name === "lineTo");
  context.calls.length = 0;
  drawNightAtmosphere(context, {
    ...state,
    time: 2000,
    ship: { ...state.ship, angle: 1 },
    lighthouses: state.lighthouses.map((light) => ({ ...light })),
  });
  assert.equal(paints(), initialPaints);
  assert.ok(context.calls.some(([name]) => name === "drawImage"));
  assert.notDeepEqual(
    context.calls.filter(([name]) => name === "lineTo"),
    initialBeams,
  );
});

test("night stars reuse a fine palette without losing their twinkle", () => {
  const colors = new Set();
  let previousStyles;
  let changed = false;
  for (let frame = 0; frame < 80; frame++) {
    const context = canvasContext();
    const state = options();
    state.lighting.stars = 1;
    state.time = frame * 123;
    drawNightAtmosphere(context, state);
    const styles = context.calls
      .filter(
        ([property, style]) =>
          property === "fillStyle" && style.startsWith("rgba(223,235,255,"),
      )
      .map(([, style]) => style);
    assert.equal(styles.length, 95);
    styles.forEach((style, index) => {
      colors.add(style);
      const alpha = Number(style.slice(style.lastIndexOf(",") + 1, -1));
      const expected =
        (0.7 + Math.sin(state.time * 0.0015 + index * 4.7) * 0.3) *
        (0.2 + (index % 7) * 0.075);
      assert.ok(Math.abs(alpha - expected) <= 0.65 / 254 + 1e-15);
    });
    if (
      previousStyles &&
      styles.some((style, i) => style !== previousStyles[i])
    )
      changed = true;
    previousStyles = styles;
  }
  assert.ok(changed);
  assert.ok(colors.size > 20 && colors.size <= 128);
});

test("mask changes repaint by the next update, including in-place state edits", () => {
  const context = canvasContext();
  const state = options();
  drawNightAtmosphere(context, state);
  const changes = [
    () => (state.ship.x += 0.0001),
    () => (state.ship.y += 0.0001),
    () => (state.lighting.night = 0.9),
    () => (state.lighting.moon = 0.6),
    () => (state.lighting.storm = 0.2),
    () => (state.width = 642),
    () => (state.height = 482),
    () => (state.lighthouses[0].x += 0.0001),
    () => (state.lighthouses[0].y += 0.0001),
    () => state.lighthouses[0].index++,
    () => state.lighthouses.reverse(),
    () => state.lighthouses.push({ x: 30, y: 100, index: 4 }),
    () => state.lighthouses.pop(),
  ];
  for (const change of changes) {
    const previous = paints();
    state.time += 34;
    change();
    drawNightAtmosphere(context, state);
    assert.equal(paints(), previous + 1);
    drawNightAtmosphere(context, state);
    assert.equal(paints(), previous + 1);
  }
  assert.equal(mask.canvas.width, 321);
  assert.equal(mask.canvas.height, 241);
});

test("sailing reuses the soft night mask briefly without accumulating drift", () => {
  const context = canvasContext();
  const state = options();
  state.time = 10000;
  drawNightAtmosphere(context, state);
  const initial = paints();
  for (const time of [10008, 10016, 10024]) {
    state.time = time;
    state.ship.x += 0.5;
    for (const light of state.lighthouses) light.x += 0.5;
    drawNightAtmosphere(context, state);
    assert.equal(paints(), initial);
  }
  state.time = 10034;
  drawNightAtmosphere(context, state);
  assert.equal(paints(), initial + 1);
  state.time = 10040;
  state.lighthouses[0].y += 2.01;
  drawNightAtmosphere(context, state);
  assert.equal(paints(), initial + 2, "larger movement repaints immediately");
  state.time = 10048;
  state.ship.x += 1.1;
  drawNightAtmosphere(context, state);
  assert.equal(paints(), initial + 2);
  state.time = 10056;
  state.ship.x += 1.1;
  drawNightAtmosphere(context, state);
  assert.equal(paints(), initial + 3, "small steps cannot accumulate drift");
  state.time = 0;
  state.ship.y += 0.01;
  drawNightAtmosphere(context, state);
  assert.equal(paints(), initial + 4, "rewinding time refreshes a moved mask");
});

test("night mask lighting, beacon identity, and quality changes bypass cadence", () => {
  const context = canvasContext();
  const state = options();
  drawNightAtmosphere(context, state);
  for (const change of [
    () => (state.lighting.night = 0.9),
    () => (state.lighting.moon = 0.6),
    () => (state.lighting.storm = 0.2),
    () => state.lighthouses[0].index++,
    () => state.lighthouses.push({ x: 20, y: 30, index: 4 }),
    () => state.lighthouses.pop(),
    () => (state.maskScale = 0.3),
    () => (state.zoom = 2),
    () => state.width++,
    () => state.height++,
  ]) {
    const previous = paints();
    state.time++;
    change();
    drawNightAtmosphere(context, state);
    assert.equal(paints(), previous + 1);
  }
});

test("daylight skips darkness and reduced motion retains a stable beam", () => {
  const context = canvasContext();
  const state = options();
  drawNightAtmosphere(context, state);
  const initialPaints = paints();
  context.calls.length = 0;
  drawNightAtmosphere(context, {
    ...state,
    lighting: { ...state.lighting, night: 0 },
  });
  assert.equal(paints(), initialPaints);
  assert.ok(!context.calls.some(([name]) => name === "drawImage"));
  context.calls.length = 0;
  drawNightAtmosphere(context, { ...state, reducedMotion: true });
  const first = context.calls.filter(([name]) => name === "lineTo");
  context.calls.length = 0;
  drawNightAtmosphere(context, { ...state, time: 9000, reducedMotion: true });
  assert.deepEqual(
    context.calls.filter(([name]) => name === "lineTo"),
    first,
  );
  assert.equal(paints(), initialPaints);
});

test("offscreen lighthouse effects are culled without dropping an incoming beam", () => {
  const context = canvasContext();
  const state = options();
  state.time = 0;
  state.lighthouses = [{ x: -500, y: 200, index: 0 }];
  drawNightAtmosphere(context, state);
  assert.equal(
    context.calls.filter(([name]) => name === "createRadialGradient").length,
    1,
  );
  assert.ok(!context.calls.some(([name]) => name === "lineTo"));
  context.calls.length = 0;
  const bloomRadius = sampleLighthouse(0, 0).glowRadius * 1.8;
  state.lighthouses[0].x = -bloomRadius - 1.25;
  drawNightAtmosphere(context, state);
  // The pencil beam's cone and bright core shaft each take a gradient.
  assert.equal(
    context.calls.filter(([name]) => name === "createRadialGradient").length,
    3,
  );
  assert.ok(context.calls.some(([name, x]) => name === "lineTo" && x > 0));
  context.calls.length = 0;
  state.lighthouses[0].x = -bloomRadius - 0.5;
  drawNightAtmosphere(context, state);
  assert.equal(
    context.calls.filter(([name]) => name === "createRadialGradient").length,
    6,
  );
});

test("flame beacons draw flickering fire without a rotating cone", () => {
  const context = canvasContext();
  const state = options();
  state.lighthouses = [{ x: 180, y: 200, index: 1 }];
  drawNightAtmosphere(context, state);
  assert.ok(!context.calls.some(([name]) => name === "lineTo"));
  const flames = context.calls.filter(([name]) => name === "bezierCurveTo");
  assert.equal(flames.length, 4);
  const initialPaints = paints();
  context.calls.length = 0;
  drawNightAtmosphere(context, { ...state, time: 2000 });
  assert.notDeepEqual(
    context.calls.filter(([name]) => name === "bezierCurveTo"),
    flames,
  );
  assert.equal(paints(), initialPaints);
});

test("reduced motion freezes fire, cinders, bloom and beams together", () => {
  const context = canvasContext();
  const state = options();
  state.reducedMotion = true;
  state.lighthouses = Array.from({ length: 8 }, (_, index) => ({
    x: 60 + index * 70,
    y: 200,
    index,
  }));
  drawNightAtmosphere(context, state);
  const still = [...context.calls];
  context.calls.length = 0;
  drawNightAtmosphere(context, { ...state, time: 59000 });
  assert.deepEqual(context.calls, still);
});

test("paired optics cast opposite feathered beams in their own color", () => {
  const context = canvasContext();
  const state = options();
  state.time = 0;
  state.lighthouses = [{ x: 320, y: 240, index: 4 }];
  drawNightAtmosphere(context, state);
  const { color } = sampleLighthouse(0, 4);
  // Five feather layers and a core shaft per arm.
  const ends = context.calls.filter(([name]) => name === "lineTo");
  assert.equal(ends.length, 12);
  assert.ok(Math.abs(ends[0][1] + ends[6][1] - 640) < 1e-10);
  assert.ok(Math.abs(ends[0][2] + ends[6][2] - 480) < 1e-10);
  assert.ok(
    context.calls.some(
      ([name, , stop]) =>
        name === "colorStop" && stop.startsWith(`rgba(${color},`),
    ),
  );
  const falloffs = context.calls.filter(([name]) => name === "colorStop");
  assert.ok(falloffs.some(([, position]) => position === 0.65));
  assert.ok(
    falloffs.some(
      ([, position, stop]) => position === 1 && stop === `rgba(${color},0)`,
    ),
  );
  assert.ok(
    falloffs.some(([, , stop]) => stop.startsWith("rgba(255,250,236,")),
  );
});

test("optics differ in edge treatment and core shafts", () => {
  const cones = (index) => {
    const context = canvasContext();
    const state = options();
    state.time = 0;
    state.lighthouses = [{ x: 320, y: 240, index }];
    drawNightAtmosphere(context, state);
    return {
      ends: context.calls.filter(([name]) => name === "lineTo"),
      alphas: context.calls
        .filter(([name]) => name === "globalAlpha")
        .map(([, alpha]) => alpha),
    };
  };
  // A crisp pencil: three firm layers plus its shaft.
  const pencil = cones(0);
  assert.equal(pencil.ends.length, 4);
  assert.deepEqual(pencil.alphas.slice(0, 3), [0.3, 0.22, 0.26]);
  // A soft fan has no core and bleeds past its nominal width.
  const fan = cones(2);
  assert.equal(fan.ends.length, 5);
  assert.equal(fan.alphas[0], 0.07);
  const fanSample = sampleLighthouse(0, 2);
  const [, x, y] = fan.ends[0];
  const bearing = Math.atan2(y - 240, x - 320);
  const offset = Math.abs(
    Math.atan2(
      Math.sin(bearing - fanSample.angle),
      Math.cos(bearing - fanSample.angle),
    ),
  );
  assert.ok(Math.abs(offset - fanSample.beamWidth * 1.3) < 1e-9);
});

test("flashing optics dim their beams between bursts", () => {
  const strongest = (time) => {
    const context = canvasContext();
    const state = options();
    state.time = time;
    state.lighthouses = [{ x: 320, y: 240, index: 3 }];
    drawNightAtmosphere(context, state);
    return Math.max(
      ...context.calls
        .filter(([name, position]) => name === "colorStop" && position === 0.06)
        .map(([, , stop]) => Number(stop.split(",")[3].slice(0, -1))),
    );
  };
  assert.ok(strongest(0) > strongest(2000) * 3);
});

test("local light reveals stay compact even for long-range optics", () => {
  const context = canvasContext();
  const state = options();
  state.lighthouses = [{ x: 250, y: 200, index: 4 }];
  mask.context.calls.length = 0;
  drawNightAtmosphere(context, state);
  const radii = mask.context.calls
    .filter(([name]) => name === "createRadialGradient")
    .map((call) => call[6]);
  assert.equal(radii.length, 2);
  assert.equal(radii[1], sampleLighthouse(0, 4).glowRadius * 1.8);
  assert.ok(radii[1] < 65);
  assert.ok(
    mask.context.calls.some(
      ([name, x, y]) => name === "scale" && x === 1 && y === 0.5,
    ),
  );
});

test("a fixed lantern keeps its cone still while the light gently breathes", () => {
  const context = canvasContext();
  const state = options();
  state.lighthouses = [{ x: 180, y: 200, index: 6 }];
  drawNightAtmosphere(context, state);
  const ends = context.calls.filter(([name]) => name === "lineTo");
  const colors = context.calls.filter(([name]) => name === "colorStop");
  assert.equal(ends.length, 5);
  context.calls.length = 0;
  drawNightAtmosphere(context, { ...state, time: 9000 });
  assert.deepEqual(
    context.calls.filter(([name]) => name === "lineTo"),
    ends,
  );
  assert.notDeepEqual(
    context.calls.filter(([name]) => name === "colorStop"),
    colors,
  );
});

test("graphics tiers thin the star field while keeping the layout stable", () => {
  const state = options();
  state.lighting.stars = 1;
  const full = canvasContext();
  drawNightAtmosphere(full, state);
  const scaled = canvasContext();
  drawNightAtmosphere(scaled, { ...state, particleScale: 0.45 });
  const styles = (context) =>
    context.calls.filter(
      ([property, style]) =>
        property === "fillStyle" && style.startsWith("rgba(223,235,255,"),
    ).length;
  assert.equal(styles(scaled), Math.round(95 * 0.45));
  const arcs = (context) =>
    context.calls.filter(([name]) => name === "arc").map(([, x]) => x);
  // The moon disc draws first, then stars in their fixed order: the scaled
  // sky's moon-and-stars window matches the full sky's, never a reshuffle.
  const window = 1 + Math.round(95 * 0.45);
  assert.deepEqual(arcs(scaled).slice(0, window), arcs(full).slice(0, window));
});

test("the darkness mask follows the tier's mask resolution", () => {
  const context = canvasContext();
  const state = options();
  drawNightAtmosphere(context, state);
  assert.equal(mask.canvas.width, Math.ceil(641 * 0.5));
  const basePaints = paints();
  drawNightAtmosphere(context, { ...state, maskScale: 0.3 });
  assert.equal(mask.canvas.width, Math.ceil(641 * 0.3));
  assert.equal(mask.canvas.height, Math.ceil(481 * 0.3));
  assert.equal(paints(), basePaints + 1, "the smaller mask is repainted once");
  drawNightAtmosphere(context, { ...state, maskScale: 0.3 });
  assert.equal(
    paints(),
    basePaints + 1,
    "the same tier reuses the painted mask",
  );
  drawNightAtmosphere(context, state);
  assert.equal(mask.canvas.width, Math.ceil(641 * 0.5));
  assert.equal(
    paints(),
    basePaints + 2,
    "returning to the default tier repaints once",
  );
});

test("zoom repaints the ship's light pool while a steady zoom reuses it", () => {
  const context = canvasContext();
  const state = options();
  drawNightAtmosphere(context, state);
  const initial = paints();
  drawNightAtmosphere(context, { ...state, zoom: 2 });
  assert.equal(paints(), initial + 1);
  drawNightAtmosphere(context, { ...state, zoom: 2, time: 9000 });
  assert.equal(paints(), initial + 1);
  drawNightAtmosphere(context, { ...state, zoom: 0.4 });
  assert.equal(paints(), initial + 2);
});

test("crisis-dimmed beacons lose their beams and dark beacons cast no light", () => {
  assert.equal(lighthouseStrength({}), 1);
  assert.equal(lighthouseStrength(null), 1);
  assert.equal(lighthouseStrength({ strength: -2 }), 0);
  assert.equal(lighthouseStrength({ strength: 9 }), 1.5);
  const beams = (lighthouses) => {
    const context = canvasContext();
    drawNightAtmosphere(context, { ...options(), lighthouses });
    return context.calls.filter(([name]) => name === "lineTo").length;
  };
  const lit = beams([{ x: 180, y: 200, index: 2 }]);
  assert.ok(lit > 0);
  assert.equal(
    beams([{ x: 180, y: 200, index: 2, strength: 0.4, beams: false }]),
    0,
  );
  assert.equal(beams([{ x: 180, y: 200, index: 2, strength: 0 }]), 0);
  const repaint = paints();
  drawNightAtmosphere(canvasContext(), {
    ...options(),
    lighthouses: [{ x: 180, y: 200, index: 2, strength: 0.4 }],
  });
  drawNightAtmosphere(canvasContext(), {
    ...options(),
    lighthouses: [{ x: 180, y: 200, index: 2, strength: 1 }],
  });
  assert.ok(paints() > repaint);
});
