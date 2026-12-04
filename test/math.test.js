import assert from "node:assert/strict";
import test from "node:test";

import {
  clamp,
  clamp01,
  hashString,
  lcgRandom,
  mulberry32,
  nearestWrapped,
  normalizeAngle,
  smoothstep,
  wrap,
  wrappedDelta,
  wrappedDistance,
} from "../src/core/math.js";

test("clamp restricts values to an inclusive range", () => {
  assert.equal(clamp(-2, 0, 10), 0);
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(12, 0, 10), 10);
});

test("wrap canonicalizes positive and negative coordinates", () => {
  assert.equal(wrap(12, 10), 2);
  assert.equal(wrap(-2, 10), 8);
  assert.equal(wrap(10, 10), 0);
});

test("wrap's in-range fast path is bit-identical to the general formula", () => {
  const general = (value, size) => ((value % size) + size) % size;
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (const size of [10, 4800, 0.5, 3.7, 1e-300]) {
    const values = [0, -0, 1e-9, 5e-324, size, -size, 2.5 * size, -1e-9];
    // Just below the size, where value + size can round up to 2 * size.
    values.push(size * (1 - Number.EPSILON), size - size * 1e-17);
    for (let i = 0; i < 2000; i++)
      values.push(random() * size, (random() - 0.5) * 6 * size);
    for (const value of values) {
      assert.ok(
        Object.is(wrap(value, size), general(value, size)),
        `wrap(${value}, ${size})`,
      );
      // Every horizontal copy of a point wraps to the same coordinate.
      assert.ok(
        Object.is(wrap(value + size, size), wrap(value, size)) ||
          !Object.is(general(value + size, size), general(value, size)),
      );
    }
  }
  for (const size of [0, -10, Number.NaN])
    for (const value of [0, 3, -3, Number.NaN, Infinity])
      assert.ok(Object.is(wrap(value, size), general(value, size)));
  assert.ok(Object.is(wrap(-0, 10), 0));
});

test("wrappedDelta takes the shortest direction across a seam", () => {
  assert.equal(wrappedDelta(1, 9, 10), 2);
  assert.equal(wrappedDelta(9, 1, 10), -2);
  assert.equal(wrappedDelta(4, 1, 10), 3);
});

test("nearestWrapped and wrappedDistance use the closest world copy", () => {
  assert.equal(nearestWrapped(1, 9, 10), 11);
  assert.equal(wrappedDistance(1, 0, 9, 0, 10), 2);
  assert.ok(Math.abs(wrappedDistance(1, 3, 9, 0, 10) - Math.sqrt(13)) < 1e-12);
});

test("normalizeAngle produces an equivalent angle in the signed pi range", () => {
  assert.ok(Math.abs(normalizeAngle(Math.PI * 3) - Math.PI) < 1e-12);
  assert.ok(Math.abs(normalizeAngle(-Math.PI * 3) + Math.PI) < 1e-12);
  assert.equal(normalizeAngle(0.5), 0.5);
});

test("clamp01 limits to the unit interval and zeroes non-finite input", () => {
  assert.equal(clamp01(-0.5), 0);
  assert.equal(clamp01(0.25), 0.25);
  assert.equal(clamp01(3), 1);
  assert.equal(clamp01(Number.NaN), 0);
  assert.equal(clamp01(Infinity), 0);
});

test("smoothstep eases between edges and holds outside them", () => {
  assert.equal(smoothstep(0, 1, -1), 0);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(smoothstep(0, 1, 2), 1);
  assert.equal(smoothstep(2, 4, 3), 0.5);
  assert.ok(smoothstep(0, 1, 0.25) < 0.25);
});

test("hashString is a stable FNV-1a hash", () => {
  assert.equal(hashString(""), 2166136261);
  assert.equal(hashString("a"), 0xe40c292c);
  assert.equal(hashString("harbor"), hashString("harbor"));
  assert.notEqual(hashString("harbor"), hashString("harbour"));
});

test("seeded generators are deterministic and stay in [0, 1)", () => {
  for (const make of [lcgRandom, mulberry32]) {
    const first = make(42);
    const second = make(42);
    const other = make(43);
    const values = Array.from({ length: 200 }, () => first());
    assert.deepEqual(
      values,
      Array.from({ length: 200 }, () => second()),
    );
    assert.notEqual(values[0], other());
    assert.ok(values.every((value) => value >= 0 && value < 1));
  }
  assert.equal(lcgRandom(0)(), 1013904223 / 4294967296);
});
