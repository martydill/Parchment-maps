import assert from "node:assert/strict";
import test from "node:test";
import {
  createEmitterWindow,
  createObstacleFlow,
  createObstacleFoam,
  harborFoamObstacles,
} from "../src/core/obstacle-foam.js";
import { createPolygonContainment } from "../src/core/geometry.js";
import { nearestWrapped } from "../src/core/math.js";

const square = [
  [200, 200],
  [280, 200],
  [280, 280],
  [200, 280],
];
const view = { left: 100, right: 400, top: 100, bottom: 400 };
const environment = { view, windAngle: 0, roughness: 0.5, detail: 1 };
const make = (obstacles = [{ poly: square }], width = 1000) =>
  createObstacleFlow(obstacles, width);
const snapshot = (particles) => structuredClone(particles);

test("harbor waterlines match nested dock rotation, placement, and scale", () => {
  assert.deepEqual(harborFoamObstacles(null, {}), []);
  assert.deepEqual(harborFoamObstacles({}, null), []);
  const layout = {
    angle: Math.PI / 2,
    scale: 2,
    grounds: [
      {
        outline: [
          [0, 0],
          [2, 0],
          [0, 2],
        ],
      },
    ],
    docks: [[2, 0, 2, 4, Math.PI / 2]],
    walls: [[0, 0, 4, 2, 0]],
  };
  const obstacles = harborFoamObstacles(layout, {
    x: 100,
    y: 200,
    heading: 0,
    scale: 0.5,
  });
  assert.equal(obstacles.length, 3);
  assert.deepEqual(obstacles[0].poly, [
    [100, 200],
    [100, 202],
    [98, 200],
  ]);
  assert.deepEqual(
    obstacles[1].poly.map((p) => p.map(Math.round)),
    [
      [101, 204],
      [99, 204],
      [99, 200],
      [101, 200],
    ],
  );
  assert.equal(
    harborFoamObstacles(
      { ...layout, walls: undefined },
      { x: 0, y: 0, heading: 0, scale: 1 },
    ).length,
    2,
  );
});

test("waterlines handle winding, depth, invalid polygons, overlaps, and marsh shelter", () => {
  const flow = make([
    { poly: [] },
    {
      poly: [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
    },
    { poly: [...square, square[0]], depth: 12 },
    { poly: square, kind: "solid" },
  ]);
  assert.ok(flow.emitters.length > 0);
  assert.ok(flow.contains(240, 290));
  assert.ok(!flow.contains(240, 300));
  assert.ok(!flow.contains(100, 240));
  for (const s of flow.emitters)
    assert.ok(!flow.contains(s.x + s.nx * 3, s.y + s.ny * 3));
  const reversed = make([{ poly: [...square].reverse() }]);
  assert.equal(make().emitters.length, reversed.emitters.length);
  for (const s of reversed.emitters)
    assert.ok(!reversed.contains(s.x + s.nx * 3, s.y + s.ny * 3));
  assert.equal(make([{ poly: square, kind: "marsh" }]).emitters.length, 0);
  assert.equal(make([{ poly: square, kind: "solid" }]).emitters.length, 0);
});

test("incoming water splits toward both ends of a rock and slips along the face", () => {
  const flow = make();
  const upper = flow.sample(198, 220, 0, 0.5);
  const lower = flow.sample(198, 260, 0, 0.5);
  assert.ok(upper.vy < 0);
  assert.ok(lower.vy > 0);
  assert.ok(upper.vx < 1 && lower.vx < 1);
  assert.equal(flow.sample(500, 500, 0, 0.5).nearest, null);
  assert.ok(flow.sample(240, 197, Math.PI / 4, 0.5).vx > 0);
});

test("cached obstacle neighborhoods retain live positions, wind, and roughness", () => {
  const flow = make();
  for (const [x, y, wind, roughness] of [
    [198, 220, 0, 0.5],
    [196, 225, Math.PI / 2, 0.1],
    [197, 240, Math.PI, 0.9],
    [198, 260, -Math.PI / 2, 0],
  ]) {
    assert.deepEqual(
      flow.sample(x, y, wind, roughness),
      make().sample(x, y, wind, roughness),
    );
  }
});

test("neighborhood eviction and negative latitude preserve the same flow", () => {
  const flow = make();
  const initial = flow.sample(198, 220, 0, 0.5);
  // A long voyage must not retain every empty cell or alter later samples.
  for (let row = -300; row < 300; row++)
    assert.ok(Number.isFinite(flow.sample(500, row * 64, 0.2, 0.7).vx));
  assert.deepEqual(flow.sample(198, 220, 0, 0.5), initial);
  const narrow = createObstacleFlow([{ poly: square }], 100);
  const sample = narrow.sample(185, 220, 0.3, 0.6);
  for (const offset of [-300, -100, 100, 400]) {
    const wrapped = narrow.sample(185 + offset, 220, 0.3, 0.6);
    assert.equal(wrapped.vx, sample.vx);
    assert.equal(wrapped.vy, sample.vy);
  }
});

test("skipping distant waterline entries keeps the exact nearest face", () => {
  // A jagged coast straddling the seam: every sample must still find the true
  // closest point on any edge within the 42-unit deflection range.
  const width = 1000;
  const poly = [
    [960, 300],
    [1010, 280],
    [1040, 330],
    [1015, 352],
    [1030, 410],
    [975, 395],
    [990, 350],
  ];
  const flow = createObstacleFlow([{ poly, kind: "solid" }], width);
  const closest = (x, y) => {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      const length = Math.hypot(bx - ax, by - ay);
      const tx = (bx - ax) / length,
        ty = (by - ay) / length;
      for (const shift of [-width, 0, width]) {
        const along = Math.max(
          0,
          Math.min(length, (x - ax - shift) * tx + (y - ay) * ty),
        );
        best = Math.min(
          best,
          Math.hypot(x - ax - shift - tx * along, y - ay - ty * along),
        );
      }
    }
    return best;
  };
  let near = 0,
    far = 0;
  for (let x = 880; x <= 1120; x += 7)
    for (let y = 220; y <= 470; y += 7) {
      const expected = closest(x, y);
      const { nearest } = flow.sample(x % width, y, 0.4, 0.5);
      if (expected < 41.999) {
        near++;
        assert.ok(nearest, `(${x}, ${y}) is ${expected} from the coast`);
        assert.ok(Math.abs(nearest.distance - expected) < 1e-9);
      } else if (expected > 42.001) {
        far++;
        assert.equal(nearest, null);
      }
    }
  assert.ok(near > 100 && far > 100);
});

test("the nearest-face search stays exact on dense, many-edged coasts", () => {
  // Short edges crowd each neighborhood with candidates, most of which the
  // search rules out from their midpoints alone.
  const poly = Array.from({ length: 160 }, (_, i) => {
    const angle = (i / 160) * Math.PI * 2;
    const radius = i % 2 ? 70 : 82 + (i % 7);
    return [500 + Math.cos(angle) * radius, 400 + Math.sin(angle) * radius];
  });
  const flow = createObstacleFlow([{ poly, depth: 6 }], 2000);
  const closest = (x, y) => {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      const length = Math.hypot(bx - ax, by - ay);
      const tx = (bx - ax) / length,
        ty = (by - ay) / length;
      const along = Math.max(
        0,
        Math.min(length, (x - ax) * tx + (y - 6 - ay) * ty),
      );
      best = Math.min(
        best,
        Math.hypot(x - ax - tx * along, y - 6 - ay - ty * along),
      );
    }
    return best;
  };
  let near = 0;
  for (let x = 380; x <= 620; x += 5)
    for (let y = 280; y <= 530; y += 5) {
      const expected = closest(x, y);
      const { nearest } = flow.sample(x, y, 1.1, 0.4);
      if (expected < 41.999) {
        near++;
        assert.ok(nearest);
        assert.ok(Math.abs(nearest.distance - expected) < 1e-9);
      } else if (expected > 42.001) assert.equal(nearest, null);
    }
  assert.ok(near > 1000);
});

test("the emitter window lists what a full filter would across pans, seams, and zooms", () => {
  const width = 4000;
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const emitters = Array.from({ length: 3000 }, () => ({
    x: random() * width,
    y: random() * 2400,
  }));
  // No view comes near this emitter, so it is read only when the window
  // scans every emitter in the world.
  let scans = 0;
  emitters.push({
    x: 2000,
    get y() {
      scans++;
      return 2700;
    },
  });
  const window = createEmitterWindow(emitters, width);
  // The reference skips the far emitter without reading it.
  const expected = (view) =>
    emitters.slice(0, -1).filter(({ x, y }) => {
      const near = nearestWrapped(x, (view.left + view.right) / 2, width);
      return (
        near >= view.left - 60 &&
        near <= view.right + 60 &&
        y >= view.top - 60 &&
        y <= view.bottom + 60
      );
    });
  const views = [];
  let x = 3500,
    y = 900;
  for (let frame = 0; frame < 400; frame++) {
    // Sail across the seam in small steps, with the odd jump and zoom.
    x += 7 + Math.sin(frame / 9) * 3;
    y += Math.cos(frame / 13) * 4;
    const half = frame % 97 > 90 ? 1100 : 600;
    if (frame % 150 === 149) x -= 2500;
    views.push({
      left: x - half,
      right: x + half,
      top: y - 400,
      bottom: y + 400,
    });
  }
  // Wider than half the world, and an empty view.
  views.push({ left: 0, right: 3000, top: 0, bottom: 2400 });
  views.push({ left: NaN, right: NaN, top: NaN, bottom: NaN });
  views.push({ left: 100, right: 700, top: 100, bottom: 500 });
  for (const view of views) {
    const before = scans;
    const listed = window(view);
    assert.ok(scans - before <= 1);
    assert.deepEqual(listed, expected(view));
  }
  // Most small pans reuse the padded list instead of scanning every emitter.
  assert.ok(scans < views.length / 4, `${scans} full scans`);
});

test("the nearest-face search breaks distance ties as a scan in listed order would", () => {
  // Outside each corner the two faces' end segments are exactly as near. The
  // segment listed first in the cell wins, even where the other one's
  // midpoint lies nearer and so is searched first.
  const flow = make();
  for (const [x, y, tx, ty] of [
    [290, 190, 1, 0],
    [190, 190, 1, 0],
    [290, 290, 0, 1],
    [190, 290, -1, 0],
  ]) {
    const { nearest } = flow.sample(x, y, 0, 0.5);
    assert.equal(nearest.distance, Math.SQRT2 * 10);
    assert.deepEqual([nearest.s.tx, nearest.s.ty], [tx, ty]);
  }
});

test("the nearest-face search is exact on quarter-cell edges and corners", () => {
  // Points on the borders of the squares that narrow each cell's list, and
  // just either side of them, against every edge of the polygon.
  const poly = [
    [205, 190],
    [262, 211],
    [251, 265],
    [214, 249],
    [196, 228],
  ];
  const flow = createObstacleFlow([{ poly, kind: "solid" }], 1000);
  const closest = (x, y) => {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i];
      const [bx, by] = poly[(i + 1) % poly.length];
      const length = Math.hypot(bx - ax, by - ay);
      const tx = (bx - ax) / length,
        ty = (by - ay) / length;
      const along = Math.max(
        0,
        Math.min(length, (x - ax) * tx + (y - ay) * ty),
      );
      best = Math.min(
        best,
        Math.hypot(x - ax - tx * along, y - ay - ty * along),
      );
    }
    return best;
  };
  const quarter = 62.5 / 4;
  let checked = 0;
  for (let i = 8; i <= 24; i++)
    for (let j = 8; j <= 24; j++)
      for (const nudge of [-1e-9, 0, 1e-9]) {
        const x = i * quarter + nudge,
          y = j * quarter - nudge;
        const expected = closest(x, y);
        const { nearest } = flow.sample(x, y, 0.7, 0.5);
        if (expected < 41.999) {
          checked++;
          assert.ok(Math.abs(nearest.distance - expected) < 1e-9);
        } else if (expected > 42.001) assert.equal(nearest, null);
      }
  assert.ok(checked > 200);
});

test("lee eddies act to the edge of their range and no further", () => {
  // The top-right corner's eddy reaches 2.6 radii past a center offset 1.35
  // radii along its outward diagonal; the square's radius clamps to 24.
  const flow = make();
  const open = make([]);
  const wind = -Math.PI / 4;
  const along = (distance) => [
    280 + (distance * 24) / Math.SQRT2,
    200 - (distance * 24) / Math.SQRT2,
  ];
  const inside = flow.sample(...along(1.35 + 2.59), wind, 0.5);
  const outside = flow.sample(...along(1.35 + 2.61), wind, 0.5);
  assert.equal(inside.nearest, null);
  assert.notEqual(inside.vx, open.sample(...along(3.94), wind, 0.5).vx);
  assert.deepEqual(outside, open.sample(...along(3.96), wind, 0.5));
});

test("convex headlands shed opposite circulating lee eddies and currents steer water", () => {
  const flow = make();
  const above = flow.sample(300, 190, 0, 0.5);
  const below = flow.sample(300, 290, 0, 0.5);
  assert.ok(above.vy > 0, "upper lee vortex bends toward the wake");
  assert.ok(below.vy < 0, "lower lee vortex counter-rotates");
  assert.ok(
    flow.sample(305, 155, 0, 0.5).vx < 0,
    "lee vortex has a returning limb",
  );
  const current = createObstacleFlow([], 1000, [
    [500, 500, Math.PI / 2],
  ]).sample(500, 500, 0, 0);
  assert.ok(Math.abs(current.vx - 4) < 1e-12);
  assert.equal(current.vy, 11);
  const cancel = createObstacleFlow([], 1000, [[500, 500, Math.PI]]).sample(
    500,
    500,
    0,
    1.75,
  );
  assert.ok(Number.isFinite(cancel.vx));
});

test("flow and obstacle queries are continuous across any horizontal world copy", () => {
  const flow = make([
    {
      poly: [
        [980, 200],
        [1020, 200],
        [1020, 240],
        [980, 240],
      ],
    },
  ]);
  for (const shift of [-3000, -1000, 1000, 4000]) {
    const a = flow.sample(1025, 220, 0, 0.5);
    const b = flow.sample(1025 + shift, 220, 0, 0.5);
    assert.equal(a.vx, b.vx);
    assert.equal(a.vy, b.vy);
    assert.equal(a.nearest.distance, b.nearest.distance);
    assert.equal(flow.contains(1005 + shift, 220), true);
  }
  // A one-cell world must not apply an obstacle's vortex nine times.
  const tiny = createObstacleFlow(
    [
      {
        poly: [
          [10, 10],
          [20, 10],
          [20, 20],
          [10, 20],
        ],
      },
    ],
    60,
  );
  const first = tiny.sample(24, 24, 0, 0),
    wrapped = tiny.sample(84, 24, 0, 0);
  assert.equal(first.vx, wrapped.vx);
  assert.equal(first.vy, wrapped.vy);
  assert.equal(first.nearest.distance, wrapped.nearest.distance);
});

test("foam retains its history through gusts, expires, and never crosses the rock", () => {
  const flow = make();
  const foam = createObstacleFoam(flow, 1000);
  const first = foam.update(0, environment);
  assert.ok(first.length > 20);
  const parcel = first[0];
  const trail = snapshot(parcel.trail);
  const vx = parcel.vx;
  foam.update(0.05, { ...environment, windAngle: Math.PI });
  assert.ok(parcel.age > 0);
  assert.ok(Math.abs(parcel.vx - vx) < 4, "gusts retain parcel momentum");
  assert.deepEqual(parcel.trail.slice(0, trail.length - 1), trail.slice(1));
  for (let frame = 2; frame <= 600; frame++) {
    const particles = foam.update(frame * 0.05, environment);
    assert.ok(particles.length <= 720);
    for (const p of particles) {
      assert.ok(p.trail.length <= 12);
      assert.ok(
        !flow.contains(p.x, p.y),
        `foam crossed the rock at ${p.x}, ${p.y}`,
      );
      assert.ok(p.age < p.life);
    }
  }
  assert.ok(!foam.update(30.1, environment).includes(parcel));
});

test("fixed steps agree across frame cadences, freeze, and reset on time reversal", () => {
  const slow = createObstacleFoam(make(), 1000),
    fast = createObstacleFoam(make(), 1000);
  const initial = snapshot(fast.update(0, environment));
  slow.update(0, environment);
  assert.deepEqual(fast.update(0, environment), initial);
  for (let frame = 1; frame <= 60; frame++)
    fast.update(frame / 60, environment);
  for (let frame = 1; frame <= 20; frame++)
    slow.update(frame / 20, environment);
  assert.deepEqual(fast.update(1, environment), slow.update(1, environment));
  assert.deepEqual(fast.update(0, environment), initial);
  const before = fast.update(0, environment)[0].age;
  assert.ok(fast.update(1000, environment)[0].age - before <= 0.251);
});

test("detail, offscreen culling, empty water, and hidden sources bound simulation work", () => {
  assert.deepEqual(
    createObstacleFoam(make([]), 1000).update(0, environment),
    [],
  );
  const low = createObstacleFoam(make(), 1000),
    high = createObstacleFoam(make(), 1000);
  assert.ok(
    low.update(0, { ...environment, detail: 0 }).length <
      high.update(0, environment).length,
  );
  assert.deepEqual(
    high.update(0.1, {
      ...environment,
      view: { left: 500, right: 600, top: 500, bottom: 600 },
    }),
    [],
  );
  const wrapped = createObstacleFoam(make(), 1000).update(0, {
    ...environment,
    view: { ...view, left: 1100, right: 1400 },
  });
  assert.ok(wrapped.length > 0);
  const defaults = createObstacleFoam(make(), 1000).update(0, {
    view,
    windAngle: 0,
    roughness: 0,
  });
  assert.ok(defaults.length > 0);
  const blocked = {
    emitters: [
      { x: 200, y: 200, nx: 1, ny: 0, tx: 0, ty: 1, length: 10, seed: 1 },
    ],
    contains: () => true,
  };
  assert.deepEqual(
    createObstacleFoam(blocked, 1000).update(0, environment),
    [],
  );
});

test("foam lists nearby emitters only for fixed steps and a panned frozen sea", () => {
  let reads = 0;
  const emitters = make().emitters.map((emitter) => {
    const { y, ...rest } = emitter;
    return Object.defineProperty(rest, "y", {
      enumerable: true,
      get() {
        reads++;
        return y;
      },
    });
  });
  const flow = { ...make(), emitters };
  const foam = createObstacleFoam(flow, 1000);
  const listed = () => {
    const before = reads;
    return () => reads > before;
  };
  let read = listed();
  foam.update(0, environment);
  assert.ok(read());
  // Between fixed steps nothing needs the list.
  read = listed();
  foam.update(0.02, environment);
  foam.update(0.04, environment);
  assert.equal(read(), false);
  read = listed();
  foam.update(0.05, environment);
  assert.ok(read());
  // A frozen sea under a still camera keeps its snapshot without a look.
  read = listed();
  const still = snapshot(foam.update(0.05, environment));
  assert.equal(read(), false);
  // A small pan that keeps the same emitters keeps the same snapshot.
  read = listed();
  const nudged = { ...environment, view: { ...view, left: 101, right: 401 } };
  assert.deepEqual(foam.update(0.05, nudged), still);
  assert.ok(read());
});

test("frozen water seeds newly visible coasts when the camera pans", () => {
  const flow = createObstacleFlow(
    [{ poly: square }, { poly: square.map(([x, y]) => [x + 600, y]) }],
    2000,
  );
  const foam = createObstacleFoam(flow, 2000);
  const first = snapshot(foam.update(0, environment));
  const farView = { ...environment, view: { ...view, left: 700, right: 1000 } };
  const next = snapshot(foam.update(0, farView));
  assert.ok(next.length > 0);
  assert.ok(next.every((p) => p.x > 600));
  assert.deepEqual(foam.update(0, farView), next);
  assert.deepEqual(foam.update(0, environment), first);
});

test("indexed containment matches testing every footprint, across seams and copies", () => {
  const width = 1000;
  let seed = 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const polygon = (x, y, w, h) => [
    [x, y],
    [x + w, y + h * 0.2],
    [x + w * 0.8, y + h],
    [x - w * 0.1, y + h * 0.7],
  ];
  const obstacles = [
    { poly: polygon(970, 100, 80, 60), depth: 6 }, // straddles the seam
    { poly: polygon(-40, 300, 90, 50) }, // west of the first copy
    { poly: polygon(1200, 500, 60, 60), depth: 3 }, // a later copy
    { poly: polygon(100, 700, 700, 40) }, // wider than half the world
    { poly: polygon(0, 850, 1300, 30) }, // wider than the world
    { poly: polygon(400, -60, 50, 40) }, // above the sheet
  ];
  for (let i = 0; i < 40; i++)
    obstacles.push({
      poly: polygon(
        random() * 1200 - 100,
        random() * 900,
        10 + random() * 150,
        10 + random() * 150,
      ),
      depth: random() < 0.5 ? 0 : random() * 12,
      kind: random() < 0.2 ? "marsh" : "rock",
    });
  const flow = createObstacleFlow(obstacles, width);
  // The pre-index search: every footprint, at the copy nearest the point.
  const containment = new Map(
    obstacles.map(({ poly }) => [poly, createPolygonContainment(poly)]),
  );
  const reference = (x, y) =>
    obstacles.some(({ poly, depth = 0 }) => {
      const xs = poly.map(([px]) => px);
      const ys = poly.map(([, py]) => py);
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      const center = (left + right) / 2;
      const px = x - (nearestWrapped(center, x, width) - center);
      const py = y - depth;
      return (
        px >= left &&
        px <= right &&
        py >= Math.min(...ys) &&
        py <= Math.max(...ys) &&
        containment.get(poly)(px, py)
      );
    });
  let hits = 0;
  for (let i = 0; i < 20000; i++) {
    const x = random() * 3000 - 1000;
    const y = random() * 1100 - 100;
    const expected = reference(x, y);
    hits += Number(expected);
    assert.equal(flow.contains(x, y), expected, `contains(${x}, ${y})`);
  }
  assert.ok(hits > 1000, "the sample reaches inside many footprints");
  assert.equal(flow.contains(Number.NaN, 100), false);
  assert.equal(flow.contains(100, Number.NaN), false);
});
