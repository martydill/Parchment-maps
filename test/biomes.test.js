import assert from "node:assert/strict";
import test from "node:test";
import {
  BIOME_IDS,
  LAND_COVER_KINDS,
  biomeTraits,
  isBiome,
  treeStyle,
} from "../src/core/biomes.js";
import { LAND_COVER_LAYOUTS } from "../src/core/land-cover.js";
import { terrainBiome } from "../src/core/terrain.js";
import { lands } from "../src/world-data.js";

test("every biome declares complete, bounded traits", () => {
  assert.deepEqual(BIOME_IDS, [
    "temperate",
    "alpine",
    "tropical",
    "marsh",
    "arid",
    "volcanic",
    "woodland",
    "boreal",
    "tundra",
    "savanna",
    "mediterranean",
    "moorland",
  ]);
  for (const biome of BIOME_IDS) {
    const traits = biomeTraits(biome);
    assert.ok(isBiome(biome));
    assert.ok(["warm", "temperate", "cold"].includes(traits.climate), biome);
    assert.ok(traits.snow >= 0 && traits.snow <= 1, biome);
    assert.ok(traits.ice >= 0 && traits.ice <= 1, biome);
    if (traits.climate === "warm") {
      assert.equal(traits.snow, 0, biome);
      assert.equal(traits.ice, 0, biome);
      assert.equal(traits.deciduous, false, biome);
    }
    assert.ok(
      ["mixed", "alpine", "sandy", "marsh", "volcanic"].includes(traits.shore),
    );
    assert.ok(["tuft", "reed", "dune", "scree"].includes(traits.plains));
    assert.ok(traits.groves >= 0 && traits.groves <= 2, biome);
    assert.ok(traits.animals.length > 0, biome);
    assert.ok(traits.cover.length >= 4, biome);
    for (const [kind, weight, zone] of traits.cover) {
      assert.ok(Object.hasOwn(LAND_COVER_LAYOUTS, kind), `${biome} ${kind}`);
      assert.ok(weight > 0);
      assert.ok(zone === undefined || ["upland", "lowland"].includes(zone));
    }
  }
  // Every planned kind has a layout, and every layout is used by a biome.
  assert.deepEqual(
    [...LAND_COVER_KINDS].sort(),
    Object.keys(LAND_COVER_LAYOUTS).sort(),
  );
});

test("unknown biomes fall back to temperate traits", () => {
  for (const unknown of ["unknown", undefined, "toString", "__proto__"]) {
    assert.equal(isBiome(unknown), false);
    assert.equal(biomeTraits(unknown), biomeTraits("temperate"));
  }
});

test("tree styles follow each biome's forest character", () => {
  const styles = (biome) =>
    Array.from({ length: 20 }, (_, i) => treeStyle(biome, i / 20));
  const share = (biome, style) =>
    styles(biome).filter((value) => value === style).length / 20;
  assert.deepEqual(new Set(styles("tropical")), new Set(["palm"]));
  assert.deepEqual(new Set(styles("alpine")), new Set(["conifer"]));
  assert.deepEqual(new Set(styles("savanna")), new Set(["acacia"]));
  assert.deepEqual(
    new Set(styles("mediterranean")),
    new Set(["cypress", "broadleaf"]),
  );
  assert.ok(share("boreal", "conifer") >= 0.75);
  assert.ok(share("woodland", "broadleaf") >= 0.85);
  assert.ok(share("moorland", "conifer") > share("temperate", "conifer"));
  assert.equal(share("temperate", "conifer"), 0.25);
  assert.equal(treeStyle("temperate"), "broadleaf");
  assert.equal(treeStyle("marsh", 0.1), "conifer");
  assert.equal(treeStyle("unknown", 0.9), "broadleaf");
});

test("the world map uses every biome, and islets take their region's biome", () => {
  const used = new Set(lands.map((land) => terrainBiome(land)));
  assert.deepEqual([...used].sort(), [...BIOME_IDS].sort());
  const temperate = lands.filter(
    (land) => terrainBiome(land) === "temperate",
  ).length;
  // Temperate was once the fallback for most of the world.
  assert.ok(temperate <= lands.length / 5, `${temperate} temperate lands`);
  for (const land of lands.filter((candidate) => candidate.satellite)) {
    assert.ok(isBiome(land.biome), "every islet names its biome");
    assert.equal(terrainBiome(land), land.biome);
  }
});
