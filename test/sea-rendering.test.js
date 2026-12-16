import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createSeaRendering } from "../src/sea-rendering.js";
import { createSeaSurfaceRendering } from "../src/sea-surface-rendering.js";
import { regionalWaterInk } from "../src/core/regional-water.js";
import { sampleShoreAnimal, SHORE_ANIMAL_REACH } from "../src/core/seascape.js";
import { createShoreAnimalRendering } from "../src/shore-animal-rendering.js";
import { MAP_TILT_COS } from "../src/core/projection.js";
import { planShoreline, shorelineOutline } from "../src/core/shoreline.js";
import { polygonContainsBounds } from "../src/core/geometry.js";
import { terrainBiome } from "../src/core/terrain.js";

// Path2D stand-in that keeps its commands, so recorded fills stay comparable.
function withRecordedPaths(run) {
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    commands = [];
    rect(...args) {
      this.commands.push(["rect", ...args]);
    }
    moveTo(...args) {
      this.commands.push(["moveTo", ...args]);
    }
    lineTo(...args) {
      this.commands.push(["lineTo", ...args]);
    }
    bezierCurveTo(...args) {
      this.commands.push(["bezierCurveTo", ...args]);
    }
    closePath() {
      this.commands.push(["closePath"]);
    }
  };
  try {
    run();
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
}

function recordingContext() {
  const calls = [];
  const strokes = [];
  const states = [];
  let path = [];
  const context = new Proxy(
    {
      globalAlpha: 1,
      // World-anchored caches read the target's transform; the recording
      // stays in world units.
      getTransform() {
        return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
      },
      beginPath() {
        calls.push(["beginPath"]);
        path = [];
      },
      moveTo(...args) {
        calls.push(["moveTo", ...args]);
        path.push(["moveTo", ...args]);
      },
      lineTo(...args) {
        calls.push(["lineTo", ...args]);
        path.push(["lineTo", ...args]);
      },
      bezierCurveTo(...args) {
        calls.push(["bezierCurveTo", ...args]);
        path.push(["bezierCurveTo", ...args]);
      },
      stroke(...args) {
        calls.push(["stroke", ...args]);
        strokes.push({
          style: this.strokeStyle,
          width: this.lineWidth,
          alpha: this.globalAlpha,
          path: [...path],
        });
      },
      save() {
        calls.push(["save"]);
        states.push(this.globalAlpha);
      },
      restore() {
        calls.push(["restore"]);
        this.globalAlpha = states.pop();
      },
      createRadialGradient(...args) {
        calls.push(["createRadialGradient", ...args]);
        return {
          addColorStop: (...args) => calls.push(["addColorStop", ...args]),
        };
      },
      createLinearGradient(...args) {
        calls.push(["createLinearGradient", ...args]);
        return {
          addColorStop: (...args) => calls.push(["addColorStop", ...args]),
        };
      },
    },
    {
      get(target, property) {
        if (property in target) return target[property];
        return (...args) => calls.push([property, ...args]);
      },
      set(target, property, value) {
        calls.push([property, typeof value === "object" ? "gradient" : value]);
        target[property] = value;
        return true;
      },
    },
  );
  return { context, calls, strokes };
}

const stampCanvases = [];
const previousDocument = globalThis.document;
globalThis.document = {
  createElement() {
    const recording = recordingContext();
    const canvas = {
      getContext: () => recording.context,
      calls: recording.calls,
    };
    stampCanvases.push(canvas);
    return canvas;
  },
};
after(() => {
  if (previousDocument === undefined) delete globalThis.document;
  else globalThis.document = previousDocument;
});

const options = {
  camera: { x: 500, y: 400, zoom: 1 },
  vw: 300,
  vh: 200,
  time: 0,
  roughness: 0.5,
  windAngle: 0.2,
  reducedMotion: false,
  lighting: { daylight: 1, storm: 0 },
};

test("all five wildlife silhouettes render finite geometry and preserve the drawing state", () => {
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    constructor(source) {
      this.source = source;
    }
  };
  try {
    const draw = createShoreAnimalRendering();
    const silhouettes = new Set();
    for (const species of ["deer", "horse", "goat", "boar", "fox"]) {
      for (const time of [5, 13 / 0.85]) {
        const output = recordingContext();
        output.context.globalAlpha = 0.42;
        draw(output.context, sampleShoreAnimal(time, 0), {
          species,
          antlers: true,
        });
        assert.equal(output.context.globalAlpha, 0.42);
        assert.equal(
          output.calls.filter(([method]) => method === "save").length,
          output.calls.filter(([method]) => method === "restore").length,
        );
        for (const [, ...args] of output.calls)
          assert.ok(
            args.filter((v) => typeof v === "number").every(Number.isFinite),
          );
        silhouettes.add(
          output.calls
            .filter(([method]) => method === "fill")
            .map(([, path]) => path?.source || "")
            .join("|"),
        );
        const distant = recordingContext();
        draw(distant.context, sampleShoreAnimal(time, 0), {
          species,
          antlers: true,
          detail: false,
        });
        assert.ok(distant.calls.length < output.calls.length);
      }
    }
    assert.equal(silhouettes.size, 5);
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
});

// Follows a figure's transform and current path the way a canvas would, so a
// test can see where its paint lands and which shapes share each fill.
// Path2D stand-ins keep their SVG source, whose commands are all absolute.
function figureContext() {
  const fills = [];
  const gradients = [];
  const reach = {
    left: Infinity,
    right: -Infinity,
    top: Infinity,
    bottom: -Infinity,
  };
  const stack = [];
  const numbers = new Map();
  let matrix = [1, 0, 0, 1, 0, 0];
  let subpaths = [];
  const place = (x, y) => [
    matrix[0] * x + matrix[2] * y + matrix[4],
    matrix[1] * x + matrix[3] * y + matrix[5],
  ];
  const add = (x, y) => {
    if (!subpaths.length) subpaths.push([]);
    subpaths.at(-1).push(place(x, y));
  };
  const sourcePoints = ({ source }) => {
    if (!numbers.has(source))
      numbers.set(source, source.match(/-?\d*\.?\d+/g).map(Number));
    const values = numbers.get(source);
    const points = [];
    for (let i = 0; i < values.length; i += 2)
      points.push(place(values[i], values[i + 1]));
    return points;
  };
  const cover = (points, pad) => {
    for (const [x, y] of points) {
      reach.left = Math.min(reach.left, x - pad);
      reach.right = Math.max(reach.right, x + pad);
      reach.top = Math.min(reach.top, y - pad);
      reach.bottom = Math.max(reach.bottom, y + pad);
    }
  };
  const context = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    globalAlpha: 1,
    save() {
      const { fillStyle, strokeStyle, lineWidth, globalAlpha } = this;
      stack.push({ matrix, fillStyle, strokeStyle, lineWidth, globalAlpha });
    },
    restore() {
      const { matrix: saved, ...state } = stack.pop();
      matrix = saved;
      Object.assign(this, state);
    },
    translate(x, y) {
      matrix = [...matrix.slice(0, 4), ...place(x, y)];
    },
    scale(x, y) {
      const [a, b, c, d, e, f] = matrix;
      matrix = [a * x, b * x, c * y, d * y, e, f];
    },
    rotate(angle) {
      const [a, b, c, d, e, f] = matrix;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      matrix = [
        a * cos + c * sin,
        b * cos + d * sin,
        c * cos - a * sin,
        d * cos - b * sin,
        e,
        f,
      ];
    },
    beginPath() {
      subpaths = [];
    },
    moveTo(x, y) {
      subpaths.push([place(x, y)]);
    },
    lineTo: add,
    closePath() {},
    quadraticCurveTo(cx, cy, x, y) {
      add(cx, cy);
      add(x, y);
    },
    bezierCurveTo(ax, ay, bx, by, x, y) {
      add(ax, ay);
      add(bx, by);
      add(x, y);
    },
    // The exact bounds of the transformed ellipse, as a box of its own.
    ellipse(x, y, rx, ry, rotation = 0) {
      const [a, b, c, d] = matrix;
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      const halfWidth = Math.hypot(
        rx * (a * cos + c * sin),
        ry * (c * cos - a * sin),
      );
      const halfHeight = Math.hypot(
        rx * (b * cos + d * sin),
        ry * (d * cos - b * sin),
      );
      const [cx, cy] = place(x, y);
      // A lone moveTo only marks where the curve begins.
      if (subpaths.at(-1)?.length === 1) subpaths.pop();
      subpaths.push([
        [cx - halfWidth, cy - halfHeight],
        [cx + halfWidth, cy - halfHeight],
        [cx + halfWidth, cy + halfHeight],
        [cx - halfWidth, cy + halfHeight],
      ]);
    },
    arc(x, y, radius) {
      this.ellipse(x, y, radius, radius);
    },
    fill(path) {
      fills.push({
        style: this.fillStyle,
        alpha: this.globalAlpha,
        matrix: matrix.join(),
        subpaths: path ? [] : subpaths.map((points) => [...points]),
      });
      cover(path ? sourcePoints(path) : subpaths.flat(), 0);
    },
    stroke(path) {
      const [a, b, c, d] = matrix;
      const scale = Math.max(Math.hypot(a, b), Math.hypot(c, d));
      cover(
        path ? sourcePoints(path) : subpaths.flat(),
        (this.lineWidth / 2) * scale,
      );
    },
    createLinearGradient(...points) {
      const gradient = { points, addColorStop() {} };
      gradients.push(gradient);
      return gradient;
    },
  };
  return { context, fills, gradients, reach };
}

function withSourcePaths(run) {
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    constructor(source) {
      this.source = source;
    }
    rect() {}
    moveTo() {}
    lineTo() {}
    bezierCurveTo() {}
    closePath() {}
  };
  try {
    return run();
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
}

const WILDLIFE = ["deer", "horse", "goat", "boar", "fox"];

test("every pose of every species paints within its declared reach", () => {
  withSourcePaths(() => {
    const draw = createShoreAnimalRendering();
    for (const species of WILDLIFE) {
      const { context, reach } = figureContext();
      for (let id = 0; id < 6; id++)
        for (let time = 0; time < 40; time += 0.25)
          for (const detail of [true, false])
            draw(context, sampleShoreAnimal(time, id), {
              species,
              antlers: true,
              variant: id,
              detail,
            });
      const declared = SHORE_ANIMAL_REACH[species];
      assert.ok(reach.left >= declared.left, `${species} reaches back`);
      assert.ok(reach.right <= declared.right, `${species} reaches forward`);
      assert.ok(reach.top >= declared.top, `${species} reaches up`);
      assert.ok(reach.bottom <= declared.bottom, `${species} reaches down`);
      // Tight enough that culling and coast tests stay close to the figure.
      for (const side of ["left", "right", "top", "bottom"])
        assert.ok(
          Math.abs(declared[side] - reach[side]) < 2,
          `${species} ${side}: ${reach[side]}`,
        );
    }
  });
});

test("figure shapes that share a paint fill together and turn one way", () => {
  withSourcePaths(() => {
    const draw = createShoreAnimalRendering();
    const signedArea = (points) =>
      points.reduce((sum, [x, y], i) => {
        const [nextX, nextY] = points[(i + 1) % points.length];
        return sum + x * nextY - nextX * y;
      }, 0);
    let legsWithHooves = 0;
    for (const species of WILDLIFE)
      for (const time of [2, 5, 8, 13, 21, 27])
        for (const detail of [true, false])
          for (const facing of [1, -1]) {
            const { context, fills } = figureContext();
            context.scale(facing * 0.82, 0.82);
            draw(context, sampleShoreAnimal(time, 1), {
              species,
              antlers: true,
              detail,
            });
            fills.forEach((fill, index) => {
              const previous = fills[index - 1];
              assert.ok(
                !previous ||
                  previous.style !== fill.style ||
                  previous.alpha !== fill.alpha ||
                  previous.matrix !== fill.matrix,
                `${species} fill ${index} repeats the paint before it`,
              );
              // Shapes of one fill only add up when they all turn one way.
              const turns = new Set(
                fill.subpaths.map((points) => Math.sign(signedArea(points))),
              );
              assert.ok(
                turns.size <= 1 && !turns.has(0),
                `${species} ${index}`,
              );
              if (fill.subpaths.length === 4) legsWithHooves++;
            });
          }
    assert.equal(legsWithHooves, WILDLIFE.length * 6 * 2 * 2);
  });
});

test("each coat's gradients are made once for every figure on a canvas", () => {
  withSourcePaths(() => {
    const draw = createShoreAnimalRendering();
    const first = figureContext();
    for (const variant of [0, 3, 0, 1, 3])
      draw(first.context, sampleShoreAnimal(4, variant), { variant });
    // Two coats of deer, each with a body and a neck gradient.
    assert.equal(first.gradients.length, 4);
    const fills = first.fills.filter(({ style }) =>
      first.gradients.includes(style),
    );
    assert.equal(fills.length, 5 * 3);
    const other = figureContext();
    draw(other.context, sampleShoreAnimal(4, 0), { variant: 0 });
    assert.equal(other.gradients.length, 2);
  });
});

test("painted wildlife stays clipped to land, wraps, culls and freezes with reduced motion", () => {
  const previousPath = globalThis.Path2D;
  const shapes = [];
  globalThis.Path2D = class {
    constructor(source) {
      this.source = source;
      if (source) shapes.push(this);
    }
    rect() {}
    moveTo() {}
    lineTo() {}
    closePath() {}
  };
  try {
    const poly = [
      [250, 200],
      [750, 200],
      [750, 600],
      [250, 600],
    ];
    const makeRenderer = (satellite = false) =>
      createSeaRendering({
        WORLD: { w: 1000, h: 800 },
        lands: [
          { poly, satellite: true },
          { poly, satellite },
        ],
      });
    const renderer = makeRenderer();
    const render = (overrides = {}, instance = renderer) => {
      const output = recordingContext();
      instance.drawSurface(output.context, {
        ...options,
        vw: 900,
        vh: 700,
        time: 2000,
        ...overrides,
      });
      return output;
    };
    const animalFills = ({ calls }) =>
      calls.filter(
        ([method, path]) =>
          method === "fill" && typeof path?.source === "string",
      );
    const first = render();
    assert.ok(animalFills(first).length > 0);
    // The ebbing tide's first frame builds the patches' shared shapes.
    render({ time: 7000 });
    const geometryCount = shapes.length;
    const frozen = render({ reducedMotion: true });
    assert.deepEqual(
      render({ reducedMotion: true, time: 9000 }).calls,
      frozen.calls,
    );
    assert.notDeepEqual(render({ time: 7000 }).calls, first.calls);
    assert.equal(
      shapes.length,
      geometryCount,
      "animal paths are reused across frames",
    );
    assert.ok(
      first.calls.some(
        ([method, path, rule]) =>
          method === "clip" &&
          path instanceof globalThis.Path2D &&
          rule === undefined,
      ),
    );
    const wrapped = render({ camera: { x: 1500, y: 400, zoom: 1 } });
    assert.equal(animalFills(wrapped).length, animalFills(first).length);
    assert.ok(
      wrapped.calls.some(
        ([method, x, y]) => method === "translate" && x === 1000 && y === 0,
      ),
    );
    assert.equal(
      animalFills(render({ camera: { x: 500, y: 3000, zoom: 1 } })).length,
      0,
    );
    assert.equal(animalFills(render({}, makeRenderer(true))).length, 0);
    assert.equal(first.context.globalAlpha, 1);
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
});

test("shore groups clip to the coast only where they can reach it, and only figures the layer shows paint", () => {
  withSourcePaths(() => {
    // Each species fills a few shapes no other species uses.
    const owners = new Map();
    const draw = createShoreAnimalRendering();
    for (const species of WILDLIFE) {
      const output = recordingContext();
      draw(output.context, sampleShoreAnimal(3, 0), { species, antlers: true });
      for (const [method, path] of output.calls)
        if (method === "fill" && path?.source)
          owners.set(
            path.source,
            owners.has(path.source) && owners.get(path.source) !== species
              ? null
              : species,
          );
    }
    const sizes = new Set(
      [0.82, 0.62].flatMap((base) =>
        [0, 1, 2].map((m) => base * (1 - m * 0.1)),
      ),
    );
    // Reads the painted figures back from the recorded calls, with the clip
    // each was painted under.
    const paintedFigures = ({ calls }) => {
      const figures = [];
      const frames = [{ rect: null, land: false, figure: null }];
      let rect = null;
      calls.forEach(([method, ...args], index) => {
        const frame = frames.at(-1);
        if (method === "save") frames.push({ ...frame, figure: null });
        else if (method === "restore") frames.pop();
        else if (method === "rect") rect = args;
        else if (method === "clip" && args[0] instanceof globalThis.Path2D)
          frame.land = true;
        else if (method === "clip" && !args.length) frame.rect = rect;
        else if (
          method === "translate" &&
          calls[index + 1]?.[0] === "scale" &&
          sizes.has(calls[index + 1][2])
        ) {
          const [, facing, size] = calls[index + 1];
          frame.figure = { x: args[0], y: args[1], facing, size, frame };
          figures.push(frame.figure);
        } else if (method === "fill" && owners.get(args[0]?.source)) {
          const figure = frames.findLast((f) => f.figure)?.figure;
          if (figure) figure.species = owners.get(args[0].source);
        }
      });
      return figures.map(({ x, y, facing, size, species, frame }) => {
        const reach = SHORE_ANIMAL_REACH[species];
        return {
          key: `${x},${y}`,
          clip: frame.land ? frame.rect : null,
          left: facing > 0 ? x + reach.left * size : x - reach.right * size,
          right: facing > 0 ? x + reach.right * size : x - reach.left * size,
          top: y + reach.top * size,
          bottom: y + reach.bottom * size,
        };
      });
    };
    const poly = [
      [250, 200],
      [750, 200],
      [750, 600],
      [250, 600],
    ];
    // The second land's coast, seeded as the renderer seeds it.
    const outline = shorelineOutline(
      planShoreline(poly, 811 + 59, terrainBiome(undefined)),
    );
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [{ poly, satellite: true }, { poly }],
    });
    const render = (overrides) => {
      const output = recordingContext();
      renderer.drawSurface(output.context, { ...options, ...overrides });
      return paintedFigures(output);
    };
    const grow = (bounds, by) => ({
      left: bounds.left - by,
      right: bounds.right + by,
      top: bounds.top - by,
      bottom: bounds.bottom + by,
    });
    const meets = (a, b) =>
      a.left <= b.right &&
      a.right >= b.left &&
      a.top <= b.bottom &&
      a.bottom >= b.top;
    let clipped = 0;
    let open = 0;
    let culled = 0;
    let kept = 0;
    for (const time of [0, 4000, 9000, 15000, 23000]) {
      const camera = { x: 500, y: 400, zoom: 1 };
      const all = render({ camera, vw: 900, vh: 700, time });
      assert.ok(all.length > 0);
      for (const figure of all) {
        // Antialiased edges reach 4 pixels at most at this zoom.
        const painted = grow(figure, 4);
        if (figure.clip) {
          clipped++;
          const [x, y, width, height] = figure.clip;
          const area = {
            left: x,
            right: x + width,
            top: y,
            bottom: y + height,
          };
          assert.ok(
            area.left <= painted.left + 1e-9 &&
              area.right >= painted.right - 1e-9 &&
              area.top <= painted.top + 1e-9 &&
              area.bottom >= painted.bottom - 1e-9,
            "the coast clip covers the whole figure",
          );
          assert.equal(polygonContainsBounds(outline, area), false);
        } else {
          open++;
          assert.ok(polygonContainsBounds(outline, painted), figure.key);
        }
      }
      // A narrow layer over part of the coast paints exactly the figures it
      // can show, give or take the culling margin.
      for (const [x, y] of [
        [300, 260],
        [700, 540],
        [420, 560],
      ]) {
        const vw = 200;
        const vh = 120;
        const layer = {
          left: x - vw / 2,
          right: x + vw / 2,
          top: y - vh / (2 * MAP_TILT_COS),
          bottom: y + vh / (2 * MAP_TILT_COS),
        };
        const keys = new Set(
          render({ camera: { x, y, zoom: 1 }, vw, vh, time }).map(
            ({ key }) => key,
          ),
        );
        for (const figure of all) {
          if (meets(figure, layer)) assert.ok(keys.has(figure.key));
          if (keys.has(figure.key)) {
            kept++;
            assert.ok(meets(grow(figure, 12), layer));
          } else culled++;
          keys.delete(figure.key);
        }
        assert.equal(keys.size, 0, "only figures of the full view paint");
      }
    }
    assert.ok(clipped > 0 && open > 0, `${clipped} clipped, ${open} open`);
    assert.ok(culled > 0 && kept > 0, `${culled} culled, ${kept} kept`);
  });
});

test("northern water paints sparse silver while seasonal ink follows the saved day", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 2000, h: 2000 },
    lands: [],
  });
  const render = (y, day = 1) => {
    const target = recordingContext();
    renderer.drawSurface(target.context, {
      ...options,
      camera: { x: 500, y, zoom: 1 },
      lighting: { daylight: 0 },
      day,
    });
    return target.strokes;
  };
  const count = (strokes, ink) =>
    strokes
      .filter(({ style }) => style.startsWith(`rgba(${ink.shadow},`))
      .reduce((sum, { path }) => sum + path.length / 2, 0);
  const north = render(160),
    south = render(1000);
  const spring = regionalWaterInk();
  assert.ok(
    north.some(({ style }) => style.startsWith(`rgba(${spring.silver},`)),
  );
  assert.ok(
    !south.some(({ style }) => style.startsWith(`rgba(${spring.silver},`)),
  );
  assert.ok(count(north, spring) < count(south, spring) * 0.7);
  const winter = regionalWaterInk(73);
  assert.ok(
    render(160, 73).some(({ style }) =>
      style.startsWith(`rgba(${winter.silver},`),
    ),
  );
  assert.ok(
    render(1000, 73).some(({ style }) =>
      style.startsWith(`rgba(${winter.glint},`),
    ),
  );
  assert.deepEqual(
    render(1000, 97)
      .map((stroke) => JSON.stringify(stroke))
      .sort(),
    south.map((stroke) => JSON.stringify(stroke)).sort(),
    "returning to spring discards winter pigment batches",
  );
});

test("exposed current lanes turn regional strokes along their axis", () => {
  const render = (currents) => {
    const renderer = createSeaRendering({
      WORLD: { w: 2000, h: 2000 },
      lands: [],
      currents,
    });
    const target = recordingContext();
    renderer.drawSurface(target.context, {
      ...options,
      camera: { x: 500, y: 1000, zoom: 1 },
      time: 3400,
      lighting: { daylight: 0 },
    });
    return target.strokes.filter(({ style }) =>
      style.startsWith("rgba(37,81,78,"),
    );
  };
  const vertical = (strokes) =>
    strokes
      .flatMap(({ path }) => {
        const result = [];
        for (let i = 0; i < path.length; i += 2) {
          const start = path[i],
            end = path[i + 1];
          const dx = Math.abs(end[5] - start[1]),
            dy = Math.abs(end[6] - start[2]);
          result.push(dy > dx);
        }
        return result;
      })
      .filter(Boolean).length;
  assert.equal(vertical(render([])), 0);
  assert.ok(vertical(render([[500, 1000, Math.PI / 2]])) > 10);
});

test("buffered water repaints seasonal changes even when reduced motion freezes time", () => {
  const days = [];
  const renderer = createSeaSurfaceRendering(
    (_c, frame) => days.push(frame.day),
    1000,
  );
  const target = recordingContext();
  for (const day of [1, 73, 74, 49, 145])
    renderer.draw(target.context, {
      ...options,
      time: 0,
      reducedMotion: true,
      day,
    });
  assert.deepEqual(days, [1, 73, 49]);
});

test("ocean buffer quality reduces pixels while preserving world coverage, opacity, and wrapped focus", () => {
  const frames = [];
  const renderer = createSeaSurfaceRendering(
    (_c, frame) => frames.push(frame),
    1000,
  );
  const target = recordingContext();
  target.context.globalAlpha = 0.4;
  const frame = {
    ...options,
    camera: { x: 1005, y: 400, zoom: 0.5 },
    focus: { x: 5, y: 400, radius: 480 },
    vw: 1800,
    vh: 1200,
    reducedMotion: true,
  };
  renderer.draw(target.context, { ...frame, surfaceScale: 0.5 });
  const first = target.calls.find(([method]) => method === "drawImage");
  const layer = first[1];
  const lowPixels = layer.width * layer.height;
  assert.equal(frames[0].camera.x, 1005, "focus uses the nearest world copy");
  assert.equal(frames[0].vw, layer.width / 0.5);
  assert.equal(frames[0].vh, layer.height / 0.5);
  assert.equal(first[2] + first[4] / 2, 1005);
  assert.equal(first[3] + first[5] / 2, 400);
  assert.equal(first[4], frames[0].vw / frame.camera.zoom);
  assert.equal(first[5], frames[0].vh / (frame.camera.zoom * MAP_TILT_COS));
  assert.ok(
    layer.calls.some(
      ([method, ...args]) =>
        method === "setTransform" &&
        args[0] === 0.25 &&
        args[3] === 0.25 * MAP_TILT_COS,
    ),
  );
  assert.equal(target.context.globalAlpha, 0.4);
  renderer.draw(target.context, { ...frame, surfaceScale: 0.5 });
  assert.equal(frames.length, 1, "unchanged reduced-motion surface is reused");
  renderer.draw(target.context, { ...frame, surfaceScale: 1 });
  assert.equal(
    frames.length,
    2,
    "quality changes refresh even when time is frozen",
  );
  assert.ok(layer.width * layer.height >= lowPixels * 3.9);
  const last = target.calls.filter(([method]) => method === "drawImage").at(-1);
  assert.ok(Math.abs(first[4] - last[4]) <= 2 / frame.camera.zoom);
  assert.ok(
    Math.abs(first[5] - last[5]) <= 2 / (frame.camera.zoom * MAP_TILT_COS),
  );
});

test("regional coastal water remains still under reduced motion in every season", () => {
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    rect() {}
    moveTo() {}
    lineTo() {}
    closePath() {}
  };
  try {
    const renderer = createSeaRendering({
      WORLD: { w: 2000, h: 2000 },
      lands: [
        {
          poly: [
            [200, 700],
            [420, 700],
            [420, 1080],
            [580, 1080],
            [580, 700],
            [800, 700],
            [800, 1250],
            [200, 1250],
          ],
        },
      ],
      currents: [[500, 1000, -0.7]],
    });
    for (const day of [1, 25, 49, 73]) {
      const render = (time) => {
        const target = recordingContext();
        renderer.drawSurface(target.context, {
          ...options,
          camera: { x: 500, y: 1000, zoom: 1 },
          time,
          day,
          reducedMotion: true,
        });
        return target.calls;
      };
      assert.deepEqual(render(1000), render(99000));
    }
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
});

test("a focal creature remains surfaced through its encounter camera move", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
    creatures: [[500, 400, 1]],
  });
  const submerged = recordingContext();
  const introduced = recordingContext();
  renderer.drawSurface(submerged.context, { ...options, time: 8000 });
  renderer.drawSurface(introduced.context, {
    ...options,
    time: 8000,
    encounterCreature: 0,
  });
  const spout = (calls) =>
    calls.some(
      ([method, x, y]) => method === "moveTo" && x === 13 && y === -10,
    );
  assert.equal(spout(submerged.calls), false);
  assert.equal(spout(introduced.calls), true);
});

test("surface marks reuse bounded palettes across time, weather, and zoom", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const shadows = new Set();
  const glints = new Set();
  for (let frame = 0; frame < 100; frame++) {
    const { context, calls } = recordingContext();
    renderer.drawSurface(context, {
      ...options,
      camera: { ...options.camera, zoom: [0.7, 1, 2][frame % 3] },
      time: frame * 123,
      roughness: (frame % 11) / 10,
      lighting: { daylight: (frame % 7) / 6, storm: (frame % 5) / 4 },
    });
    for (const [property, style] of calls) {
      if (property !== "strokeStyle") continue;
      if (style.startsWith("rgba(37,81,78,")) shadows.add(style);
      if (style.startsWith("rgba(247,237,197,")) glints.add(style);
    }
  }
  assert.equal(shadows.size, 8);
  assert.ok(glints.size > 20 && glints.size <= 32);
  assert.ok(![...glints].some((style) => style.endsWith(",0)")));
});

test("reduced motion keeps water geometry and colors identical across frames", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const first = recordingContext();
  const second = recordingContext();
  renderer.drawSurface(first.context, {
    ...options,
    reducedMotion: true,
    time: 1000,
  });
  renderer.drawSurface(second.context, {
    ...options,
    reducedMotion: true,
    time: 99000,
  });
  assert.deepEqual(first.calls, second.calls);
});

test("surface palettes and phases are continuous across the world seam", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const first = recordingContext();
  const wrapped = recordingContext();
  renderer.drawSurface(first.context, options);
  renderer.drawSurface(wrapped.context, {
    ...options,
    camera: { ...options.camera, x: options.camera.x + 1000 },
  });
  const strokes = ({ calls }) =>
    calls.filter(([property]) => property === "strokeStyle");
  assert.deepEqual(strokes(first), strokes(wrapped));
});

test("current lanes reuse their exact fixed opacities at every phase", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
    currents: [[500, 400, 0.2]],
  });
  for (const time of [0, 1000, 99000]) {
    const { context, calls } = recordingContext();
    renderer.drawSurface(context, { ...options, time });
    const styles = calls.filter(
      ([property, style]) =>
        property === "strokeStyle" &&
        (style.startsWith("rgba(38,104,107,") ||
          style.startsWith("rgba(238,236,193,")),
    );
    assert.equal(styles.length, 14);
    for (let lane = -3; lane <= 3; lane++) {
      const index = (lane + 3) * 2;
      assert.equal(
        styles[index][1],
        `rgba(38,104,107,${0.055 + (3 - Math.abs(lane)) * 0.009})`,
      );
      assert.equal(
        styles[index + 1][1],
        `rgba(238,236,193,${0.2 + (3 - Math.abs(lane)) * 0.035})`,
      );
    }
  }
});

test("glitter envelopes reuse bounded textures across motion and wrapping", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const first = recordingContext();
  first.context.globalAlpha = 0.5;
  renderer.drawSurface(first.context, options);
  const draws = first.calls.filter(([name]) => name === "drawImage");
  assert.ok(draws.length > 0);
  const count = stampCanvases.length;
  assert.equal(new Set(draws.map(([, stamp]) => stamp)).size, 1);
  assert.ok(draws.every(([, , , , width, height]) => width > height));
  const gradient = draws[0][1].calls.find(
    ([name]) => name === "createRadialGradient",
  );
  assert.equal(gradient[3], 0);
  for (let frame = 1; frame <= 60; frame++) {
    const next = recordingContext();
    renderer.drawSurface(next.context, {
      ...options,
      time: frame * 16,
      camera: { ...options.camera, x: options.camera.x + 1000 },
    });
    assert.equal(stampCanvases.length, count);
    assert.ok(!next.calls.some(([name]) => name === "createRadialGradient"));
    assert.deepEqual(
      next.calls
        .filter(([name]) => name === "drawImage")
        .map(([, stamp]) => stamp),
      draws.map(([, stamp]) => stamp),
    );
  }
  assert.equal(first.context.globalAlpha, 0.5);
});

const waveStrokes = ({ strokes }) =>
  strokes.filter(({ style }) => /^rgba\((37,81,78|247,237,197),/.test(style));
const styleAlpha = (style) =>
  Number(style.slice(style.lastIndexOf(",") + 1, -1));

test("grouped opacities reduce draw batches while preserving nearby wave geometry", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 4800, h: 3200 },
    lands: [],
  });
  const render = (detail) => {
    const recording = recordingContext();
    renderer.drawSurface(recording.context, {
      ...options,
      camera: { x: 2400, y: 1600, zoom: 0.7 },
      vw: 2000,
      vh: 1400,
      time: 1000,
      lighting: { daylight: 0 },
      focus: { x: 2400, y: 1600, radius: 10000 },
      detail,
    });
    return waveStrokes(recording);
  };
  const full = render(1);
  const grouped = render(0.85);
  assert.ok(grouped.length < full.length);
  const geometry = (strokes) => {
    const segments = new Map();
    for (const { width, path } of strokes)
      for (let i = 0; i < path.length; i += 2) {
        const key = JSON.stringify([width, ...path.slice(i, i + 2)]);
        segments.set(key, (segments.get(key) ?? 0) + 1);
      }
    return segments;
  };
  const within = (inner, outer) =>
    [...inner].every(([key, count]) => (outer.get(key) ?? 0) >= count);
  // Coarser steps keep every mark that stays visible at them; only marks
  // fainter than half a coarse step drop out, never a shape of their own.
  const fullGeometry = geometry(full);
  const groupedGeometry = geometry(grouped);
  assert.ok(within(groupedGeometry, fullGeometry));
  const bright = full.filter(({ style }) => styleAlpha(style) >= 0.03);
  assert.ok(within(geometry(bright), groupedGeometry));
  assert.ok(groupedGeometry.size > fullGeometry.size * 0.9);
});

test("hundreds of waves share opacity paths and one layer rotation", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 4800, h: 3200 },
    lands: [],
  });
  const recording = recordingContext();
  renderer.drawSurface(recording.context, {
    ...options,
    camera: { x: 2400, y: 1600, zoom: 0.7 },
    vw: 1280,
    vh: 800,
    lighting: { daylight: 0 },
  });
  const waves = waveStrokes(recording);
  const shadows = waves.filter(({ width }) => width === 3.5);
  const glints = waves.filter(
    ({ width, alpha }) => width !== 3.5 && alpha === 1,
  );
  const marks = shadows.reduce((count, { path }) => count + path.length / 2, 0);
  assert.ok(marks > 500);
  // Eight shadow steps, then 32 warm and 32 silver steps each for the glints
  // and the crests; a mark too faint for any step is left out.
  assert.ok(waves.length <= 8 + 4 * 32);
  assert.ok(waves.length < marks / 20);
  assert.ok(waves.every(({ style }) => styleAlpha(style) > 0));
  assert.equal(shadows.length, 8);
  assert.equal(new Set(shadows.map(({ style }) => style)).size, shadows.length);
  assert.ok(glints.some(({ path }) => path.length > 2));
  assert.equal(recording.calls.filter(([name]) => name === "rotate").length, 1);
  assert.ok(
    recording.calls.filter(([name]) => name === "save").length < marks / 10,
  );
  for (const { path } of waves) {
    for (let index = 0; index < path.length; index += 2) {
      assert.equal(
        path[index][0],
        "moveTo",
        "marks must not connect to each other",
      );
      assert.ok(["lineTo", "bezierCurveTo"].includes(path[index + 1][0]));
    }
  }
});

test("batch rotation preserves the original wave geometry and state", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const recording = recordingContext();
  recording.context.globalAlpha = 0.4;
  const time = 2700;
  const windAngle = 1.2;
  renderer.drawSurface(recording.context, {
    ...options,
    time,
    windAngle,
    lighting: { daylight: 0 },
  });
  const shadows = waveStrokes(recording).filter(({ width }) => width === 3.5);
  const rotation = Math.sin(windAngle) * 0.12;
  const cos = Math.cos(rotation),
    sin = Math.sin(rotation);
  // The row-4, column-2 mark is visible in this viewport. Check its start and
  // control points against the original per-mark translate/rotate geometry.
  const phase = 2 * 2.39 + 4 * 1.73;
  const length = 18 + (Math.sin(phase) + 1) * 15;
  const t = time / 1000;
  const x =
    2 * (1000 / 11) + Math.sin(4 * 12.7) * 25 + Math.cos(t * 0.28 + phase) * 5;
  const y = 4 * 48 + Math.sin(phase * 3) * 16 + Math.sin(t * 0.48 + phase) * 3;
  const expected = [
    [-length, 3],
    [-length * 0.3, -2],
    [length * 0.4, 7],
    [length, 1],
  ].map(([px, py]) => [x + px * cos - py * sin, y + px * sin + py * cos]);
  const points = shadows.flatMap(({ path }) => {
    const curves = [];
    for (let index = 0; index < path.length; index += 2) {
      const coordinates = [
        ...path[index].slice(1),
        ...path[index + 1].slice(1),
      ];
      curves.push(
        Array.from({ length: 4 }, (_, point) => {
          const px = coordinates[point * 2],
            py = coordinates[point * 2 + 1];
          return [px * cos - py * sin, px * sin + py * cos];
        }),
      );
    }
    return curves;
  });
  assert.ok(
    points.some((curve) =>
      curve.every(
        ([px, py], index) =>
          Math.abs(px - expected[index][0]) < 1e-10 &&
          Math.abs(py - expected[index][1]) < 1e-10,
      ),
    ),
  );
  assert.ok(shadows.every(({ alpha }) => alpha === 0.4));
  const crests = waveStrokes(recording).filter(
    ({ path }) => path[1]?.[0] === "lineTo",
  );
  assert.ok(crests.length > 0);
  assert.ok(crests.every(({ alpha }) => alpha === 1));
  assert.equal(recording.context.globalAlpha, 0.4);
});

test("wave buffers discard old marks when the viewport shrinks or becomes empty", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const render = (overrides) => {
    const recording = recordingContext();
    renderer.drawSurface(recording.context, {
      ...options,
      lighting: { daylight: 0 },
      ...overrides,
    });
    return waveStrokes(recording);
  };
  const large = render({ vw: 1800, vh: 1000 });
  const small = render({ vw: 100, vh: 100 });
  const pointCount = (waves) =>
    waves.reduce((count, { path }) => count + path.length, 0);
  assert.ok(pointCount(small) < pointCount(large));
  assert.equal(render({ camera: { x: 500, y: 4000, zoom: 1 } }).length, 0);
  assert.deepEqual(render({ vw: 100, vh: 100 }), small);
});

const reflectionSources = {
  vessels: [{ x: 500, y: 400, vesselClass: "brig", angle: 0.4, scale: 1.82 }],
  lamps: [{ x: 510, y: 420, index: 2 }],
  lighting: { daylight: 0, night: 1 },
};

test("reflections wrap with their sources and remain still for reduced motion", () =>
  withRecordedPaths(() => {
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [],
    });
    const render = (overrides = {}) => {
      const recording = recordingContext();
      recording.context.globalAlpha = 0.4;
      renderer.drawReflections(recording.context, {
        ...options,
        ...reflectionSources,
        ...overrides,
      });
      assert.equal(recording.context.globalAlpha, 0.4);
      assert.equal(
        recording.calls.filter(([method]) => method === "save").length,
        recording.calls.filter(([method]) => method === "restore").length,
      );
      assert.ok(
        recording.calls
          .flat()
          .filter((value) => typeof value === "number")
          .every(Number.isFinite),
      );
      return recording.calls;
    };
    const first = render({ time: 1000 });
    assert.notDeepEqual(first, render({ time: 2000 }));
    assert.deepEqual(
      render({ time: 1000, reducedMotion: true }),
      render({ time: 99000, reducedMotion: true }),
    );
    const wrapped = render({
      time: 1000,
      camera: { ...options.camera, x: 1500 },
    });
    const firstRegion = first.find(([method]) => method === "rect");
    const wrappedRegion = wrapped.find(([method]) => method === "rect");
    assert.ok(Math.abs(wrappedRegion[1] - firstRegion[1] - 1000) < 1e-10);
    for (let i = 2; i < firstRegion.length; i++)
      assert.ok(Math.abs(firstRegion[i] - wrappedRegion[i]) < 1e-10);
    const geometry = (calls) => {
      const regionIndex = calls.findIndex(([method]) => method === "rect");
      return calls.filter(
        ([method], index) => method !== "translate" && index !== regionIndex,
      );
    };
    assert.deepEqual(geometry(first), geometry(wrapped));
    assert.ok(
      wrapped.some(([method, x]) => method === "translate" && x === 1500),
    );
  }));

test("reflections cull distant sources and keep harbor light out of daylight", () =>
  withRecordedPaths(() => {
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [],
    });
    const render = (sources) => {
      const recording = recordingContext();
      renderer.drawReflections(recording.context, { ...options, ...sources });
      return recording.calls;
    };
    assert.deepEqual(render({}), []);
    const distant = render({
      ...reflectionSources,
      vessels: [{ x: 500, y: 1400 }],
      lamps: [{ x: 500, y: 1400 }],
    });
    assert.ok(
      !distant.some(([method]) => method === "fill" || method === "stroke"),
    );
    const daylight = render({ lamps: reflectionSources.lamps });
    assert.ok(!daylight.some(([method]) => method === "stroke"));
    assert.ok(
      render({ vessels: [{ x: 500, y: 400, vesselClass: "dhow" }] }).some(
        ([method]) => method === "fill",
      ),
    );
  }));

test("reflection and wake layers clip out wrapped land and raised cliff faces", () => {
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    commands = [];
    rect(...args) {
      this.commands.push(["rect", ...args]);
    }
    moveTo(...args) {
      this.commands.push(["moveTo", ...args]);
    }
    lineTo(...args) {
      this.commands.push(["lineTo", ...args]);
    }
    closePath() {}
  };
  try {
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [
        {
          poly: [
            [950, 300],
            [1050, 300],
            [1050, 500],
            [950, 500],
          ],
        },
        {
          poly: [
            [450, 300],
            [550, 300],
            [550, 500],
            [450, 500],
          ],
        },
      ],
    });
    const recording = recordingContext();
    renderer.drawReflections(recording.context, {
      ...options,
      ...reflectionSources,
      camera: { x: 0, y: 400, zoom: 1 },
      vessels: [{ x: 0, y: 400 }],
      lamps: [],
      vw: 2000,
    });
    const masks = recording.calls.filter(
      ([method, , rule]) => method === "clip" && rule === "evenodd",
    );
    assert.equal(masks.length, 2);
    const reflectionRegion = recording.calls.find(
      ([method]) => method === "rect",
    );
    assert.ok(reflectionRegion[1] < 0);
    assert.ok(reflectionRegion[3] < 400);
    // Both coasts share each mask. The one across the date line is cut out at
    // its wrapped copy, and the second mask drops it to the cliff foot.
    const outlines = masks.map(([, path]) =>
      path.commands.filter(([command]) => command !== "rect"),
    );
    assert.ok(outlines[0].some(([, x, y]) => x === -50 && y === 300));
    assert.ok(outlines[1].some(([, x, y]) => x === -50 && y > 300));
    assert.ok(outlines.flat().every(([, x]) => x < 900));
    const wake = recordingContext();
    renderer.drawWake(
      wake.context,
      [
        { x: 990, y: 520, time: 9500, strength: 1 },
        { x: 10, y: 540, time: 9000, strength: 1 },
      ],
      10000,
      { x: 0, y: 400, zoom: 1 },
      2000,
      200,
    );
    assert.equal(
      wake.calls.filter(
        ([method, , rule]) => method === "clip" && rule === "evenodd",
      ).length,
      2,
    );
    assert.ok(wake.calls.some(([method]) => method === "fill"));
    const wakeRegion = wake.calls.find(([method]) => method === "rect");
    assert.ok(wakeRegion[1] < -10);
    assert.ok(wakeRegion[1] + wakeRegion[3] > 10);
    assert.ok(wakeRegion[3] < 400);
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
});

test("coasts with separate bounds share water masks that are reused while the view holds", () => {
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    commands = [];
    rect(...args) {
      this.commands.push(["rect", ...args]);
    }
    moveTo(...args) {
      this.commands.push(["moveTo", ...args]);
    }
    lineTo(...args) {
      this.commands.push(["lineTo", ...args]);
    }
    closePath() {}
  };
  const square = (left, top, size) => [
    [left, top],
    [left + size, top],
    [left + size, top + size],
    [left, top + size],
  ];
  try {
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [
        { poly: square(100, 300, 100) },
        // Its bounds overlap the first coast, so it needs a mask of its own.
        { poly: square(150, 340, 110) },
        { poly: square(600, 300, 100) },
      ],
    });
    const waterMasks = (camera) => {
      const recording = recordingContext();
      renderer.drawSurface(recording.context, {
        ...options,
        camera,
        vw: 1000,
        vh: 600,
      });
      return recording.calls
        .filter(([method, , rule]) => method === "clip" && rule === "evenodd")
        .map(([, path]) => path);
    };
    const masks = waterMasks({ x: 400, y: 400, zoom: 1 });
    assert.equal(
      masks.length,
      4,
      "two shared faces, then the overlapping coast",
    );
    for (const mask of masks)
      assert.deepEqual(mask.commands[0], ["rect", -1000, -800, 3000, 2400]);
    const starts = masks.map((mask) =>
      mask.commands.filter(([command]) => command === "moveTo"),
    );
    assert.equal(starts[0].length, 2);
    assert.equal(starts[2].length, 1);
    // The cliff face mask repeats each top outline lowered by its depth.
    for (const [top, cliff] of [
      [starts[0], starts[1]],
      [starts[2], starts[3]],
    ])
      top.forEach(([, x, y], i) => {
        assert.equal(cliff[i][1], x);
        assert.ok(cliff[i][2] > y);
      });
    const nudged = waterMasks({ x: 402, y: 401, zoom: 1 });
    nudged.forEach((mask, i) => assert.equal(mask, masks[i]));
    assert.equal(waterMasks({ x: 400, y: 3000, zoom: 1 }).length, 0);
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
});

test("buffered glitter follows the viewer while world ripples reuse their anchor", () => {
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    rect() {}
    moveTo() {}
    lineTo() {}
    closePath() {}
  };
  try {
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [
        {
          poly: [
            [480, 380],
            [520, 380],
            [520, 420],
            [480, 420],
          ],
        },
      ],
    });
    const first = recordingContext();
    first.context.globalAlpha = 0.4;
    const frame = {
      ...options,
      vw: 1600,
      vh: 1000,
      camera: { x: 500, y: 400, zoom: 0.7 },
      focus: { x: 500, y: 400, radius: 480 },
      bufferSurface: true,
    };
    renderer.drawSurface(first.context, frame);
    const layers = first.calls.filter(([method]) => method === "drawImage");
    assert.equal(layers.length, 2);
    assert.ok(
      layers[0][1].calls.some(
        ([method, , rule]) => method === "clip" && rule === "evenodd",
      ),
    );
    const surfaceCalls = layers[1][1].calls;
    assert.ok(
      surfaceCalls.some(
        ([method, value]) =>
          method === "globalCompositeOperation" && value === "destination-out",
      ),
    );
    assert.ok(
      !surfaceCalls.some(
        ([method, , rule]) => method === "clip" && rule === "evenodd",
      ),
      "buffered waves erase land once instead of clipping every paint",
    );
    assert.ok(
      !first.calls.some(
        ([method, , rule]) => method === "clip" && rule === "evenodd",
      ),
    );
    const counts = layers.map(([, layer]) => layer.calls.length);
    const next = recordingContext();
    next.context.globalAlpha = 0.4;
    renderer.drawSurface(next.context, {
      ...frame,
      time: 16,
      camera: { ...frame.camera, x: 505 },
    });
    const nextLayers = next.calls.filter(([method]) => method === "drawImage");
    // A 3.5 px pan stays within the glitter's padding: the image keeps its
    // place on the chart until the 30 Hz refresh.
    assert.equal(nextLayers[0][1], layers[0][1]);
    assert.equal(nextLayers[0][2], layers[0][2]);
    assert.equal(layers[0][1].calls.length, counts[0]);
    assert.deepEqual(nextLayers[1], layers[1]);
    assert.equal(layers[1][1].calls.length, counts[1]);
    // Past half the padding (50 units at 0.7 zoom is 35 px) it follows at once.
    const far = recordingContext();
    far.context.globalAlpha = 0.4;
    renderer.drawSurface(far.context, {
      ...frame,
      time: 20,
      camera: { ...frame.camera, x: 550 },
    });
    const farLayers = far.calls.filter(([method]) => method === "drawImage");
    assert.equal(farLayers[0][1], layers[0][1]);
    assert.equal(farLayers[0][2], layers[0][2] + 50);
    assert.ok(layers[0][1].calls.length > counts[0]);
    assert.equal(first.context.globalAlpha, 0.4);
    assert.equal(next.context.globalAlpha, 0.4);
    assert.equal(far.context.globalAlpha, 0.4);
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
});

test("river paths are baked once, culled offscreen, and reused across wrapped views", () => {
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    commands = [];
    rect(...args) {
      this.commands.push(["rect", ...args]);
    }
    moveTo(...args) {
      this.commands.push(["moveTo", ...args]);
    }
    lineTo(...args) {
      this.commands.push(["lineTo", ...args]);
    }
    quadraticCurveTo(...args) {
      this.commands.push(["quadraticCurveTo", ...args]);
    }
    closePath() {}
  };
  try {
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [
        {
          poly: [
            [950, 300],
            [1050, 300],
            [1050, 700],
            [950, 700],
          ],
        },
      ],
    });
    const rivers = [
      [
        [
          { x: 980, y: 380 },
          { x: 990, y: 400 },
          { x: 1010, y: 420 },
        ],
        [
          { x: 980, y: 650 },
          { x: 1010, y: 670 },
        ],
        [{ x: 980, y: 380 }],
      ],
    ];
    renderer.setRivers(rivers);
    const riverStrokes = (x) => {
      const recording = recordingContext();
      renderer.drawSurface(recording.context, {
        ...options,
        camera: { x, y: 400, zoom: 1 },
      });
      return recording.calls.filter(
        ([method, path]) =>
          method === "stroke" &&
          path?.commands?.some(([command]) => command === "quadraticCurveTo"),
      );
    };
    const first = riverStrokes(0);
    assert.equal(first.length, 1);
    assert.deepEqual(first[0][1].commands, [
      ["moveTo", 980, 380],
      ["quadraticCurveTo", 990, 400, 1000, 410],
      ["lineTo", 1010, 420],
    ]);
    assert.equal(riverStrokes(0)[0][1], first[0][1]);
    assert.equal(riverStrokes(1000)[0][1], first[0][1]);
    assert.equal(riverStrokes(500).length, 0);
    renderer.setRivers(rivers);
    assert.notEqual(riverStrokes(0)[0][1], first[0][1]);
    renderer.setRivers(rivers, [
      [{ x: 995, y: 400, angle: Math.PI / 4, span: 20 }],
      [],
    ]);
    const bridgeMasks = [];
    for (const x of [0, 1000]) {
      const recording = recordingContext();
      renderer.drawSurface(recording.context, {
        ...options,
        camera: { x, y: 400, zoom: 1 },
      });
      const masks = recording.calls.filter(
        ([method, path, rule]) =>
          method === "clip" &&
          rule === "evenodd" &&
          path?.commands?.[0]?.[0] === "rect",
      );
      // Water masks span the full height above and below the chart; bridge
      // masks cover only the chart itself.
      const coastClip = masks.find(([, path]) => path.commands[0][2] === -800);
      const maskClip = masks.find(
        ([, path]) =>
          path.commands[0][1] === -1000 && path.commands[0][2] === 0,
      );
      assert.ok(
        maskClip,
        "flow is masked below bridge decks in both world copies",
      );
      const paintedCoast = shorelineOutline(
        planShoreline(
          [
            [950, 300],
            [1050, 300],
            [1050, 700],
            [950, 700],
          ],
          811,
        ),
      );
      // The coast copy nearest the camera is cut out of the water.
      const offset = x - 1000;
      assert.deepEqual(
        coastClip[1].commands.filter(
          ([command]) => command === "moveTo" || command === "lineTo",
        ),
        paintedCoast.map(([px, py], i) => [
          i ? "lineTo" : "moveTo",
          px + offset,
          py,
        ]),
        "moving water follows the same eroded silhouette as the painted chart",
      );
      bridgeMasks.push(maskClip[1]);
    }
    assert.equal(
      bridgeMasks[0],
      bridgeMasks[1],
      "bridge masks are cached across wrapping",
    );
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
});

test("reduced detail lowers distant wave work while preserving every nearby wave", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 4800, h: 3200 },
    lands: [],
  });
  const state = {
    ...options,
    camera: { x: 2400, y: 1600, zoom: 0.7 },
    vw: 2560,
    vh: 1440,
    lighting: { daylight: 0 },
    windAngle: 0,
    time: 2700,
    focus: { x: 2400, y: 1600, radius: 480 },
  };
  const render = (detail, camera = state.camera, focus = state.focus) => {
    const recording = recordingContext();
    renderer.drawSurface(recording.context, {
      ...state,
      detail,
      camera,
      focus,
    });
    return waveStrokes(recording)
      .filter(({ width }) => width === 3.5)
      .flatMap(({ path }) => {
        const marks = [];
        for (let i = 0; i < path.length; i += 2)
          marks.push([path[i], path[i + 1]]);
        return marks;
      });
  };
  const full = render(1);
  const medium = render(0.7);
  const low = render(0.5);
  assert.ok(medium.length < full.length * 0.65);
  assert.ok(low.length < medium.length);
  for (const reduced of [medium, low]) {
    const retained = new Set(reduced.map((mark) => JSON.stringify(mark)));
    const nearby = full.filter(
      ([a, b]) => Math.hypot((a[1] + b[5]) / 2 - 2400, a[2] - 3 - 1600) <= 480,
    );
    assert.ok(nearby.length > 100);
    assert.ok(nearby.every((mark) => retained.has(JSON.stringify(mark))));
  }
  const shifted = render(
    0.5,
    { ...state.camera, x: state.camera.x - 4800 },
    { ...state.focus, x: state.focus.x - 4800 },
  );
  assert.equal(shifted.length, low.length);
  const normalize = (marks, offset) =>
    marks.map(([a, b]) => [
      ...a.slice(1).map((value, i) => (i % 2 === 0 ? value + offset : value)),
      ...b.slice(1).map((value, i) => (i % 2 === 0 ? value + offset : value)),
    ]);
  const canonicalMarks = normalize(low, 0);
  normalize(shifted, 4800).forEach((mark, index) =>
    mark.forEach((value, coordinate) =>
      assert.ok(Math.abs(value - canonicalMarks[index][coordinate]) < 1e-9),
    ),
  );
});

test("moon glitter uses a cool envelope and restores inherited opacity", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const night = recordingContext();
  night.context.globalAlpha = 0.4;
  renderer.drawSurface(night.context, {
    ...options,
    lighting: { daylight: 0, night: 1, moon: 1 },
  });
  const draws = night.calls.filter(([name]) => name === "drawImage");
  assert.ok(draws.length > 0);
  assert.ok(
    draws[0][1].calls.some(
      ([name, , color]) =>
        name === "addColorStop" && color === "rgba(196,224,255,1)",
    ),
  );
  assert.equal(night.context.globalAlpha, 0.4);
});

test("caustic lace blends once through shoal masks, caches, and freezes with reduced motion", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const shelf = {};
  const frame = {
    ...options,
    shoals: [{ sx: 500, sy: 400, rx: 110, ry: 60, shelf }],
  };
  const first = recordingContext();
  first.context.globalAlpha = 0.4;
  renderer.drawCaustics(first.context, frame);
  const blends = first.calls.filter(
    ([name]) => name === "globalCompositeOperation",
  );
  assert.deepEqual(blends, [["globalCompositeOperation", "overlay"]]);
  const draws = first.calls.filter(([name]) => name === "drawImage");
  assert.equal(draws.length, 1);
  const mask = draws[0][1];
  // The lace is stroked into the composite itself, then trimmed once by the
  // depth mask; no separate lace plate is copied in.
  const composed = mask.calls.filter(([name]) => name === "drawImage");
  assert.equal(composed.length, 1);
  const depth = composed[0][1];
  assert.ok(
    depth.calls.some(([name, path]) => name === "clip" && path === shelf),
  );
  const order = mask.calls.map(([name, value]) =>
    name === "globalCompositeOperation" ? value : name,
  );
  assert.ok(order.includes("quadraticCurveTo"));
  assert.equal(order.filter((name) => name === "stroke").length, 2);
  assert.ok(order.lastIndexOf("stroke") < order.indexOf("destination-in"));
  assert.ok(order.indexOf("destination-in") < order.indexOf("drawImage"));
  assert.ok(order.indexOf("clip") < order.indexOf("clearRect"));
  assert.ok(!order.includes("source-in") && !order.includes("copy"));
  assert.equal(first.context.globalAlpha, 0.4);
  const depthCount = depth.calls.length;
  const count = mask.calls.length;
  renderer.drawCaustics(first.context, { ...frame, time: 16 });
  assert.equal(mask.calls.length, count);
  renderer.drawCaustics(first.context, { ...frame, time: 34 });
  assert.ok(mask.calls.length > count);
  assert.equal(
    depth.calls.length,
    depthCount,
    "animated light reuses the static depth mask",
  );
  renderer.drawCaustics(first.context, {
    ...frame,
    time: 1000,
    reducedMotion: true,
  });
  const frozen = mask.calls.length;
  renderer.drawCaustics(first.context, {
    ...frame,
    time: 9999,
    reducedMotion: true,
  });
  assert.equal(mask.calls.length, frozen);
  const hidden = recordingContext();
  renderer.drawCaustics(hidden.context, {
    ...frame,
    lighting: { daylight: 0 },
  });
  assert.equal(hidden.calls.length, 0);
});

test("deferred glitter leaves the base sea unlit and composes in its own pass", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  for (const bufferSurface of [false, true]) {
    const base = recordingContext();
    renderer.drawSurface(base.context, {
      ...options,
      bufferSurface,
      deferLighting: true,
    });
    assert.ok(
      !base.calls.some(
        ([name, value]) =>
          name === "globalCompositeOperation" && value === "screen",
      ),
    );
  }
  const lit = recordingContext();
  renderer.drawLighting(lit.context, { ...options, reducedMotion: true });
  const layer = lit.calls.find(([name]) => name === "drawImage")[1];
  const count = layer.calls.length;
  renderer.drawLighting(lit.context, {
    ...options,
    time: 9999,
    reducedMotion: true,
  });
  assert.equal(layer.calls.length, count);
  assert.ok(
    lit.calls.some(
      ([name, value]) =>
        name === "globalCompositeOperation" && value === "screen",
    ),
  );
});

test("deep-water views skip caustic surfaces altogether", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const target = recordingContext();
  const allocations = stampCanvases.length;
  renderer.drawCaustics(target.context, {
    ...options,
    shoals: [{ sx: 10, sy: 10, rx: 20, ry: 10, shelf: {} }],
  });
  assert.equal(stampCanvases.length, allocations);
  assert.equal(target.calls.length, 0);
});

test("storm arc presence thins the coastal flocks and fades the stragglers", () => {
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    rect() {}
    moveTo() {}
    lineTo() {}
    closePath() {}
  };
  try {
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [
        {
          poly: [
            [430, 350],
            [570, 350],
            [570, 470],
            [430, 470],
          ],
        },
      ],
    });
    const wingStrokes = (recording) =>
      recording.strokes.filter(({ style }) =>
        String(style).startsWith("rgba(35,42,34,"),
      );
    // All wings share one stroke; each bird is one subpath of it.
    const birdStrokes = (recording) =>
      wingStrokes(recording).flatMap(({ style, path }) =>
        path.filter(([method]) => method === "moveTo").map(() => ({ style })),
      );
    const present = recordingContext();
    renderer.drawSurface(present.context, {
      ...options,
      time: 4000,
      arc: { birds: 1, swell: 0 },
    });
    assert.ok(birdStrokes(present).length > 1, "full presence drew no flock");
    assert.equal(wingStrokes(present).length, 1);
    const gone = recordingContext();
    renderer.drawSurface(gone.context, {
      ...options,
      time: 4000,
      arc: { birds: 0, swell: 0 },
    });
    assert.equal(birdStrokes(gone).length, 0);
    const thinning = recordingContext();
    renderer.drawSurface(thinning.context, {
      ...options,
      time: 4000,
      arc: { birds: 0.4, swell: 0 },
    });
    const faded = birdStrokes(thinning);
    assert.ok(faded.length > 0, "thinning presence drew no birds");
    assert.ok(faded.length < birdStrokes(present).length);
    assert.ok(
      faded.every(({ style }) => {
        const alpha = Number(style.slice(style.lastIndexOf(",") + 1, -1));
        return alpha > 0.3 && alpha < 0.72;
      }),
    );
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
});

test("storm arc swell stretches the wave marks and quickens their pulse", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 1000, h: 800 },
    lands: [],
  });
  const flat = recordingContext();
  renderer.drawSurface(flat.context, {
    ...options,
    time: 3000,
    arc: { birds: 1, swell: 0 },
  });
  const rolling = recordingContext();
  renderer.drawSurface(rolling.context, {
    ...options,
    time: 3000,
    arc: { birds: 1, swell: 1 },
  });
  const extent = (recording) => {
    const xCoords = recording.strokes
      .flatMap(({ path }) => path)
      .filter(([method]) => method === "moveTo")
      .map(([, x]) => x);
    return xCoords.length ? Math.max(...xCoords) - Math.min(...xCoords) : 0;
  };
  assert.ok(extent(rolling) > extent(flat), "swell should lengthen wave marks");
});

// The tidal shelf reaches the target as one cached image: the sand patches
// in that image's latest paint.
function tidalImage(recording) {
  return recording.calls.find(
    ([method, source]) =>
      method === "drawImage" &&
      source?.calls?.some(
        ([key, value]) => key === "fillStyle" && value === "#c5b780",
      ),
  )?.[1];
}
function tidalPatches(recording) {
  const image = tidalImage(recording);
  if (!image) return [];
  const start = image.calls.findLastIndex(([key]) => key === "clearRect");
  return image.calls
    .slice(start)
    .filter(([key, value]) => key === "fillStyle" && value === "#c5b780");
}

test("the tidal shelf is cached and painted again only when the tide moves a step", async () => {
  const { LAND_NAMES } = await import("../src/names.js");
  withRecordedPaths(() => {
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [
        {
          name: LAND_NAMES.eoslynKeys,
          poly: [
            [430, 350],
            [570, 350],
            [570, 470],
            [430, 470],
          ],
        },
      ],
    });
    const render = (time) => {
      const recording = recordingContext();
      renderer.drawSurface(recording.context, { ...options, time });
      return recording;
    };
    const sandFills = (recording) =>
      recording.calls.filter(
        ([key, value]) => key === "fillStyle" && value === "#c5b780",
      );
    const paints = (image) =>
      image.calls.filter(([key]) => key === "clearRect").length;
    // Low water: the patches are painted into the image, not the target,
    // each from shared unit shapes, without a clip of its own.
    const low = render(120000);
    const image = tidalImage(low);
    assert.ok(image, "low tide drew no tidal image");
    assert.equal(sandFills(low).length, 0);
    assert.ok(tidalPatches(low).length > 0);
    assert.ok(!image.calls.some(([key]) => key === "clip"));
    const shapes = new Set(
      image.calls.filter(([key]) => key === "fill").map(([, path]) => path),
    );
    assert.ok(shapes.size <= 6, `${shapes.size} distinct patch shapes`);
    assert.equal(paints(image), 1);
    // Frames within the same tide step reuse the image.
    for (const time of [120030, 121000, 119000])
      assert.equal(tidalImage(render(time)), image);
    assert.equal(paints(image), 1);
    // A visible step paints it again, at that step's exposure.
    const falling = render(61000);
    assert.equal(tidalImage(falling), image);
    assert.equal(paints(image), 2);
    const start = image.calls.findLastIndex(([key]) => key === "clearRect");
    const alphas = image.calls
      .slice(start)
      .filter(([key]) => key === "globalAlpha")
      .map(([, value]) => value)
      .filter((value) => value < 1);
    assert.ok(alphas.length > 0);
    for (const alpha of alphas)
      assert.ok(Math.abs(alpha * 64 - Math.round(alpha * 64)) < 1e-9, alpha);
    // High water and reduced motion (a frozen, full tide) draw no image.
    assert.equal(tidalImage(render(0)), undefined);
    assert.equal(tidalImage(render(239990)), undefined);
  });
});

test("a step of the tide is built behind the shelf on show, a portion per redraw", async () => {
  const { LAND_NAMES } = await import("../src/names.js");
  withRecordedPaths(() => {
    // A ragged island, so its shelf holds well over one portion of patches.
    const poly = Array.from({ length: 96 }, (_, i) => {
      const angle = (i / 96) * Math.PI * 2;
      const radius = i % 2 ? 150 : 170;
      return [500 + Math.cos(angle) * radius, 400 + Math.sin(angle) * radius];
    });
    const renderer = createSeaRendering({
      WORLD: { w: 1000, h: 800 },
      lands: [{ name: LAND_NAMES.eoslynKeys, poly }],
    });
    const render = (time) => {
      const recording = recordingContext();
      renderer.drawSurface(recording.context, { ...options, time });
      return recording;
    };
    const patchesIn = (image) => {
      const start = image.calls.findLastIndex(([key]) => key === "clearRect");
      return image.calls.slice(start).filter(([key]) => key === "rotate")
        .length;
    };
    const paints = (image) =>
      image.calls.filter(([key]) => key === "clearRect").length;
    // 61 s: a third of the way out, the shelf is painted in one redraw.
    const shown = tidalImage(render(61000));
    const count = patchesIn(shown);
    assert.ok(count > 128, `${count} patches`);
    // The next step (from 62 s) is painted into a spare image, at most 64
    // patches a redraw, while the shelf on show stands in for it.
    const before = stampCanvases.length;
    assert.equal(tidalImage(render(62000)), shown);
    const spare = stampCanvases
      .slice(before)
      .find((canvas) =>
        canvas.calls.some(
          ([key, value]) => key === "fillStyle" && value === "#c5b780",
        ),
      );
    assert.ok(spare, "the step was not built behind the shelf");
    assert.equal(patchesIn(spare), 64);
    assert.equal(tidalImage(render(62030)), shown);
    assert.equal(patchesIn(spare), 128);
    assert.equal(tidalImage(render(62060)), spare, "then shown whole");
    assert.equal(patchesIn(spare), count);
    assert.equal(paints(shown), 1);
    assert.equal(paints(spare), 1);
    const alpha = spare.calls.find(
      ([key, value]) => key === "globalAlpha" && value < 1,
    )[1];
    assert.equal(alpha, 34 / 64);
    assert.equal(tidalImage(render(62090)), spare);
    assert.equal(paints(spare), 1);
    // A jump of several steps (as after time in port) repaints at once.
    assert.equal(tidalImage(render(70000)), spare);
    assert.equal(paints(spare), 2);
    assert.equal(patchesIn(spare), count);
  });
});

test("material surf wraps, freezes with reduced motion, and leaves marsh channels quiet", async () => {
  const { LAND_NAMES } = await import("../src/names.js");
  const previousPath = globalThis.Path2D;
  globalThis.Path2D = class {
    commands = [];
    rect(...args) {
      this.commands.push(["rect", ...args]);
    }
    moveTo(...args) {
      this.commands.push(["moveTo", ...args]);
    }
    lineTo(...args) {
      this.commands.push(["lineTo", ...args]);
    }
    closePath() {}
  };
  try {
    const poly = [
      [430, 350],
      [570, 350],
      [570, 470],
      [430, 470],
    ];
    const create = (name) =>
      createSeaRendering({
        WORLD: { w: 1000, h: 800 },
        lands: [{ poly, name }],
      });
    const renderer = create(LAND_NAMES.eoslynKeys);
    const render = (instance, overrides = {}) => {
      const recording = recordingContext();
      instance.drawSurface(recording.context, {
        ...options,
        time: 1000,
        ...overrides,
      });
      return recording;
    };
    const foam = (recording) =>
      recording.strokes.filter(({ style }) =>
        String(style).startsWith("rgba(255,245,211,"),
      );
    const first = render(renderer);
    const tidalPaint = tidalPatches;
    assert.equal(tidalPaint(render(renderer, { time: 0 })).length, 0);
    const lowTide = render(renderer, { time: 120000 });
    assert.ok(tidalPaint(lowTide).length > 0);
    assert.equal(
      tidalPaint(lowTide).length,
      tidalPaint(
        render(renderer, {
          time: 120000,
          camera: { ...options.camera, x: 1500 },
        }),
      ).length,
    );
    assert.equal(
      tidalPaint(render(renderer, { time: 120000, reducedMotion: true }))
        .length,
      0,
    );
    assert.ok(foam(first).length > 0);
    assert.notDeepEqual(foam(first), foam(render(renderer, { time: 4000 })));
    // Batched surf carries each world copy's offset in its coordinates.
    const atOrigin = (strokes, dx) =>
      strokes.map((stroke) => ({
        ...stroke,
        path: stroke.path.map(([method, x, y]) => [
          method,
          Math.round((x + dx) * 1e6) / 1e6,
          Math.round(y * 1e6) / 1e6,
        ]),
      }));
    assert.deepEqual(
      atOrigin(foam(first), 0),
      atOrigin(
        foam(render(renderer, { camera: { ...options.camera, x: 1500 } })),
        -1000,
      ),
    );
    assert.deepEqual(
      foam(render(renderer, { reducedMotion: true, time: 1000 })),
      foam(render(renderer, { reducedMotion: true, time: 99000 })),
    );
    const marsh = create(LAND_NAMES.lunemire);
    assert.equal(foam(render(marsh)).length, 0);
    // The shelf lace consumes a valid cached Path2D even though surf animation
    // now paints individual material segments.
    const target = recordingContext();
    renderer.drawCaustics(target.context, options);
    const layer = target.calls.find(([method]) => method === "drawImage")[1];
    const mask = layer.calls.find(([method]) => method === "drawImage")[1];
    const strokes = mask.calls.filter(([method]) => method === "stroke");
    assert.ok(strokes.length > 0);
    assert.ok(strokes.every(([, path]) => path instanceof globalThis.Path2D));
    assert.ok(strokes[0][1].commands.length > 0);
    // Marsh channels light no water, so no caustic layer reaches the scene.
    const quiet = recordingContext();
    marsh.drawCaustics(quiet.context, options);
    assert.equal(
      quiet.calls.filter(([method]) => method === "drawImage").length,
      0,
    );
  } finally {
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  }
});

test("caustics bound work to the ship and invalidate depth only when geometry or the anchor changes", () => {
  const renderer = createSeaRendering({
    WORLD: { w: 4800, h: 3200 },
    lands: [],
  });
  const shelf = {};
  const frame = {
    ...options,
    camera: { x: 2400, y: 1600, zoom: 0.5 },
    vw: 2560,
    vh: 1440,
    focus: { x: 2400, y: 1600, radius: 480 },
    shoals: [{ sx: 2400, sy: 1600, rx: 200, ry: 120, shelf }],
  };
  const target = recordingContext();
  renderer.drawCaustics(target.context, frame);
  const draw = target.calls.find(([method]) => method === "drawImage");
  const output = draw[1],
    depth = output.calls.find(([method]) => method === "drawImage")[1];
  assert.ok(output.width < frame.vw * 0.75 && output.height < frame.vh * 0.75);
  assert.ok(
    depth.calls.some(([method]) => method === "createLinearGradient"),
    "bounded edges feather to transparent",
  );
  const count = depth.calls.length;
  renderer.drawCaustics(target.context, {
    ...frame,
    time: 1000,
    focus: { ...frame.focus, x: 2405 },
  });
  assert.equal(
    depth.calls.length,
    count,
    "small ship movement preserves the padded mask",
  );
  renderer.drawCaustics(target.context, {
    ...frame,
    time: 1100,
    lighting: { daylight: 0.9 },
  });
  assert.equal(
    depth.calls.length,
    count,
    "light intensity does not change depth geometry",
  );
  renderer.drawCaustics(target.context, {
    ...frame,
    time: 1200,
    focus: { ...frame.focus, x: 2600 },
  });
  assert.ok(
    depth.calls.length > count,
    "moving beyond padding rebuilds the mask",
  );
  const moved = depth.calls.length;
  renderer.drawCaustics(target.context, {
    ...frame,
    time: 1300,
    focus: { ...frame.focus, x: 2600 },
    shoals: [{ ...frame.shoals[0], sx: 2410 }],
  });
  assert.ok(
    depth.calls.length > moved,
    "changed shoal geometry invalidates the mask",
  );
  const reshaped = depth.calls.length;
  renderer.drawCaustics(target.context, {
    ...frame,
    time: 1400,
    focus: { ...frame.focus, x: 2600 },
    shoals: [{ ...frame.shoals[0], sx: 2410, shelf: {} }],
  });
  assert.ok(
    depth.calls.length > reshaped,
    "a replacement shelf silhouette invalidates the mask",
  );
  const shifted = recordingContext();
  renderer.drawCaustics(shifted.context, {
    ...frame,
    time: 1500,
    camera: { ...frame.camera, x: 7200 },
  });
  const wrapped = shifted.calls.find(([method]) => method === "drawImage");
  assert.ok(
    wrapped[2] > 4800,
    "the bounded effect follows the ship across the world seam",
  );
});
