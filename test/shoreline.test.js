import assert from "node:assert/strict";
import test from "node:test";
import { BIOME_IDS, biomeTraits } from "../src/core/biomes.js";
import { pointInPolygon } from "../src/core/geometry.js";
import {
  coastDrop,
  coastDropAt,
  shorelineRuns,
  shorelineWaterline,
  planShoreline,
  shorelineEdge,
  shorelineOutline,
  grainTileCell,
  planGrainTile,
  planPigmentGrains,
  sampleShoreBreak,
  shorelineCliffFaces,
  sampleVisualTide,
  planTidalShoreline,
  planShoreBreaks,
  planTidalPatchShapes,
  SURF_GRAIN,
  surfRunNearView,
  TIDAL_HIGHLIGHT,
  TIDAL_ROCK_OUTLINE,
  TIDAL_SAND_CURVES,
  TIDAL_WET_BAND,
  tidalPatchBounds,
  tidalPool,
  tidalPoolFits,
  VISUAL_TIDE_PERIOD,
} from "../src/core/shoreline.js";

const square = [
  [0, 0],
  [280, 0],
  [280, 190],
  [0, 190],
];
const cove = [
  [0, 0],
  [300, 0],
  [300, 300],
  [200, 300],
  [200, 120],
  [100, 120],
  [100, 300],
  [0, 300],
];

test("painted erosion anchors every edge, varies by material, and leaves navigation untouched", () => {
  assert.deepEqual(shorelineOutline([]), []);
  for (const poly of [square, [...square].reverse(), cove]) {
    for (const biome of ["temperate", "volcanic", "marsh", "tropical"]) {
      const segments = planShoreline(poly, 811, biome);
      const original = structuredClone(segments);
      const outline = shorelineOutline(segments);
      assert.deepEqual(outline, shorelineOutline(segments));
      assert.equal(outline.length, segments.length * 4);
      segments.forEach((segment, index) => {
        const edge = shorelineEdge(segment);
        assert.deepEqual(edge[0], [segment.a.x, segment.a.y]);
        assert.deepEqual(edge.at(-1), [segment.b.x, segment.b.y]);
        assert.deepEqual(
          edge.at(-1),
          shorelineEdge(segments[(index + 1) % segments.length])[0],
        );
        for (const [x, y] of edge) {
          assert.ok(Number.isFinite(x) && Number.isFinite(y));
          const inset =
            -(x - segment.a.x) * segment.nx - (y - segment.a.y) * segment.ny;
          assert.ok(
            inset >= -1e-9 &&
              inset <= Math.min(3.8, segment.length * 0.2) + 1e-9,
          );
        }
      });
      assert.deepEqual(segments, original);
      const wrapped = shorelineOutline(
        planShoreline(
          poly.map(([x, y]) => [x + 4800, y]),
          811,
          biome,
        ),
      );
      wrapped.forEach(([x, y], index) => {
        assert.ok(Math.abs(x - outline[index][0] - 4800) < 1e-9);
        assert.ok(Math.abs(y - outline[index][1]) < 1e-9);
      });
    }
  }
  const segment = { ...planShoreline(square, 3)[0], kind: "rock", grain: 0.9 };
  const rock = shorelineEdge(segment),
    sand = shorelineEdge({ ...segment, kind: "sand" });
  assert.ok(Math.abs(rock[2][1]) > Math.abs(sand[2][1]));
  const tiny = {
    ...segment,
    a: { x: 0, y: 0 },
    b: { x: 0.05, y: 0 },
    length: 0.05,
  };
  assert.ok(shorelineEdge(tiny).every(([, y]) => Math.abs(y) <= 0.01));
});

test("visual tides recede slowly, repeat smoothly, and do not mutate shoreline geometry", () => {
  const period = VISUAL_TIDE_PERIOD;
  assert.equal(period, 240);
  assert.deepEqual(sampleVisualTide(), { level: 1, exposure: 0, waterline: 0 });
  assert.deepEqual(sampleVisualTide(period / 2), {
    level: 0,
    exposure: 1,
    waterline: 8,
  });
  for (const time of [-period, -11, 0, 12, 60, 120, period, 1e6]) {
    const tide = sampleVisualTide(time);
    assert.ok(tide.level >= 0 && tide.level <= 1);
    assert.ok(tide.exposure >= 0 && tide.exposure <= 1);
    assert.ok(Math.abs(tide.level + tide.exposure - 1) < 1e-12);
    assert.ok(
      Math.abs(tide.exposure - sampleVisualTide(time + period).exposure) < 1e-9,
    );
    assert.ok(
      Math.abs(tide.exposure - sampleVisualTide(time + 1).exposure) < 0.014,
    );
  }
  assert.ok(sampleVisualTide(60).exposure < sampleVisualTide(61).exposure);
  assert.ok(sampleVisualTide(180).exposure > sampleVisualTide(181).exposure);
  assert.ok(
    Math.abs(
      sampleVisualTide(-0.01).exposure - sampleVisualTide(0.01).exposure,
    ) < 1e-12,
  );
  const segments = planShoreline(cove, 811);
  const original = structuredClone(segments);
  const patches = planTidalShoreline(segments);
  assert.deepEqual(segments, original);
  assert.deepEqual(patches, planTidalShoreline(segments));
  assert.deepEqual(planTidalShoreline([]), []);
  assert.deepEqual(planTidalShoreline(planShoreline(cove, 811, "marsh")), []);
  assert.ok(patches.some((p) => p.kind === "sand"));
  assert.ok(patches.some((p) => p.pool));
  assert.ok(patches.every((p) => p.across <= 10 && p.along <= 18));
  const shifted = planTidalShoreline(
    planShoreline(
      cove.map(([x, y]) => [x + 4800, y]),
      811,
    ),
  );
  shifted.forEach((patch, i) => {
    assert.ok(Math.abs(patch.x - patches[i].x - 4800) < 1e-9);
    assert.deepEqual({ ...patch, x: patches[i].x }, patches[i]);
  });
});

test("shoreline plans preserve geometry, subdivide continuously, and are deterministic", () => {
  const original = structuredClone(cove);
  const plan = planShoreline(cove, 811);
  assert.deepEqual(plan, planShoreline(cove, 811));
  assert.notDeepEqual(plan, planShoreline(cove, 812));
  assert.deepEqual(cove, original);
  assert.ok(
    Math.abs(plan.reduce((total, s) => total + s.length, 0) - 1560) < 1e-9,
  );
  plan.forEach((s, i) => {
    assert.deepEqual(s.b, plan[(i + 1) % plan.length].a);
    assert.ok(s.length <= 18 && s.length > 0);
    assert.ok(Math.abs(Math.hypot(s.nx, s.ny) - 1) < 1e-12);
    assert.ok(Math.abs(s.nx * s.tx + s.ny * s.ty) < 1e-12);
    assert.ok(
      Object.values(s)
        .filter((v) => typeof v === "number")
        .every(Number.isFinite),
    );
  });
  assert.deepEqual(planShoreline([], 1), []);
  assert.deepEqual(
    planShoreline(
      [
        [0, 0],
        [1, 1],
      ],
      1,
    ),
    [],
  );
  assert.deepEqual(
    planShoreline(
      [
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      1,
    ),
    [],
  );
  assert.deepEqual(
    planShoreline([...square, square[0]], 1),
    planShoreline(square, 1),
  );
  assert.ok(
    planShoreline(
      [
        [0, 0],
        [1, 1],
        [2, 2],
      ],
      1,
    ).every((s) => Number.isFinite(s.nx)),
  );
});

test("coast normals point into water for either polygon winding", () => {
  for (const poly of [square, [...square].reverse()]) {
    for (const s of planShoreline(poly, 12)) {
      const x = (s.a.x + s.b.x) / 2,
        y = (s.a.y + s.b.y) / 2;
      assert.equal(pointInPolygon(x + s.nx, y + s.ny, poly), false);
      assert.equal(pointInPolygon(x - s.nx, y - s.ny, poly), true);
    }
  }
});

test("biomes and coves produce coherent, geographically distinct materials", () => {
  for (const biome of BIOME_IDS) {
    const kinds = new Set(
      Array.from({ length: 16 }, (_, seed) => planShoreline(cove, seed, biome))
        .flat()
        .map((s) => s.kind),
    );
    const { shore } = biomeTraits(biome);
    const expected =
      shore === "marsh"
        ? ["marsh"]
        : shore === "volcanic"
          ? ["basalt", "rock"]
          : ["sand", "rock"];
    assert.deepEqual([...kinds].sort(), expected.sort());
    for (const s of planShoreline(square, 7, biome)) {
      assert.ok(s.shelf >= 14 && s.shelf <= 54);
      if (s.kind === "sand") assert.ok(s.shelf >= 42);
      if (s.kind === "marsh") assert.ok(s.shelf <= 29);
    }
  }
  assert.deepEqual(planShoreline(cove, 0, "unknown"), planShoreline(cove, 0));
});

test("shorelines and grains translate unchanged across the horizontal world seam", () => {
  const translate = (poly) => poly.map(([x, y]) => [x + 4800, y]);
  const plan = planShoreline(cove, 811);
  const wrapped = planShoreline(translate(cove), 811);
  wrapped.forEach((s, i) => {
    assert.ok(Math.abs(s.a.x - plan[i].a.x - 4800) < 1e-10);
    assert.ok(Math.abs(s.b.x - plan[i].b.x - 4800) < 1e-10);
    assert.deepEqual({ ...s, a: plan[i].a, b: plan[i].b }, plan[i]);
  });
  const grains = planPigmentGrains(cove, 5);
  const wrappedGrains = planPigmentGrains(translate(cove), 5);
  wrappedGrains.forEach((grain, i) => {
    assert.ok(Math.abs(grain.x - grains[i].x - 4800) < 1e-10);
    assert.deepEqual({ ...grain, x: grains[i].x }, grains[i]);
  });
});

test("granulation stays inside crowns and mountain faces, with bounded degenerate sampling", () => {
  const grains = planPigmentGrains(cove, 17);
  assert.equal(grains.length, 100);
  assert.deepEqual(grains, planPigmentGrains(cove, 17));
  assert.notDeepEqual(grains, planPigmentGrains(cove, 18));
  assert.ok(grains.every((g) => pointInPolygon(g.x, g.y, cove)));
  assert.ok(
    grains.every(
      (g) =>
        g.radius >= 0.22 && g.radius <= 0.87 && g.alpha > 0 && g.alpha < 0.3,
    ),
  );
  assert.ok(grains.some((g) => g.light) && grains.some((g) => !g.light));
  for (const poly of [
    [],
    [[0, 0]],
    [
      [0, 0],
      [0, 1],
      [0, 2],
    ],
    [
      [0, 0],
      [1, 0],
      [2, 0],
    ],
    [
      [0, 0],
      [1, 1],
      [2, 2],
    ],
  ]) {
    assert.deepEqual(planPigmentGrains(poly, 1), []);
  }
  assert.deepEqual(planPigmentGrains(square, 1, 0), []);
  assert.deepEqual(planPigmentGrains(square, 1, -1), []);
  assert.equal(planPigmentGrains(square, 1, 3).length, 3);
});

test("sand leaves thin retreating foam, rocks pulse spray, and marshes stay still", () => {
  const sand = { kind: "sand", phase: 0 };
  const incoming = sampleShoreBreak(sand, 0.1 / 0.14);
  const lowTide = sampleShoreBreak(sand, 0.24 / 0.14);
  const retreat = sampleShoreBreak(sand, 0.7 / 0.14);
  assert.ok(incoming.reach > lowTide.reach);
  assert.ok(retreat.reach > lowTide.reach);
  assert.equal(retreat.spray, 0);
  assert.ok(retreat.alpha > 0 && retreat.alpha <= 0.52);
  assert.deepEqual(sampleShoreBreak(sand, 1, -5), sampleShoreBreak(sand, 1, 0));
  assert.deepEqual(sampleShoreBreak(sand, 1, 5), sampleShoreBreak(sand, 1, 1));
  assert.ok(
    Math.abs(
      sampleShoreBreak(sand, -1).reach -
        sampleShoreBreak(sand, 1 / 0.14 - 1).reach,
    ) < 1e-10,
  );
  for (const kind of ["rock", "basalt"]) {
    const rock = { kind, phase: Math.PI / 2 };
    assert.equal(sampleShoreBreak(rock, 0).spray, 1);
    assert.equal(
      sampleShoreBreak({ ...rock, phase: -Math.PI / 2 }, 0).spray,
      0,
    );
    assert.ok(
      sampleShoreBreak(rock, 0, 1).reach > sampleShoreBreak(rock, 0).reach,
    );
  }
  assert.equal(sampleShoreBreak({ kind: "marsh" }, 100), null);
});

test("surf runs list every segment that can break, in order, bounded for culling", () => {
  const segments = [
    ...planShoreline(cove, 811, "temperate"),
    ...planShoreline(square, 97, "marsh"),
  ];
  const runs = planShoreBreaks(segments, 7, 5);
  const listed = runs.flatMap(({ breaks }) => breaks);
  const breaking = segments.filter(
    (s) => s.kind !== "marsh" && !(s.grain < SURF_GRAIN),
  );
  assert.ok(breaking.length > 20 && breaking.length < segments.length);
  assert.deepEqual(
    listed.map(({ segment }) => segment),
    breaking,
  );
  for (const run of runs) {
    assert.ok(run.breaks.length >= 1 && run.breaks.length <= 5);
    for (const { segment, x, y } of run.breaks) {
      assert.equal(x, (segment.a.x + segment.b.x) / 2);
      assert.equal(y, (segment.a.y + segment.b.y) / 2 + 7 * coastDrop(segment));
      assert.ok(x >= run.left && x <= run.right);
      assert.ok(y >= run.top && y <= run.bottom);
    }
  }
  assert.ok(runs.slice(0, -1).every(({ breaks }) => breaks.length === 5));
  assert.deepEqual(planShoreBreaks([]), []);
  assert.deepEqual(planShoreBreaks(planShoreline(cove, 811, "marsh")), []);
  // The default depth is none and the default run sixteen breaks long.
  const [first] = planShoreBreaks(segments);
  assert.equal(first.breaks.length, 16);
  const { a, b } = first.breaks[0].segment;
  assert.equal(first.breaks[0].y, (a.y + b.y) / 2);
});

test("a surf run passes the view test if and only if one of its breaks could", () => {
  const runs = planShoreBreaks(planShoreline(cove, 811, "temperate"), 4, 6);
  const inView = (x, y, margin, view) =>
    x + margin >= view.left &&
    x - margin <= view.right &&
    y + margin >= view.top &&
    y - margin <= view.bottom;
  let kept = 0,
    passed = 0;
  for (let left = -400; left <= 400; left += 37)
    for (let top = -300; top <= 400; top += 41)
      for (const offset of [0, -1000, 1000]) {
        const view = {
          left: left + offset,
          right: left + offset + 120,
          top,
          bottom: top + 90,
        };
        for (const run of runs) {
          const near = surfRunNearView(run, offset, 36, view);
          const some = run.breaks.some(({ x, y }) =>
            inView(x + offset, y, 36, view),
          );
          // Never drops a break the per-break test keeps.
          if (some) assert.ok(near);
          kept += Number(some);
          passed += Number(near);
        }
      }
  assert.ok(kept > 50);
  // Off the view on any side, nothing passes.
  const [run] = runs;
  for (const view of [
    { left: run.right + 37, right: run.right + 99, top: -1e9, bottom: 1e9 },
    { left: -1e9, right: run.left - 37, top: -1e9, bottom: 1e9 },
    { left: -1e9, right: 1e9, top: run.bottom + 37, bottom: run.bottom + 90 },
    { left: -1e9, right: 1e9, top: run.top - 90, bottom: run.top - 37 },
  ])
    assert.equal(surfRunNearView(run, 0, 36, view), false);
  assert.ok(passed >= kept);
});

// A point of a cubic curve.
const cubicPoint = ([p0, p1, p2, p3], t) => {
  const u = 1 - t;
  return [0, 1].map(
    (axis) =>
      u * u * u * p0[axis] +
      3 * u * u * t * p1[axis] +
      3 * u * t * t * p2[axis] +
      t * t * t * p3[axis],
  );
};
// Points along each patch outline, curves included, in the unit frame.
const outlinePoints = {
  sand: TIDAL_SAND_CURVES.flatMap((curve) =>
    Array.from({ length: 401 }, (_, i) => cubicPoint(curve, i / 400)),
  ),
  rock: TIDAL_ROCK_OUTLINE.flatMap(([ax, ay], index) => {
    const [bx, by] =
      TIDAL_ROCK_OUTLINE[(index + 1) % TIDAL_ROCK_OUTLINE.length];
    return Array.from({ length: 41 }, (_, i) => [
      ax + ((bx - ax) * i) / 40,
      ay + ((by - ay) * i) / 40,
    ]);
  }),
};

test("tidal patch shapes clip the wet band and highlight to each outline once", () => {
  const shapes = planTidalPatchShapes();
  for (const kind of ["sand", "rock"]) {
    const { outline, wetBand, highlight } = shapes[kind];
    for (const [shape, [left, top, width, height]] of [
      [wetBand, TIDAL_WET_BAND],
      [highlight, TIDAL_HIGHLIGHT],
    ]) {
      assert.ok(shape.length >= 3, kind);
      // A sample of the rectangle: inside the clipped shape exactly where it
      // is inside the outline, away from the edges where rounding decides.
      let inside = 0;
      for (let i = 1; i < 40; i++)
        for (let j = 1; j < 40; j++) {
          const x = left + (width * i) / 40,
            y = top + (height * j) / 40;
          const expected = pointInPolygon(x, y, outline);
          const near = outline.some(
            ([px, py]) => Math.hypot(px - x, py - y) < 0.02,
          );
          if (near) continue;
          assert.equal(
            pointInPolygon(x, y, shape),
            expected,
            `${kind} ${x},${y}`,
          );
          inside += Number(expected);
        }
      assert.ok(inside > 50, kind);
    }
    // The flattened curves stay within a hair of the true ones.
    for (const [x, y] of outlinePoints[kind])
      assert.ok(
        outline.some(([px, py], index) => {
          const [qx, qy] = outline[(index + 1) % outline.length];
          const length = Math.hypot(qx - px, qy - py) || 1;
          const t = Math.max(
            0,
            Math.min(
              1,
              ((x - px) * (qx - px) + (y - py) * (qy - py)) / length ** 2,
            ),
          );
          return (
            Math.hypot(px + (qx - px) * t - x, py + (qy - py) * t - y) < 1e-3
          );
        }),
        `${kind} ${x},${y}`,
      );
  }
  assert.equal(planTidalPatchShapes(4).sand.outline.length, 8);
});

test("rock pools fit inside their stone, and a stray pool is caught", () => {
  const { rock } = planTidalPatchShapes();
  for (let grain = 0.82; grain <= 1; grain += 0.005)
    assert.ok(tidalPoolFits({ grain }, rock.outline), grain);
  const { basin, water, glint } = tidalPool({ grain: 0.9 });
  assert.deepEqual(basin, [0, 0.02, 0.25 + 0.9 * 0.1, 0.4, -0.15]);
  assert.deepEqual(water, [-0.02, -0.05, 0.25, 0.24, -0.15]);
  assert.deepEqual(glint, [-0.17, -0.16, 0.25, 0.06]);
  assert.equal(tidalPoolFits({ grain: 2 }, rock.outline), false);
  assert.equal(
    tidalPoolFits({ grain: 0.9 }, [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ]),
    false,
  );
});

test("tidal patch bounds hold the whole patch at any angle and exposure", () => {
  for (const kind of ["sand", "rock"])
    for (const angle of [0, 0.4, 1.3, Math.PI / 2, 2.8, -1])
      for (const exposure of [0, 0.3, 1]) {
        const patch = { x: 140, y: 60, angle, along: 9, across: 6, kind };
        const depth = 5;
        const bounds = tidalPatchBounds(patch, depth, exposure);
        const scaleY = patch.across * (0.25 + exposure * 0.75);
        let widest = 0;
        for (const [u, v] of outlinePoints[kind]) {
          const x =
            patch.x +
            Math.cos(angle) * u * patch.along -
            Math.sin(angle) * v * scaleY;
          const y =
            patch.y +
            depth +
            Math.sin(angle) * u * patch.along +
            Math.cos(angle) * v * scaleY;
          assert.ok(x >= bounds.left - 1e-9 && x <= bounds.right + 1e-9);
          assert.ok(y >= bounds.top - 1e-9 && y <= bounds.bottom + 1e-9);
          widest = Math.max(widest, Math.abs(x - patch.x));
        }
        // Tight enough to matter: the outline reaches halfway out or more.
        assert.ok(widest > (bounds.right - bounds.left) * 0.25);
      }
});

test("detail cliffs only project forward-facing rock and basalt, preserving soft shores", () => {
  const segments = [
    ...planShoreline(cove, 3),
    ...planShoreline(cove, 3, "volcanic"),
    ...planShoreline(cove, 3, "marsh"),
  ];
  const faces = shorelineCliffFaces(segments, 14);
  assert.ok(faces.length > 0);
  assert.ok(
    faces.some((f) => f.kind === "rock") &&
      faces.some((f) => f.kind === "basalt"),
  );
  faces.forEach((f) => {
    assert.ok(f.normal[1] > 0);
    assert.equal(f.depth, 14);
    assert.ok(
      f.fissures.every(
        (p) => Number.isFinite(p.x) && p.variant >= 0 && p.variant < 1,
      ),
    );
  });
  assert.deepEqual(shorelineCliffFaces(segments, 0), []);
  assert.deepEqual(shorelineCliffFaces(segments, -1), []);
  assert.deepEqual(shorelineCliffFaces([], 14), []);
});

test("material areas join across vertices and the world seam without filling island interiors", async () => {
  const { shorelineMaterialRibbons } = await import("../src/core/shoreline.js");
  assert.deepEqual(shorelineMaterialRibbons([]), []);
  for (const biome of ["marsh", "temperate", "volcanic", "alpine"]) {
    for (const seed of [0, 3, 7, 811]) {
      const segments = planShoreline(square, seed, biome);
      const original = structuredClone(segments);
      const ribbons = shorelineMaterialRibbons(segments);
      assert.deepEqual(segments, original);
      assert.ok(ribbons.length > 0);
      assert.ok(ribbons.length < segments.length / 3);
      for (const ribbon of ribbons) {
        assert.ok(ribbon.points.length >= 4);
        assert.ok(
          ribbon.points.every(
            (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
          ),
        );
        assert.equal(
          pointInPolygon(
            140,
            95,
            ribbon.points.map((point) => [point.x, point.y]),
          ),
          false,
        );
      }
      const shifted = shorelineMaterialRibbons(
        planShoreline(
          square.map(([x, y]) => [x + 4800, y]),
          seed,
          biome,
        ),
      );
      assert.equal(shifted.length, ribbons.length);
      shifted.forEach((ribbon, i) => {
        assert.equal(ribbon.kind, ribbons[i].kind);
        ribbon.points.forEach((point, j) => {
          assert.ok(Math.abs(point.x - ribbons[i].points[j].x - 4800) < 1e-9);
          assert.ok(Math.abs(point.y - ribbons[i].points[j].y) < 1e-9);
        });
      });
    }
  }
  const spike = [
    [0, 0],
    [40, 0],
    [20, 0],
    [20, 30],
    [0, 30],
  ];
  const folded = shorelineMaterialRibbons(planShoreline(spike, 1, "marsh"));
  assert.ok(
    folded
      .flatMap((ribbon) => ribbon.points)
      .every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)),
  );
});

test("a grain tile granulates a grid of crown boxes like individual crowns", () => {
  const tile = planGrainTile({ size: 10, count: 65, columns: 4, rows: 4 });
  assert.equal(tile.cellWidth, 20);
  assert.equal(tile.cellHeight, 15);
  assert.equal(tile.width, 80);
  assert.equal(tile.height, 60);
  assert.equal(tile.cells.length, 16);
  assert.deepEqual(tile, planGrainTile(), "the defaults describe this tile");
  const layouts = new Set();
  for (const [index, cell] of tile.cells.entries()) {
    assert.equal(cell.x, (index % 4) * 20);
    assert.equal(cell.y, Math.floor(index / 4) * 15);
    assert.equal(cell.grains.length, 65);
    for (const grain of cell.grains) {
      // Each grain starts inside its own box, so cells never bleed.
      assert.ok(grain.x >= cell.x && grain.x <= cell.x + tile.cellWidth);
      assert.ok(grain.y >= cell.y && grain.y <= cell.y + tile.cellHeight);
      assert.ok(grain.radius >= 0.22 && grain.radius <= 0.87);
    }
    layouts.add(
      JSON.stringify(
        cell.grains.map((grain) => [grain.x - cell.x, grain.y - cell.y]),
      ),
    );
  }
  assert.equal(layouts.size, 16, "every cell has its own grain layout");
  // A cell matches planning a lone crown box of the same size: alpha still
  // darkens toward the base of each crown.
  const cell = tile.cells[5];
  const box = [
    [cell.x, cell.y],
    [cell.x + 20, cell.y],
    [cell.x + 20, cell.y + 15],
    [cell.x, cell.y + 15],
  ];
  assert.deepEqual(cell.grains, planPigmentGrains(box, 9173 + 5 * 7919, 65));
  assert.notDeepEqual(planGrainTile({ seed: 1 }).cells, tile.cells);
});

test("grain tiles normalize invalid dimensions and counts", () => {
  const fallback = planGrainTile({
    size: -3,
    count: Number.NaN,
    columns: 0,
    rows: Number.NaN,
  });
  assert.equal(fallback.size, 10);
  assert.equal(fallback.columns, 1);
  assert.equal(fallback.rows, 1);
  assert.deepEqual(fallback.cells[0].grains, []);
  const fractional = planGrainTile({ count: 3.7, columns: 2.9, rows: 1.2 });
  assert.equal(fractional.columns, 2);
  assert.equal(fractional.rows, 1);
  assert.ok(fractional.cells.every((cell) => cell.grains.length === 3));
  assert.deepEqual(planGrainTile({ count: -5 }).cells[0].grains, []);
});

test("tree variants spread evenly over tile cells and clamp out-of-range values", () => {
  const tile = planGrainTile({ count: 1 });
  assert.equal(grainTileCell(tile, 0), tile.cells[0]);
  assert.equal(grainTileCell(tile, 0.0624), tile.cells[0]);
  assert.equal(grainTileCell(tile, 0.0626), tile.cells[1]);
  assert.equal(grainTileCell(tile, 0.5), tile.cells[8]);
  assert.equal(grainTileCell(tile, 0.9999), tile.cells[15]);
  assert.equal(grainTileCell(tile, 1), tile.cells[15]);
  assert.equal(grainTileCell(tile, 7), tile.cells[15]);
  assert.equal(grainTileCell(tile, -1), tile.cells[0]);
  assert.equal(grainTileCell(tile, Number.NaN), tile.cells[0]);
  assert.equal(grainTileCell(tile, undefined), tile.cells[0]);
});

test("beaches meet the sea low while cliffs vary, and neighbors share each drop", () => {
  for (const biome of [
    "temperate",
    "tropical",
    "alpine",
    "volcanic",
    "marsh",
  ]) {
    const segments = planShoreline(cove, 811, biome);
    segments.forEach((s, i) => {
      const next = segments[(i + 1) % segments.length];
      assert.equal(s.dropB, next.dropA);
      assert.ok(s.dropA > 0.25 && s.dropA <= 1);
    });
    const waterline = shorelineWaterline(segments, 20);
    const outline = shorelineOutline(segments);
    assert.equal(waterline.length, outline.length);
    waterline.forEach(([x, y], i) => {
      assert.equal(x, outline[i][0]);
      assert.ok(y > outline[i][1] + 5 && y <= outline[i][1] + 20);
    });
  }
  const mean = (kind) => {
    const drops = planShoreline(cove, 811)
      .filter((s) => s.kind === kind)
      .map((s) => coastDrop(s));
    return drops.reduce((sum, drop) => sum + drop, 0) / drops.length;
  };
  assert.ok(mean("sand") < mean("rock") - 0.2);
  // Segments planned before the waterline keep the full face.
  assert.equal(coastDrop({}), 1);
  assert.deepEqual(shorelineWaterline([], 20), []);
});

test("a point on the coast finds the drop of the stretch beside it", () => {
  const segments = planShoreline(cove, 811);
  for (const s of segments.filter((_, i) => i % 7 === 0))
    assert.equal(
      coastDropAt(segments, (s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2),
      coastDrop(s),
    );
  assert.equal(coastDropAt([], 0, 0), 1);
});

test("coast runs join one kind end to end around the island", () => {
  assert.deepEqual(shorelineRuns([]), []);
  for (const seed of [0, 3, 7, 811]) {
    const segments = planShoreline(cove, seed);
    const runs = shorelineRuns(segments);
    assert.ok(runs.length < segments.length);
    if (runs.length > 1)
      runs.forEach((run, i) => {
        const next = runs[(i + 1) % runs.length];
        assert.notEqual(run.kind, next.kind);
        const end = run.points.at(-1),
          start = next.points[0];
        assert.ok(Math.hypot(end.x - start.x, end.y - start.y) < 1e-9);
        assert.ok(Math.abs(end.drop - start.drop) < 1e-9);
      });
    // Four pieces per segment, with shared ends counted once per run.
    assert.equal(
      runs.reduce((sum, run) => sum + run.points.length - 1, 0),
      segments.length * 4,
    );
  }
  // Opposed normals (a needle-thin spit) fall back to the segment's own.
  const [s] = planShoreline(square, 1);
  const spit = shorelineRuns([s, { ...s, nx: -s.nx, ny: -s.ny }]);
  assert.ok(spit[0].points.every(({ nx, ny }) => Number.isFinite(nx + ny)));
});
