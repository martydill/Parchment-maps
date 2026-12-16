import assert from "node:assert/strict";
import test from "node:test";
import { pointInPolygon } from "../src/core/geometry.js";
import {
  planLandTerrain,
  planTerrainIllustration,
  terrainBiome,
  terrainSilhouettes,
} from "../src/core/terrain.js";
import { LAND_NAMES } from "../src/names.js";

const broadLand = [
  [0, 0],
  [620, 0],
  [620, 500],
  [0, 500],
];

test("terrain plans are stable and organize mountainous land into ranges and rivers", () => {
  const terrain = planLandTerrain(broadLand, 42, true);
  assert.deepEqual(terrain, planLandTerrain(broadLand, 42, true));
  assert.notDeepEqual(terrain, planLandTerrain(broadLand, 43, true));
  assert.equal(terrain.ranges.length, 2);
  assert.ok(terrain.hills.length > 0);
  assert.ok(terrain.rivers.length > 0);
  assert.ok(terrain.plains.length > 0);
  for (const range of terrain.ranges) {
    for (const peak of range.peaks) {
      assert.ok(pointInPolygon(peak.x, peak.y, broadLand));
    }
  }
  for (const river of terrain.rivers) {
    for (const point of river.slice(0, -1)) {
      assert.ok(pointInPolygon(point.x, point.y, broadLand));
    }
    const mouth = river.at(-1);
    assert.ok(
      mouth.x === 0 || mouth.x === 620 || mouth.y === 0 || mouth.y === 500,
    );
  }
});

test("plains and islands receive terrain suited to their size", () => {
  const plains = planLandTerrain(broadLand, 57);
  assert.equal(plains.ranges.length, 1);
  const islet = planLandTerrain(
    [
      [0, 0],
      [40, 0],
      [40, 28],
      [0, 28],
    ],
    57,
  );
  assert.equal(islet.ranges.length, 0);
  assert.equal(islet.rivers.length, 0);
  assert.deepEqual(planLandTerrain([], 57), {
    ranges: [],
    hills: [],
    rivers: [],
    tributaries: [],
    plains: [],
  });
});

test("narrow and degenerate land cannot acquire terrain that needs inland room", () => {
  const narrow = [
    [0, 0],
    [20000, 0],
    [20000, 3],
    [0, 3],
  ];
  for (const poly of [
    narrow,
    [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
  ]) {
    const terrain = planLandTerrain(poly, 7, true);
    assert.deepEqual(terrain, {
      ranges: [],
      hills: [],
      rivers: [],
      tributaries: [],
      plains: [],
    });
  }
});

test("terrain and river controls remain inland on irregular coasts", () => {
  const polygons = [
    [
      [0, 0],
      [250, 0],
      [250, 250],
      [0, 250],
    ],
    [
      [0, 0],
      [500, 0],
      [20, 360],
    ],
    [
      [0, 0],
      [500, 0],
      [500, 500],
      [300, 500],
      [300, 150],
      [200, 150],
      [200, 500],
      [0, 500],
    ],
    [...broadLand, broadLand[0]],
  ];
  for (const poly of polygons) {
    const unchanged = structuredClone(poly);
    for (let seed = 1; seed <= 24; seed++) {
      for (const mountainous of [true, false]) {
        const terrain = planLandTerrain(poly, seed, mountainous);
        const points = [
          ...terrain.ranges.flatMap((range) => range.peaks),
          ...terrain.hills,
          ...terrain.plains,
          ...terrain.rivers.flatMap((river) => river.slice(0, -1)),
          ...terrain.tributaries.flat(),
        ];
        for (const point of points) {
          assert.ok(pointInPolygon(point.x, point.y, poly));
        }
        for (const peak of terrain.ranges.flatMap((range) => range.peaks)) {
          for (const [dx, dy] of [
            [-1.2, 0],
            [1.2, 0],
            [0, -1.2],
            [0, 1.2],
          ]) {
            assert.ok(
              pointInPolygon(
                peak.x + dx * peak.size,
                peak.y + dy * peak.size,
                poly,
              ),
            );
          }
        }
        assert.equal(terrain.tributaries.length, terrain.rivers.length * 2);
      }
    }
    assert.deepEqual(poly, unchanged);
  }
});

test("terrain is continuous when an unwrapped island crosses the world seam", () => {
  const base = planLandTerrain(broadLand, 71, true);
  const shifted = planLandTerrain(
    broadLand.map(([x, y]) => [x + 4800, y]),
    71,
    true,
  );
  const positions = (plan) => [
    ...plan.ranges.flatMap((range) => range.peaks),
    ...plan.hills,
    ...plan.rivers.flat(),
    ...plan.tributaries.flat(),
    ...plan.plains,
  ];
  const originalPoints = positions(base);
  const shiftedPoints = positions(shifted);
  assert.equal(originalPoints.length, shiftedPoints.length);
  originalPoints.forEach((point, index) => {
    assert.ok(Math.abs(shiftedPoints[index].x - point.x - 4800) < 1e-8);
    assert.ok(Math.abs(shiftedPoints[index].y - point.y) < 1e-8);
  });
});

test("regional biome choices give distinct landmasses distinct terrain", () => {
  assert.equal(terrainBiome(LAND_NAMES.thrymmSpires), "alpine");
  assert.equal(terrainBiome(LAND_NAMES.veyrAshreach), "volcanic");
  assert.equal(terrainBiome(LAND_NAMES.verdantate), "tropical");
  assert.equal(terrainBiome(LAND_NAMES.lunemire), "marsh");
  assert.equal(terrainBiome(LAND_NAMES.orynthSteppe), "arid");
  assert.equal(terrainBiome(LAND_NAMES.orravelle), "temperate");
  assert.equal(terrainBiome(LAND_NAMES.elderwythe), "woodland");
  assert.equal(terrainBiome(LAND_NAMES.thornvayle), "moorland");
  assert.equal(terrainBiome(LAND_NAMES.aurelmarch), "boreal");
  assert.equal(terrainBiome(LAND_NAMES.solvyrMarch), "savanna");
  assert.equal(terrainBiome(LAND_NAMES.sythrenCoast), "mediterranean");
  assert.equal(terrainBiome(LAND_NAMES.ossuwhale), "tundra");
  assert.equal(terrainBiome(undefined), "temperate");
  // A land object may carry its own biome; otherwise its name decides.
  assert.equal(terrainBiome({ name: "", biome: "boreal" }), "boreal");
  assert.equal(
    terrainBiome({ name: LAND_NAMES.lunemire, biome: "unknown" }),
    "marsh",
  );
  assert.equal(terrainBiome({ name: LAND_NAMES.lunemire }), "marsh");
  assert.equal(terrainBiome(null), "temperate");
});

test("forest biomes plant more groves, savanna scatters lone trees, tundra none", () => {
  const plan = (biome) =>
    planTerrainIllustration(broadLand, 42, { mountainous: true, biome });
  const trees = (terrain) =>
    terrain.groves.reduce((sum, grove) => sum + grove.trees.length, 0);
  const temperate = plan("temperate");
  assert.ok(plan("woodland").groves.length > temperate.groves.length);
  assert.ok(trees(plan("boreal")) > trees(temperate));
  assert.ok(plan("moorland").groves.length < temperate.groves.length);
  const savanna = plan("savanna");
  assert.ok(savanna.groves.length > 0);
  assert.ok(savanna.groves.every((grove) => grove.trees.length <= 7));
  assert.equal(plan("tundra").groves.length, 0);
});

test("illustrations carry land cover that avoids harbors and stays inland", () => {
  const clearing = { x: 300, y: 250, rx: 80, ry: 50 };
  const terrain = planTerrainIllustration(broadLand, 42, {
    mountainous: true,
    biome: "mediterranean",
    clearings: [clearing],
  });
  assert.ok(terrain.cover.length > 0);
  for (const patch of terrain.cover)
    for (const mark of patch.marks) {
      assert.ok(pointInPolygon(mark.x, mark.y, broadLand));
      assert.ok(
        ((mark.x - clearing.x) / clearing.rx) ** 2 +
          ((mark.y - clearing.y) / clearing.ry) ** 2 >
          1,
      );
    }
  const narrow = planTerrainIllustration(
    [
      [0, 0],
      [10, 0],
      [10, 10],
    ],
    1,
  );
  assert.deepEqual(narrow.cover, []);
});

test("illustrated ridges connect inland summits and groves keep trees together", () => {
  const terrain = planTerrainIllustration(broadLand, 42, { mountainous: true });
  assert.deepEqual(
    terrain,
    planTerrainIllustration(broadLand, 42, { mountainous: true }),
  );
  assert.ok(terrain.ridges.length > 0);
  assert.ok(terrain.groves.length > 0);
  assert.ok(terrain.groves.some((grove) => grove.trees.length >= 8));
  for (const ridge of terrain.ridges) {
    assert.ok(ridge.width > 0);
    for (let t = 0; t <= 1; t += 0.05) {
      assert.ok(
        pointInPolygon(
          ridge.a.x + (ridge.b.x - ridge.a.x) * t,
          ridge.a.y + (ridge.b.y - ridge.a.y) * t,
          broadLand,
        ),
      );
    }
  }
  for (const grove of terrain.groves) {
    for (const tree of grove.trees) {
      assert.ok(pointInPolygon(tree.x, tree.y, broadLand));
      assert.ok(
        Math.hypot(tree.x - grove.x, tree.y - grove.y) < grove.radius + 1,
      );
    }
  }
});

test("harbor and place-name clearings reject tall terrain marks", () => {
  const clearings = [{ x: 310, y: 250, rx: 95, ry: 58 }];
  const terrain = planTerrainIllustration(broadLand, 42, {
    mountainous: true,
    clearings,
  });
  const marks = [
    ...terrain.ranges.flatMap((range) => range.peaks),
    ...terrain.hills,
    ...terrain.groves.flatMap((grove) => grove.trees),
  ];
  assert.ok(marks.length > 0);
  for (const mark of marks) {
    assert.ok(
      ((mark.x - 310) / (95 + mark.size)) ** 2 +
        ((mark.y - 250) / (58 + mark.size)) ** 2 >
        1,
    );
  }
  const blank = planTerrainIllustration(broadLand, 42, {
    mountainous: true,
    clearings: [{ x: 310, y: 250, rx: 400, ry: 400 }],
  });
  assert.equal(blank.ridges.length, 0);
  assert.equal(blank.groves.length, 0);
  assert.equal(blank.hills.length, 0);
  assert.equal(blank.plains.length, 0);
});

test("arid and volcanic ground has relief but no evergreen groves", () => {
  for (const biome of ["arid", "volcanic"]) {
    const terrain = planTerrainIllustration(broadLand, 42, {
      mountainous: true,
      biome,
    });
    assert.ok(terrain.ridges.length > 0);
    assert.equal(terrain.groves.length, 0);
    assert.ok(terrain.plains.length > 0);
  }
});

test("illustration plans wrap with their island and handle land too narrow for artwork", () => {
  const base = planTerrainIllustration(broadLand, 71, { mountainous: true });
  const shifted = planTerrainIllustration(
    broadLand.map(([x, y]) => [x + 4800, y]),
    71,
    { mountainous: true },
  );
  assert.equal(base.ridges.length, shifted.ridges.length);
  assert.equal(base.groves.length, shifted.groves.length);
  for (let i = 0; i < base.groves.length; i++) {
    assert.ok(Math.abs(shifted.groves[i].x - base.groves[i].x - 4800) < 1e-8);
    assert.ok(Math.abs(shifted.groves[i].y - base.groves[i].y) < 1e-8);
    assert.equal(shifted.groves[i].trees.length, base.groves[i].trees.length);
  }
  assert.deepEqual(planTerrainIllustration([], 7).groves, []);
  assert.deepEqual(
    planTerrainIllustration(
      [
        [0, 0],
        [20, 0],
        [20, 2],
        [0, 2],
      ],
      7,
    ).ridges,
    [],
  );
});

test("terrain silhouettes tag peaks and trees and order them back to front", () => {
  const marks = terrainSilhouettes({
    ranges: [{ peaks: [{ x: 1, y: 30 }] }, { peaks: [{ x: 2, y: 10 }] }],
    groves: [{ trees: [{ x: 3, y: 20 }] }],
  });
  assert.deepEqual(marks, [
    { x: 2, y: 10, kind: "peak" },
    { x: 3, y: 20, kind: "tree" },
    { x: 1, y: 30, kind: "peak" },
  ]);
  assert.deepEqual(terrainSilhouettes({ ranges: [], groves: [] }), []);
});
