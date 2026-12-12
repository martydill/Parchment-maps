import assert from "node:assert/strict";
import test from "node:test";
import { pointInPolygon } from "../src/core/geometry.js";
import { BIOME_IDS, LAND_COVER_KINDS } from "../src/core/biomes.js";
import {
  LAND_COVER_LAYOUTS,
  MAX_LAND_COVER_MARKS,
  MAX_LAND_COVER_PATCHES,
  planLandCover,
} from "../src/core/land-cover.js";

const broadLand = [
  [0, 0],
  [900, 0],
  [900, 700],
  [0, 700],
];

function edgeDistance(poly, { x, y }) {
  let best = Infinity;
  poly.forEach(([x1, y1], index) => {
    const [x2, y2] = poly[(index + 1) % poly.length];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const t = Math.max(
      0,
      Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)),
    );
    best = Math.min(best, Math.hypot(x1 + dx * t - x, y1 + dy * t - y));
  });
  return best;
}

test("land cover plans are deterministic and bounded", () => {
  const plan = planLandCover(broadLand, 11, "temperate");
  assert.deepEqual(plan, planLandCover(broadLand, 11, "temperate"));
  assert.notDeepEqual(plan, planLandCover(broadLand, 12, "temperate"));
  assert.ok(plan.length >= 8 && plan.length <= MAX_LAND_COVER_PATCHES);
  for (const patch of plan) {
    assert.ok(patch.marks.length > 0 && patch.marks.length <= 180);
    assert.ok(patch.marks.length <= MAX_LAND_COVER_MARKS);
    assert.equal(patch.outline.length, 14);
    assert.ok(pointInPolygon(patch.x, patch.y, broadLand));
    const ring = patch.outline.map(({ x, y }) => [x, y]);
    for (const mark of patch.marks) {
      assert.ok(pointInPolygon(mark.x, mark.y, ring), "marks stay in patch");
      assert.ok(edgeDistance(broadLand, mark) >= 3, "marks stay inland");
      for (const field of ["x", "y", "s", "a", "t"])
        assert.ok(Number.isFinite(mark[field]), field);
    }
  }
  // Patches keep their distance, so regions read as separate land uses.
  for (const [i, a] of plan.entries())
    for (const b of plan.slice(i + 1))
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= (a.rx + b.rx) * 0.6);
});

test("every biome draws from its own cover, and every kind appears somewhere", () => {
  const seen = new Set();
  for (const biome of BIOME_IDS) {
    const kinds = new Set();
    for (let seed = 1; seed <= 6; seed++)
      for (const patch of planLandCover(broadLand, seed, biome)) {
        kinds.add(patch.kind);
        seen.add(patch.kind);
        const layout = LAND_COVER_LAYOUTS[patch.kind].layout;
        if (layout === "grid")
          for (const mark of patch.marks) {
            assert.equal(mark.a, patch.angle);
            assert.ok(mark.h > 0);
          }
      }
    assert.ok(kinds.size >= 3, `${biome}: ${[...kinds]}`);
  }
  assert.deepEqual([...seen].sort(), [...LAND_COVER_KINDS].sort());
  assert.ok(
    planLandCover(broadLand, 3, "arid").every(
      (patch) => !["forest", "bog", "snowfield"].includes(patch.kind),
    ),
  );
});

test("uplands favor highland cover and lowlands favor farmland", () => {
  const peaks = [];
  for (let x = 40; x < 900; x += 80)
    for (let y = 40; y < 700; y += 80) peaks.push({ x, y, size: 4 });
  const count = (plan, kinds) =>
    plan.filter((patch) => kinds.includes(patch.kind)).length;
  let upland = 0;
  let lowland = 0;
  for (let seed = 1; seed <= 8; seed++) {
    upland += count(planLandCover(broadLand, seed, "alpine", { peaks }), [
      "snowfield",
      "heath",
    ]);
    lowland += count(planLandCover(broadLand, seed, "alpine"), [
      "snowfield",
      "heath",
    ]);
  }
  assert.ok(upland > lowland, `${upland} vs ${lowland}`);
  // A thin strip is all coast: lowland cover dominates temperate land.
  const strip = [
    [0, 0],
    [1600, 0],
    [1600, 100],
    [0, 100],
  ];
  let farms = 0;
  let heath = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const plan = planLandCover(strip, seed, "temperate");
    farms += count(plan, ["fields", "orchard", "bog"]);
    heath += count(plan, ["heath"]);
  }
  assert.ok(farms > heath * 2, `${farms} vs ${heath}`);
});

test("marks keep off rivers, clearings, peaks and groves", () => {
  const river = [
    { x: 0, y: 350 },
    { x: 450, y: 330 },
    { x: 900, y: 360 },
  ];
  const peaks = [{ x: 300, y: 200, size: 30 }];
  const groves = [{ x: 600, y: 500, radius: 60 }];
  const clearing = { x: 200, y: 520, r: 70 };
  for (const biome of BIOME_IDS) {
    for (const patch of planLandCover(broadLand, 5, biome, {
      waterways: [river],
      peaks,
      groves,
      clear: (point, margin) =>
        Math.hypot(point.x - clearing.x, point.y - clearing.y) >
        clearing.r + margin,
    })) {
      const open = LAND_COVER_LAYOUTS[patch.kind].open;
      for (const mark of patch.marks) {
        assert.ok(
          Math.hypot(mark.x - clearing.x, mark.y - clearing.y) > clearing.r,
        );
        const distance = Math.min(
          ...river.slice(1).map((b, i) => {
            const a = river[i];
            return edgeDistance(
              [
                [a.x, a.y],
                [b.x, b.y],
              ],
              mark,
            );
          }),
        );
        assert.ok(distance >= 5, `${patch.kind} mark on river`);
        if (open) {
          assert.ok(Math.hypot(mark.x - 300, mark.y - 200) > 42);
          assert.ok(Math.hypot(mark.x - 600, mark.y - 500) > 51);
        }
      }
    }
  }
});

test("tiny, degenerate and fully blocked lands plan no cover", () => {
  assert.deepEqual(planLandCover([], 1), []);
  assert.deepEqual(
    planLandCover(
      [
        [0, 0],
        [10, 0],
      ],
      1,
    ),
    [],
  );
  const islet = [
    [0, 0],
    [40, 0],
    [40, 40],
    [0, 40],
  ];
  assert.deepEqual(planLandCover(islet, 1), []);
  assert.deepEqual(
    planLandCover(broadLand, 1, "temperate", { clear: () => false }),
    [],
  );
  // A small island still gets one modest patch sized to fit it.
  const small = [
    [0, 0],
    [120, 0],
    [120, 60],
    [0, 60],
  ];
  const plan = planLandCover(small, 4, "boreal");
  assert.equal(plan.length, 1);
  assert.ok(plan[0].rx <= 120 * 0.42 + 1e-9);
  assert.ok(plan[0].marks.length > 0);
});
