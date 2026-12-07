import { weatherPatterns } from "../world-data.js";

// Visual-only ship damage presets for the debug menu. They never touch the
// persisted operations state. Debug preferences are stored separately from
// the game save.
export const DEBUG_DAMAGE_PRESETS = {
  sound: {
    label: "Sound · 100%",
    components: {
      hull: 100,
      rigging: 100,
      rudder: 100,
      fittings: 100,
      weapons: 100,
    },
  },
  frayed: {
    label: "Fraying sails · rigging 45%",
    components: {
      hull: 100,
      rigging: 45,
      rudder: 95,
      fittings: 100,
      weapons: 95,
    },
  },
  worn: {
    label: "Worn hull · 55%",
    components: {
      hull: 55,
      rigging: 70,
      rudder: 80,
      fittings: 85,
      weapons: 80,
    },
  },
  holed: {
    label: "Holed & listing · hull 25%",
    components: {
      hull: 25,
      rigging: 40,
      rudder: 60,
      fittings: 70,
      weapons: 55,
    },
  },
  critical: {
    label: "Critical · holed & smoking · 6%",
    components: { hull: 6, rigging: 14, rudder: 45, fittings: 60, weapons: 40 },
  },
  patched: {
    label: "Freshly patched · new canvas on sound planking",
    components: {
      hull: 100,
      rigging: 100,
      rudder: 100,
      fittings: 100,
      weapons: 100,
    },
    patchedToday: true,
  },
};

export const debugWeatherPatterns = [
  ...new Map(
    weatherPatterns.map((weather) => [weather.name, weather]),
  ).values(),
  { name: "Heavy storm", visibilityKm: 3, roughness: 0.9 },
];
