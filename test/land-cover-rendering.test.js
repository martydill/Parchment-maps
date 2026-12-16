// Season days follow the 48-day year: summer 13, autumn 25, winter 37.
import assert from "node:assert/strict";
import test from "node:test";
import { BIOME_IDS, LAND_COVER_KINDS } from "../src/core/biomes.js";
import { planLandCover } from "../src/core/land-cover.js";
import { seasonalAppearance } from "../src/core/seasons.js";
import { planTerrainIllustration } from "../src/core/terrain.js";
import { drawLandCover } from "../src/land-cover-rendering.js";
import { drawTerrainIllustration } from "../src/terrain-rendering.js";

const COORDINATE_METHODS = new Set([
  "moveTo",
  "lineTo",
  "arc",
  "ellipse",
  "quadraticCurveTo",
  "bezierCurveTo",
  "fillRect",
]);

function recorder() {
  const calls = [];
  let depth = 0;
  const state = { globalAlpha: 1, fillStyle: "", strokeStyle: "" };
  const stack = [];
  const c = new Proxy(state, {
    get(target, key) {
      if (key === "save")
        return () => {
          depth++;
          stack.push({ ...target });
        };
      if (key === "restore")
        return () => {
          depth--;
          Object.assign(target, stack.pop());
        };
      if (key === "createLinearGradient" || key === "createRadialGradient")
        return () => ({ addColorStop() {} });
      if (key in target) return target[key];
      return (...args) =>
        calls.push({
          method: key,
          args,
          alpha: target.globalAlpha,
          fillStyle: target.fillStyle,
          strokeStyle: target.strokeStyle,
        });
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
  return { c, calls, depth: () => depth };
}

const land = [
  [0, 0],
  [900, 0],
  [900, 700],
  [0, 700],
];

function patchesOfEveryKind() {
  const byKind = new Map();
  for (const biome of BIOME_IDS)
    for (let seed = 1; seed <= 6; seed++)
      for (const patch of planLandCover(land, seed, biome))
        if (!byKind.has(patch.kind)) byKind.set(patch.kind, patch);
  return byKind;
}

test("every land-cover kind paints a wash and marks in every season", () => {
  const byKind = patchesOfEveryKind();
  assert.deepEqual([...byKind.keys()].sort(), [...LAND_COVER_KINDS].sort());
  for (const [kind, patch] of byKind)
    for (const day of [1, 13, 25, 37]) {
      const { c, calls, depth } = recorder();
      c.globalAlpha = 0.8;
      drawLandCover(c, [patch], seasonalAppearance(day, "temperate"));
      assert.equal(depth(), 0, kind);
      assert.equal(c.globalAlpha, 0.8, kind);
      const fills = calls.filter((call) => call.method === "fill");
      const strokes = calls.filter((call) => call.method === "stroke");
      // Two wash steps, then the kind's own marks.
      assert.ok(fills.length >= 2, kind);
      assert.ok(fills.length + strokes.length >= 3, `${kind} has marks`);
      assert.ok(
        calls.every((call) => call.alpha > 0 && call.alpha <= 0.8),
        kind,
      );
      const coordinates = calls
        .filter((call) => COORDINATE_METHODS.has(call.method))
        .flatMap((call) => call.args);
      assert.ok(coordinates.length > 0);
      assert.ok(coordinates.every(Number.isFinite), `${kind}, day ${day}`);
    }
});

test("seasons recolor living cover but leave mineral ground alone", () => {
  const byKind = patchesOfEveryKind();
  const washOf = (kind, day) => {
    const { c, calls } = recorder();
    drawLandCover(c, [byKind.get(kind)], seasonalAppearance(day, "temperate"));
    return calls.find((call) => call.method === "fill").fillStyle;
  };
  assert.notEqual(washOf("meadow", 1), washOf("meadow", 37));
  assert.notEqual(washOf("fields", 13), washOf("fields", 37));
  for (const kind of ["snowfield", "saltpan", "lava", "ash", "dunes"])
    assert.equal(washOf(kind, 1), washOf(kind, 37), kind);
  // Without a season, washes keep their base pigment.
  const { c, calls } = recorder();
  drawLandCover(c, [byKind.get("meadow")]);
  assert.match(
    calls.find((call) => call.method === "fill").fillStyle,
    /^#[0-9a-f]{6}$/,
  );
});

test("empty or unknown cover draws nothing", () => {
  const { c, calls, depth } = recorder();
  drawLandCover(c);
  drawLandCover(c, []);
  drawLandCover(c, [{ kind: "glacier-lake", outline: [], marks: [] }]);
  assert.equal(depth(), 0);
  assert.equal(
    calls.filter((call) => ["fill", "stroke"].includes(call.method)).length,
    0,
  );
});

test("illustrated islands of every biome draw finite art and restore state", () => {
  for (const biome of BIOME_IDS) {
    const terrain = planTerrainIllustration(land, 42, {
      mountainous: true,
      biome,
    });
    for (const day of [1, 13, 25, 37]) {
      const { c, calls, depth } = recorder();
      drawTerrainIllustration(c, terrain, seasonalAppearance(day, biome));
      assert.equal(depth(), 0, biome);
      assert.equal(c.globalAlpha, 1, biome);
      const coordinates = calls
        .filter((call) => COORDINATE_METHODS.has(call.method))
        .flatMap((call) => call.args);
      assert.ok(coordinates.every(Number.isFinite), `${biome}, day ${day}`);
    }
  }
});
