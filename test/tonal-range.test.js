import assert from "node:assert/strict";
import test from "node:test";
import { sceneLighting } from "../src/core/lighting.js";
import { tonalBlend, tonalRange } from "../src/core/tonal-range.js";
import { drawTonalRange } from "../src/tonal-range-rendering.js";

const day = sceneLighting(0.5);

// What the two blends do to an opaque channel, as the canvas defines them.
function stretched(value, channel, { burn, dodge }) {
  const inked = Math.max(0, 1 - (1 - value) / (burn[channel] / 255));
  return Math.min(1, inked / (1 - dodge[channel] / 255));
}

test("the ink point goes to black and the paper point to white", () => {
  const range = tonalRange(1, day);
  const blend = tonalBlend(range);
  for (let channel = 0; channel < 3; channel++) {
    assert.ok(stretched(range.ink[channel], channel, blend) < 0.01);
    assert.ok(stretched(range.paper[channel], channel, blend) > 0.985);
    assert.equal(stretched(0, channel, blend), 0);
    assert.equal(stretched(1, channel, blend), 1);
  }
});

test("chart colors gain range but keep their hue", () => {
  const blend = tonalBlend(tonalRange(1, day));
  const paint = (rgb) => rgb.map((v, i) => stretched(v / 255, i, blend) * 255);
  const paper = paint([222, 202, 157]);
  const sea = paint([60, 130, 115]);
  const ink = paint([90, 75, 55]);
  // Parchment turns to cream rather than yellow or white.
  assert.ok(paper[0] > 235 && paper[2] > 165 && paper[2] < paper[1]);
  assert.ok(paper[1] < paper[0] && paper[0] < 255);
  // Deep water stays teal: green leads blue, and both far exceed red.
  assert.ok(sea[1] > sea[2] && sea[2] > sea[0] + 60);
  assert.ok(ink.every((channel, i) => channel < [90, 75, 55][i] - 20));
});

test("night and storm keep their own tones, and distance eases the stretch", () => {
  const clear = tonalRange(1, day);
  assert.equal(clear.strength, 1);
  const night = tonalRange(1, sceneLighting(0));
  assert.ok(night.strength > 0 && night.strength < 0.6);
  const storm = tonalRange(1, { ...day, storm: 1 });
  assert.ok(storm.strength > 0 && storm.strength < 0.5);
  assert.ok(clear.outer > clear.inner);
  assert.ok(tonalRange(3, day).outer > clear.outer);
  assert.deepEqual(tonalRange(), tonalRange(1, sceneLighting()));
});

function recordingContext() {
  const fills = [];
  let depth = 0;
  const context = {
    save: () => depth++,
    restore: () => depth--,
    translate() {},
    scale() {},
    createRadialGradient: (...shape) => {
      const stops = [];
      return { shape, stops, addColorStop: (...stop) => stops.push(stop) };
    },
    fillRect(...rect) {
      fills.push({
        mode: this.globalCompositeOperation,
        style: this.fillStyle,
        rect,
      });
    },
  };
  return { context, fills, depth: () => depth };
}

test("the stretch is two fills over the view that end clear", () => {
  const target = recordingContext();
  const options = {
    ship: { x: 300, y: 200 },
    zoom: 1,
    width: 800,
    height: 600,
  };
  drawTonalRange(target.context, { ...options, lighting: day });
  assert.deepEqual(
    target.fills.map(({ mode }) => mode),
    ["color-burn", "color-dodge"],
  );
  for (const { style, rect } of target.fills) {
    assert.match(style.stops[0][1], /,1\)$/);
    assert.match(style.stops.at(-1)[1], /,0\)$/);
    assert.equal(rect[0], -300);
    assert.equal(rect[2], 800);
    assert.ok(rect.every(Number.isFinite));
  }
  assert.equal(target.depth(), 0);
});
