import test from "node:test";
import assert from "node:assert/strict";
import { parchmentGrade, PARCHMENT_PAPER } from "../src/core/ship-materials.js";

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
