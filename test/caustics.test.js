import assert from "node:assert/strict";
import test from "node:test";
import { causticContours } from "../src/core/caustics.js";
import { causticPoint } from "../src/core/sea-optics.js";

const bounds = { left: -150, right: 650, top: 100, bottom: 700 };
const length = (path) =>
  path
    .slice(1)
    .reduce(
      (sum, point, i) =>
        sum + Math.hypot(point.x - path[i].x, point.y - path[i].y),
      0,
    );

test("wave-light contours are deterministic, irregular, and broken into unequal ribbons", () => {
  const paths = causticContours(bounds, 0, 1000);
  assert.deepEqual(paths, causticContours(bounds, 0, 1000));
  assert.notDeepEqual(paths, causticContours(bounds, 1, 1000));
  assert.ok(paths.length > 10);
  assert.ok(paths.every((path) => path.length >= 3));
  const lengths = paths.map(length);
  assert.ok(Math.max(...lengths) > Math.min(...lengths) * 4);
  const open = paths.filter(
    (path) =>
      Math.hypot(path[0].x - path.at(-1).x, path[0].y - path.at(-1).y) > 1,
  );
  assert.ok(
    open.length > paths.length / 2,
    "light dissolves into open arcs rather than a closed lattice",
  );
  assert.ok(new Set(paths.map((path) => path.length)).size > 6);
});

test("light ribbons match across positive and negative copies of the world seam", () => {
  const original = causticContours(bounds, 2.7, 1000);
  for (const offset of [-2000, 1000, 3000]) {
    const shifted = causticContours(
      { ...bounds, left: bounds.left + offset, right: bounds.right + offset },
      2.7,
      1000,
    );
    assert.equal(shifted.length, original.length);
    shifted.forEach((path, i) => {
      assert.equal(path.length, original[i].length);
      path.forEach((point, j) => {
        assert.ok(Math.abs(point.x - original[i][j].x - offset) < 1e-8);
        assert.ok(Math.abs(point.y - original[i][j].y) < 1e-8);
      });
    });
  }
});

test("contour crossings stay finite and connected while light fronts merge and separate", () => {
  for (const worldWidth of [40, 1000, 4800]) {
    for (const time of [-2, 0, 1.2, 3.5, 7]) {
      const region =
        worldWidth === 40
          ? { left: -20, right: 70, top: 100, bottom: 170 }
          : bounds;
      const paths = causticContours(region, time, worldWidth);
      const spacing = worldWidth / Math.max(2, Math.ceil(worldWidth / 16));
      for (const path of paths) {
        for (const [i, point] of path.entries()) {
          assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
          assert.ok(
            point.x >= region.left - spacing &&
              point.x <= region.right + spacing,
          );
          assert.ok(
            point.y >= region.top - spacing &&
              point.y <= region.bottom + spacing,
          );
          if (i)
            assert.ok(
              Math.hypot(point.x - path[i - 1].x, point.y - path[i - 1].y) <=
                Math.SQRT2 * spacing + 1e-8,
            );
        }
      }
    }
  }
});

test("lower detail reduces tracing work and empty or invalid regions produce no ribbons", () => {
  const fine = causticContours(bounds, 0, 1000);
  const coarse = causticContours(bounds, 0, 1000, 0.6);
  const count = (paths) => paths.reduce((sum, path) => sum + path.length, 0);
  assert.ok(count(coarse) < count(fine));
  assert.deepEqual(causticContours(bounds, 0, 0), []);
  assert.deepEqual(causticContours(bounds, 0, -1), []);
  assert.deepEqual(
    causticContours({ ...bounds, right: bounds.left }, 0, 1000),
    [],
  );
  assert.deepEqual(
    causticContours({ ...bounds, bottom: bounds.top }, 0, 1000),
    [],
  );
  assert.deepEqual(
    causticContours({ ...bounds, left: 1000, right: 500 }, 0, 1000),
    [],
  );
  assert.deepEqual(
    causticContours({ ...bounds, top: 1000, bottom: 500 }, 0, 1000),
    [],
  );
});

// A direct tracer: every grid corner is sampled and every vertex keeps a list
// of its links. The shipped tracer skips work this one does, never results.
function referenceContours(bounds, time, worldWidth, detail = 1) {
  const columns = Math.max(
    2,
    Math.ceil(worldWidth / (detail >= 0.9 ? 16 : 24)),
  );
  const spacing = worldWidth / columns;
  const first = Math.floor(bounds.left / spacing),
    last = Math.ceil(bounds.right / spacing);
  const top = Math.floor(bounds.top / spacing),
    bottom = Math.ceil(bounds.bottom / spacing);
  const stride = last - first + 1;
  const at = (column, row) => (row - top) * stride + column - first;
  const frequencies = [137, 91, 213, 57].map((wavelength) =>
    Math.max(1, Math.round(worldWidth / wavelength)),
  );
  const samples = [];
  for (let row = top; row <= bottom; row++)
    for (let column = first; column <= last; column++) {
      const warped = causticPoint(
        column * spacing,
        row * spacing,
        time,
        worldWidth,
      );
      const longitude =
        ((((warped.x % worldWidth) + worldWidth) % worldWidth) / worldWidth) *
        Math.PI *
        2;
      samples[at(column, row)] =
        Math.sin(longitude * frequencies[0] + warped.y * 0.049 + time * 0.37) *
          0.56 +
        Math.sin(longitude * frequencies[1] - warped.y * 0.067 - time * 0.29) *
          0.31 +
        Math.cos(longitude * frequencies[2] + warped.y * 0.031 - time * 0.19) *
          0.24 +
        Math.sin(longitude * frequencies[3] + warped.y * 0.083 + time * 0.23) *
          0.13 -
        0.16;
    }
  const vertices = new Map(),
    junctions = [],
    edges = [];
  const vertex = (column, row, horizontal) => {
    const key = `${column},${row},${horizontal}`;
    if (!vertices.has(key)) {
      const a = samples[at(column, row)],
        b =
          samples[
            at(column + (horizontal ? 1 : 0), row + (horizontal ? 0 : 1))
          ];
      const t = a / (a - b);
      const point = {
        x: (column + (horizontal ? t : 0)) * spacing,
        y: (row + (horizontal ? 0 : t)) * spacing,
        links: [],
      };
      vertices.set(key, point);
      junctions.push(point);
    }
    return vertices.get(key);
  };
  const side = (index, column, row) =>
    vertex(
      column + (index === 1 ? 1 : 0),
      row + (index === 2 ? 1 : 0),
      index % 2 === 0,
    );
  const connect = (a, b) => {
    const edge = { a, b, visited: false };
    a.links.push(edge);
    b.links.push(edge);
    edges.push(edge);
  };
  for (let column = first; column < last; column++)
    for (let row = top; row < bottom; row++) {
      const longitude =
        ((((column % columns) + columns) % columns) / columns) * Math.PI * 2;
      const shimmer =
        Math.sin(longitude * 11 + row * spacing * 0.019 + time * 0.17) +
        Math.cos(longitude * 17 - row * spacing * 0.026 - time * 0.13) * 0.55;
      if (shimmer < -0.65) continue;
      const values = [
        samples[at(column, row)],
        samples[at(column + 1, row)],
        samples[at(column + 1, row + 1)],
        samples[at(column, row + 1)],
      ];
      const crossings = [0, 1, 2, 3].filter(
        (index) => values[index] >= 0 !== values[(index + 1) % 4] >= 0,
      );
      if (crossings.length === 2)
        connect(
          side(crossings[0], column, row),
          side(crossings[1], column, row),
        );
      else if (crossings.length === 4) {
        const center = values.reduce((sum, value) => sum + value, 0) / 4;
        const pairs =
          center >= 0 === values[0] >= 0
            ? [
                [0, 1],
                [2, 3],
              ]
            : [
                [0, 3],
                [1, 2],
              ];
        for (const [a, b] of pairs)
          connect(side(a, column, row), side(b, column, row));
      }
    }
  const paths = [];
  const trace = (start) => {
    const path = [];
    let current = start;
    for (;;) {
      path.push({ x: current.x, y: current.y });
      const edge = current.links.find((link) => !link.visited);
      if (!edge) break;
      edge.visited = true;
      current = edge.a === current ? edge.b : edge.a;
      if (current === start) {
        path.push({ x: current.x, y: current.y });
        break;
      }
    }
    if (path.length >= 3) paths.push(path);
  };
  for (const point of junctions) if (point.links.length === 1) trace(point);
  for (const edge of edges) if (!edge.visited) trace(edge.a);
  return paths;
}

test("contours equal a direct trace of every sample, bit for bit, across seams and detail", () => {
  let checked = 0;
  for (const worldWidth of [4800, 1000, 64]) {
    for (const [left, top, width, height] of [
      [-150, 100, 800, 600],
      [worldWidth - 300, -400, 700, 500],
      [-worldWidth - 90, 2200, 420, 380],
      [1234.5, 777.25, 60, 45],
    ]) {
      for (const time of [0, 2.7, 413.125, -9])
        for (const detail of [1, 0.6]) {
          const region = {
            left,
            right: left + width,
            top,
            bottom: top + height,
          };
          const paths = causticContours(region, time, worldWidth, detail);
          assert.deepStrictEqual(
            paths,
            referenceContours(region, time, worldWidth, detail),
          );
          checked += paths.length;
        }
    }
  }
  assert.ok(checked > 1000);
});
