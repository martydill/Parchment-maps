import assert from "node:assert/strict";
import test from "node:test";

import {
  createPolygonBoundsContainment,
  createPolygonContainment,
  createWrappedPolygonLookup,
  expandPolygon,
  isLandPoint,
  pointInPolygon,
  pointInWrappedPolygon,
  polygonCentroid,
  polygonContainsBounds,
  rayIntersectsBounds,
  raySegmentDistance,
} from "../src/core/geometry.js";

test("pointInPolygon identifies interior and exterior points", () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  assert.equal(pointInPolygon(5, 5, square), true);
  assert.equal(pointInPolygon(15, 5, square), false);
  assert.equal(pointInPolygon(0, 0, []), false);
});

test("pointInWrappedPolygon treats seam-crossing polygons as continuous", () => {
  const westOverflow = [
    [-12, 10],
    [24, 10],
    [24, 40],
    [-12, 40],
  ];
  const eastOverflow = [
    [82, 10],
    [112, 10],
    [112, 40],
    [82, 40],
  ];

  assert.equal(pointInWrappedPolygon(96, 25, westOverflow, 100), true);
  assert.equal(pointInWrappedPolygon(-4, 25, westOverflow, 100), true);
  assert.equal(pointInWrappedPolygon(4, 25, eastOverflow, 100), true);
  assert.equal(pointInWrappedPolygon(104, 25, eastOverflow, 100), true);
  assert.equal(pointInWrappedPolygon(50, 25, eastOverflow, 100), false);
});

test("raySegmentDistance returns only forward intersections on the segment", () => {
  assert.equal(raySegmentDistance(0, 0, 1, 0, 5, -2, 5, 2, 10), 5);
  assert.equal(raySegmentDistance(0, 0, 1, 0, 5, 2, 5, 4, 10), null);
  assert.equal(raySegmentDistance(0, 0, 1, 0, -5, -2, -5, 2, 10), null);
  assert.equal(raySegmentDistance(0, 0, 1, 0, 12, -2, 12, 2, 10), null);
  assert.equal(raySegmentDistance(0, 0, 1, 0, 0, 2, 5, 2, 10), null);
});

test("ray bounds retain grazing, interior, reverse, and finite-range hits", () => {
  const bounds = { left: 5, right: 10, top: 5, bottom: 10 };
  const cases = [
    [0, 5, 1, 0, 5, true],
    [0, 5, 1, 0, 4.99, false],
    [7, 0, 0, 1, 5, true],
    [7, 0, 0, 1, 4.99, false],
    [5, 5, -1, 0, 0, true],
    [10, 10, 0, -1, 0, true],
    [7, 7, 1, 1, 0, true],
    [15, 15, -1, -1, 5, true],
    [0, 10, 1, -1, 5, true],
    [0, 4, 1, 0, 100, false],
    [0, 11, 1, 0, 100, false],
    [4, 0, 0, 1, 100, false],
    [11, 0, 0, 1, 100, false],
    [0, 7, -1, 0, 100, false],
    [7, 0, 0, -1, 100, false],
    [0, 0, 1, 0.1, 100, false],
    [7, 7, 0, 0, 0, true],
    [7, 7, 0, 0, -1, false],
  ];
  for (const [x, y, dx, dy, distance, expected] of cases)
    assert.equal(
      rayIntersectsBounds(x, y, dx, dy, bounds, distance),
      expected,
      JSON.stringify([x, y, dx, dy, distance]),
    );
});

test("ray bounds never cull actual polygon hits, including wrapped copies", () => {
  const poly = [
    [85, 12],
    [110, 10],
    [105, 28],
    [90, 30],
  ];
  const bounds = { left: 84, right: 111, top: 9, bottom: 31 };
  let hits = 0;
  for (const offset of [-100, 0, 100]) {
    for (const x of [-20, 0, 92, 112, 180]) {
      for (const y of [0, 12, 22, 30, 50]) {
        for (let index = 0; index < 192; index++) {
          const angle = (index / 192) * Math.PI * 2;
          const dx = Math.cos(angle),
            dy = Math.sin(angle);
          for (let edge = 0; edge < poly.length; edge++) {
            const [ax, ay] = poly[edge];
            const [bx, by] = poly[(edge + 1) % poly.length];
            const distance = raySegmentDistance(
              x,
              y,
              dx,
              dy,
              ax + offset,
              ay,
              bx + offset,
              by,
              120,
            );
            if (distance === null) continue;
            hits++;
            assert.equal(
              rayIntersectsBounds(x - offset, y, dx, dy, bounds, distance),
              true,
            );
          }
        }
      }
    }
  }
  assert.ok(hits > 1000);
});

test("polygonCentroid averages vertices and expandPolygon moves them outward", () => {
  const polygon = [
    [0, 0],
    [4, 0],
    [2, 3],
    [2, 1],
  ];

  assert.deepEqual(polygonCentroid(polygon), { x: 2, y: 1 });
  assert.deepEqual(expandPolygon(polygon, 2), [
    [-4 / Math.sqrt(5), -2 / Math.sqrt(5)],
    [4 + 4 / Math.sqrt(5), -2 / Math.sqrt(5)],
    [2, 5],
    [2, 1],
  ]);
});

test("polygon bounds containment rejects exterior and touching rectangles", () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  assert.equal(
    polygonContainsBounds(square, { left: 2, right: 8, top: 2, bottom: 8 }),
    true,
  );
  for (const bounds of [
    { left: 0, right: 8, top: 2, bottom: 8 },
    { left: 2, right: 10, top: 2, bottom: 8 },
    { left: 2, right: 8, top: 0, bottom: 8 },
    { left: 2, right: 8, top: 2, bottom: 10 },
    { left: -1, right: 11, top: -1, bottom: 11 },
    { left: 12, right: 14, top: 2, bottom: 8 },
  ])
    assert.equal(polygonContainsBounds(square, bounds), false);
  assert.equal(
    polygonContainsBounds([], { left: 2, right: 8, top: 2, bottom: 8 }),
    false,
  );
});

test("polygon containment detects concave notches even with interior corners", () => {
  const polygon = [
    [0, 0],
    [10, 0],
    [10, 10],
    [7, 10],
    [7, 4],
    [6, 4],
    [6, 10],
    [0, 10],
  ];
  // All corners and the center are inside; the notch still crosses the box.
  assert.equal(
    polygonContainsBounds(polygon, { left: 2, right: 9, top: 2, bottom: 8 }),
    false,
  );
  assert.equal(
    polygonContainsBounds(polygon, { left: 1, right: 5, top: 1, bottom: 9 }),
    true,
  );
  for (const offset of [-4800, 4800]) {
    const shifted = polygon.map(([x, y]) => [x + offset, y]);
    assert.equal(
      polygonContainsBounds(shifted, {
        left: 1 + offset,
        right: 5 + offset,
        top: 1,
        bottom: 9,
      }),
      true,
    );
    assert.equal(
      polygonContainsBounds(shifted, {
        left: 2 + offset,
        right: 9 + offset,
        top: 2,
        bottom: 8,
      }),
      false,
    );
  }
});

test("wrapped polygon checks fall back to plain polygons without a world width", () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  assert.equal(pointInWrappedPolygon(5, 5, square, 0), true);
  assert.equal(pointInWrappedPolygon(15, 5, square, 0), false);
});

test("bounded polygon lookup matches exact queries at coastlines and wrapped seams", () => {
  const polygons = [
    [
      [10, 10],
      [30, 10],
      [30, 30],
      [10, 30],
    ],
    [
      [88, 40],
      [112, 40],
      [108, 55],
      [112, 70],
      [88, 70],
    ],
    [
      [-14, 75],
      [18, 75],
      [18, 90],
      [-14, 90],
    ],
    [],
  ];
  for (const width of [0, 100]) {
    const lookup = createWrappedPolygonLookup(polygons, width);
    for (let x = -210; x <= 310; x += 2) {
      for (let y = 0; y <= 100; y += 5) {
        assert.equal(
          lookup(x, y),
          polygons.some((poly) => pointInWrappedPolygon(x, y, poly, width)),
          `point ${x},${y}, width ${width}`,
        );
      }
    }
  }
  assert.equal(createWrappedPolygonLookup([], 100)(0, 0), false);
});

test("polygon containment matches the exact point-in-polygon test", () => {
  // A jagged, concave coast with spikes, a horizontal edge, and vertices that
  // land exactly on band boundaries.
  const coast = Array.from({ length: 90 }, (_, index) => {
    const angle = (index / 90) * Math.PI * 2;
    const radius = 60 + (index % 7) * 9 - (index % 3) * 14;
    return [100 + Math.cos(angle) * radius, 100 + Math.sin(angle) * radius];
  });
  coast.splice(10, 0, [190, 112], [150, 112], [150, 96]);
  for (const bandHeight of [1, 7, 16, 500]) {
    const inside = createPolygonContainment(coast, bandHeight);
    for (let y = -5; y <= 205; y += 1.75)
      for (let x = -5; x <= 205; x += 3.25)
        assert.equal(
          inside(x, y),
          pointInPolygon(x, y, coast),
          `${x},${y} with bands of ${bandHeight}`,
        );
    for (const [x, y] of coast)
      assert.equal(inside(x, y), pointInPolygon(x, y, coast), `${x},${y}`);
  }
});

test("polygon containment rejects rows outside the polygon and bad input", () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  const inside = createPolygonContainment(square);

  assert.equal(inside(5, 5), true);
  assert.equal(inside(5, 0), true);
  assert.equal(inside(5, 10), false);
  assert.equal(inside(5, -0.01), false);
  assert.equal(inside(15, 5), false);
  assert.equal(inside(5, Number.NaN), false);
  assert.equal(inside(Number.NaN, 5), false);
  for (const [x, y] of [
    [5, 0],
    [5, 10],
    [0, 5],
    [10, 5],
  ])
    assert.equal(inside(x, y), pointInPolygon(x, y, square));
});

test("bucketed bounds containment matches the full coastline test exactly", () => {
  // The same jagged, concave coast, so cells hold spikes, notches and a
  // horizontal edge.
  const coast = Array.from({ length: 90 }, (_, index) => {
    const angle = (index / 90) * Math.PI * 2;
    const radius = 60 + (index % 7) * 9 - (index % 3) * 14;
    return [100 + Math.cos(angle) * radius, 100 + Math.sin(angle) * radius];
  });
  coast.splice(10, 0, [190, 112], [150, 112], [150, 96]);
  const answers = new Set();
  for (const cellSize of [1, 9, 64, 1000]) {
    const contains = createPolygonBoundsContainment(coast, cellSize);
    for (let y = -10; y <= 210; y += 7.5)
      for (let x = -10; x <= 210; x += 6.5)
        for (const [width, height] of [
          [0, 0],
          [3, 2],
          [14, 9],
          [40, 25],
          [400, 400],
        ]) {
          const bounds = {
            left: x,
            right: x + width,
            top: y,
            bottom: y + height,
          };
          const expected = polygonContainsBounds(coast, bounds);
          answers.add(expected);
          assert.equal(
            contains(bounds),
            expected,
            `${x},${y} ${width}x${height} in cells of ${cellSize}`,
          );
        }
    // Rectangles that touch a vertex, or whose sides lie on cell boundaries.
    for (const [x, y] of coast)
      for (const bounds of [
        { left: x, right: x + 5, top: y - 2, bottom: y + 2 },
        { left: x - 5, right: x, top: y, bottom: y + 3 },
      ])
        assert.equal(contains(bounds), polygonContainsBounds(coast, bounds));
    for (const line of [0, cellSize, cellSize * 2])
      for (const bounds of [
        { left: 40 + line, right: 40 + line + 4, top: 100, bottom: 104 },
        { left: 100, right: 104, top: 40 + line, bottom: 40 + line + 4 },
      ])
        assert.equal(contains(bounds), polygonContainsBounds(coast, bounds));
  }
  assert.deepEqual([...answers].sort(), [false, true]);
});

test("bucketed bounds containment rejects empty land and broken rectangles", () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];
  const contains = createPolygonBoundsContainment(square, 4);
  assert.equal(contains({ left: 2, right: 8, top: 2, bottom: 8 }), true);
  for (const bounds of [
    { left: 0, right: 8, top: 2, bottom: 8 },
    { left: 2, right: 8, top: 2, bottom: 10 },
    { left: -1, right: 11, top: -1, bottom: 11 },
    { left: 12, right: 14, top: 2, bottom: 8 },
    { left: Number.NaN, right: 8, top: 2, bottom: 8 },
    { left: 2, right: 8, top: 2, bottom: Number.NaN },
    { left: -Infinity, right: Infinity, top: 2, bottom: 8 },
    { left: -Infinity, right: 8, top: 2, bottom: 8 },
  ])
    assert.equal(contains(bounds), polygonContainsBounds(square, bounds));
  assert.equal(
    createPolygonBoundsContainment([])({
      left: 0,
      right: 1,
      top: 0,
      bottom: 1,
    }),
    false,
  );
});

test("polygon containment treats a flat polygon as empty", () => {
  const line = [
    [0, 4],
    [10, 4],
    [5, 4],
  ];
  const inside = createPolygonContainment(line);

  assert.equal(inside(5, 4), false);
  assert.equal(inside(5, 4), pointInPolygon(5, 4, line));
});

test("map land checks include horizontally wrapped coordinates", () => {
  const landShapes = [
    {
      poly: [
        [10, 10],
        [30, 10],
        [30, 30],
        [10, 30],
      ],
    },
  ];

  assert.equal(isLandPoint(20, 20, landShapes, 100), true);
  assert.equal(isLandPoint(120, 20, landShapes, 100), true);
  assert.equal(isLandPoint(-80, 20, landShapes, 100), true);
  assert.equal(isLandPoint(50, 20, landShapes, 100), false);
  assert.equal(isLandPoint(20, 20, [], 100), false);
});

test("map land checks include land polygons crossing the world seam", () => {
  const landShapes = [
    {
      poly: [
        [88, 10],
        [112, 10],
        [112, 30],
        [88, 30],
      ],
    },
    {
      poly: [
        [-14, 50],
        [18, 50],
        [18, 70],
        [-14, 70],
      ],
    },
  ];

  assert.equal(isLandPoint(6, 20, landShapes, 100), true);
  assert.equal(isLandPoint(94, 60, landShapes, 100), true);
  assert.equal(isLandPoint(50, 60, landShapes, 100), false);
});
