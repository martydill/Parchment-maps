import test from "node:test";
import assert from "node:assert/strict";
import { drawMerchantShip, drawShip } from "../src/ship-rendering.js";
import {
  getShipModelProfile,
  SHIP_MODEL_IDS,
} from "../src/core/ship-models.js";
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
              createImageData: (width, height) => ({
                data: new Uint8ClampedArray(width * height * 4),
              }),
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
            context,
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

test("each merchant vessel class is cut as an engraved, washed print", () => {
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
    for (const method of ["fill", "stroke"])
      assert.ok(
        context.calls.some(([name]) => name === method),
        `${vesselClass} ${method}`,
      );
    assert.ok(
      traced(context.calls).filter(([name]) => name === "lineTo").length > 200,
      vesselClass,
    );
  }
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
        // The cutter's masthead pennant, then its ensign, close the drawing.
        const flags = context.calls.filter(
          ([name, path]) => name === "stroke" && path?.commands,
        );
        for (const flag of flags.slice(-2)) {
          const points = flag[1].commands
            .filter(([name]) => name !== "closePath")
            .map(([, x, y]) => [x, y]);
          // The hoist is midway between the ribbon's first and last points.
          const [x0, y0] = [0, 1].map(
            (axis) => (points[0][axis] + points.at(-1)[axis]) / 2,
          );
          const [mx, my] = points
            .reduce(([x, y], [px, py]) => [x + px, y + py], [0, 0])
            .map((value) => value / points.length);
          // A wind blowing straight up or down the chart streams the flag
          // broadside, as an engraver would draw it; it still leans with it.
          const along =
            Math.abs(Math.cos(windAngle)) > 0.1
              ? (mx - x0) * Math.cos(windAngle)
              : (my - y0) * Math.sin(windAngle);
          assert.ok(along > 0, `${angle} ${windAngle} ${player}`);
        }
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
  const lines = (context) =>
    traced(context.calls).filter(([method]) => method === "lineTo");
  assert.notDeepEqual(lines(first), lines(second));
  const origin = (context) =>
    context.calls.find(([method]) => method === "translate");
  assert.deepEqual(origin(first), origin(second));
  for (const context of [first, second]) {
    assert.equal(callCount(context, "save"), callCount(context, "restore"));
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
  // The hull stays at its map position, but the pose leans and the shot
  // holes and floating debris are new.
  const origin = (context) =>
    context.calls.find(([method]) => method === "translate");
  assert.deepEqual(origin(healthy), origin(wounded));
  assert.ok(callCount(wounded, "rotate") > callCount(healthy, "rotate"));
  const lines = (context) =>
    traced(context.calls).filter(([method]) => method === "lineTo");
  assert.notDeepEqual(lines(healthy), lines(wounded));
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
  const stamp = stampDocument();
  stamp.set();
  try {
    const merchant = { x: 5, y: 5, idNum: 2, vesselClass: "carrack" };
    const sprite = (damage) => {
      const context = canvasContext();
      drawMerchantShip(context, { ...merchant, damage }, 1, 1005, {
        reducedMotion: true,
      });
      return context.calls.find(([method]) => method === "drawImage")[1];
    };
    const erased = (canvas) =>
      canvas.context.calls.filter(
        ([property, value]) =>
          property === "globalCompositeOperation" &&
          value === "destination-out",
      ).length;
    const healthy = sprite(undefined);
    const shredded = sprite({
      hull: 0.1,
      rigging: 0.95,
      tear: 1,
      splinters: 0,
      smoke: 0,
      patch: 0,
      patchedDay: 0,
      heel: 0,
      settle: 0,
    });
    assert.notEqual(shredded, healthy, "torn cloth is its own print");
    assert.ok(erased(shredded) > erased(healthy));
  } finally {
    stamp.restore();
  }
});

test("critical hulls trail thin smoke that reduced motion suppresses", () => {
  const stamp = stampDocument();
  stamp.set();
  try {
    const damage = {
      hull: 0.95,
      rigging: 0,
      tear: 0,
      splinters: 0.9,
      smoke: 1,
      patch: 0,
      patchedDay: 0,
      heel: 0.1,
      settle: 1.5,
    };
    const merchant = {
      x: 10,
      y: 20,
      idNum: 1,
      vesselClass: "cutter",
      damageKey: {},
      damage,
    };
    // Each drawing stamps the ship's own print once; the rest is smoke.
    const puffs = (vessel, environment) => {
      const context = canvasContext();
      drawMerchantShip(context, vessel, 1, 1010, environment);
      return callCount(context, "drawImage") - 1;
    };
    const firstPuffs = puffs(merchant, { time: 1, worldWidth: 2400 });
    assert.ok(firstPuffs > 0, "a burning hull smokes immediately");
    const laterPuffs = puffs(merchant, { time: 3, worldWidth: 2400 });
    assert.ok(laterPuffs > firstPuffs, "the trail builds as it sails on");
    assert.equal(puffs(merchant, { time: 9, reducedMotion: true }), 0);
  } finally {
    stamp.restore();
  }
});

test("the player's livery and battle honors repaint the drawn vessel", async () => {
  const { liveryColors, shipHonorVisuals, createShipIdentity } =
    await import("../src/core/ship-identity.js");
  const fills = (calls) =>
    new Set(
      calls
        .filter(([property]) => property === "fillStyle")
        .map(([, value]) => value),
    );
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
    const plain = fills(draw(vesselClass, {}));
    const painted = fills(
      draw(vesselClass, {
        livery: liveryColors(identity.livery),
        honors: shipHonorVisuals(identity),
      }),
    );
    // The swallow-tailed battle pennant and the swift streamer fly.
    for (const honor of ["rgba(163,52,38,0.820)", "rgba(116,160,196,0.820)"]) {
      assert.ok(painted.has(honor), `${vesselClass} ${honor}`);
      assert.ok(!plain.has(honor), `${vesselClass} ${honor}`);
    }
    // Painted hull, dyed sails, gilding and stars add pigments of their own.
    const novel = [...painted].filter((color) => !plain.has(color));
    assert.ok(novel.length >= 6, `${vesselClass}: ${novel.length}`);
  }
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
    // The engraver's ink is the same for every class, cut at many
    // strengths; only the colourist's washes carry the livery.
    return new Set(
      context.calls
        .filter(([property]) => property === "fillStyle")
        .map(([, style]) => style)
        .filter((style) => !String(style).startsWith("rgba(40,30,22,")),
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
