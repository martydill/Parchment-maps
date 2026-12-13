import assert from "node:assert/strict";
import test from "node:test";
import { washWatercolor } from "../src/core/watercolor.js";

function canvas(width, height) {
  return new Uint8ClampedArray(width * height * 4);
}

function paint(data, width, x0, y0, x1, y1, rgba) {
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) data.set(rgba, (y * width + x) * 4);
}

function pixel(data, width, x, y) {
  return Array.from(
    data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4),
  );
}

const luminance = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;

test("an empty plate stays empty and the buffer is washed in place", () => {
  const data = canvas(12, 10);
  assert.equal(washWatercolor(data, 12, 10), data);
  assert.ok(data.every((value) => value === 0));
});

test("invalid sizes and short buffers are returned untouched", () => {
  const data = canvas(4, 4);
  paint(data, 4, 0, 0, 4, 4, [10, 20, 30, 255]);
  const before = Array.from(data);
  for (const [w, h] of [
    [0, 4],
    [4, 0],
    [Number.NaN, 4],
    [-2, 4],
    [5, 5],
  ]) {
    washWatercolor(data, w, h);
    assert.deepEqual(Array.from(data), before);
  }
});

test("black ink softens to translucent sepia while pale washes go translucent", () => {
  const width = 40,
    height = 30;
  const data = canvas(width, height);
  paint(data, width, 4, 4, 18, 26, [0, 0, 0, 255]);
  paint(data, width, 22, 4, 36, 26, [120, 90, 60, 255]);
  const paleData = canvas(width, height);
  paint(paleData, width, 22, 4, 36, 26, [250, 245, 230, 255]);
  washWatercolor(data, width, height, { unit: 2 });
  washWatercolor(paleData, width, height, { unit: 2 });
  const ink = pixel(data, width, 10, 15);
  assert.ok(ink[0] > 60 && ink[0] > ink[2], `sepia ink ${ink}`);
  assert.ok(ink[3] < 255);
  const mid = pixel(data, width, 29, 15);
  const pale = pixel(paleData, width, 29, 15);
  assert.ok(pale[3] < mid[3], `pale ${pale[3]} vs mid ${mid[3]}`);
  assert.ok(mid[3] > 200);
});

test("pigment blooms toward the lower right more than the upper left", () => {
  const width = 48,
    height = 48;
  const data = canvas(width, height);
  paint(data, width, 18, 18, 30, 30, [90, 130, 120, 255]);
  washWatercolor(data, width, height, { unit: 3 });
  const lowerRight = pixel(data, width, 32, 32)[3];
  const upperLeft = pixel(data, width, 15, 15)[3];
  assert.ok(lowerRight > 0);
  assert.ok(lowerRight > upperLeft, `${lowerRight} vs ${upperLeft}`);
  // Far from the art, the paper stays clean.
  assert.deepEqual(pixel(data, width, 2, 2), [0, 0, 0, 0]);
});

test("wet edges pool darker than the body of a flat wash", () => {
  const width = 60,
    height = 60;
  const data = canvas(width, height);
  paint(data, width, 10, 10, 50, 50, [160, 140, 100, 255]);
  washWatercolor(data, width, height, { unit: 2 });
  const body = luminance(pixel(data, width, 30, 30));
  const edge = luminance(pixel(data, width, 11, 30));
  assert.ok(edge < body * 0.95, `edge ${edge} vs body ${body}`);
});

test("washes are deterministic for a seed and grain changes with it", () => {
  const make = () => {
    const data = canvas(24, 24);
    paint(data, 24, 4, 4, 20, 20, [150, 150, 150, 255]);
    return data;
  };
  const a = washWatercolor(make(), 24, 24, { seed: 11 });
  const b = washWatercolor(make(), 24, 24, { seed: 11 });
  const c = washWatercolor(make(), 24, 24, { seed: 12 });
  assert.deepEqual(Array.from(a), Array.from(b));
  assert.notDeepEqual(Array.from(a), Array.from(c));
});

test("tiny units are clamped so small chart plates still soften", () => {
  const data = canvas(16, 16);
  paint(data, 16, 6, 6, 10, 10, [200, 60, 40, 255]);
  washWatercolor(data, 16, 16, { unit: 0 });
  const centre = pixel(data, 16, 8, 8);
  assert.ok(centre[3] > 0);
  // Desaturated toward its own luminance.
  assert.ok(centre[0] - centre[2] < 160);
});
