import assert from "node:assert/strict";
import test from "node:test";

import {
  clipStrokeToConvexPolygon,
  clipStrokesToConvexPolygon,
  clipToConvexPolygon,
  convexWinding,
  createPolygonBoundsContainment,
  createPolygonContainment,
  dashIntervals,
  segmentBand,
  createWrappedPolygonLookup,
  eachClippedStroke,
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

const polygonArea = (polygon) =>
  polygon.reduce((sum, [x, y], index) => {
    const [nx, ny] = polygon[(index + 1) % polygon.length];
    return sum + x * ny - nx * y;
  }, 0) / 2;
const square = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];

test("stroke outlines cover a segment with each cap, wound alike in every direction", () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  const area = (outline) => Math.abs(polygonArea(outline));
  close(area(segmentBand([0, 0], [4, 0], 2)), 8);
  close(area(segmentBand([0, 0], [4, 0], 2, "square")), 12);
  // Round caps approach the capsule's area from inside as sides are added.
  const capsule = 8 + Math.PI;
  const coarse = area(segmentBand([0, 0], [4, 0], 2, "round", 2));
  const fine = area(segmentBand([0, 0], [4, 0], 2, "round", 64));
  assert.ok(coarse < fine && fine < capsule && capsule - fine < 0.01);
  assert.equal(segmentBand([0, 0], [4, 0], 2, "round", 5).length, 12);
  for (const cap of ["butt", "square", "round"])
    for (const angle of [0, 1, 2.5, -2])
      for (const outline of [
        segmentBand(
          [1, 2],
          [1 + Math.cos(angle) * 5, 2 + Math.sin(angle) * 5],
          1,
          cap,
        ),
      ]) {
        assert.ok(area(outline) > 0, `${cap} at ${angle}`);
        assert.equal(
          convexWinding(outline),
          convexWinding(segmentBand([0, 0], [1, 0], 1)),
          `${cap} at ${angle}`,
        );
      }
  assert.deepEqual(segmentBand([3, 3], [3, 3], 2), []);
  assert.deepEqual(segmentBand([0, 0], [1, 0], 0), []);
  assert.deepEqual(segmentBand([0, 0], [NaN, 0], 1), []);
});

test("dash intervals follow canvas patterns and reject unusable ones", () => {
  assert.deepEqual(dashIntervals(10, [2, 3]), [
    [0, 2],
    [5, 7],
  ]);
  // A dash cut short by the end of the line.
  assert.deepEqual(dashIntervals(6, [2, 3]), [
    [0, 2],
    [5, 6],
  ]);
  // An odd pattern repeats once: on 1, off 2, on 3, off 1, on 2, ...
  assert.deepEqual(dashIntervals(10, [1, 2, 3]), [
    [0, 1],
    [3, 6],
    [7, 9],
  ]);
  // Zero-length dashes paint nothing; zero gaps join dashes end to end.
  assert.deepEqual(dashIntervals(3, [0, 1]), []);
  assert.deepEqual(dashIntervals(2, [1, 0]), [
    [0, 1],
    [1, 2],
  ]);
  for (const pattern of [[], [0, 0], [1, -1], [1, Infinity], [NaN, 1]])
    assert.deepEqual(dashIntervals(10, pattern), [], String(pattern));
  assert.deepEqual(dashIntervals(0, [1, 1]), []);
  assert.deepEqual(dashIntervals(NaN, [1, 1]), []);
});

test("convex winding tells either orientation from concave, crossed and degenerate shapes", () => {
  assert.equal(convexWinding(square), 1);
  assert.equal(convexWinding([...square].reverse()), -1);
  // Repeated and collinear points do not break convexity.
  assert.equal(
    convexWinding([
      [0, 0],
      [0, 0],
      [5, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]),
    1,
  );
  for (const shape of [
    [
      [0, 0],
      [10, 0],
      [5, 2],
      [10, 10],
      [0, 10],
    ], // a notch
    [
      [0, 0],
      [10, 10],
      [10, 0],
      [0, 10],
    ], // crossed
    [
      [0, 0],
      [10, 0],
      [20, 0],
    ], // flat
    [
      [0, 0],
      [10, 0],
      [5, 0],
      [5, 5],
    ], // a spike back on itself
    [
      [0, 0],
      [1, 1],
    ],
    [
      [0, 0],
      [NaN, 1],
      [1, 1],
    ],
    // A five-pointed star turns the same way at every corner.
    Array.from({ length: 5 }, (_, i) => [
      Math.cos((i * 4 * Math.PI) / 5),
      Math.sin((i * 4 * Math.PI) / 5),
    ]),
  ])
    assert.equal(convexWinding(shape), 0, JSON.stringify(shape));
});

test("clipping to a convex polygon keeps what lies inside it, for either winding", () => {
  const inside = [
    [2, 2],
    [4, 2],
    [4, 4],
  ];
  for (const clip of [square, [...square].reverse()]) {
    assert.deepEqual(clipToConvexPolygon(inside, clip), inside);
    assert.deepEqual(
      clipToConvexPolygon(
        [
          [20, 20],
          [30, 20],
          [30, 30],
        ],
        clip,
      ),
      [],
    );
    // A rectangle half over the edge keeps its inner half.
    const half = clipToConvexPolygon(
      [
        [5, 2],
        [15, 2],
        [15, 6],
        [5, 6],
      ],
      clip,
    );
    assert.ok(Math.abs(Math.abs(polygonArea(half)) - 20) < 1e-9);
    assert.ok(half.every(([x]) => x <= 10 + 1e-9));
  }
  // A clip polygon with a repeated corner, and one that is not convex.
  assert.ok(
    clipToConvexPolygon(inside, [
      [0, 0],
      [10, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]).length,
  );
  assert.equal(
    clipToConvexPolygon(inside, [
      [0, 0],
      [10, 0],
      [5, 2],
      [10, 10],
      [0, 10],
    ]),
    null,
  );
  // A sliver that only touches the edge leaves nothing.
  assert.deepEqual(
    clipToConvexPolygon(
      [
        [10, 0],
        [20, 0],
        [20, 5],
        [10, 5],
      ],
      square,
    ),
    [],
  );
});

test("clipped stroke outlines cover what a stroke clipped to the polygon would", () => {
  const face = [
    [0, 0],
    [12, 2],
    [10, 11],
    [-1, 8],
  ];
  const lines = [
    [
      [-3, 4],
      [14, 6],
    ],
    [
      [2, -2],
      [6, 14],
    ],
    [
      [3, 3],
      [7, 5],
    ],
    [
      [5, 5],
      [5, 5],
    ],
  ];
  const width = 1.4;
  // Inside the stroke of one segment with a cap, outside any rounding margin.
  const distanceAlong = ([x, y], [a, b]) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!length) return null;
    const tx = (b[0] - a[0]) / length,
      ty = (b[1] - a[1]) / length;
    return {
      along: (x - a[0]) * tx + (y - a[1]) * ty,
      across: Math.abs((x - a[0]) * -ty + (y - a[1]) * tx),
      length,
    };
  };
  const covered = (point, line, cap, dash) => {
    const d = distanceAlong(point, line);
    if (!d) return 0;
    const pieces = dash ? dashIntervals(d.length, dash) : [[0, d.length]];
    let best = -Infinity;
    for (const [from, to] of pieces) {
      let reach;
      if (cap === "round") {
        const along = Math.max(from - d.along, d.along - to, 0);
        reach = width / 2 - Math.hypot(along, d.across);
      } else {
        const extend = cap === "square" ? width / 2 : 0;
        reach = Math.min(
          width / 2 - d.across,
          d.along - (from - extend),
          to + extend - d.along,
        );
      }
      best = Math.max(best, reach);
    }
    return best;
  };
  const insideFace = (point) =>
    face.every(([ax, ay], index) => {
      const [bx, by] = face[(index + 1) % face.length];
      return (bx - ax) * (point[1] - ay) - (by - ay) * (point[0] - ax) > 0.05;
    });
  const outsideFace = (point) =>
    face.some(([ax, ay], index) => {
      const [bx, by] = face[(index + 1) % face.length];
      return (bx - ax) * (point[1] - ay) - (by - ay) * (point[0] - ax) < -0.05;
    });
  const inPolygon = (point, polygon) =>
    pointInPolygon(point[0], point[1], polygon);
  for (const cap of ["butt", "square", "round"])
    for (const dash of [undefined, [1.5, 1]]) {
      const polygons = clipStrokeToConvexPolygon(
        lines,
        { width, cap, dash, arcSteps: 32 },
        face,
      );
      let hits = 0;
      for (let x = -4; x <= 15; x += 0.23)
        for (let y = -4; y <= 15; y += 0.29) {
          const point = [x, y];
          const reach = Math.max(
            ...lines.map((line) => covered(point, line, cap, dash)),
          );
          const painted = polygons.some((polygon) => inPolygon(point, polygon));
          if (reach > 0.02 && insideFace(point)) {
            hits++;
            assert.ok(painted, `${cap} ${dash} missed ${point}`);
          } else if (reach < -0.02 || outsideFace(point))
            assert.ok(!painted, `${cap} ${dash} spilled at ${point}`);
        }
      assert.ok(hits > 100, `${cap} ${dash}: ${hits}`);
    }
  // A stretch well inside the polygon keeps its whole outline.
  const [kept] = clipStrokeToConvexPolygon([lines[2]], { width }, face);
  assert.deepEqual(kept, segmentBand(...lines[2], width));
  assert.equal(
    clipStrokeToConvexPolygon(lines, { width }, [
      [0, 0],
      [10, 0],
      [5, 2],
      [10, 10],
      [0, 10],
    ]),
    null,
  );
  // An edge running exactly along a line leaves nothing of it unclipped.
  assert.ok(
    clipStrokeToConvexPolygon(
      [
        [
          [0, 0],
          [10, 0],
        ],
      ],
      { width: 1 },
      square,
    )[0].every(([, y]) => y >= -1e-9),
  );
});

test("strokes clipped together give each stroke's polygons, point for point as clipping every piece to every edge", () => {
  // The reference: every dash or line piece's outline, unless it lies well
  // inside, clipped against the whole polygon.
  const reference = (
    lines,
    { width, cap = "butt", dash = [], arcSteps = 8 },
    convex,
  ) => {
    const winding = convexWinding(convex);
    const reach = (width / 2) * (cap === "square" ? Math.SQRT2 : 1) * 1.0001;
    const inward = ([x, y]) =>
      Math.min(
        ...convex.map(([ax, ay], index) => {
          const [bx, by] = convex[(index + 1) % convex.length];
          return (
            (winding * ((bx - ax) * (y - ay) - (by - ay) * (x - ax))) /
            Math.hypot(bx - ax, by - ay)
          );
        }),
      );
    const polygons = [];
    for (const [a, b] of lines) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(length > 0)) continue;
      const at = (distance) => [
        a[0] + ((b[0] - a[0]) * distance) / length,
        a[1] + ((b[1] - a[1]) * distance) / length,
      ];
      const pieces = dash.length ? dashIntervals(length, dash) : [[0, length]];
      for (const [from, to] of pieces) {
        const outline = segmentBand(at(from), at(to), width, cap, arcSteps);
        if (!outline.length) continue;
        const wellInside = Math.min(inward(at(from)), inward(at(to))) >= reach;
        const inside = wellInside
          ? outline
          : clipToConvexPolygon(outline, convex, winding);
        if (inside.length) polygons.push(inside);
      }
    }
    return polygons;
  };
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  let clipped = 0;
  for (let trial = 0; trial < 300; trial++) {
    // A convex polygon of 3 to 12 corners, of either winding, some long and
    // thin like a foreshortened sail face.
    const sides = 3 + Math.floor(random() * 10);
    const turn = random() * Math.PI * 2,
      stretch = 0.15 + random() * 2;
    const convex = Array.from({ length: sides }, (_, index) => {
      const angle = turn + (index / sides) * Math.PI * 2;
      return [10 + Math.cos(angle) * 8, 10 + Math.sin(angle) * 8 * stretch];
    });
    if (random() < 0.5) convex.reverse();
    const lines = Array.from({ length: 6 }, () => [
      [random() * 26 - 3, random() * 26 - 3],
      [random() * 26 - 3, random() * 26 - 3],
    ]);
    const strokes = [
      { lines, width: 0.2 + random() * 2, cap: "butt" },
      { lines, width: 0.2 + random() * 2, cap: "round", arcSteps: 5 },
      { lines, width: 0.4, cap: "square", dash: [0.55, 1.25] },
      { lines, width: 0.45, dash: [0.3, 0.2, 0.9] },
    ];
    const together = clipStrokesToConvexPolygon(strokes, convex);
    assert.equal(together.length, strokes.length);
    for (const [index, stroke] of strokes.entries()) {
      const expected = reference(stroke.lines, stroke, convex);
      assert.deepEqual(
        together[index],
        expected,
        `trial ${trial}, stroke ${index}`,
      );
      assert.deepEqual(
        clipStrokeToConvexPolygon(stroke.lines, stroke, convex),
        expected,
      );
      clipped += expected.length;
    }
  }
  assert.ok(clipped > 1000, `${clipped} polygons compared`);
  assert.deepEqual(
    clipStrokesToConvexPolygon(
      [],
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
    ),
    [],
  );
  assert.equal(
    clipStrokesToConvexPolygon(
      [
        {
          lines: [
            [
              [0, 0],
              [1, 1],
            ],
          ],
          width: 1,
        },
      ],
      [
        [0, 0],
        [1, 1],
        [2, 2],
      ],
    ),
    null,
  );
});

test("clipped strokes stream one polygon at a time through a reused buffer, as clipping them together lists them", () => {
  const convex = [
    [0, 0],
    [12, 1],
    [13, 9],
    [2, 11],
  ];
  const lines = [
    [
      [-3, 4],
      [16, 6],
    ],
    [
      [5, -2],
      [7, 14],
    ],
    [
      [4, 5],
      [8, 6],
    ],
    [
      [20, 20],
      [30, 25],
    ],
    // Its round start crosses the near edge, so its cap is clipped.
    [
      [1.2, 5],
      [6, 5.5],
    ],
  ];
  const strokes = [
    { lines, width: 1.2, cap: "round", arcSteps: 3 },
    { lines, width: 0.4, dash: [0.8, 0.6] },
    // Fine round caps outgrow the clipping buffers.
    { lines, width: 2, cap: "round", arcSteps: 120 },
    { lines: [], width: 1 },
  ];
  const streamed = strokes.map(() => []);
  const buffers = new Set();
  let previous = -1;
  assert.equal(
    eachClippedStroke(strokes, convex, (stroke, points, count) => {
      assert.ok(stroke >= previous, "strokes arrive in order");
      previous = stroke;
      buffers.add(points);
      assert.ok(points.length >= count * 2);
      const polygon = [];
      for (let index = 0; index < count; index++)
        polygon.push([points[index * 2], points[index * 2 + 1]]);
      streamed[stroke].push(polygon);
    }),
    true,
  );
  assert.deepEqual(streamed, clipStrokesToConvexPolygon(strokes, convex));
  assert.equal(streamed[0].length, 4);
  assert.ok(streamed[1].length > 20);
  // A whole fine band, and one whose clipped cap keeps over a hundred points.
  assert.deepEqual(
    streamed[2].map((polygon) => polygon.length),
    [4, 4, 242, 146],
  );
  assert.deepEqual(streamed[3], []);
  // Two buffers trade places as polygons are clipped, never one per polygon.
  assert.ok(buffers.size <= 4, `${buffers.size} buffers`);
  // A polygon that is not convex emits nothing.
  const emitted = [];
  assert.equal(
    eachClippedStroke(
      strokes,
      [
        [0, 0],
        [10, 0],
        [5, 2],
        [10, 10],
        [0, 10],
      ],
      (...args) => emitted.push(args),
    ),
    false,
  );
  assert.deepEqual(emitted, []);
  // Bands laid out after a clip are unaffected by the shared buffers.
  assert.deepEqual(segmentBand([0, 0], [4, 0], 2, "round", 2).length, 6);
});
