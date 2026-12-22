import test, { after } from "node:test";
import assert from "node:assert/strict";
import { drawWeatherEffects } from "../src/rendering.js";
import { GRAPHICS_PROFILES } from "../src/core/graphics-quality.js";
import { sampleWeatherFront } from "../src/core/weather.js";
import { sceneLighting } from "../src/core/lighting.js";

function recordingContext() {
  const draws = [];
  const gradients = [];
  const states = [];
  const strokes = [];
  const fills = [];
  const rects = [];
  const transforms = [];
  const clears = [];
  const path = [];
  const shadows = [];
  const context = new Proxy(
    {
      globalAlpha: 1,
      globalCompositeOperation: "source-over",
      setTransform(...args) {
        transforms.push(args);
      },
      clearRect(...args) {
        clears.push(args);
      },
      fillRect(...geometry) {
        rects.push({
          geometry,
          color: this.fillStyle,
          operation: this.globalCompositeOperation,
        });
      },
      stroke() {
        strokes.push(this.strokeStyle);
      },
      fill() {
        fills.push(this.globalCompositeOperation);
      },
      save() {
        states.push(this.globalAlpha);
      },
      restore() {
        this.globalAlpha = states.pop();
      },
      drawImage(stamp, ...geometry) {
        draws.push({ stamp, geometry, alpha: this.globalAlpha });
      },
      moveTo(...args) {
        path.push(["moveTo", ...args]);
      },
      lineTo(...args) {
        path.push(["lineTo", ...args]);
      },
      createRadialGradient(...geometry) {
        const stops = [];
        gradients.push({ geometry, stops });
        return { addColorStop: (...stop) => stops.push(stop) };
      },
      createLinearGradient() {
        return { addColorStop() {} };
      },
    },
    {
      get: (target, property) => target[property] ?? (() => {}),
      set(target, property, value) {
        if (property === "shadowBlur" || property === "shadowColor")
          shadows.push([property, value]);
        target[property] = value;
        return true;
      },
    },
  );
  return {
    context,
    draws,
    gradients,
    strokes,
    fills,
    rects,
    transforms,
    clears,
    path,
    shadows,
  };
}

const stampCanvases = [];
const previousDocument = globalThis.document;
globalThis.document = {
  createElement() {
    const recording = recordingContext();
    const canvas = { getContext: () => recording.context, ...recording };
    stampCanvases.push(canvas);
    return canvas;
  },
};
after(() => {
  if (previousDocument === undefined) delete globalThis.document;
  else globalThis.document = previousDocument;
});

function render(overrides = {}) {
  const recording = recordingContext();
  drawWeatherEffects(recording.context, {
    name: "Overcast",
    roughness: 0.5,
    visibilityKm: 12,
    vw: 800,
    vh: 600,
    time: 0,
    reducedMotion: true,
    ...overrides,
  });
  return recording;
}

// Stamps painted by texture alone, such as retinted cloud masses and rain
// curtains, record no gradient of their own.
const lastStops = (stamp) => stamp.gradients.at(-1)?.stops ?? [];
// A puff's stamp is a copy of a cloud mass multiplied by its pigment.
const puffs = ({ draws }) =>
  draws.filter(({ stamp }) =>
    stamp.rects.some(({ operation }) => operation === "multiply"),
  );

// Clouds get their stamps a few at a time; renders until every cloud has.
function settle(overrides = {}) {
  let recording;
  let count;
  do {
    count = stampCanvases.length;
    recording = render(overrides);
  } while (stampCanvases.length > count);
  return recording;
}

test("reduced motion retains storm atmosphere without a frozen lightning flash", () => {
  const fills = [];
  const c = new Proxy(
    {
      globalAlpha: 1,
      fillRect() {
        fills.push(this.fillStyle);
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
      createLinearGradient() {
        return { addColorStop() {} };
      },
    },
    {
      get(target, property) {
        return target[property] ?? (() => {});
      },
    },
  );
  const weather = {
    name: "Rain squalls",
    roughness: 0.5,
    visibilityKm: 6,
    vw: 800,
    vh: 600,
    time: 1000000,
  };
  drawWeatherEffects(c, weather);
  assert.ok(fills.some((fill) => String(fill).startsWith("rgba(222,230,255,")));
  fills.length = 0;
  drawWeatherEffects(c, { ...weather, time: 0, reducedMotion: true });
  assert.ok(fills.some((fill) => String(fill).startsWith("rgba(49,72,98,")));
  assert.ok(
    !fills.some((fill) => String(fill).startsWith("rgba(222,230,255,")),
  );
});

test("cloud stamps reuse colors and opacity during motion and refresh when weather changes", () => {
  const first = puffs(settle());
  const colors = (draws) =>
    draws.map(({ stamp, alpha }) => [stamp.context.fillStyle, alpha]);
  const originalColors = colors(first);
  const count = stampCanvases.length;
  const moving = puffs(
    render({ time: 1000, vw: 1000, vh: 800, windAngle: 0.8 }),
  );
  assert.equal(first.length, 93);
  assert.equal(stampCanvases.length, count);
  assert.deepEqual(
    moving.map(({ stamp, alpha }) => [stamp, alpha]),
    first.map(({ stamp, alpha }) => [stamp, alpha]),
  );
  const fair = puffs(render({ roughness: 0.25 }));
  assert.notDeepEqual(colors(fair), originalColors);
  assert.deepEqual(colors(puffs(render())), originalColors);
  assert.equal(
    stampCanvases.length,
    count,
    "weather changes reuse the canvases",
  );
  // Every puff retints a copy of one of a few baked cloud masses, each built
  // from many soft lobes so its outline billows instead of reading as an oval.
  const masses = new Set(first.map(({ stamp }) => stamp.draws.at(-1).stamp));
  assert.ok(masses.size > 1 && masses.size <= 8);
  for (const mass of masses) {
    assert.ok(mass.gradients.length > 40);
    const alphas = mass.gradients[0].stops.map(([, color]) =>
      Number(color.slice(color.lastIndexOf(",") + 1, -1)),
    );
    assert.deepEqual(alphas, [1, 0.85, 0.35, 0]);
  }
});

// A fresh copy of the module, whose clouds have no stamps yet.
async function freshWeather(name) {
  const { drawWeatherEffects: draw } = await import(
    `../src/rendering.js?${name}`
  );
  return (overrides = {}) => {
    const recording = recordingContext();
    draw(recording.context, {
      name: "Overcast",
      roughness: 0.5,
      visibilityKm: 12,
      vw: 800,
      vh: 600,
      time: 0,
      reducedMotion: true,
      ...overrides,
    });
    return recording;
  };
}

test("start-up paints the cloud masses, so the first cloudy sky only tints copies of them", async () => {
  const { prepareWeatherArt } = await import("../src/rendering.js?prepared");
  const draw = await freshWeather("prepared");
  const before = stampCanvases.length;
  prepareWeatherArt();
  const made = stampCanvases.slice(before);
  const masses = made.filter((canvas) => canvas.gradients.length > 40);
  assert.equal(masses.length, 8);
  // Each is read once, onto one scratch pixel, so the browser paints it now.
  const scratch = made.filter((canvas) => canvas.width === 1);
  assert.equal(scratch.length, 1);
  assert.deepEqual(
    scratch[0].draws.map(({ stamp, geometry }) => [stamp, geometry]),
    masses.map((mass) => [mass, [0, 0, 1, 1]]),
  );
  const again = stampCanvases.length;
  prepareWeatherArt();
  assert.ok(
    stampCanvases.slice(again).every(({ gradients }) => !gradients.length),
    "a second call paints no new mass",
  );
  const sky = stampCanvases.length;
  const drawn = puffs(
    draw({ front: { storm: 1, cloud: 1, rain: 0, fog: 0, lightning: 0 } }),
  );
  assert.equal(drawn.length, 13);
  assert.ok(
    drawn.every(({ stamp }) => masses.includes(stamp.draws.at(-1).stamp)),
  );
  assert.ok(
    stampCanvases.slice(sky).every(({ gradients }) => gradients.length < 40),
    "the sky paints no mass of its own",
  );
});

test("a sky that clouds over gives four clouds their stamps a frame and shows only whole clouds", async () => {
  const draw = await freshWeather("clouding-over");
  const front = { storm: 1, cloud: 1, rain: 0, fog: 0, lightning: 0 };
  const shown = [];
  const made = [];
  let stamps = new Set();
  for (let frame = 0; frame < 9; frame++) {
    const drawn = puffs(draw({ front }));
    const now = new Set(drawn.map(({ stamp }) => stamp));
    made.push([...now].filter((stamp) => !stamps.has(stamp)).length);
    shown.push(drawn.length);
    stamps = now;
  }
  // Clouds alternate three- and four-puff banks (every third is near), so
  // each frame adds four whole clouds: 13 or 14 puffs.
  assert.deepEqual(shown, [13, 26, 40, 53, 66, 80, 93, 93, 93]);
  assert.deepEqual(made, [13, 13, 14, 13, 13, 14, 13, 0, 0]);
  // Once every cloud has its stamps, the sky matches one that never waited.
  const settled = puffs(settle({ front }));
  const look = (draws) =>
    draws.map(({ stamp, geometry, alpha }) => [
      stamp.rects.at(-1).color,
      geometry,
      alpha,
    ]);
  assert.deepEqual(look(puffs(draw({ front }))), look(settled));
});

test("on a still clock the soft weather layer repaints until no cloud waits for stamps", async () => {
  const draw = await freshWeather("still-clock");
  const options = {
    softLayerScale: 0.5,
    front: { storm: 1, cloud: 1, rain: 0, fog: 0, lightning: 0 },
  };
  const paints = [];
  const shown = [];
  let layer;
  for (let frame = 0; frame < 9; frame++) {
    if (layer) layer.draws.length = 0;
    layer = draw(options).draws[0].stamp;
    paints.push(layer.clears.length);
    shown.push(puffs(layer).length);
  }
  // Seven paints make the 28 clouds' stamps, and then the image holds.
  assert.deepEqual(paints, [1, 2, 3, 4, 5, 6, 7, 7, 7]);
  assert.ok(shown[5] < shown[6]);
  assert.deepEqual(shown.slice(7), [0, 0]);
  // A change in the weather finds nothing more to add.
  draw({ ...options, headingAngle: 0.2 });
  assert.equal(puffs(layer).length, shown[6]);
});

test("cloud, shadow, and fog bank motion creates no new radial gradients after warming", () => {
  const options = { name: "Fog and overcast", roughness: 0.3, visibilityKm: 2 };
  const first = render(options);
  const count = stampCanvases.length;
  assert.ok(first.draws.length > 20);
  const originalStamps = first.draws.map(({ stamp }) => stamp);
  for (let frame = 1; frame <= 60; frame++) {
    const next = render({
      ...options,
      time: frame * 16,
      windAngle: frame / 60,
    });
    assert.equal(stampCanvases.length, count);
    // The one viewport edge-fog gradient is outside the particle loops.
    assert.equal(next.gradients.length, 1);
    assert.deepEqual(
      next.draws.map(({ stamp }) => stamp),
      originalStamps,
    );
    assert.equal(next.context.globalAlpha, 1);
    assert.ok(next.draws.every(({ alpha }) => alpha > 0 && alpha < 1));
  }
});

const fronts = [
  { name: "Clear", roughness: 0.08, visibilityKm: 24 },
  { name: "Rain squalls", roughness: 0.5, visibilityKm: 6 },
  { name: "Clear", roughness: 0.08, visibilityKm: 24 },
];
const sunlight = ({ draws }) =>
  draws.filter(({ stamp }) =>
    lastStops(stamp).some(([, color]) => /^rgba\(255,(234|241),/.test(color)),
  );

test("structured fronts suppress early rain and produce clearing sunlight only in daylight", () => {
  const approaching = render({ front: sampleWeatherFront(fronts, 0.35) });
  assert.ok(approaching.draws.length > 10);
  assert.equal(approaching.strokes.length, 0);
  assert.ok(
    render({ front: sampleWeatherFront(fronts, 1) }).strokes.length > 0,
  );
  const front = sampleWeatherFront(fronts, 1.65);
  assert.equal(sunlight(render({ front, daylight: 1 })).length, 4);
  assert.equal(sunlight(render({ front, daylight: 0 })).length, 0);
  const squall = render({
    name: "Squall waters",
    front: sampleWeatherFront(fronts, 2.5),
  });
  assert.ok(squall.strokes.length > 0);
  assert.equal(sunlight(squall).length, 0);
});

test("reduced motion freezes front clouds and clearing beams while retaining atmosphere", () => {
  const front = sampleWeatherFront(fronts, 1.65);
  const first = render({ front, time: 1000 });
  const count = stampCanvases.length;
  const later = render({ front, time: 99000 });
  assert.deepEqual(later.draws, first.draws);
  assert.equal(stampCanvases.length, count);
  const moving = render({ front, time: 99000, reducedMotion: false });
  assert.notDeepEqual(
    moving.draws.map(({ geometry }) => geometry),
    first.draws.map(({ geometry }) => geometry),
  );
  assert.equal(stampCanvases.length, count);
});

test("soft weather uses a reusable smaller layer while rain stays on the target", () => {
  const direct = render();
  const first = render({ softLayerScale: 0.5 });
  assert.equal(first.draws.length, 1);
  const layer = first.draws[0].stamp;
  assert.equal(layer.width, 400);
  assert.equal(layer.height, 300);
  assert.deepEqual(first.draws[0].geometry, [0, 0, 800, 600]);
  assert.deepEqual(layer.transforms.at(-1), [0.5, 0, 0, 0.5, 0, 0]);
  assert.ok(layer.draws.length > 0);
  assert.deepEqual(first.strokes, direct.strokes);
  assert.equal(first.context.globalAlpha, 1);
  const before = layer.clears.length;
  const later = render({ softLayerScale: 0.5, time: 5000, vw: 1001, vh: 601 });
  assert.equal(later.draws[0].stamp, layer);
  assert.equal(layer.width, 501);
  assert.equal(layer.height, 301);
  assert.deepEqual(layer.clears.at(-1), [0, 0, 501, 301]);
  assert.equal(layer.clears.length, before + 1);
  assert.deepEqual(layer.transforms.at(-1), [
    501 / 1001,
    0,
    0,
    301 / 601,
    0,
    0,
  ]);
});

test("soft weather culls only cloud puffs whose conservative bounds miss the screen", () => {
  const direct = puffs(render({ windAngle: 0 }));
  const low = render({ windAngle: 0, softLayerScale: 0.5, vw: 802 });
  const layer = low.draws[0].stamp;
  layer.draws.length = 0;
  // A new viewport repaints the layer at once, even on a frozen clock.
  render({ windAngle: 0, softLayerScale: 0.5 });
  const visible = puffs(layer);
  // A mass turns with the wind, so its bounds are its circumscribed circle.
  const expected = direct.filter(({ geometry: [x, y, w, h] }) => {
    const reach = Math.hypot(w, h) / 2;
    const cx = x + w / 2;
    const cy = y + h / 2;
    return (
      cx + reach >= -1 &&
      cx - reach <= 801 &&
      cy + reach >= -1 &&
      cy - reach <= 601
    );
  });
  const summary = (draws) =>
    draws.map(({ geometry, alpha }) => [...geometry, alpha]);
  assert.ok(visible.length < direct.length);
  assert.deepEqual(summary(visible), summary(expected));
});

test("the soft weather layer refreshes at 30 Hz and is composited on every frame", () => {
  const moving = { softLayerScale: 0.5, reducedMotion: false, windAngle: 0.3 };
  const first = render({ ...moving, time: 10000 });
  const layer = first.draws[0].stamp;
  const clears = layer.clears.length;
  const between = render({ ...moving, time: 10016 });
  assert.equal(between.draws[0].stamp, layer, "the image is still shown");
  assert.deepEqual(between.draws[0].geometry, [0, 0, 800, 600]);
  assert.equal(layer.clears.length, clears, "but not painted again");
  render({ ...moving, time: 10034 });
  assert.equal(layer.clears.length, clears + 1, "the interval repaints it");
  render({ ...moving, time: 10040, vw: 900 });
  assert.equal(layer.clears.length, clears + 2, "a resize repaints at once");

  // On a frozen clock, nothing but a change in the weather repaints.
  const frozen = { softLayerScale: 0.5, headingAngle: 0 };
  render(frozen);
  const settled = layer.clears.length;
  render(frozen);
  assert.equal(layer.clears.length, settled);
  render({ ...frozen, headingAngle: 0.4 });
  assert.equal(layer.clears.length, settled + 1, "turning moves the fog");
  render({
    ...frozen,
    headingAngle: 0.4,
    front: { storm: 0.6, cloud: 1, rain: 0, fog: 0, lightning: 0 },
  });
  assert.equal(layer.clears.length, settled + 2, "weather changes the sky");
});

test("a storm step retints a bounded number of cloud masks per frame", () => {
  const front = (storm) => ({ storm, cloud: 1, rain: 0, fog: 0, lightning: 0 });
  const retinted = (draws, before) =>
    draws.filter(({ stamp }) => stamp.rects.length > before.get(stamp)).length;
  const settle = (storm) => {
    let recording;
    for (let frame = 0; frame < 8; frame++)
      recording = render({ front: front(storm) });
    return puffs(recording);
  };
  const stormy = settle(1);
  assert.equal(stormy.length, 93);
  const counts = () =>
    new Map(stormy.map(({ stamp }) => [stamp, stamp.rects.length]));
  let before = counts();
  render({ front: front(0.5) });
  assert.equal(retinted(stormy, before), 16, "one frame retints sixteen");
  for (let frame = 0; frame < 5; frame++) render({ front: front(0.5) });
  before = counts();
  const calm = puffs(render({ front: front(0.5) }));
  assert.equal(retinted(stormy, before), 0, "every mask caught up in six");
  const colors = calm.map(({ stamp }) => stamp.context.fillStyle);
  // Within one 1/64 storm step the pigment holds; opacity still follows.
  before = counts();
  const nudged = puffs(render({ front: front(0.505) }));
  assert.equal(retinted(stormy, before), 0);
  assert.deepEqual(
    nudged.map(({ stamp }) => stamp.context.fillStyle),
    colors,
  );
  assert.ok(nudged.every(({ alpha }, index) => alpha > calm[index].alpha));
});

test("changing storm colours retints cloud masks without new gradients or textures", () => {
  const first = puffs(
    render({ front: { storm: 1, cloud: 1, rain: 0, fog: 0, lightning: 0 } }),
  );
  const textures = stampCanvases.length;
  const gradients = first.map(({ stamp }) => stamp.gradients.length);
  const paints = first.map(({ stamp }) => stamp.rects.length);
  render({ front: { storm: 0.7, cloud: 1, rain: 0, fog: 0, lightning: 0 } });
  assert.equal(stampCanvases.length, textures);
  first.forEach(({ stamp }, index) => {
    assert.equal(stamp.gradients.length, gradients[index]);
    assert.ok(stamp.rects.length >= paints[index]);
    assert.equal(stamp.rects.at(-1).operation, "multiply");
  });
  assert.ok(
    first.some(({ stamp }, index) => stamp.rects.length > paints[index]),
  );
});

test("the storm arc inks the sky in quantized grades", () => {
  const brewing = render({
    arc: {
      stage: "brewing",
      grade: 2,
      ink: 0.15,
      swell: 0.6,
      birds: 0.3,
      crew: 0.4,
      flicker: 0.5,
      cadence: 8,
      gold: 0,
      rainbow: 0,
      build: 0.5,
    },
  });
  const washes = brewing.rects.filter(({ color }) =>
    String(color).startsWith("rgba(26,35,52,"),
  );
  assert.equal(washes.length, 1);
  assert.equal(washes[0].color, "rgba(26,35,52,0.15)");
  const fair = render({
    arc: {
      stage: "fair",
      grade: 0,
      ink: 0,
      swell: 0,
      birds: 1,
      crew: 0,
      flicker: 0,
      cadence: 8.7,
      gold: 0,
      rainbow: 0,
      build: 0,
    },
  });
  assert.ok(
    !fair.rects.some(({ color }) => String(color).startsWith("rgba(26,35,52,")),
  );
});

test("the rainbow paints a spectral radial wedge only after the break", () => {
  const arc = {
    stage: "afterglow",
    grade: 1,
    ink: 0.075,
    swell: 0.2,
    birds: 0.9,
    crew: 0,
    flicker: 0,
    cadence: 8.7,
    gold: 0.4,
    rainbow: 0.8,
    build: 0.2,
  };
  const afterglow = render({
    front: {
      storm: 0.1,
      cloud: 0.4,
      rain: 0,
      lightning: 0,
      fog: 0,
      sunbreak: 0.9,
    },
    arc,
  });
  const wedges = afterglow.gradients.filter(
    ({ geometry }) => geometry.length === 6,
  );
  // Two offset watercolor passes bleed the band like pigment on wet paper.
  assert.equal(wedges.length, 2);
  const stops = wedges[0].stops;
  assert.deepEqual(
    stops.map(([position]) => position),
    [0, 0.18, 0.34, 0.5, 0.66, 0.82, 1],
  );
  assert.ok(stops.some(([, color]) => color.includes("116,186,150")));
  assert.ok(stops.at(-1)[1].includes("214,92,74"));
  // Both watercolor passes composite as light over the clearing cloud.
  const screenFills = afterglow.rects.filter(
    ({ operation }) => operation === "screen",
  );
  assert.ok(screenFills.length >= 2, `screen fills: ${screenFills.length}`);
  const dry = render({
    front: {
      storm: 0.5,
      cloud: 0.7,
      rain: 0.3,
      lightning: 0.2,
      fog: 0,
      sunbreak: 0,
    },
    arc: { ...arc, rainbow: 0, gold: 0 },
  });
  assert.equal(
    dry.gradients.filter(({ geometry }) => geometry.length === 6).length,
    0,
  );
});

test("storm arc cadence lands the next strike sooner than the legacy interval", () => {
  const front = {
    storm: 1,
    cloud: 1,
    rain: 0.8,
    lightning: 1,
    fog: 0,
    sunbreak: 0,
  };
  const flash = (recording) =>
    recording.rects.some(({ color }) =>
      String(color).startsWith("rgba(222,230,255,"),
    );
  // Legacy cadence: the next strike waits at least ~1.7s.
  const legacyStart = render({ front, time: 8_000_000, reducedMotion: false });
  assert.ok(flash(legacyStart), "the first strike should flash immediately");
  assert.ok(!flash(render({ front, time: 8_001_500, reducedMotion: false })));
  // Arc cadence of one second lands the follow-up strike within 1.5s.
  const arc = {
    stage: "tempest",
    grade: 4,
    ink: 0.34,
    swell: 1,
    birds: 0,
    crew: 1,
    flicker: 0,
    cadence: 1,
    gold: 0,
    rainbow: 0,
    build: 1,
  };
  const start = render({
    front,
    time: 9_000_000,
    reducedMotion: false,
    arc,
  });
  assert.ok(flash(start));
  assert.ok(
    flash(render({ front, time: 9_001_500, reducedMotion: false, arc })),
  );
});

test("sheet lightning flickers inside the cloud while the squall brews", () => {
  const arc = {
    stage: "brewing",
    grade: 3,
    ink: 0.24,
    swell: 0.7,
    birds: 0.1,
    crew: 0.2,
    flicker: 0.8,
    cadence: 8.7,
    gold: 0,
    rainbow: 0,
    build: 0.6,
  };
  const front = {
    storm: 0.2,
    cloud: 0.8,
    rain: 0.05,
    lightning: 0,
    fog: 0,
    sunbreak: 0,
  };
  const brewing = render({
    front,
    time: 12_000_000,
    reducedMotion: false,
    arc,
  });
  const washes = brewing.rects.filter(
    ({ color, operation }) =>
      typeof color === "object" && operation === "source-over",
  );
  assert.ok(washes.length > 0, "no sheet-lightning wash was drawn");
  // A beat later the flicker has faded, and the next one is seconds away.
  const later = render({
    front,
    time: 12_000_400,
    reducedMotion: false,
    arc,
  });
  assert.equal(
    later.rects.filter(
      ({ color, operation }) =>
        typeof color === "object" && operation === "source-over",
    ).length,
    0,
  );
});

test("graphics tiers thin clouds, rain, and fog banks while stamps stay cached", () => {
  const overcast = { name: "Overcast", roughness: 0.5, visibilityKm: 12 };
  const full = settle(overcast);
  const before = stampCanvases.length;
  assert.equal(puffs(full).length, 93);
  // 28 clouds at full scale become 14 at half: ten 3-puff banks plus four
  // 4-puff near banks.
  const half = render({ ...overcast, particleScale: 0.5 });
  assert.equal(puffs(half).length, 46);
  assert.equal(stampCanvases.length, before, "scaled counts reuse the stamps");

  const downpour = { storm: 1, cloud: 1, rain: 1, fog: 0, lightning: 0 };
  const wet = render({ front: downpour, reducedMotion: false });
  const drops = (recording) =>
    recording.path.filter(([operation]) => operation === "moveTo").length;
  assert.equal(drops(wet), 330);
  assert.equal(
    drops(
      render({ front: downpour, reducedMotion: false, particleScale: 0.5 }),
    ),
    165,
  );

  const haar = { storm: 0, cloud: 0, rain: 0, fog: 1, lightning: 0 };
  const fogBanks = (recording) =>
    recording.draws.filter(({ stamp }) =>
      lastStops(stamp).some(([, color]) =>
        color.startsWith("rgba(224,228,232,"),
      ),
    );
  assert.equal(fogBanks(render({ front: haar })).length, 9);
  assert.equal(fogBanks(render({ front: haar, particleScale: 0.5 })).length, 5);
});

test("lightning profiles simplify the jag and drop the glow", () => {
  const storm = { storm: 1, cloud: 1, rain: 0, fog: 0, lightning: 1 };
  const jag = (recording) =>
    recording.path.filter(([operation]) => operation === "lineTo").length;
  const glowing = render({
    front: storm,
    reducedMotion: false,
    time: 11_000_000,
  });
  // A forked bolt on high; a plain one with a single fork on low.
  assert.ok(jag(glowing) > 60, `${jag(glowing)} corners`);
  assert.ok(
    glowing.shadows.some(
      ([property, value]) => property === "shadowBlur" && value === 22,
    ),
  );
  const dimmed = render({
    front: storm,
    reducedMotion: false,
    time: 22_000_000,
    lightning: GRAPHICS_PROFILES.low.lightning,
  });
  assert.ok(jag(dimmed) > 0 && jag(dimmed) < jag(glowing) / 2);
  assert.ok(!dimmed.shadows.some(([property]) => property === "shadowBlur"));
});

test("tier pacing spaces strikes apart while reduced motion always wins", () => {
  const storm = { storm: 1, cloud: 1, rain: 0, fog: 0, lightning: 1 };
  const flashFills = (recording) =>
    recording.rects.filter(({ color }) =>
      String(color).startsWith("rgba(222,230,255,"),
    );
  // High tier strikes land within 8000ms, so a second flash is guaranteed.
  render({ front: storm, reducedMotion: false, time: 31_000_000 });
  assert.ok(
    flashFills(render({ front: storm, reducedMotion: false, time: 31_008_000 }))
      .length > 0,
  );
  // Low tier strikes wait at least 2400 * 2.6 = 6240ms, so 6239ms later the
  // sky is still dark.
  const low = { lightning: GRAPHICS_PROFILES.low.lightning };
  render({ front: storm, reducedMotion: false, time: 32_000_000, ...low });
  assert.equal(
    flashFills(
      render({ front: storm, reducedMotion: false, time: 32_006_239, ...low }),
    ).length,
    0,
  );
  // Reduced motion keeps every tier's lightning off, including high.
  assert.equal(
    flashFills(
      render({
        front: storm,
        reducedMotion: true,
        time: 33_000_000,
        lightning: GRAPHICS_PROFILES.high.lightning,
      }),
    ).length,
    0,
  );
});

const edgeFog = ({ gradients }) =>
  gradients.find(
    ({ stops }) => stops.length === 2 && /,0\)$/.test(stops[0][1]),
  );
const fogBanks = ({ draws }) =>
  draws.filter(({ stamp }) => {
    const stops = lastStops(stamp);
    return (
      stops.length === 2 &&
      stops[0][1].endsWith(",1)") &&
      !stops[0][1].startsWith("rgba(28,47,58,")
    );
  });

test("night weather is lit by the moon instead of daylight pigments", () => {
  const options = { name: "Fog and overcast", roughness: 0.3, visibilityKm: 2 };
  // Bank stamps are reused and retinted, so read each tint right away.
  const bankColor = (recording) =>
    lastStops(fogBanks(recording)[0].stamp)[0][1];
  const brightness = (recording) => {
    const colors = puffs(recording).map(({ stamp }) =>
      stamp.context.fillStyle.match(/\d+/g).map(Number),
    );
    return (
      colors.reduce((sum, [r, g, b]) => sum + r + g + b, 0) / colors.length
    );
  };
  const day = render({ ...options, lighting: sceneLighting(0.5) });
  assert.equal(bankColor(day), "rgba(224,228,232,1)");
  const dayClouds = brightness(day);
  const dayStamps = fogBanks(day).map(({ stamp }) => stamp);
  const night = render({ ...options, lighting: sceneLighting(0, 0, 5) });
  assert.equal(bankColor(night), "rgba(66,80,104,1)");
  // Puffs retint a few per frame, so let the night settle before measuring.
  let settled = night;
  for (let frame = 0; frame < 10; frame++)
    settled = render({ ...options, lighting: sceneLighting(0, 0, 5) });
  const nightClouds = brightness(settled);
  assert.deepEqual(
    fogBanks(night).map(({ stamp }) => stamp),
    dayStamps,
  );
  assert.match(edgeFog(day).stops[1][1], /^rgba\(224,228,232,/);
  assert.match(edgeFog(night).stops[1][1], /^rgba\(66,80,104,/);
  const count = stampCanvases.length;
  render({ ...options, lighting: sceneLighting(0, 0, 5), time: 500 });
  assert.equal(stampCanvases.length, count);
  // Clouds darken; their shadows vanish without a sun.
  assert.ok(nightClouds < dayClouds * 0.65);
  const shadows = (recording) =>
    recording.draws.filter(({ stamp }) =>
      lastStops(stamp)[0]?.[1].startsWith("rgba(28,47,58"),
    );
  assert.ok(shadows(day).length > 0);
  assert.equal(shadows(night).length, 0);
  // Without lighting the daylight pigments stay, as before.
  assert.match(edgeFog(render(options)).stops[1][1], /^rgba\(224,228,232,/);
});

test("fog clears around the ship and gathers on the coasts", () => {
  const options = {
    name: "Morning fog",
    roughness: 0.05,
    visibilityKm: 9,
    vw: 1280,
    vh: 800,
  };
  const centered = edgeFog(render(options));
  assert.deepEqual(centered.geometry.slice(0, 2), [640, 400]);
  const ship = { x: 500, y: 300 };
  const placed = render({ ...options, ship, sightRadius: 190 });
  const ring = edgeFog(placed).geometry;
  assert.deepEqual([ring[0], ring[1], ring[3], ring[4]], [500, 300, 500, 300]);
  assert.ok(ring[5] < centered.geometry[5], "fog closes toward the sight");
  // Banks near the vessel are thinner than the same banks far from it.
  const near = fogBanks(render({ ...options, ship, sightRadius: 190 }));
  const far = fogBanks(
    render({ ...options, ship: { x: -5000, y: -5000 }, sightRadius: 190 }),
  );
  assert.equal(near.length, far.length);
  assert.ok(near.some(({ alpha }, index) => alpha < far[index].alpha));
  // Coastal banks draw at their sites; a close one is thinned.
  const coastalFog = [
    { x: 900, y: 600, radius: 100, phase: 0, density: 1 },
    { x: 505, y: 305, radius: 100, phase: 0, density: 1 },
  ];
  const coastal = render({ ...options, ship, sightRadius: 190, coastalFog })
    .draws.filter(({ stamp }) => lastStops(stamp).length === 3)
    .filter(({ geometry }) => geometry[2] === 200);
  assert.equal(coastal.length, 2);
  assert.deepEqual(coastal[0].geometry, [800, 500, 200, 200]);
  assert.ok(coastal[1].alpha < coastal[0].alpha);
  // No particles, or no fog, means no coastal banks.
  const none = render({
    ...options,
    ship,
    sightRadius: 190,
    coastalFog,
    particleScale: 0,
  }).draws.filter(({ geometry }) => geometry[2] === 200);
  assert.equal(none.length, 0);
  const clear = render({
    name: "Clear",
    roughness: 0.05,
    visibilityKm: 30,
    coastalFog,
  });
  assert.equal(clear.draws.length, 0);
});

test("faint coastal fog is skipped rather than drawn invisibly", () => {
  const recording = render({
    name: "Light haze",
    roughness: 0,
    visibilityKm: 7.45,
    coastalFog: [{ x: 10, y: 10, radius: 50, phase: 0, density: 0.1 }],
  });
  assert.equal(
    recording.draws.filter(({ geometry }) => geometry[2] === 100).length,
    0,
  );
});

test("squall clouds trail rain curtains and storm fronts arrive as a ragged wall", () => {
  const curtains = ({ draws }) =>
    draws.filter(({ stamp }) => stamp.width === 128 && stamp.height === 256);
  const frontMasses = ({ draws }) =>
    draws.filter(({ stamp }) =>
      stamp.rects.some(
        ({ operation, color }) =>
          operation === "source-atop" && color === "rgb(30,43,60)",
      ),
    );
  const front = (storm, rain) => ({
    storm,
    cloud: 1,
    rain,
    fog: 0,
    lightning: 0,
  });
  // Dry overcast and fair rain hang no curtains; a wet storm does.
  assert.equal(curtains(render({ front: front(1, 0) })).length, 0);
  assert.equal(curtains(render({ front: front(0, 1) })).length, 0);
  const squall = render({ front: front(1, 1) });
  const hung = curtains(squall);
  assert.ok(hung.length > 3 && hung.length < 28);
  assert.ok(hung.every(({ alpha }) => alpha > 0 && alpha < 0.6));
  // Curtains reuse one baked texture and fade with the rain.
  assert.equal(new Set(hung.map(({ stamp }) => stamp)).size, 1);
  const drizzle = curtains(render({ front: front(1, 0.3) }));
  assert.equal(drizzle.length, hung.length);
  assert.ok(drizzle.every(({ alpha }, index) => alpha < hung[index].alpha));
  const count = stampCanvases.length;
  render({ front: front(1, 1), time: 4000, reducedMotion: false });
  assert.equal(stampCanvases.length, count, "motion bakes nothing new");

  // The front's leading edge is broken by dark billowing masses.
  const wall = frontMasses(squall);
  assert.equal(wall.length, 9);
  assert.equal(new Set(wall.map(({ stamp }) => stamp)).size, 4);
  assert.equal(frontMasses(render({ front: front(0, 1) })).length, 0);
});
