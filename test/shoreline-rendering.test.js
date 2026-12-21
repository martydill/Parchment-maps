import assert from "node:assert/strict";
import test from "node:test";
import {
  planShoreline,
  shorelineCliffFaces,
  planTidalShoreline,
  sampleVisualTide,
} from "../src/core/shoreline.js";
import { drawCliffDetails } from "../src/sculpted-terrain-rendering.js";
import {
  createShoreBreakBatch,
  drawCoastalWater,
  drawCoastalFaces,
  drawCoastalLand,
  drawPigmentGranulation,
  drawShoreBreak,
  drawTidalShore,
} from "../src/shoreline-rendering.js";

function recordingContext() {
  const calls = [],
    states = [];
  const state = { globalAlpha: 0.4 };
  const context = new Proxy(state, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === "save")
        return () => {
          states.push({ ...target });
          calls.push([key]);
        };
      if (key === "restore")
        return () => {
          const saved = states.pop();
          Object.keys(target).forEach((k) => delete target[k]);
          Object.assign(target, saved);
          calls.push([key]);
        };
      if (key === "createLinearGradient" || key === "createRadialGradient")
        return (...args) => {
          calls.push([key, ...args]);
          return {
            addColorStop: (...stops) => calls.push(["colorStop", ...stops]),
          };
        };
      return (...args) => calls.push([key, ...args]);
    },
    set(target, key, value) {
      target[key] = value;
      calls.push([key, typeof value === "object" ? "gradient" : value]);
      return true;
    },
  });
  return { context, calls, states };
}
const poly = [
  [10, 10],
  [180, 10],
  [180, 180],
  [10, 180],
];

// Keeps each path's SVG data, so fills of shared paths can be read.
function installPath2D(t) {
  const previous = globalThis.Path2D;
  globalThis.Path2D = class {
    constructor(source) {
      this.source = source;
    }
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previous;
  });
}

test("low tide reveals sand, wet stone and pools with balanced canvas state", (t) => {
  installPath2D(t);
  const patches = ["tropical", "volcanic", "alpine"].flatMap((biome) =>
    planTidalShoreline(planShoreline(poly, 811, biome)),
  );
  const high = recordingContext();
  patches.forEach((p) =>
    drawTidalShore(high.context, p, 12, sampleVisualTide(0)),
  );
  assert.deepEqual(high.calls, []);
  const low = recordingContext();
  patches.forEach((p) =>
    drawTidalShore(low.context, p, 12, sampleVisualTide(120)),
  );
  for (const color of ["#c5b780", "#3b4b49", "#264e50", "#5e9188"])
    assert.ok(
      low.calls.some(([key, value]) => key === "fillStyle" && value === color),
      color,
    );
  // Every pool lies inside its stone, so no patch clips: the wet band and
  // highlight are filled as shared shapes already clipped to the outline.
  assert.ok(patches.some((p) => p.pool));
  assert.ok(!low.calls.some(([key]) => key === "clip"));
  const fills = low.calls.filter(([key]) => key === "fill");
  assert.ok(fills.length >= patches.length * 3);
  const shapes = new Set(fills.map(([, path]) => path).filter(Boolean));
  assert.ok(shapes.size >= 4 && shapes.size <= 6);
  // Every shape stays within the outline's unit frame.
  for (const { source } of shapes) {
    const numbers = source.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number);
    assert.ok(numbers.length >= 8 && numbers.length % 2 === 0, source);
    numbers.forEach((value, index) =>
      assert.ok(Math.abs(value) <= (index % 2 ? 0.9 : 1), source),
    );
  }
  assert.ok(
    low.calls
      .flat()
      .filter((v) => typeof v === "number")
      .every(Number.isFinite),
  );
  assert.equal(low.context.globalAlpha, 0.4);
  assert.equal(low.states.length, 0);
  // A pool that could cross its outline is clipped to it instead.
  const stray = recordingContext();
  const [stone] = patches.filter((p) => p.kind !== "sand");
  drawTidalShore(
    stray.context,
    { ...stone, pool: true, grain: 2 },
    12,
    sampleVisualTide(120),
  );
  const clip = stray.calls.find(([key]) => key === "clip");
  assert.ok(clip);
  assert.equal(
    clip[1],
    stray.calls.find(([key]) => key === "fill")[1],
    "the clip is the outline just filled",
  );
  assert.equal(stray.states.length, 0);
  const segment = {
    ...planShoreline(poly, 1)[0],
    grain: 0.8,
    kind: "sand",
    phase: Math.PI / 2,
  };
  const surf = (time) => {
    const target = recordingContext();
    drawShoreBreak(
      target.context,
      segment,
      12,
      0,
      0,
      1,
      sampleVisualTide(time),
    );
    return target.calls.find(([key]) => key === "moveTo").slice(1);
  };
  const a = surf(0),
    b = surf(120);
  assert.ok(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 8) < 1e-9);
});

test("baked pigment keeps water masked from land and cliff faces and restores canvas state", () => {
  for (const biome of ["tropical", "volcanic", "marsh", "alpine"]) {
    const { context, calls, states } = recordingContext();
    const shoreline = planShoreline(poly, 811, biome);
    drawCoastalWater(context, poly, shoreline, 12);
    assert.deepEqual(
      calls.filter(([key]) => key === "clip"),
      [
        ["clip", "evenodd"],
        ["clip", "evenodd"],
      ],
    );
    assert.ok(calls.some(([key]) => key === "fillRect"));
    drawCoastalFaces(context, shoreline, 12);
    drawCoastalLand(context, poly, shoreline);
    assert.ok(calls.some(([key]) => key === "fill"));
    assert.ok(calls.some(([key]) => key === "clip"));
    assert.ok(
      calls
        .flat()
        .filter((v) => typeof v === "number")
        .every(Number.isFinite),
    );
    assert.equal(context.globalAlpha, 0.4);
    assert.equal(states.length, 0);
    assert.equal(
      calls.filter(([key]) => key === "save").length,
      calls.filter(([key]) => key === "restore").length,
    );
  }
});

test("granulation is clipped to its silhouette and inherits opacity without leaking paint state", () => {
  const { context, calls, states } = recordingContext();
  context.fillStyle = "original";
  drawPigmentGranulation(context, poly, 11, "#20372a", "#d0d2a1", 40);
  assert.equal(calls.filter(([key]) => key === "clip").length, 1);
  assert.equal(calls.filter(([key]) => key === "fillRect").length, 40);
  const opacities = calls
    .filter(([key]) => key === "globalAlpha")
    .map(([, alpha]) => alpha);
  assert.ok(opacities.every((alpha) => alpha > 0 && alpha < 0.4));
  assert.equal(context.globalAlpha, 0.4);
  assert.equal(context.fillStyle, "original");
  assert.equal(states.length, 0);
});

test("beach foam stays thin, stone throws broken spray, and marshes draw no surf", () => {
  const segment = {
    ...planShoreline(poly, 1)[0],
    phase: Math.PI / 2,
    grain: 0.8,
  };
  const render = (kind) => {
    const recording = recordingContext();
    drawShoreBreak(recording.context, { ...segment, kind }, 12, 0, 1, 1.5);
    return recording;
  };
  const beach = render("sand"),
    rocks = render("rock"),
    basalt = render("basalt"),
    marsh = render("marsh");
  assert.ok(beach.calls.some(([key]) => key === "stroke"));
  assert.ok(!beach.calls.some(([key]) => key === "arc"));
  assert.ok(rocks.calls.some(([key]) => key === "arc"));
  assert.deepEqual(rocks.calls, basalt.calls);
  assert.deepEqual(marsh.calls, []);
  const thin = beach.calls.find(([key]) => key === "lineWidth")[1];
  const broken = rocks.calls.find(([key]) => key === "lineWidth")[1];
  assert.ok(thin < broken);
  const quiet = recordingContext();
  drawShoreBreak(
    quiet.context,
    { ...segment, kind: "rock", phase: -Math.PI / 2 },
    12,
    0,
    0,
    1,
  );
  assert.deepEqual(quiet.calls, []);
});

test("batched surf paints many segments in one path per shade and width", () => {
  const segments = planShoreline(poly, 1).map((segment, index) => ({
    ...segment,
    grain: 0.8,
    kind: index % 2 ? "sand" : "rock",
  }));
  // Each segment on its own, as the surf was painted before batching.
  const single = recordingContext();
  for (const segment of segments)
    drawShoreBreak(single.context, segment, 12, 0, 1, 1.5);
  const count = (recording, key) =>
    recording.calls.filter(([method]) => method === key).length;
  const batch = createShoreBreakBatch();
  const batched = recordingContext();
  for (const segment of segments) batch.add(segment, 12, 0, 1);
  batch.draw(batched.context, 1.5);
  // The same marks...
  for (const key of ["moveTo", "quadraticCurveTo", "arc"])
    assert.equal(count(batched, key), count(single, key), key);
  assert.ok(count(single, "stroke") > 10);
  // ...in one stroke per foam shade and width, and one fill per spray shade.
  const strokes = new Set();
  let width;
  for (const [method, value] of batched.calls) {
    if (method === "lineWidth") width = value;
    if (method === "strokeStyle") strokes.add(`${value}|${width}`);
  }
  assert.equal(count(batched, "stroke"), strokes.size);
  assert.ok(count(batched, "stroke") < count(single, "stroke"));
  assert.equal(
    count(batched, "fill"),
    new Set(
      batched.calls
        .filter(([method]) => method === "fillStyle")
        .map(([, value]) => value),
    ).size,
  );
  // Thin sand foam and heavier stone foam keep their widths.
  const widths = batched.calls
    .filter(([method]) => method === "lineWidth")
    .map(([, value]) => value);
  assert.deepEqual(widths, [0.7 / 1.5, 1.15 / 1.5]);
  // A draw empties the batch, and a world copy's offset moves every mark.
  const empty = recordingContext();
  batch.draw(empty.context, 1.5);
  assert.deepEqual(empty.calls, []);
  const copy = recordingContext();
  for (const segment of segments) batch.add(segment, 12, 0, 1, null, 1000);
  batch.draw(copy.context, 1.5);
  const starts = (recording) =>
    recording.calls.filter(([method]) => method === "moveTo");
  starts(copy).forEach(([, x, y], index) => {
    const [, originalX, originalY] = starts(batched)[index];
    assert.ok(Math.abs(x - 1000 - originalX) < 1e-9);
    assert.equal(y, originalY);
  });
});

test("material coastlines keep washes and use sparse engraving instead of continuous contour bands", () => {
  for (const biome of ["tropical", "alpine", "volcanic", "marsh"]) {
    const shoreline = planShoreline(poly, 811, biome);
    const target = recordingContext();
    drawCoastalWater(target.context, poly, shoreline, 12);
    drawCoastalFaces(target.context, shoreline, 12);
    drawCoastalLand(target.context, poly, shoreline);
    const faces = shorelineCliffFaces(shoreline, 12);
    drawCliffDetails(target.context, faces, false);
    drawCliffDetails(target.context, faces, true);
    const strokes = target.calls.filter(
      ([method]) => method === "stroke",
    ).length;
    if (biome === "marsh") assert.equal(strokes, 0);
    else assert.ok(strokes > 0);
    assert.ok(
      target.calls
        .filter(([method]) => method === "lineWidth")
        .every(([, width]) => width <= 0.7),
    );
    assert.ok(target.calls.some(([method]) => method === "fill"));
    assert.ok(
      target.calls.some(([method]) => method === "createRadialGradient"),
    );
    assert.equal(target.context.globalAlpha, 0.4);
  }
});

test("only stone gets engraved relief; sand stays stippled and marsh pigment stays soft", () => {
  const segment = { ...planShoreline(poly, 811)[0], ny: 1, nx: 0, grain: 0.9 };
  for (const kind of ["sand", "rock", "basalt", "marsh"]) {
    const face = recordingContext();
    drawCoastalFaces(face.context, [{ ...segment, kind }], 12);
    const stone = kind === "rock" || kind === "basalt";
    assert.equal(
      face.calls.some(([key]) => key === "stroke"),
      stone,
    );
    // Soft shores are joined bands; only stone engraving is clipped to a face.
    assert.equal(
      face.calls.some(([key]) => key === "clip"),
      stone,
    );
    assert.ok(face.calls.some(([key]) => key === "fill"));
    assert.equal(face.states.length, 0);
    const land = recordingContext();
    drawCoastalLand(land.context, poly, [{ ...segment, kind }]);
    const dots = land.calls.filter(([key]) => key === "ellipse");
    assert.equal(dots.length, kind === "sand" ? 9 : 0);
    assert.equal(land.context.globalAlpha, 0.4);
    assert.equal(land.states.length, 0);
  }
  for (const depth of [0, -1]) {
    const target = recordingContext();
    drawCoastalFaces(target.context, [segment], depth);
    assert.deepEqual(target.calls, []);
  }
});

test("coastal washes reuse one gradient per pigment on a canvas", () => {
  const shoreline = planShoreline(poly, 811, "tropical");
  const target = recordingContext();
  const gradients = () =>
    target.calls.filter(([method]) => method === "createRadialGradient").length;
  drawCoastalWater(target.context, poly, shoreline, 12);
  const first = gradients();
  const washes = target.calls.filter(
    ([method, value]) => method === "fillStyle" && value === "gradient",
  ).length;
  assert.ok(first > 0);
  assert.ok(washes > first);
  drawCoastalWater(target.context, poly, shoreline, 12);
  assert.equal(gradients(), first);
  assert.equal(
    target.calls.filter(
      ([method, value]) => method === "fillStyle" && value === "gradient",
    ).length,
    washes * 2,
  );
  // Another canvas builds its own gradients.
  const other = recordingContext();
  drawCoastalWater(other.context, poly, shoreline, 12);
  assert.equal(
    other.calls.filter(([method]) => method === "createRadialGradient").length,
    first,
  );
});

test("a beach face is a few joined bands, however finely its coast is divided", () => {
  const beach = planShoreline(poly, 811).map((s) => ({ ...s, kind: "sand" }));
  const target = recordingContext();
  drawCoastalFaces(target.context, beach, 12);
  const fills = target.calls.filter(([key]) => key === "fill").length;
  assert.ok(beach.length > 30);
  assert.ok(fills <= 8, `${fills} fills`);
  assert.ok(!target.calls.some(([key]) => key === "stroke"));
});

test("neighboring cliff faces overlap so no undercoat shows between them", () => {
  const [a, b] = planShoreline(poly, 811)
    .slice(0, 2)
    .map((s) => ({ ...s, kind: "rock", grain: 0.2, nx: 0, ny: 1 }));
  const reachOf = (segment) => {
    const { context, calls } = recordingContext();
    drawCoastalFaces(context, [segment], 12);
    const end = calls.findIndex(([key]) => key === "closePath");
    const xs = calls
      .slice(0, end)
      .filter(([key]) => key === "moveTo" || key === "lineTo")
      .map(([, x]) => x);
    return [Math.min(...xs), Math.max(...xs)];
  };
  const [, right] = reachOf(a),
    [left] = reachOf(b);
  assert.ok(right > left);
});
