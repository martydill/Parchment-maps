import test from "node:test";
import assert from "node:assert/strict";
import {
  parchmentGrade,
  PARCHMENT_PAPER,
  sailStitchLines,
} from "../src/core/ship-materials.js";

test("seams follow a bowed cloth surface at fixed model-space intervals", () => {
  const triangle = [
    [-6, 0, 10],
    [6, 0, 10],
    [0, 4, 0],
  ];
  const lines = sailStitchLines(triangle);
  assert.deepEqual(lines, [
    [
      [-3, 0, 10],
      [-3, 2, 5],
    ],
    [
      [0, 0, 10],
      [0, 4, 0],
    ],
    [
      [3, 0, 10],
      [3, 2, 5],
    ],
  ]);
  assert.deepEqual(sailStitchLines(triangle), lines);
  const reversed = sailStitchLines(triangle.toReversed());
  const normalize = (segments) =>
    segments.map((line) => line.toSorted((a, b) => a[1] - b[1] || a[2] - b[2]));
  assert.deepEqual(normalize(reversed), normalize(lines));
});

test("neighboring sail triangles meet at the same seam station", () => {
  const upper = sailStitchLines([
    [-6, 0, 10],
    [6, 0, 10],
    [0, 4, 0],
  ]);
  const lower = sailStitchLines([
    [-6, 0, 10],
    [6, 0, 10],
    [0, -4, 20],
  ]);
  assert.deepEqual(
    upper.map(([edge]) => edge),
    lower.map(([edge]) => edge),
  );
});

test("narrow and edge-on cloth avoids duplicate or zero-length seams", () => {
  assert.deepEqual(
    sailStitchLines([
      [1, 0, 0],
      [2, 0, 3],
      [1, 0, 3],
    ]),
    [],
  );
  assert.deepEqual(
    sailStitchLines([
      [0, 0, 0],
      [0, 0, 3],
      [0, 2, 3],
    ]),
    [],
  );
  assert.deepEqual(
    sailStitchLines([
      [0, 0, 0],
      [2, 0, 3],
      [2, 2, 3],
    ]),
    [],
  );
  assert.deepEqual(
    sailStitchLines([
      [0, 0, 0],
      [0, 0, 3],
      [3, 2, 3],
    ]),
    [
      [
        [0, 0, 3],
        [0, 0, 0],
      ],
    ],
  );
});

test("material seam stations carry the cloth's deformed surface coordinates", () => {
  // First coordinate is the original seam station; the rest are live XYZ.
  const lines = sailStitchLines([
    [-6, -6, 0, 10],
    [6, 6, 0, 10],
    [0, 2, 4, 0],
  ]);
  assert.deepEqual(
    lines.map((line) => line.map((point) => point.slice(1))),
    [
      [
        [-3, 0, 10],
        [-2, 2, 5],
      ],
      [
        [0, 0, 10],
        [2, 4, 0],
      ],
      [
        [3, 0, 10],
        [4, 2, 5],
      ],
    ],
  );
});

test("parchment grade washes ship pigments toward the chart's sepia paper", () => {
  const channels = (color) => color.match(/\d+/g).map(Number);
  const saturation = ([r, g, b]) => Math.max(r, g, b) - Math.min(r, g, b);
  const red = channels(parchmentGrade("#b03020"));
  assert.ok(saturation(red) < saturation([176, 48, 32]), "less saturated");
  assert.ok(red[0] > red[1] && red[1] > red[2], "keeps its warm hue order");
  // Hex and rgb() inputs share one result; other strings pass through.
  assert.equal(parchmentGrade("#b03020"), parchmentGrade("rgb(176, 48, 32)"));
  assert.equal(parchmentGrade("rgba(1,2,3,0.5)"), "rgba(1,2,3,0.5)");
  assert.equal(parchmentGrade(undefined), undefined);
  // Pure black lifts toward the paper; neutral grey turns faintly sepia.
  const black = channels(parchmentGrade("#000000"));
  assert.deepEqual(
    black,
    PARCHMENT_PAPER.map((value) => Math.round(value * 0.12)),
  );
  const grey = channels(parchmentGrade("#808080"));
  assert.ok(grey[0] > grey[2], "neutral timber reads as warm ink");
  // A zero-strength grade leaves the pigment exactly as lit.
  assert.equal(
    parchmentGrade("#b03020", { desaturate: 0, sepia: 0, paper: 0 }),
    "rgb(176,48,32)",
  );
  for (const value of channels(parchmentGrade("#ffffff")))
    assert.ok(value >= 0 && value <= 255);
  // The bounded cache keeps returning identical results after it refills.
  const first = parchmentGrade("#123456");
  for (let index = 0; index < 2100; index++)
    parchmentGrade(`rgb(${index % 256},${(index >> 8) % 256},7)`);
  assert.equal(parchmentGrade("#123456"), first);
});
