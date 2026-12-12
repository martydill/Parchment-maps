import assert from "node:assert/strict";
import test from "node:test";
import {
  planShoreline,
  planTidalShoreline,
  sampleVisualTide,
} from "../src/core/shoreline.js";
import {
  drawCoastalBorder,
  drawCoastalWater,
  drawCoastInk,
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

test("low tide reveals sand, wet stone and pools with balanced canvas state", () => {
  const patches = ["tropical", "volcanic", "alpine"].flatMap((biome) =>
    planTidalShoreline(planShoreline(poly, 811, biome)),
  );
  const high = recordingContext();
  patches.forEach((p) => drawTidalShore(high.context, p, sampleVisualTide(0)));
  assert.deepEqual(high.calls, []);
  const low = recordingContext();
  patches.forEach((p) => drawTidalShore(low.context, p, sampleVisualTide(120)));
  for (const color of ["#c5b780", "#3b4b49", "#264e50", "#5e9188"])
    assert.ok(
      low.calls.some(([key, value]) => key === "fillStyle" && value === color),
      color,
    );
  assert.ok(low.calls.some(([key]) => key === "clip"));
  assert.ok(
    low.calls
      .flat()
      .filter((v) => typeof v === "number")
      .every(Number.isFinite),
  );
  assert.equal(low.context.globalAlpha, 0.4);
  assert.equal(low.states.length, 0);
  const segment = {
    ...planShoreline(poly, 1)[0],
    grain: 0.8,
    kind: "sand",
    phase: Math.PI / 2,
  };
  const surf = (time) => {
    const target = recordingContext();
    drawShoreBreak(target.context, segment, 0, 0, 1, sampleVisualTide(time));
    return target.calls.find(([key]) => key === "moveTo").slice(1);
  };
  const a = surf(0),
    b = surf(120);
  assert.ok(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 8) < 1e-9);
});

test("baked pigment keeps water masked from the land and restores canvas state", () => {
  for (const biome of ["tropical", "volcanic", "marsh", "alpine"]) {
    const { context, calls, states } = recordingContext();
    const shoreline = planShoreline(poly, 811, biome);
    drawCoastalWater(context, poly, shoreline);
    assert.deepEqual(
      calls.filter(([key]) => key === "clip"),
      [["clip", "evenodd"]],
    );
    assert.ok(calls.some(([key]) => key === "fillRect"));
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
    drawShoreBreak(recording.context, { ...segment, kind }, 0, 1, 1.5);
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
    0,
    0,
    1,
  );
  assert.deepEqual(quiet.calls, []);
});

test("coasts are inked inside the land, with hachures only on stone shores", () => {
  for (const biome of ["tropical", "alpine", "volcanic", "marsh"]) {
    const shoreline = planShoreline(poly, 811, biome);
    const stone = shoreline.filter(
      (s) => s.kind === "rock" || s.kind === "basalt",
    ).length;
    const target = recordingContext();
    drawCoastInk(target.context, poly, shoreline);
    const clips = target.calls.filter(([method]) => method === "clip");
    assert.deepEqual(clips, [["clip"]], "the ink stays inside the land");
    const strokes = target.calls.filter(([method]) => method === "stroke");
    // One continuous coastline, one stroke per hachure, plus shaded runs.
    assert.ok(strokes.length >= 1);
    const hachureInk = target.calls.some(
      ([key, value]) => key === "strokeStyle" && value.endsWith(",.6)"),
    );
    assert.ok(hachureInk);
    if (stone) assert.ok(strokes.length > stone);
    else if (biome === "marsh") {
      const widths = target.calls.filter(([key]) => key === "lineWidth");
      assert.ok(widths.every(([, width]) => width >= 1.5));
    }
    assert.ok(
      target.calls
        .flat()
        .filter((v) => typeof v === "number")
        .every(Number.isFinite),
    );
    assert.equal(target.context.globalAlpha, 0.4);
    assert.equal(target.states.length, 0);
  }
});

test("the coloured border deepens toward the shore in the land's own pigment", () => {
  const target = recordingContext();
  drawCoastalBorder(target.context, poly, "#80784c");
  assert.deepEqual(
    target.calls.filter(([key]) => key === "clip"),
    [["clip"]],
  );
  assert.ok(
    target.calls.some(
      ([key, value]) => key === "strokeStyle" && value === "#80784c",
    ),
  );
  const passes = target.calls
    .filter(([key]) => key === "lineWidth")
    .map(([, width]) => width);
  const opacities = target.calls
    .filter(([key]) => key === "globalAlpha")
    .map(([, alpha]) => alpha);
  assert.equal(passes.length, 2);
  assert.ok(passes[0] > passes[1], "a broad pale pass, then a narrow one");
  assert.ok(opacities.every((alpha) => alpha > 0 && alpha < 0.4));
  assert.equal(target.calls.filter(([key]) => key === "stroke").length, 2);
  assert.equal(target.context.globalAlpha, 0.4);
  assert.equal(target.states.length, 0);
});

test("only sand is stippled and marsh pigment stays soft", () => {
  const segment = { ...planShoreline(poly, 811)[0], ny: 1, nx: 0, grain: 0.9 };
  for (const kind of ["sand", "rock", "basalt", "marsh"]) {
    const land = recordingContext();
    drawCoastalLand(land.context, poly, [{ ...segment, kind }]);
    const dots = land.calls.filter(([key]) => key === "ellipse");
    assert.equal(dots.length, kind === "sand" ? 9 : 0);
    assert.equal(land.context.globalAlpha, 0.4);
    assert.equal(land.states.length, 0);
  }
});
