import test from "node:test";
import assert from "node:assert/strict";
import {
  drawHullReflection,
  drawMerchantShip,
  drawShip,
} from "../src/ship-rendering.js";
import {
  getShipModelProfile,
  SHIP_MODEL_IDS,
} from "../src/core/ship-models.js";
import { MAP_TILT_TAN } from "../src/core/projection.js";
import { sampleWaterReflection } from "../src/core/seascape.js";
import { parchmentGrade } from "../src/core/ship-materials.js";
import { sceneLighting } from "../src/core/lighting.js";

// Reflections trace their silhouette into a Path2D; keep its commands so the
// geometry can be inspected and compared like direct context calls.
globalThis.Path2D ??= class {
  commands = [];
  moveTo(...args) {
    this.commands.push(["moveTo", ...args]);
  }
  lineTo(...args) {
    this.commands.push(["lineTo", ...args]);
  }
  closePath() {
    this.commands.push(["closePath"]);
  }
};

// Context calls with the commands of each filled path spliced in place.
function traced(calls) {
  return calls.flatMap((call) =>
    call[0] === "fill" && call[1]?.commands ? call[1].commands : [call],
  );
}

function canvasContext() {
  const calls = [];
  const context = new Proxy(
    { calls },
    {
      get(target, property) {
        if (property in target) return target[property];
        return (...args) => calls.push([property, ...args]);
      },
      set(target, property, value) {
        calls.push([property, value]);
        target[property] = value;
        return true;
      },
    },
  );
  return context;
}

test("each merchant vessel class draws a detailed projected model", () => {
  for (const [index, vesselClass] of SHIP_MODEL_IDS.entries()) {
    const context = canvasContext();
    drawMerchantShip(context, {
      x: 120,
      y: 80,
      angle: index * 0.31,
      vesselClass,
      idNum: index + 1,
      color: "#a83f2f",
    });
    assert.ok(
      context.calls.some(([method]) => method === "fill"),
      vesselClass,
    );
    assert.ok(
      context.calls.some(([method]) => method === "stroke"),
      vesselClass,
    );
    assert.ok(
      context.calls.some(([method]) => method === "lineTo"),
      vesselClass,
    );
  }
});

test("warm hull geometry saves work and survives eviction", () => {
  const merchant = {
    x: 10,
    y: 20,
    angle: 0.7,
    vesselClass: "brig",
    idNum: 12345,
  };
  const render = (idNum = merchant.idNum) => {
    const context = canvasContext();
    drawMerchantShip(context, { ...merchant, idNum }, 1, 10, {
      reducedMotion: true,
    });
    return context.calls;
  };
  const sin = Math.sin;
  let samples = 0;
  let first;
  let second;
  let coldSamples;
  let warmSamples;
  try {
    Math.sin = (...args) => {
      samples++;
      return sin(...args);
    };
    first = render();
    coldSamples = samples;
    samples = 0;
    second = render();
    warmSamples = samples;
  } finally {
    Math.sin = sin;
  }
  assert.ok(
    warmSamples < coldSamples,
    "warm frames skip procedural timber work",
  );
  assert.deepEqual(second, first);
  for (let seed = 20000; seed < 20040; seed++) render(seed);
  assert.deepEqual(render(), first, "evicted geometry rebuilds identically");
});

test("custom mutable reflection profiles continue to respond to dimension changes", () => {
  const profile = { ...getShipModelProfile("brig") };
  const draw = () => {
    const context = canvasContext();
    drawHullReflection(context, profile, 0.4, { reducedMotion: true });
    return context.calls;
  };
  const initial = draw();
  profile.beam *= 2;
  assert.notDeepEqual(draw(), initial);
});

test("ship foam uses bounded colors as speed changes and disappears at anchor", () => {
  const palettes = new Map([
    ["35,88,86", new Set()],
    ["255,247,213", new Set()],
    ["255,248,213", new Set()],
    ["255,249,218", new Set()],
  ]);
  for (let sample = 0; sample <= 150; sample++) {
    const context = canvasContext();
    drawMerchantShip(context, {
      x: 120,
      y: 80,
      speed: sample,
      vesselClass: "brig",
      idNum: 1,
    });
    const foam = context.calls.filter(
      ([property, style]) =>
        (property === "fillStyle" || property === "strokeStyle") &&
        [...palettes.keys()].some((rgb) => style.startsWith(`rgba(${rgb},`)),
    );
    if (sample < 3) assert.equal(foam.length, 0);
    else assert.ok(foam.length > 30, "moving ships produce layered foam");
    for (const [, style] of foam) {
      for (const [rgb, colors] of palettes) {
        if (style.startsWith(`rgba(${rgb},`)) colors.add(style);
      }
    }
  }
  for (const colors of palettes.values()) {
    assert.ok(colors.size > 20 && colors.size <= 128);
  }
});

test("the player vessel uses the same detailed renderer and wind-driven sails", () => {
  const context = canvasContext();
  drawShip(context, 50, 60, 0.4, 1.2, 0.8, "brig", 1);
  assert.ok(context.calls.some(([method]) => method === "fill"));
  assert.ok(context.calls.some(([method]) => method === "stroke"));
});

// A context that records the colour stops of every radial gradient.
function glazeContext() {
  const context = canvasContext();
  const glazes = [];
  context.createRadialGradient = (...args) => {
    const stops = [];
    glazes.push({ args, stops });
    return { addColorStop: (offset, color) => stops.push([offset, color]) };
  };
  return { context, glazes };
}
const styleAlpha = (style) =>
  Number(style.slice(style.lastIndexOf(",") + 1, -1));

test("each sail takes a soft shade glaze that clear daylight strengthens", () => {
  for (const vesselClass of SHIP_MODEL_IDS) {
    const draw = (lighting, damage = null) => {
      const { context, glazes } = glazeContext();
      drawShip(context, 50, 60, -1.2, -1.8, 0.22, vesselClass, 1, {
        lighting,
        reducedMotion: true,
        damage,
      });
      return { calls: context.calls, glazes };
    };
    const day = draw(sceneLighting(0.5));
    const profile = getShipModelProfile(vesselClass);
    // One glaze per mast's canvas, fading from the shaded side to nothing.
    assert.equal(day.glazes.length, profile.masts.length, vesselClass);
    for (const { args, stops } of day.glazes) {
      assert.ok(args.every(Number.isFinite), vesselClass);
      assert.equal(styleAlpha(stops.at(-1)[1]), 0);
    }
    const strength = ({ glazes }) => styleAlpha(glazes[0].stops[0][1]);
    assert.ok(strength(day) > strength(draw(sceneLighting(0))), vesselClass);
    assert.ok(
      strength(day) > strength(draw(sceneLighting(0.5, 1))),
      vesselClass,
    );
    // Torn canvas still glazes only what survives, with finite geometry.
    const torn = draw(sceneLighting(0.5), { tear: 0.6, heel: 0.12, settle: 1 });
    assert.ok(
      torn.calls
        .flat()
        .filter((value) => typeof value === "number")
        .every(Number.isFinite),
      vesselClass,
    );
    assert.ok(torn.glazes.length > 0, vesselClass);
  }
});

// Inspect only the contact pass, leaving wakes, reflections and hull fills out.
function contactContours(calls) {
  const contours = [];
  for (const [index, [property, style]] of calls.entries()) {
    if (
      property !== "fillStyle" ||
      ![
        "rgba(21,47,43,0.045)",
        "rgba(21,47,43,0.09)",
        "rgba(14,32,29,0.3)",
      ].includes(style)
    )
      continue;
    const end = calls.findIndex(
      ([method], next) => next > index && method === "fill",
    );
    contours.push(
      calls
        .slice(index, end)
        .filter(([method]) => method === "moveTo" || method === "lineTo")
        .map(([, x, y]) => [x, y]),
    );
  }
  return contours;
}

test("contact shadows hug the keel through headings, low sun, and night", () => {
  for (const vesselClass of SHIP_MODEL_IDS) {
    const profile = getShipModelProfile(vesselClass);
    for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      let noonCore;
      for (const time of [0.5, 0.26, 0.74, 0]) {
        const context = canvasContext();
        drawMerchantShip(context, { x: 0, y: 0, angle, vesselClass }, 1, 0, {
          reducedMotion: true,
          anchored: true,
          lighting: sceneLighting(time),
        });
        const contours = contactContours(context.calls);
        assert.equal(contours.length, 3);
        const core = contours.at(-1);
        assert.ok(core.length > 8, "the shadow follows the tapered hull");
        const center = core.reduce(
          ([x, y], point) => [
            x + point[0] / core.length,
            y + point[1] / core.length,
          ],
          [0, 0],
        );
        assert.ok(Math.hypot(...center) < profile.length * 0.005);
        // The flat transom is the widest point at either end of the keel.
        assert.ok(
          core.every(
            (point) =>
              Math.hypot(...point) <=
              Math.hypot(profile.length * 0.5, profile.beam * 0.53),
          ),
        );
        if (noonCore)
          assert.deepEqual(
            core,
            noonCore,
            "low sun cannot detach the contact shadow",
          );
        else noonCore = core;
      }
    }
  }
});

test("standing rigging shares the wrapped vessel origin and simplifies at chart zoom", () => {
  const render = (zoom, x) => {
    const context = canvasContext();
    drawMerchantShip(
      context,
      { x: 10, y: 20, angle: 0.6, vesselClass: "brig" },
      zoom,
      x,
      { reducedMotion: true },
    );
    return context.calls;
  };
  // Rigging is the first faint ruled stroke after the hull: count its runs.
  const rigging = (calls) => {
    const start = calls.findIndex(
      ([property, style]) =>
        property === "lineCap" &&
        style === "round" &&
        calls.some(([method], index) => index > 0 && method === "moveTo"),
    );
    const end = calls.findIndex(
      ([method], index) => index > start && method === "stroke",
    );
    return calls.slice(start, end).filter(([method]) => method === "moveTo")
      .length;
  };
  const close = render(1, 10);
  assert.ok(
    callCount({ calls: close }, "moveTo") >
      callCount({ calls: render(0.4, 10) }, "moveTo"),
  );
  assert.ok(rigging(close) > 0);
  assert.deepEqual(
    close.filter(([method]) => method !== "translate"),
    render(1, 2410).filter(([method]) => method !== "translate"),
  );
});

test("each sail is one translucent wash with a wet edge, never a stroked mesh", () => {
  for (const vesselClass of SHIP_MODEL_IDS) {
    const context = canvasContext();
    drawMerchantShip(context, { x: 0, y: 0, vesselClass, idNum: 1 });
    const sailWashes = context.calls.filter(
      ([property, style]) =>
        property === "fillStyle" && String(style).endsWith(",0.88)"),
    );
    assert.equal(
      sailWashes.length,
      getShipModelProfile(vesselClass).masts.length,
      vesselClass,
    );
    assert.ok(!context.calls.some(([method]) => method === "setLineDash"));
    assert.ok(context.calls.some(([method]) => method === "quadraticCurveTo"));
  }
});

test("the same washes paint the vessel from every heading", () => {
  const counts = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((angle) => {
    const context = canvasContext();
    drawMerchantShip(
      context,
      { x: 0, y: 0, angle, vesselClass: "carrack", idNum: 1 },
      1,
      0,
      { reducedMotion: true, lighting: sceneLighting(0.5) },
    );
    return callCount(context, "clip");
  });
  for (const count of counts) assert.equal(count, counts[0]);
  assert.ok(counts[0] > 0);
});

test("pennants point downwind for every vessel heading in both renderers", () => {
  for (const angle of [0, 0.7, Math.PI, -Math.PI / 2]) {
    for (const windAngle of [0, 1.2, Math.PI, -Math.PI / 2]) {
      for (const player of [true, false]) {
        const context = canvasContext();
        const environment = {
          reducedMotion: true,
          windAngle,
          windStrength: 0.22,
        };
        if (player)
          drawShip(
            context,
            0,
            0,
            angle,
            windAngle,
            0.22,
            "cutter",
            1,
            environment,
          );
        else
          drawMerchantShip(
            context,
            { x: 0, y: 0, angle, vesselClass: "cutter" },
            1,
            0,
            environment,
          );
        const start = context.calls.findLastIndex(
          ([method]) => method === "beginPath",
        );
        const [, topX, topY] = context.calls[start + 1];
        const [, tipX, tipY] = context.calls[start + 2];
        const length = (player ? 9 : 6) * 0.92;
        assert.ok(Math.abs(tipX - topX - Math.cos(windAngle) * length) < 1e-10);
        assert.ok(
          Math.abs(
            tipY - topY - Math.sin(windAngle) * length - 1.1 * MAP_TILT_TAN,
          ) < 1e-10,
        );
      }
    }
  }
});

test("airborne spray drifts with wind and vanishes when anchored", () => {
  const sprayDrops = (windAngle, anchored = false) => {
    const context = canvasContext();
    drawMerchantShip(
      context,
      { x: 0, y: 0, speed: 100, vesselClass: "cutter" },
      1,
      0,
      { reducedMotion: true, windAngle, windStrength: 0.22, anchored },
    );
    let style;
    return context.calls.filter(([method, value]) => {
      if (method === "fillStyle") style = value;
      return method === "ellipse" && style?.startsWith("rgba(255,245,216,");
    });
  };
  const east = sprayDrops(0);
  const west = sprayDrops(Math.PI);
  assert.ok(east.length > 0);
  assert.equal(east.length, west.length);
  // Local model coordinates: due east is negative Y before heading rotation.
  for (let index = 0; index < east.length; index++)
    assert.ok(east[index][2] < west[index][2]);
  assert.deepEqual(sprayDrops(0, true), []);
});

test("swell moves projected geometry without moving the vessel's map origin", () => {
  const first = canvasContext();
  const second = canvasContext();
  const options = { roughness: 1, speed: 100 };
  drawShip(first, 50, 60, 0.4, 1.2, 0.22, "brig", 1, { ...options, time: 1 });
  drawShip(second, 50, 60, 0.4, 1.2, 0.22, "brig", 1, { ...options, time: 2 });
  assert.notDeepEqual(
    first.calls.filter(([method]) => method === "lineTo"),
    second.calls.filter(([method]) => method === "lineTo"),
  );
  assert.deepEqual(
    first.calls.filter(([method]) => method === "translate"),
    second.calls.filter(([method]) => method === "translate"),
  );
  for (const context of [first, second]) {
    assert.equal(
      context.calls.filter(([method]) => method === "save").length,
      context.calls.filter(([method]) => method === "restore").length,
    );
    assert.ok(
      context.calls
        .flat()
        .filter((value) => typeof value === "number")
        .every(Number.isFinite),
    );
  }
});

test("reduced motion keeps projected ships identical across frames", () => {
  const first = canvasContext();
  const second = canvasContext();
  const merchant = {
    x: 10,
    y: 20,
    idNum: 4,
    speed: 40,
    vesselClass: "carrack",
  };
  drawMerchantShip(first, merchant, 1, 1010, {
    time: 1,
    roughness: 1,
    reducedMotion: true,
  });
  drawMerchantShip(second, merchant, 1, 1010, {
    time: 99,
    roughness: 1,
    reducedMotion: true,
  });
  assert.deepEqual(first.calls, second.calls);
});

test("hull reflections mirror model height across the water for every heading", () => {
  for (const vesselClass of SHIP_MODEL_IDS) {
    const profile = getShipModelProfile(vesselClass);
    for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const context = canvasContext();
      drawHullReflection(context, profile, heading, { reducedMotion: true });
      // The stem head: the bow station's cap rail above the raised bulwark.
      const x = profile.beam * 0.04 * 0.95;
      const y = -profile.length / 2;
      const height = profile.deckHeight + profile.bowRise + profile.bulwark;
      const expectedX = x * Math.cos(heading) - y * Math.sin(heading);
      const expectedY =
        x * Math.sin(heading) + y * Math.cos(heading) + height * MAP_TILT_TAN;
      assert.ok(
        traced(context.calls).some(
          ([method, px, py]) =>
            (method === "moveTo" || method === "lineTo") &&
            Math.abs(px - expectedX) < 1e-10 &&
            Math.abs(py - expectedY) < 1e-10,
        ),
        `${vesselClass} at ${heading}`,
      );
      assert.ok(
        traced(context.calls)
          .flat()
          .filter((value) => typeof value === "number")
          .every(Number.isFinite),
      );
    }
  }
});

test("eight separate reflection slices shift the ink after clipping and fade out", () => {
  const context = canvasContext();
  drawHullReflection(context, getShipModelProfile("brig"), Math.PI / 2, {
    time: 2,
    roughness: 0.5,
    anchored: true,
  });
  const slices = context.calls.filter(([method]) => method === "rect");
  const offsets = context.calls.filter(([method]) => method === "translate");
  assert.equal(slices.length, 8);
  assert.equal(offsets.length, 8);
  const fills = context.calls.filter(([method]) => method === "fill");
  assert.equal(fills.length, 8);
  // The silhouette is traced once and every slice fills that same path.
  assert.ok(fills.every(([, path]) => path === fills[0][1]));
  assert.ok(fills[0][1].commands.length > 8);
  for (let row = 0; row < 8; row++) {
    assert.deepEqual(offsets[row], [
      "translate",
      sampleWaterReflection(2, row, 0.5).offset,
      0,
    ]);
    assert.ok(slices[row][3] > 0 && slices[row][4] > 0);
    if (row > 0)
      assert.ok(slices[row - 1][2] + slices[row - 1][4] < slices[row][2]);
  }
  const firstClip = context.calls.findIndex(([method]) => method === "clip");
  assert.equal(context.calls[firstClip + 1][0], "translate");
  const opacities = context.calls
    .filter(([property]) => property === "fillStyle")
    .map(([, style]) => Number(style.slice(style.lastIndexOf(",") + 1, -1)));
  assert.ok(opacities.every((alpha) => alpha > 0 && alpha <= 0.34));
  assert.ok(opacities.at(-1) < opacities[0]);
  assert.equal(
    context.calls.filter(([method]) => method === "save").length,
    context.calls.filter(([method]) => method === "restore").length,
  );
});

test("reflected hull motion freezes with reduced motion and responds to rough seas", () => {
  const render = (environment) => {
    const context = canvasContext();
    drawHullReflection(
      context,
      getShipModelProfile("carrack"),
      0.4,
      environment,
    );
    return context.calls;
  };
  assert.notDeepEqual(render({ time: 1 }), render({ time: 2 }));
  assert.notDeepEqual(render({ roughness: 0 }), render({ roughness: 1 }));
  assert.deepEqual(
    render({ time: 1, roughness: 1, reducedMotion: true }),
    render({ time: 99, roughness: 1, reducedMotion: true }),
  );
});

function stampDocument() {
  const previous = globalThis.document;
  return {
    set() {
      globalThis.document = {
        createElement: () => {
          const calls = [];
          const context = new Proxy(
            {
              calls,
              createRadialGradient: (...args) => {
                calls.push(["createRadialGradient", ...args]);
                return {
                  addColorStop: (...stop) =>
                    calls.push(["addColorStop", ...stop]),
                };
              },
            },
            {
              get(target, property) {
                if (property in target) return target[property];
                return (...args) => calls.push([property, ...args]);
              },
              set(target, property, value) {
                calls.push([property, value]);
                target[property] = value;
                return true;
              },
            },
          );
          return {
            width: 0,
            height: 0,
            getContext: () => context,
            calls,
          };
        },
      };
    },
    restore() {
      globalThis.document = previous;
    },
  };
}

function callCount(context, method) {
  return context.calls.filter(([name]) => name === method).length;
}

test("damaged vessels list in place while torn sails and splinters appear", () => {
  const merchant = {
    x: 10,
    y: 20,
    idNum: 3,
    vesselClass: "brig",
    speed: 30,
  };
  const healthy = canvasContext();
  drawMerchantShip(healthy, merchant, 1, 1010, {
    time: 2,
    reducedMotion: true,
  });
  const damage = {
    hull: 0.8,
    rigging: 0.8,
    tear: 0.9,
    splinters: 0.8,
    smoke: 0,
    patch: 0,
    patchedDay: 0,
    heel: 0.12,
    settle: 1.2,
  };
  const wounded = canvasContext();
  drawMerchantShip(wounded, { ...merchant, damage }, 1, 1010, {
    time: 2,
    reducedMotion: true,
  });
  // The hull stays at its map position, but the pose leans and the deck
  // geometry, sail lattice, and floating debris all differ.
  assert.deepEqual(
    healthy.calls.filter(([method]) => method === "translate"),
    wounded.calls.filter(([method]) => method === "translate"),
  );
  assert.notDeepEqual(
    healthy.calls.filter(([method]) => method === "lineTo"),
    wounded.calls.filter(([method]) => method === "lineTo"),
  );
  assert.notEqual(callCount(wounded, "fill"), callCount(healthy, "fill"));
  assert.ok(callCount(wounded, "ellipse") > callCount(healthy, "ellipse"));
  for (const context of [healthy, wounded]) {
    assert.equal(callCount(context, "save"), callCount(context, "restore"));
    assert.ok(
      context.calls
        .flat()
        .filter((value) => typeof value === "number")
        .every(Number.isFinite),
    );
  }
});

test("torn sails carve real gaps instead of painting over the hole", () => {
  const merchant = { x: 5, y: 5, idNum: 2, vesselClass: "carrack" };
  const healthy = canvasContext();
  drawMerchantShip(healthy, merchant, 1, 1005, { reducedMotion: true });
  const shredded = canvasContext();
  drawMerchantShip(
    shredded,
    {
      ...merchant,
      damage: {
        hull: 0.1,
        rigging: 0.95,
        tear: 1,
        splinters: 0,
        smoke: 0,
        patch: 0,
        patchedDay: 0,
        heel: 0,
        settle: 0,
      },
    },
    1,
    1005,
    { reducedMotion: true },
  );
  // Ragged ink threads border the holes; a whole sail has none.
  const threads = (context) =>
    context.calls.filter(
      ([property, style]) =>
        property === "strokeStyle" && String(style).endsWith(",0.7)"),
    );
  assert.equal(threads(healthy).length, 0);
  assert.ok(threads(shredded).length > 0);
  // Every mast still carries one sail wash; only its outline lost cells.
  const washes = (context) =>
    context.calls.filter(
      ([property, style]) =>
        property === "fillStyle" && String(style).endsWith(",0.88)"),
    ).length;
  assert.equal(washes(shredded), washes(healthy));
  assert.notDeepEqual(
    healthy.calls.filter(([method]) => method === "lineTo"),
    shredded.calls.filter(([method]) => method === "lineTo"),
  );
});

test("critical hulls trail thin smoke that reduced motion suppresses", () => {
  const stamp = stampDocument();
  stamp.set();
  try {
    const merchant = {
      x: 10,
      y: 20,
      idNum: 1,
      vesselClass: "cutter",
      damageKey: {},
      damage: {
        hull: 0.95,
        rigging: 0,
        tear: 0,
        splinters: 0.9,
        smoke: 1,
        patch: 0,
        patchedDay: 0,
        heel: 0.1,
        settle: 1.5,
      },
    };
    const first = canvasContext();
    drawMerchantShip(first, merchant, 1, 1010, {
      time: 1,
      worldWidth: 2400,
    });
    const firstPuffs = callCount(first, "drawImage");
    assert.ok(firstPuffs > 0, "a burning hull smokes immediately");
    const later = canvasContext();
    drawMerchantShip(later, merchant, 1, 1010, {
      time: 3,
      worldWidth: 2400,
    });
    const laterPuffs = callCount(later, "drawImage");
    assert.ok(laterPuffs > firstPuffs, "the trail builds as it sails on");
    const still = canvasContext();
    drawMerchantShip(still, merchant, 1, 1010, {
      time: 9,
      reducedMotion: true,
    });
    assert.equal(callCount(still, "drawImage"), 0);
    assert.equal(callCount(still, "translate"), callCount(first, "translate"));
  } finally {
    stamp.restore();
  }
});

test("fresh canvas patches pop on after a repair and weather out", () => {
  const merchant = { x: 8, y: 9, idNum: 5, vesselClass: "cutter" };
  const bare = canvasContext();
  drawMerchantShip(bare, merchant, 1, 1008, { reducedMotion: true });
  assert.equal(
    bare.calls.filter(
      ([property, style]) =>
        property === "fillStyle" && style.startsWith("rgba(234,"),
    ).length,
    0,
  );
  const patched = canvasContext();
  drawMerchantShip(
    patched,
    {
      ...merchant,
      damageKey: {},
      damage: {
        hull: 0,
        rigging: 0,
        tear: 0,
        splinters: 0,
        smoke: 0,
        patch: 1,
        patchedDay: 12,
        heel: 0,
        settle: 0,
      },
    },
    1,
    1008,
    { reducedMotion: true },
  );
  const freshPatches = patched.calls.filter(
    ([property, style]) =>
      property === "fillStyle" && style.startsWith("rgba(234,"),
  );
  assert.ok(freshPatches.length === 3, "three planking patches");
  const weathered = canvasContext();
  drawMerchantShip(
    weathered,
    {
      ...merchant,
      damageKey: {},
      damage: {
        hull: 0,
        rigging: 0,
        tear: 0,
        splinters: 0,
        smoke: 0,
        patch: 0.2,
        patchedDay: 19,
        heel: 0,
        settle: 0,
      },
    },
    1,
    1008,
    { reducedMotion: true },
  );
  const oldPatches = weathered.calls.filter(
    ([property, style]) =>
      property === "fillStyle" && style.startsWith("rgba(204,"),
  );
  assert.ok(oldPatches.length === 3, "aged patches lose their fresh tone");
});

test("hull reflections lean with a damaged hull", () => {
  const level = canvasContext();
  drawHullReflection(level, getShipModelProfile("brig"), 0.5, {
    reducedMotion: true,
  });
  const heeled = canvasContext();
  drawHullReflection(heeled, getShipModelProfile("brig"), 0.5, {
    reducedMotion: true,
    heel: 0.12,
    settle: 1.4,
  });
  const lines = (context) =>
    traced(context.calls).filter(([method]) => method === "lineTo");
  assert.ok(lines(level).length > 0);
  assert.notDeepEqual(lines(level), lines(heeled));
  assert.equal(
    callCount(level, "rect"),
    callCount(heeled, "rect"),
    "the ink stays sliced into the same eight bands",
  );
  assert.equal(callCount(level, "save"), callCount(level, "restore"));
  assert.equal(callCount(heeled, "save"), callCount(heeled, "restore"));
});

test("scrambling deck crew man the player vessel as the storm arc builds", () => {
  const idle = canvasContext();
  drawShip(idle, 50, 60, 0.4, 1.2, 0.8, "brig", 1, { time: 5, crew: 0 });
  assert.ok(
    !idle.calls.some(
      ([method, arg]) =>
        method === "strokeStyle" && arg === parchmentGrade("#2a1a0e"),
    ),
  );
  const scrambling = canvasContext();
  drawShip(scrambling, 50, 60, 0.4, 1.2, 0.8, "brig", 1, {
    time: 5,
    crew: 1,
  });
  const crewStrokes = scrambling.calls.filter(
    ([method, arg]) =>
      method === "strokeStyle" && arg === parchmentGrade("#2a1a0e"),
  );
  assert.ok(crewStrokes.length >= 5, `crew strokes: ${crewStrokes.length}`);
  assert.ok(
    scrambling.calls.some(
      ([method, arg]) =>
        method === "fillStyle" && String(arg).startsWith("rgba(42,26,14,"),
    ),
  );
  // Crew freeze with reduced motion just like the hull they stand on.
  const frozen = canvasContext();
  drawShip(frozen, 50, 60, 0.4, 1.2, 0.8, "brig", 1, {
    time: 5,
    crew: 1,
    reducedMotion: true,
  });
  const again = canvasContext();
  drawShip(again, 50, 60, 0.4, 1.2, 0.8, "brig", 1, {
    time: 95,
    crew: 1,
    reducedMotion: true,
  });
  assert.deepEqual(frozen.calls, again.calls);
});

test("both renderers retain cloth turn lag across redraws and vessel wrappers", () => {
  for (const player of [true, false]) {
    const sailKey = {};
    const draw = (angle, time, key = sailKey) => {
      const context = canvasContext();
      const environment = {
        time,
        windAngle: 0.3,
        windStrength: 0.22,
        sailKey: key,
      };
      if (player)
        drawShip(context, 0, 0, angle, 0.3, 0.22, "brig", 1, environment);
      else
        drawMerchantShip(
          context,
          { x: 0, y: 0, angle, vesselClass: "brig" },
          1,
          1000,
          environment,
        );
      return context.calls;
    };
    draw(0, 0);
    const turning = draw(1.2, 0.1);
    const equilibrium = draw(1.2, 0.1, {});
    assert.notDeepEqual(
      turning,
      equilibrium,
      "cloth lags behind the turned rigging",
    );
    assert.deepEqual(
      draw(1.2, 0.1),
      turning,
      "drawing a wrap copy does not advance the spring",
    );
    assert.deepEqual(
      draw(1.2, 8),
      draw(1.2, 8, {}),
      "offscreen vessels resume at equilibrium",
    );
  }
});

test("every wash clips to its own closed outline", () => {
  for (const lighting of [sceneLighting(0.5), sceneLighting(0)]) {
    const context = canvasContext();
    drawShip(context, 0, 0, -1.2, -1.8, 0.22, "brig", 1, {
      reducedMotion: true,
      lighting,
    });
    const calls = context.calls;
    assert.ok(calls.some(([method]) => method === "clip"));
    // Clip while the wash outline is still the current path. Later strokes
    // must never be reused as a clipping polygon.
    for (let index = 0; index < calls.length; index++) {
      if (calls[index][0] !== "clip") continue;
      const path = calls
        .slice(0, index)
        .findLastIndex(([method]) => method === "beginPath");
      assert.ok(
        calls.slice(path, index).some(([method]) => method === "closePath"),
      );
    }
  }
});

test("chart zoom uses fewer cloth cells while keeping each sail's wet edge", () => {
  const draw = (zoom) => {
    const context = canvasContext();
    drawMerchantShip(
      context,
      { x: 0, y: 0, angle: -1.2, vesselClass: "carrack" },
      zoom,
      0,
      { reducedMotion: true, windStrength: 0.22, windAngle: -1.8 },
    );
    return context;
  };
  const wide = draw(0.4),
    close = draw(1);
  assert.ok(callCount(wide, "lineTo") < callCount(close, "lineTo"));
  // Thin edges keep a minimum on-screen width when zoomed out.
  const widths = (context) =>
    context.calls
      .filter(([property]) => property === "lineWidth")
      .map(([, width]) => width);
  assert.ok(Math.min(...widths(wide)) > Math.min(...widths(close)));
});

test("the player's livery and battle honors repaint the drawn vessel", async () => {
  const { liveryColors, shipHonorVisuals, createShipIdentity } =
    await import("../src/core/ship-identity.js");
  const { parchmentGrade } = await import("../src/core/ship-materials.js");
  // Flags and painted honors share the pennant's lighter parchment grade.
  const flag = (color) =>
    parchmentGrade(color, { desaturate: 0.2, sepia: 0.12, paper: 0.06 });
  const fills = (calls) =>
    new Set(
      calls
        .filter(([property]) => property === "fillStyle")
        .map(([, value]) => value),
    );
  const strokes = (calls) =>
    calls
      .filter(([property]) => property === "strokeStyle")
      .map(([, value]) => value);
  const draw = (vesselClass, environment) => {
    const context = canvasContext();
    drawShip(context, 50, 60, 0.4, 1.2, 0.3, vesselClass, 1, {
      time: 1,
      reducedMotion: true,
      ...environment,
    });
    return context.calls;
  };
  const identity = createShipIdentity();
  identity.livery = {
    hull: "admiralty",
    sails: "crimson",
    sailPattern: "bordered",
    trim: "gold",
    figurehead: "lion",
  };
  identity.record.battlesWon = 6;
  identity.record.stormsWeathered = 4;
  identity.record.battleScars = 3;
  identity.honors = {
    "battle-pennant": 1,
    "victory-stars": 1,
    "gilded-bow": 1,
    "swift-streamer": 1,
    "storm-sewn": 1,
    "battle-scars": 1,
    survivor: 1,
  };
  for (const vesselClass of SHIP_MODEL_IDS) {
    const plain = draw(vesselClass, {});
    const painted = draw(vesselClass, {
      livery: liveryColors(identity.livery),
      honors: shipHonorVisuals(identity),
    });
    const plainFills = fills(plain);
    const paintedFills = fills(painted);
    // Gold trim on the pennant, plus honor flags, stars, and the figurehead.
    assert.ok(paintedFills.has(flag("#c99a3a")), vesselClass);
    assert.ok(!plainFills.has(flag("#c99a3a")), vesselClass);
    assert.ok(paintedFills.has(flag("#a3241c")), vesselClass);
    assert.ok(paintedFills.has(flag("#7fb7df")), vesselClass);
    assert.ok(paintedFills.has(flag("#e7bf55")), vesselClass);
    // Painted hull and dyed sails introduce pigments the timber model lacks.
    const novel = [...paintedFills].filter((color) => !plainFills.has(color));
    assert.ok(novel.length >= 6, `${vesselClass}: ${novel.length}`);
    // Scars and the scorched gunwale are drawn as extra strokes.
    assert.ok(
      strokes(painted).includes(parchmentGrade("#c9a878")),
      vesselClass,
    );
    assert.ok(
      strokes(painted).includes(parchmentGrade("rgba(28,20,15,.62)")),
      vesselClass,
    );
    assert.ok(!strokes(plain).includes(parchmentGrade("#c9a878")), vesselClass);
  }
  // A gilded bow still shows a gold scroll without a carved figurehead.
  const scroll = draw("cutter", {
    honors: { gilded: true, scars: [], stars: 0, patches: 0 },
  });
  assert.ok(strokes(scroll).includes(parchmentGrade("#7a5418")));
  // Every figurehead carving draws, even at chart zoom.
  for (const figurehead of ["maiden", "eagle", "serpent", "dolphin", "odd"]) {
    const calls = draw("brig", {
      livery: { ...liveryColors(identity.livery), figurehead },
    });
    assert.ok(strokes(calls).includes(parchmentGrade("#c99a3a")), figurehead);
  }
});

test("sunlit vessels throw one soft shadow onto the water that night removes", () => {
  const shadowFills = (lighting, vesselClass) => {
    const context = canvasContext();
    drawMerchantShip(
      context,
      { x: 0, y: 0, angle: 0.8, vesselClass, idNum: 2 },
      1,
      0,
      { reducedMotion: true, lighting },
    );
    return context.calls.filter(
      ([property, style]) =>
        property === "fillStyle" && String(style).startsWith("rgba(42,52,40,"),
    );
  };
  for (const vesselClass of SHIP_MODEL_IDS) {
    // Every sail, the hull, and its spars share a single nonzero fill.
    assert.equal(shadowFills(sceneLighting(0.5), vesselClass).length, 1);
    assert.equal(shadowFills(sceneLighting(0), vesselClass).length, 0);
    assert.equal(shadowFills(sceneLighting(0.5, 1), vesselClass).length, 1);
  }
  const alpha = ([, style]) =>
    Number(style.slice(style.lastIndexOf(",") + 1, -1));
  assert.ok(
    alpha(shadowFills(sceneLighting(0.5, 1), "brig")[0]) <
      alpha(shadowFills(sceneLighting(0.5), "brig")[0]),
    "storm cloud softens the cast shadow",
  );
});

test("the painted sheer band carries each vessel's color around the hull", () => {
  const band = (color) => {
    const context = canvasContext();
    drawMerchantShip(
      context,
      { x: 0, y: 0, angle: 1.1, vesselClass: "barque", color },
      1,
      0,
      { reducedMotion: true, lighting: sceneLighting(0.5) },
    );
    const styles = context.calls.filter(
      ([property, style]) =>
        property === "strokeStyle" && String(style).endsWith(",0.72)"),
    );
    assert.equal(styles.length, 1);
    return styles[0][1].match(/\d+/g).slice(0, 3).map(Number);
  };
  const [blueRed, , blueBlue] = band("#2f5fa8");
  const [redRed, , redBlue] = band("#a83f2f");
  assert.ok(blueBlue > blueRed);
  assert.ok(redRed > redBlue);
});

test("stern galleries glow after dark on cabin vessels only", () => {
  const lanterns = (vesselClass, time) => {
    const context = canvasContext();
    // Stern toward the viewer, so the aft cabin wall faces the camera.
    drawMerchantShip(
      context,
      { x: 0, y: 0, angle: -Math.PI / 2, vesselClass, idNum: 1 },
      1,
      0,
      { reducedMotion: true, lighting: sceneLighting(time) },
    );
    return context.calls.filter(([property, style]) => {
      if (property !== "fillStyle" || !String(style).startsWith("rgb("))
        return false;
      const [red, , blue] = style.match(/\d+/g).map(Number);
      return red >= 220 && blue < 150;
    }).length;
  };
  assert.equal(lanterns("carrack", 0), 4);
  assert.equal(lanterns("barque", 0), 3);
  assert.equal(lanterns("cutter", 0), 2);
  assert.equal(lanterns("sloop", 0), 0);
  assert.ok(lanterns("carrack", 0.5) < 4, "daylight glazing stays muted");
  // Bow toward the viewer hides the aft cabin wall and its windows.
  const context = canvasContext();
  drawMerchantShip(
    context,
    { x: 0, y: 0, angle: Math.PI / 2, vesselClass: "carrack", idNum: 1 },
    1,
    0,
    { reducedMotion: true, lighting: sceneLighting(0) },
  );
  assert.ok(
    !context.calls.some(
      ([property, style]) =>
        property === "fillStyle" &&
        String(style).startsWith("rgb(") &&
        style.match(/\d+/g)[0] >= 220,
    ),
  );
});

test("hull, deck, and sail pigments follow each vessel class livery", () => {
  const fills = (vesselClass) => {
    const context = canvasContext();
    drawMerchantShip(
      context,
      { x: 0, y: 0, angle: 0.6, vesselClass, idNum: 1 },
      1,
      0,
      { reducedMotion: true, lighting: sceneLighting(0.5) },
    );
    return new Set(
      context.calls
        .filter(([property]) => property === "fillStyle")
        .map(([, style]) => style),
    );
  };
  // Shadows on the water, deck cargo, and the house pennant are shared by
  // most classes; compare what is left.
  const all = SHIP_MODEL_IDS.map(fills);
  const common = [...new Set(all.flatMap((palette) => [...palette]))].filter(
    (style) =>
      all.filter((palette) => palette.has(style)).length > all.length / 2,
  );
  const palettes = all.map(
    (palette) =>
      new Set([...palette].filter((style) => !common.includes(style))),
  );
  for (let a = 0; a < palettes.length; a++)
    for (let b = a + 1; b < palettes.length; b++) {
      const shared = [...palettes[a]].filter((style) => palettes[b].has(style));
      assert.ok(
        shared.length < palettes[a].size * 0.34,
        `${SHIP_MODEL_IDS[a]} and ${SHIP_MODEL_IDS[b]} share most pigments`,
      );
    }
  // The brig's black topsides stay darker than the dhow's golden teak.
  const lightness = (vesselClass) => {
    const { topside } = getShipModelProfile(vesselClass).livery;
    return Number.parseInt(topside.slice(1, 3), 16);
  };
  assert.ok(lightness("brig") < lightness("dhow"));
});

test("profiles without a livery or bulwark fall back to oak timber", () => {
  const plain = { ...getShipModelProfile("brig") };
  delete plain.livery;
  delete plain.bulwark;
  const reflection = canvasContext();
  drawHullReflection(reflection, plain, 0, { reducedMotion: true });
  // The default bulwark still raises the stem head above the deck.
  const height = plain.deckHeight + plain.bowRise + 0.95;
  assert.ok(
    traced(reflection.calls).some(
      ([method, , py]) =>
        (method === "moveTo" || method === "lineTo") &&
        Math.abs(py - (-plain.length / 2 + height * MAP_TILT_TAN)) < 1e-10,
    ),
  );
});
