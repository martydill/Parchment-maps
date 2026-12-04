const freezeModel = (model) =>
  Object.freeze({
    ...model,
    bow: -model.length / 2,
    stern: model.length / 2,
    deckY: 0,
    masts: Object.freeze(model.masts.map(Object.freeze)),
    livery: Object.freeze({
      ...model.livery,
      cabin: Object.freeze({ ...model.livery.cabin }),
    }),
  });

// Each class is built from its own timber and canvas: base pigments per hull
// strake, deck, inner bulwark, cabin, cap rail, and sail cloth.
const LIVERIES = {
  // Sea-green painted topsides over honey oak: a tidy coastal packet.
  cutter: {
    bottom: "#3e2c1f",
    topside: "#4f6a56",
    sheer: "#3d5446",
    deck: "#ad8a5c",
    bulwark: "#5d7a64",
    cap: "#dcb97a",
    sail: "#efe2c2",
    cabin: { top: "#8d9a7d", side: "#4f6a56" },
  },
  // Red cedar planking under a tanbark sail, low and sleek.
  sloop: {
    bottom: "#4a2a1f",
    topside: "#8a4a2f",
    sheer: "#5e2f20",
    deck: "#a77b55",
    bulwark: "#6b3a26",
    cap: "#c99a62",
    sail: "#d39d70",
    cabin: { top: "#9b6a48", side: "#6e3c27" },
  },
  // Tarred timber below ochre-painted upper works and weathered canvas.
  carrack: {
    bottom: "#2f2520",
    topside: "#5a3d26",
    sheer: "#c2a06a",
    deck: "#86684a",
    bulwark: "#7d5f3a",
    cap: "#3a2618",
    sail: "#e3c99a",
    cabin: { top: "#8e6c46", side: "#b08f5c" },
  },
  // Sun-silvered survey timber, pale deck, and grey-white working canvas.
  barque: {
    bottom: "#3a3530",
    topside: "#7d7264",
    sheer: "#4c4740",
    deck: "#aea08a",
    bulwark: "#625a4f",
    cap: "#cfc4ae",
    sail: "#e0dccd",
    cabin: { top: "#9a8f7c", side: "#6f6658" },
  },
  // Black-painted topsides, gilt rail, and crisp white naval canvas.
  brig: {
    bottom: "#2b2622",
    topside: "#2f2b28",
    sheer: "#26211e",
    deck: "#b3a17f",
    bulwark: "#8a3d2a",
    cap: "#d9b56a",
    sail: "#f3ecdc",
    cabin: { top: "#a4865c", side: "#3a3430" },
  },
  // Golden teak over a tallow-whitened bottom, with sun-bleached cotton.
  dhow: {
    bottom: "#d8cfb8",
    topside: "#a56b33",
    sheer: "#7a4a24",
    deck: "#b9925f",
    bulwark: "#8a5a2c",
    cap: "#e2c08a",
    sail: "#ede2c7",
    cabin: { top: "#b48a55", side: "#83552c" },
  },
  // Company blue topsides banded in ochre, a gilt rail, and bleached canvas.
  indiaman: {
    bottom: "#2a2420",
    topside: "#2f4560",
    sheer: "#c99a4a",
    deck: "#a88d64",
    bulwark: "#7a3527",
    cap: "#e0bd6e",
    sail: "#f1e8d4",
    cabin: { top: "#a4865c", side: "#2f4560" },
  },
};

// Five deterministic plank shades around one base pigment, so neighbouring
// boards differ while the whole hull keeps its class colour.
const PLANK_SHADES = Object.freeze([1, 1.07, 0.94, 1.12, 0.98]);
export function timberShades(hex, spread = 1) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return Object.freeze([hex]);
  const channels = [1, 3, 5].map((offset) =>
    Number.parseInt(hex.slice(offset, offset + 2), 16),
  );
  return Object.freeze(
    PLANK_SHADES.map(
      (shade) =>
        `#${channels
          .map((value) =>
            Math.max(
              0,
              Math.min(255, Math.round(value * (1 + (shade - 1) * spread))),
            )
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")}`,
    ),
  );
}

export const SHIP_MODEL_PROFILES = Object.freeze({
  cutter: freezeModel({
    livery: LIVERIES.cutter,
    bulwark: 0.85,
    length: 31,
    beam: 8,
    deckHeight: 4.2,
    sternRise: 1.6,
    bowRise: 0.9,
    rig: "gaff",
    masts: [{ y: -3, height: 30, yard: 14, sails: 2 }],
    cabin: "small",
    cargo: 2,
    pennantY: -10,
  }),
  sloop: freezeModel({
    livery: LIVERIES.sloop,
    bulwark: 0.55,
    length: 30,
    beam: 6.4,
    deckHeight: 3.3,
    sternRise: 1.1,
    bowRise: 0.5,
    rig: "lateen",
    masts: [{ y: -4, height: 32, yard: 19, sails: 1 }],
    cabin: "tiny",
    cargo: 0,
    pennantY: -9,
  }),
  carrack: freezeModel({
    livery: LIVERIES.carrack,
    bulwark: 1.35,
    forecastle: true,
    length: 39,
    beam: 13,
    deckHeight: 5.8,
    sternRise: 5,
    bowRise: 2.3,
    rig: "square",
    masts: [
      { y: -11, height: 30, yard: 14, sails: 2 },
      { y: -1, height: 37, yard: 17, sails: 3 },
      { y: 9, height: 28, yard: 12, sails: 2 },
    ],
    cabin: "high",
    cargo: 4,
    pennantY: -13,
  }),
  barque: freezeModel({
    livery: LIVERIES.barque,
    bulwark: 0.95,
    length: 42,
    beam: 9.3,
    deckHeight: 4.6,
    sternRise: 2.7,
    bowRise: 1.5,
    rig: "barque",
    masts: [
      { y: -13, height: 31, yard: 13, sails: 2 },
      { y: -3, height: 37, yard: 16, sails: 3 },
      { y: 8, height: 30, yard: 13, sails: 2 },
    ],
    cabin: "survey",
    cargo: 1,
    pennantY: -12,
  }),
  brig: freezeModel({
    livery: LIVERIES.brig,
    bulwark: 1.15,
    length: 36,
    beam: 10.4,
    deckHeight: 4.8,
    sternRise: 2.4,
    bowRise: 1.5,
    rig: "square",
    masts: [
      { y: -8, height: 33, yard: 15, sails: 3 },
      { y: 6, height: 30, yard: 14, sails: 2 },
    ],
    cabin: "small",
    cargo: 2,
    guns: true,
    pennantY: -11,
  }),
  dhow: freezeModel({
    livery: LIVERIES.dhow,
    bulwark: 0.7,
    length: 33,
    beam: 8.7,
    deckHeight: 3.8,
    sternRise: 1.6,
    bowRise: 1.9,
    rig: "lateen",
    masts: [{ y: -1, height: 34, yard: 22, sails: 1 }],
    cabin: "tiny",
    cargo: 1,
    outrigger: true,
    pennantY: -10,
  }),
  indiaman: freezeModel({
    livery: LIVERIES.indiaman,
    bulwark: 1.4,
    forecastle: true,
    length: 46,
    beam: 13.4,
    deckHeight: 6.2,
    sternRise: 4.4,
    bowRise: 2.2,
    rig: "square",
    masts: [
      { y: -13, height: 34, yard: 16, sails: 3 },
      { y: -1, height: 41, yard: 19, sails: 3 },
      { y: 11, height: 31, yard: 14, sails: 2 },
    ],
    cabin: "high",
    cargo: 5,
    guns: true,
    pennantY: -14,
  }),
});

export const SHIP_MODEL_IDS = Object.freeze(Object.keys(SHIP_MODEL_PROFILES));

export function getShipModelProfile(vesselClass, fallbackSeed = 0) {
  if (SHIP_MODEL_PROFILES[vesselClass]) return SHIP_MODEL_PROFILES[vesselClass];
  const safeSeed = Number.isFinite(Number(fallbackSeed))
    ? Number(fallbackSeed)
    : 0;
  const index = Math.abs(Math.floor(safeSeed)) % SHIP_MODEL_IDS.length;
  return SHIP_MODEL_PROFILES[SHIP_MODEL_IDS[index]];
}
