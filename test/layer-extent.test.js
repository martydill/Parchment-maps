import assert from "node:assert/strict";
import test from "node:test";
import { layerCoverage } from "../src/core/layer-extent.js";

const view = {
  anchorX: 1000,
  anchorY: 500,
  scaleX: 0.5,
  scaleY: 0.25,
  width: 400,
  height: 200,
  tile: 50,
};

test("a small rectangle covers only the tiles it touches", () => {
  // Pixels x 200–250 (199–251 with slack), y 100–120 (99–121): columns 3–5,
  // rows 1–2.
  const coverage = layerCoverage(
    [{ left: 1000, right: 1100, top: 500, bottom: 580 }],
    view,
  );
  assert.deepEqual(coverage.runs, [
    { x: 150, y: 50, width: 150, height: 50 },
    { x: 150, y: 100, width: 150, height: 50 },
  ]);
  assert.equal(coverage.fraction, 15000 / 80000);
});

test("a thin diagonal band covers far less than its bounding box", () => {
  const band = [];
  for (let step = 0; step < 40; step++) {
    const x = 600 + step * 20;
    const y = 100 + step * 20;
    band.push({ left: x, right: x + 20, top: y, bottom: y + 20 });
  }
  const coverage = layerCoverage(band, { ...view, tile: 20 });
  assert.ok(coverage.fraction < 0.35, `covered ${coverage.fraction}`);
  // Every run lies inside the layer and on the tile grid.
  for (const run of coverage.runs) {
    assert.ok(run.x >= 0 && run.y >= 0 && run.width > 0 && run.height > 0);
    assert.ok(run.x + run.width <= 400 && run.y + run.height <= 200);
    assert.equal(run.x % 20, 0);
    assert.equal(run.y % 20, 0);
  }
});

test("separate rectangles in one row stay separate runs; padding widens them", () => {
  const rects = [
    { left: 700, right: 720, top: 520, bottom: 530 },
    { left: 1200, right: 1220, top: 520, bottom: 530 },
  ];
  const tight = layerCoverage(rects, view);
  assert.deepEqual(
    tight.runs.map((run) => [run.x, run.width]),
    [
      [0, 100],
      [250, 100],
    ],
  );
  const padded = layerCoverage(rects, { ...view, pad: 400 });
  assert.deepEqual(
    padded.runs,
    [0, 50, 100, 150].map((y) => ({ x: 0, y, width: 400, height: 50 })),
  );
  assert.equal(padded.fraction, 1);
});

test("edge tiles are trimmed to a layer that is not a whole number of tiles", () => {
  const coverage = layerCoverage(
    [{ left: -1e6, right: 1e6, top: -1e6, bottom: 1e6 }],
    { ...view, width: 410, height: 205 },
  );
  assert.equal(coverage.runs.length, 5);
  assert.deepEqual(coverage.runs.at(-1), {
    x: 0,
    y: 200,
    width: 410,
    height: 5,
  });
  assert.equal(coverage.fraction, 1);
});

test("content outside the layer, degenerate rectangles, or bad views give no coverage", () => {
  assert.equal(layerCoverage([], view), null);
  assert.equal(
    layerCoverage([{ left: 5000, right: 5100, top: 500, bottom: 600 }], view),
    null,
  );
  assert.equal(
    layerCoverage([{ left: 1000, right: 1100, top: -900, bottom: -800 }], view),
    null,
  );
  assert.equal(
    layerCoverage(
      [
        { left: 1000, right: 1000, top: 500, bottom: 600 },
        { left: 1000, right: 1100, top: 600, bottom: 500 },
      ],
      view,
    ),
    null,
  );
  const rect = [{ left: 1000, right: 1100, top: 500, bottom: 600 }];
  for (const broken of [
    { scaleX: 0 },
    { scaleY: -1 },
    { width: 0 },
    { height: Number.NaN },
    { tile: 0 },
    { anchorX: Number.NaN },
    { anchorY: Infinity },
  ])
    assert.equal(layerCoverage(rect, { ...view, ...broken }), null);
});
