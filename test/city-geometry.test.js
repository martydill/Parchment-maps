import assert from "node:assert/strict";
import test from "node:test";
import {
  chaikin,
  clipPolygon,
  distanceToSegment,
  insetConvex,
  offsetPolyline,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
  splitConvex,
  voronoiCells,
} from "../src/core/city-geometry.js";

const square = (size = 1) => [
  { x: 0, y: 0, tag: 1 },
  { x: size, y: 0, tag: 2 },
  { x: size, y: size, tag: 3 },
  { x: 0, y: size, tag: 4 },
];
const near = (a, b, epsilon = 1e-9) => Math.abs(a - b) < epsilon;

test("area and centroid of polygons in either winding", () => {
  assert.equal(polygonArea(square(2)), 4);
  assert.equal(polygonArea([...square(2)].reverse()), 4);
  assert.deepEqual(polygonCentroid(square(2)), { x: 1, y: 1 });
  // Degenerate polygons fall back to the mean of their vertices.
  assert.deepEqual(
    polygonCentroid([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 4, y: 0 },
    ]),
    { x: 2, y: 0 },
  );
  assert.deepEqual(polygonCentroid([]), { x: 0, y: 0 });
});

test("clipping keeps one side and tags the new edge", () => {
  const half = clipPolygon(square(), 1, 0, 0.5, 9);
  assert.ok(near(polygonArea(half), 0.5));
  assert.ok(half.every((p) => p.x <= 0.5 + 1e-12));
  assert.ok(half.some((p) => p.tag === 9));
  assert.ok(half.some((p) => p.tag === 1));
  assert.equal(clipPolygon(square(), 1, 0, -1).length, 0);
  assert.equal(clipPolygon(square(), 1, 0, 2).length, 4);
  // Clipping from the other side re-enters along the original edge.
  const other = clipPolygon(square(), -1, 0, -0.5);
  assert.ok(near(polygonArea(other), 0.5));
  assert.equal(clipPolygon(square(), 1, 0, 0.5)[1].tag, -1);
});

test("voronoi cells tile the bounds and name their neighbours", () => {
  const sites = [
    { x: 0.25, y: 0.5 },
    { x: 0.75, y: 0.5 },
    { x: 0.5, y: 0.1 },
  ];
  const cells = voronoiCells(sites, { minX: 0, minY: 0, maxX: 1, maxY: 1 });
  const total = cells.reduce((sum, cell) => sum + polygonArea(cell.polygon), 0);
  assert.ok(near(total, 1, 1e-9));
  for (const cell of cells) {
    assert.ok(pointInPolygon(cell.site.x, cell.site.y, cell.polygon));
    const tags = new Set(cell.polygon.map((p) => p.tag));
    assert.ok(tags.has(-1));
  }
  assert.ok(cells[0].polygon.some((p) => p.tag === 1));
  assert.ok(cells[1].polygon.some((p) => p.tag === 0));
  // A lone site owns the whole frame.
  const [only] = voronoiCells([{ x: 0.5, y: 0.5 }], {
    minX: 0,
    minY: 0,
    maxX: 1,
    maxY: 1,
  });
  assert.equal(polygonArea(only.polygon), 1);
});

test("voronoi stops early when a cell collapses or no site can reach it", () => {
  const sites = [
    { x: 0.5, y: 0.5 },
    { x: 0.5, y: 0.5 },
    { x: 0.51, y: 0.5 },
    { x: 50, y: 50 },
  ];
  const cells = voronoiCells(sites, { minX: 0, minY: 0, maxX: 1, maxY: 1 });
  assert.equal(cells.length, 4);
  assert.ok(cells[3].polygon.length < 3 || polygonArea(cells[3].polygon) < 1);
});

test("inset moves each edge inward by its own distance", () => {
  const inset = insetConvex(square(), (i) => (i === 0 ? 0.2 : 0.1));
  assert.ok(near(polygonArea(inset), 0.8 * 0.7));
  assert.ok(inset.every((p) => p.y >= 0.2 - 1e-12 && p.x >= 0.1 - 1e-12));
  assert.ok(near(polygonArea(insetConvex(square(), () => 0)), 1));
  assert.deepEqual(
    insetConvex(square(), () => 0.6),
    [],
  );
  const repeated = [...square(), { x: 0, y: 1 }];
  assert.ok(near(polygonArea(insetConvex(repeated, () => 0.1)), 0.64));
  // Counter-clockwise winding insets the same way.
  assert.ok(
    near(polygonArea(insetConvex([...square()].reverse(), () => 0.1)), 0.64),
  );
});

test("splitting leaves two convex halves and the requested gap", () => {
  const [a, b] = splitConvex(square(), 0.5, 0.5, 1, 0, 0.1);
  assert.ok(near(polygonArea(a) + polygonArea(b), 0.9));
  assert.equal(splitConvex(square(), 2, 0.5, 1, 0).length, 1);
  assert.equal(splitConvex(square(), 0.5, 0.5, 0, 0).length, 2);
});

test("point and segment queries", () => {
  assert.ok(pointInPolygon(0.5, 0.5, square()));
  assert.ok(!pointInPolygon(1.5, 0.5, square()));
  const a = { x: 0, y: 0 };
  const b = { x: 2, y: 0 };
  assert.equal(distanceToSegment(1, 1, a, b), 1);
  assert.equal(distanceToSegment(-3, 4, a, b), 5);
  assert.equal(distanceToSegment(3, 0, a, a), 3);
});

test("chaikin rounds corners and keeps open ends", () => {
  const line = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ];
  const smooth = chaikin(line, 2);
  assert.deepEqual(smooth[0], line[0]);
  assert.deepEqual(smooth.at(-1), line[2]);
  assert.ok(smooth.length > line.length);
  const closed = chaikin(square(), 1, true);
  assert.equal(closed.length, 8);
  assert.equal(chaikin(line.slice(0, 2), 3).length, 2);
});

test("offset polylines move along the local normal", () => {
  const line = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
  ];
  assert.deepEqual(
    offsetPolyline(line, 0.5).map((p) => p.y),
    [0.5, 0.5, 0.5],
  );
  assert.deepEqual(offsetPolyline([{ x: 1, y: 1 }], 1), [{ x: 1, y: 1 }]);
});
