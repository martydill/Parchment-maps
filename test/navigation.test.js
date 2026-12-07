import { PORT_NAMES } from "../src/names.js";
import assert from "node:assert/strict";
import test from "node:test";

import {
  clearCourse,
  compassBearingDegrees,
  compassDirection,
  courseBearing,
  createNavigationState,
  coursePathLength,
  createCoursePlanner,
  normalizeNavigationState,
  plotCourse,
  routeGuidance,
  MIN_MOORING_VOYAGE_DISTANCE,
  selectNearPort,
  shouldMoorOffPort,
} from "../src/core/navigation.js";
import {
  blockSeaEllipses,
  buildSeaField,
  segmentClear,
} from "../src/core/navfield.js";

test("course planning follows a moving ship and changing destinations", () => {
  const field = buildSeaField([], { width: 1000, height: 800 });
  const plan = createCoursePlanner(field);
  const origin = { x: 100, y: 400 };
  const destination = { x: 400, y: 400 };
  assert.deepEqual(plan(origin, destination), [
    [100, 400],
    [400, 400],
  ]);
  assert.deepEqual(plan(origin, destination), [
    [100, 400],
    [400, 400],
  ]);
  origin.x += 5;
  assert.deepEqual(plan(origin, destination), [
    [105, 400],
    [400, 400],
  ]);
  origin.x += 50;
  assert.deepEqual(plan(origin, destination), [
    [155, 400],
    [400, 400],
  ]);
  destination.y += 20;
  assert.deepEqual(plan(origin, destination), [
    [155, 400],
    [400, 420],
  ]);
  destination.x += 20;
  assert.deepEqual(plan(origin, destination), [
    [155, 400],
    [420, 420],
  ]);
});

test("course planning keeps wrapped island detours continuous after multiple world crossings", () => {
  const field = buildSeaField(
    [
      {
        poly: [
          [980, 300],
          [1020, 300],
          [1020, 500],
          [980, 500],
        ],
      },
    ],
    { width: 1000, height: 800 },
  );
  const plan = createCoursePlanner(field);
  for (const origin of [
    { x: 2900, y: 400 },
    { x: 2905, y: 405 },
    { x: -1090, y: 410 },
  ]) {
    const points = plan(origin, { x: 100, y: 400 });
    assert.ok(points.length > 2);
    assert.deepEqual(points[0], [origin.x, origin.y]);
    for (let i = 1; i < points.length; i += 1) {
      assert.ok(Math.abs(points[i][0] - points[i - 1][0]) < 500);
      assert.equal(segmentClear(field, ...points[i - 1], ...points[i]), true);
    }
  }
});

test("cached course connectors are rechecked when moving behind a coastline", () => {
  const field = buildSeaField(
    [
      {
        poly: [
          [200, 200],
          [240, 200],
          [240, 240],
          [200, 240],
        ],
      },
    ],
    { width: 1000, height: 800 },
  );
  const plan = createCoursePlanner(field);
  // The first course clears the square's corner with a cell of sea room.
  const destination = { x: 400, y: 160 };
  assert.equal(plan({ x: 190, y: 190 }, destination).length, 2);
  const points = plan({ x: 190, y: 225 }, destination);
  assert.ok(points.length > 2);
  for (let i = 1; i < points.length; i += 1) {
    assert.equal(segmentClear(field, ...points[i - 1], ...points[i]), true);
  }
});

test("unreachable courses stay empty across repeated frames and coastal starts remain safe", () => {
  const field = buildSeaField(
    [
      {
        poly: [
          [0, 0],
          [1000, 0],
          [1000, 800],
          [0, 800],
        ],
      },
    ],
    { width: 1000, height: 800 },
  );
  const plan = createCoursePlanner(field);
  assert.deepEqual(plan({ x: 100, y: 400 }, { x: 500, y: 400 }), []);
  assert.deepEqual(plan({ x: 105, y: 400 }, { x: 500, y: 400 }), []);
  const coastal = buildSeaField(
    [
      {
        poly: [
          [200, 200],
          [240, 200],
          [240, 240],
          [200, 240],
        ],
      },
    ],
    { width: 1000, height: 800 },
  );
  const coastalPlan = createCoursePlanner(coastal);
  for (const x of [205, 205, 210]) {
    const points = coastalPlan({ x, y: 220 }, { x: 400, y: 220 });
    assert.ok(points.length >= 2);
    for (let i = 1; i < points.length; i += 1) {
      assert.equal(segmentClear(coastal, ...points[i - 1], ...points[i]), true);
    }
  }
});

test("navigation state plots and clears known destinations", () => {
  const state = createNavigationState();
  assert.deepEqual(state, { destination: null });
  assert.equal(
    plotCourse(state, PORT_NAMES.narthkel, [
      PORT_NAMES.orvessaQuay,
      PORT_NAMES.narthkel,
    ]),
    true,
  );
  assert.equal(state.destination, PORT_NAMES.narthkel);
  clearCourse(state);
  assert.equal(state.destination, null);
});

test("plotCourse rejects unknown destinations without changing the course", () => {
  const state = { destination: PORT_NAMES.orvessaQuay };
  assert.equal(
    plotCourse(state, "Hidden Cay", [PORT_NAMES.orvessaQuay]),
    false,
  );
  assert.equal(state.destination, PORT_NAMES.orvessaQuay);
});

test("navigation normalization repairs legacy and invalid saves", () => {
  const ports = [PORT_NAMES.orvessaQuay, PORT_NAMES.narthkel];
  assert.deepEqual(normalizeNavigationState(undefined, ports), {
    destination: null,
  });
  assert.deepEqual(normalizeNavigationState("old-save", ports), {
    destination: null,
  });
  assert.deepEqual(
    normalizeNavigationState({ destination: PORT_NAMES.narthkel }, ports),
    { destination: PORT_NAMES.narthkel },
  );
  assert.deepEqual(
    normalizeNavigationState({ destination: "Unknown" }, ports),
    { destination: null },
  );
});

test("course bearing chooses the shortest path across the world seam", () => {
  const bearing = courseBearing({ x: 980, y: 100 }, { x: 20, y: 130 }, 1000);
  assert.equal(bearing.destinationX, 1020);
  assert.equal(bearing.distance, 50);
  assert.equal(bearing.angle, Math.atan2(30, 40));
});

test("compass directions cover cardinal, diagonal, and wrapped angles", () => {
  assert.equal(compassDirection(0), "E");
  assert.equal(compassDirection(Math.PI / 4), "SE");
  assert.equal(compassDirection(Math.PI / 2), "S");
  assert.equal(compassDirection(Math.PI), "W");
  assert.equal(compassDirection(-Math.PI / 2), "N");
});

test("compass bearings read clockwise from north and agree with the direction", () => {
  assert.equal(compassBearingDegrees(-Math.PI / 2), 0);
  assert.equal(compassBearingDegrees(0), 90);
  assert.equal(compassBearingDegrees(Math.PI / 2), 180);
  assert.equal(compassBearingDegrees(Math.PI), 270);
  assert.equal(compassBearingDegrees(-Math.PI), 270);
  assert.equal(compassBearingDegrees((3 * Math.PI) / 4), 225);
  // Just short of north rounds to 0, never 360.
  assert.equal(compassBearingDegrees(-Math.PI / 2 - 0.001), 0);
  assert.equal(compassBearingDegrees(-Math.PI / 2 + Math.PI * 4), 0);
  // The heading that used to read "W · 179°" now reads as west.
  const westward = (179 * Math.PI) / 180;
  assert.equal(compassDirection(westward), "W");
  assert.equal(compassBearingDegrees(westward), 269);
});

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const harbors = [
  { name: "A", x: 0, y: 0 },
  { name: "B", x: 300, y: 0 },
];

test("selectNearPort picks the nearest harbor inside the docking radius", () => {
  const options = { radius: 78, releaseRadius: 104, distance: dist };
  assert.equal(selectNearPort(harbors, { x: 10, y: 0 }, options).name, "A");
  assert.equal(selectNearPort(harbors, { x: 260, y: 0 }, options).name, "B");
  assert.equal(selectNearPort(harbors, { x: 150, y: 0 }, options), null);
  assert.equal(selectNearPort([], { x: 0, y: 0 }, options), null);
});

test("selectNearPort keeps a harbor until the release radius is passed", () => {
  const options = {
    radius: 78,
    releaseRadius: 104,
    distance: dist,
    previous: harbors[0],
  };
  assert.equal(selectNearPort(harbors, { x: 90, y: 0 }, options).name, "A");
  assert.equal(selectNearPort(harbors, { x: 104, y: 0 }, options), null);
  // Without a previous harbor the boundary is the plain docking radius.
  assert.equal(
    selectNearPort(harbors, { x: 90, y: 0 }, { ...options, previous: null }),
    null,
  );
  // The release radius defaults to the docking radius.
  assert.equal(
    selectNearPort(
      harbors,
      { x: 90, y: 0 },
      { radius: 78, distance: dist, previous: harbors[0] },
    ),
    null,
  );
});

test("shouldMoorOffPort anchors only an idle, slow ship off a harbor", () => {
  const idle = { nearPort: harbors[0], anchored: false, steering: false };
  assert.equal(shouldMoorOffPort({ ...idle, speed: 3 }), true);
  assert.equal(shouldMoorOffPort({ ...idle, speed: 12 }), false);
  assert.equal(shouldMoorOffPort({ ...idle, steering: true, speed: 0 }), false);
  assert.equal(shouldMoorOffPort({ ...idle, anchored: true, speed: 0 }), false);
  assert.equal(shouldMoorOffPort({ ...idle, nearPort: null, speed: 0 }), false);
});

test("a ship that has only just cast off is not moored again", () => {
  const idle = { nearPort: harbors[0], anchored: false, steering: false };
  assert.equal(
    shouldMoorOffPort({
      ...idle,
      speed: 0,
      voyageDistance: MIN_MOORING_VOYAGE_DISTANCE,
    }),
    false,
  );
  assert.equal(
    shouldMoorOffPort({
      ...idle,
      speed: 0,
      voyageDistance: MIN_MOORING_VOYAGE_DISTANCE + 1,
    }),
    true,
  );
});

test("routeGuidance steers for the next waypoint and sums the route", () => {
  const guidance = routeGuidance(
    [
      [0, 0],
      [30, 40],
      [30, 100],
    ],
    1000,
  );
  assert.equal(guidance.distance, 110);
  assert.equal(guidance.waypointsRemaining, 2);
  assert.ok(Math.abs(guidance.angle - Math.atan2(40, 30)) < 1e-9);
  assert.equal(routeGuidance([[0, 0]], 1000), null);
  assert.equal(routeGuidance(null, 1000), null);
});

test("routeGuidance measures across the world seam", () => {
  const guidance = routeGuidance(
    [
      [990, 0],
      [10, 0],
    ],
    1000,
  );
  assert.equal(guidance.distance, 20);
  assert.equal(guidance.angle, 0);
});

test("course planning falls back to a land-only field when shoals close every passage", () => {
  const open = buildSeaField([], { width: 1000, height: 400 });
  const shoaled = blockSeaEllipses(
    buildSeaField([], { width: 1000, height: 400 }),
    [
      [500, 200, 40, 400],
      [0, 200, 40, 400],
    ],
  );
  const plan = createCoursePlanner(shoaled, open);
  const origin = { x: 300, y: 200 };
  const destination = { x: 700, y: 200 };
  assert.deepEqual(plan(origin, destination), [
    [300, 200],
    [700, 200],
  ]);
  // The cached fallback course is reused while its first leg stays clear on
  // the field that produced it.
  origin.x += 5;
  assert.deepEqual(plan(origin, destination), [
    [305, 200],
    [700, 200],
  ]);
  assert.deepEqual(createCoursePlanner(shoaled)(origin, destination), []);
  const detour = createCoursePlanner(
    blockSeaEllipses(buildSeaField([], { width: 1000, height: 800 }), [
      [500, 400, 60, 100],
    ]),
    open,
  )({ x: 300, y: 400 }, { x: 700, y: 400 });
  assert.ok(detour.length > 2);
});

test("a long detour around shoals gives way to the direct course", () => {
  const open = buildSeaField([], { width: 1000, height: 800 });
  const wall = blockSeaEllipses(
    buildSeaField([], { width: 1000, height: 800 }),
    [[500, 400, 40, 330]],
  );
  const plan = createCoursePlanner(wall, open);
  const points = plan({ x: 300, y: 400 }, { x: 700, y: 400 });
  assert.deepEqual(points, [
    [300, 400],
    [700, 400],
  ]);
  // Without a fallback field the planner still detours.
  const detour = createCoursePlanner(wall)(
    { x: 300, y: 400 },
    { x: 700, y: 400 },
  );
  assert.ok(coursePathLength(detour, 1000) > 600);
});

test("course length follows the wrapped world", () => {
  assert.equal(coursePathLength([], 1000), 0);
  assert.equal(coursePathLength(undefined), 0);
  assert.equal(
    coursePathLength(
      [
        [990, 0],
        [10, 0],
      ],
      1000,
    ),
    20,
  );
  assert.equal(
    coursePathLength([
      [0, 0],
      [3, 4],
    ]),
    5,
  );
});
