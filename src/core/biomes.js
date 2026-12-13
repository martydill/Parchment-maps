// Biome traits shared by terrain planning, seasons, shorelines, sea ice and
// wildlife. Biomes are derived from land names (or a land's own `biome`), so
// they are never persisted and older saves need no migration.
//
// climate: "warm" lands never snow and keep evergreen leaves.
// deciduous: broadleaf crowns turn in autumn and flower in spring.
// snow: share of winter snow that settles on the land.
// ice: strength of winter sea ice along the coast (0 for warm climates).
// shore: shoreline material family (see planShoreline).
// snowcaps: peaks keep snow all year.
// groves: tree-cluster density relative to temperate lands (0 for none).
// groveCap / groveTrees / treeSpacing: grove count cap, trees per grove and
//   crown spacing factor.
// plains: the engraved plains symbol family.
// animals: shore wildlife species, drawn from the shared species set.
// cover: weighted land-cover kinds; `zone` prefers uplands or lowlands.
const BIOMES = Object.freeze({
  temperate: {
    climate: "temperate",
    deciduous: true,
    snow: 1,
    ice: 0.8,
    shore: "mixed",
    groves: 1,
    plains: "tuft",
    animals: ["horse", "fox", "deer", "boar"],
    cover: [
      ["fields", 4, "lowland"],
      ["meadow", 3],
      ["heath", 1.2, "upland"],
      ["forest", 1.5],
      ["orchard", 1, "lowland"],
      ["bog", 0.5, "lowland"],
    ],
  },
  alpine: {
    climate: "cold",
    deciduous: false,
    snow: 1,
    ice: 1,
    shore: "alpine",
    snowcaps: true,
    groves: 1,
    plains: "tuft",
    animals: ["goat", "deer", "fox"],
    cover: [
      ["snowfield", 3, "upland"],
      ["heath", 2, "upland"],
      ["meadow", 2, "lowland"],
      ["taiga", 1.5],
      ["lichen", 1],
    ],
  },
  tropical: {
    climate: "warm",
    deciduous: false,
    snow: 0,
    ice: 0,
    shore: "sandy",
    groves: 1,
    plains: "tuft",
    animals: ["boar", "deer"],
    cover: [
      ["jungle", 3.5],
      ["terraces", 2, "upland"],
      ["paddies", 1.5, "lowland"],
      ["scrub", 1],
      ["bog", 0.7, "lowland"],
    ],
  },
  marsh: {
    climate: "temperate",
    deciduous: true,
    snow: 0.65,
    ice: 0.65,
    shore: "marsh",
    groves: 1,
    plains: "reed",
    animals: ["boar", "deer"],
    cover: [
      ["bog", 4],
      ["meadow", 2],
      ["fields", 1, "lowland"],
      ["forest", 1],
    ],
  },
  arid: {
    climate: "warm",
    deciduous: false,
    snow: 0,
    ice: 0,
    shore: "sandy",
    groves: 0,
    plains: "dune",
    animals: ["horse", "goat"],
    cover: [
      ["grassland", 3],
      ["dunes", 3],
      ["scrub", 2],
      ["saltpan", 1.5, "lowland"],
      ["fields", 0.5, "lowland"],
    ],
  },
  volcanic: {
    climate: "warm",
    deciduous: false,
    snow: 0,
    ice: 0,
    shore: "volcanic",
    groves: 0,
    plains: "scree",
    animals: ["goat", "fox"],
    cover: [
      ["lava", 3, "upland"],
      ["ash", 3],
      ["heath", 1],
      ["scrub", 1, "lowland"],
    ],
  },
  woodland: {
    climate: "temperate",
    deciduous: true,
    snow: 1,
    ice: 0.8,
    shore: "mixed",
    groves: 2,
    groveCap: 16,
    plains: "tuft",
    animals: ["deer", "boar", "fox"],
    cover: [
      ["forest", 5],
      ["meadow", 2],
      ["fields", 1, "lowland"],
      ["heath", 0.6, "upland"],
      ["bog", 0.5, "lowland"],
    ],
  },
  boreal: {
    climate: "cold",
    deciduous: false,
    snow: 1,
    ice: 0.9,
    shore: "mixed",
    groves: 1.6,
    groveCap: 14,
    plains: "tuft",
    animals: ["deer", "fox", "boar"],
    cover: [
      ["taiga", 4],
      ["bog", 2, "lowland"],
      ["lichen", 1.2, "upland"],
      ["meadow", 1, "lowland"],
      ["snowfield", 0.6, "upland"],
    ],
  },
  tundra: {
    climate: "cold",
    deciduous: false,
    snow: 1,
    ice: 1,
    shore: "alpine",
    snowcaps: true,
    groves: 0,
    plains: "scree",
    animals: ["fox", "deer"],
    cover: [
      ["lichen", 4],
      ["snowfield", 2.5],
      ["bog", 2, "lowland"],
      ["heath", 1, "upland"],
    ],
  },
  savanna: {
    climate: "warm",
    deciduous: false,
    snow: 0,
    ice: 0,
    shore: "sandy",
    groves: 0.8,
    groveTrees: 7,
    treeSpacing: 1.8,
    plains: "tuft",
    animals: ["horse", "goat", "boar"],
    cover: [
      ["grassland", 4],
      ["scrub", 2],
      ["fields", 1, "lowland"],
      ["saltpan", 0.6, "lowland"],
      ["dunes", 0.5],
    ],
  },
  mediterranean: {
    climate: "warm",
    deciduous: false,
    snow: 0,
    ice: 0,
    shore: "mixed",
    groves: 0.8,
    plains: "tuft",
    animals: ["goat", "horse", "boar"],
    cover: [
      ["vineyard", 3, "lowland"],
      ["scrub", 2.5],
      ["terraces", 2, "upland"],
      ["orchard", 2, "lowland"],
      ["fields", 1.5, "lowland"],
      ["meadow", 0.8],
    ],
  },
  moorland: {
    climate: "temperate",
    deciduous: true,
    snow: 0.8,
    ice: 0.8,
    shore: "mixed",
    groves: 0.4,
    plains: "tuft",
    animals: ["horse", "goat", "deer"],
    cover: [
      ["heath", 5],
      ["bog", 3, "lowland"],
      ["meadow", 1],
      ["fields", 1, "lowland"],
      ["lichen", 0.8, "upland"],
    ],
  },
});

export const BIOME_IDS = Object.freeze(Object.keys(BIOMES));

export const LAND_COVER_KINDS = Object.freeze([
  ...new Set(
    Object.values(BIOMES).flatMap((biome) => biome.cover.map(([kind]) => kind)),
  ),
]);

export function isBiome(biome) {
  return Object.hasOwn(BIOMES, biome);
}

export function biomeTraits(biome) {
  return BIOMES[isBiome(biome) ? biome : "temperate"];
}

// Crown silhouette for a planned tree. `variant` is the tree's stable random
// value in [0, 1); mixed forests use it to pick evergreen or broadleaf crowns.
export function treeStyle(biome, variant = 0.5) {
  switch (biome) {
    case "tropical":
      return "palm";
    case "alpine":
      return "conifer";
    case "boreal":
      return variant < 0.8 ? "conifer" : "broadleaf";
    case "woodland":
      return variant < 0.12 ? "conifer" : "broadleaf";
    case "moorland":
      return variant < 0.45 ? "conifer" : "broadleaf";
    case "savanna":
      return "acacia";
    case "mediterranean":
      return variant < 0.45 ? "cypress" : "broadleaf";
    default:
      return variant < 0.22 ? "conifer" : "broadleaf";
  }
}
