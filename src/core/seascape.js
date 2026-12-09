import { clamp, nearestWrapped } from "./math.js";

export function coastFaceDepth(index, satellite = false) {
  return satellite ? 13 + (index % 4) * 3 : 31 + (index % 6) * 5;
}

export function sampleCreatureAppearance(time, index) {
  const cycle = 18;
  const phase = (((time / 1000 + index * 3.7 + 2) % cycle) + cycle) % cycle;
  if (phase >= 6) return { rise: 0, phase };
  return { rise: Math.sin((phase / 6) * Math.PI) ** 1.3, phase };
}

export function sampleCoastalBird(time, flockIndex, birdIndex) {
  const orbit = time * (0.24 + (flockIndex % 4) * 0.07) + flockIndex * 1.79;
  const rank = Math.ceil(birdIndex / 2);
  const side = birdIndex % 2 ? -1 : 1;
  const formation = flockIndex % 4;
  const spread =
    formation === 0
      ? [rank * -10, side * rank * 7]
      : formation === 1
        ? [birdIndex * -8, Math.sin(birdIndex * 1.8) * 9]
        : formation === 2
          ? [Math.cos(birdIndex * 2.4) * 15, Math.sin(birdIndex * 2.4) * 10]
          : [birdIndex * -9, side * 4 + birdIndex * 2];
  return {
    x: Math.cos(orbit) * 18 + spread[0] + Math.sin(time * 0.8 + birdIndex) * 3,
    y: Math.sin(orbit) * 11 + spread[1],
    wing: Math.sin(time * 7 + flockIndex * 1.9 + birdIndex * 0.65),
    size: 8 - (birdIndex % 4) * 0.45,
  };
}

export function coastalFlockSize(index) {
  return 3 + ((index * 7 + Math.floor(index / 3)) % 6);
}

// Screen-space presentation profiles. The port index is stable across saves
// and wrapped world copies; none of these variations need persisted state.
// `pattern` sets how the optic moves: a continuous "sweep", a sweeping
// "flash" that blinks in groups, a back-and-forth "swing", or "steady".
// `edge` picks the feathering ("soft" fans, "crisp" pencils) and `core`
// adds a bright central shaft to the cone.
const LIGHTHOUSE_PROFILES = [
  // Long pencil beam of warm white with a bright core.
  {
    kind: "lens",
    reach: 255,
    width: 0.022,
    speed: 0.00013,
    bloom: 30,
    color: "253,237,205",
    beams: 1,
    edge: "crisp",
    core: 0.85,
  },
  {
    kind: "flame",
    reach: 62,
    width: 0,
    speed: 0,
    bloom: 25,
    color: "255,151,67",
    beams: 0,
  },
  // A broad, lazy amber fan.
  {
    kind: "lens",
    reach: 190,
    width: 0.32,
    speed: 0.000032,
    bloom: 36,
    color: "253,211,152",
    beams: 1,
    edge: "soft",
  },
  // A short green harbor light that flashes twice as it turns.
  {
    kind: "lens",
    reach: 120,
    width: 0.12,
    speed: -0.00018,
    bloom: 21,
    color: "190,239,199",
    beams: 1,
    pattern: "flash",
    flashes: 2,
    core: 0.4,
  },
  // Paired blue-white optics on opposite bearings.
  {
    kind: "lens",
    reach: 275,
    width: 0.05,
    speed: 0.000095,
    bloom: 32,
    color: "218,226,240",
    beams: 2,
    core: 0.5,
  },
  {
    kind: "flame",
    reach: 44,
    width: 0,
    speed: 0,
    bloom: 19,
    color: "255,178,91",
    beams: 0,
  },
  // A fixed lantern cone that only breathes.
  {
    kind: "lantern",
    reach: 110,
    width: 0.28,
    speed: 0,
    bloom: 24,
    color: "253,219,183",
    beams: 1,
    pattern: "steady",
    edge: "soft",
  },
  // A red sector light swinging back and forth across the approach.
  {
    kind: "lens",
    reach: 205,
    width: 0.19,
    speed: 0.00055,
    bloom: 26,
    color: "253,170,146",
    beams: 1,
    pattern: "swing",
    swing: 0.85,
    edge: "crisp",
    core: 0.35,
  },
];

// Includes the maximum profile variation, bloom and flame/ember footprint.
export const MAX_LIGHTHOUSE_REACH = 320;

const smoothBump = (x) => (x <= 0 || x >= 1 ? 0 : Math.sin(x * Math.PI) ** 2);

export function sampleLighthouse(time = 0, index = 0) {
  const t = Number.isFinite(time) ? time : 0;
  const id = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  const profile = LIGHTHOUSE_PROFILES[id % LIGHTHOUSE_PROFILES.length];
  const { kind, reach, width, speed, bloom, beams } = profile;
  const pattern = profile.pattern ?? (kind === "flame" ? "steady" : "sweep");
  const fraction = (value) => value - Math.floor(value);
  const seed = fraction(Math.sin(id * 127.1 + 4.7) * 43758.5453);
  const tint = fraction(seed * 7.31);
  const phase = id * 2.399963;
  const flame = kind === "flame";
  const flicker =
    Math.sin(t * 0.0071 + phase) * 0.09 +
    Math.sin(t * 0.0173 + phase * 1.7) * 0.05;
  const rate = speed * (0.85 + seed * 0.3);
  const rotationSpeed = pattern === "swing" ? 0 : rate;
  const angle =
    pattern === "swing"
      ? phase + Math.sin(t * rate) * profile.swing
      : t * rotationSpeed + phase;
  // Group flashes: quick bright bursts within a period, dim between them.
  // The first burst peaks at time zero so reduced motion shows a lit beam.
  let pulse = 1;
  if (pattern === "flash") {
    const cycle = fraction(t / (4200 + seed * 1600));
    let burst = 0;
    for (let flash = 0; flash < profile.flashes; flash++)
      burst = Math.max(
        burst,
        smoothBump((cycle - flash * 0.13 + 0.045) / 0.09),
      );
    pulse = 0.22 + burst * 0.78;
  }
  // Each port's glass tints its light a touch warmer or cooler.
  const color = profile.color
    .split(",")
    .map((channel, slot) =>
      Math.round(
        Math.min(
          255,
          Math.max(
            0,
            Number(channel) +
              (tint - 0.5) * (slot === 1 ? 10 : slot === 0 ? 16 : -16),
          ),
        ),
      ),
    )
    .join(",");
  return {
    kind,
    pattern,
    angle,
    reach: reach * (0.88 + seed * 0.24),
    beamWidth: width * (0.55 + fraction(seed * 3.7) * 1.2),
    beamSpacing: beams > 0 ? (Math.PI * 2) / beams : 0,
    rotationSpeed,
    glowRadius: bloom * (0.9 + seed * 0.2),
    lampRadius: 2.1 + seed * 0.9,
    color,
    beams,
    edge: profile.edge ?? "even",
    core: profile.core ?? 0,
    pulse,
    intensity: flame
      ? 0.9 + flicker
      : 0.94 + Math.sin(t * 0.0007 + phase) * 0.06,
    flameHeight: 8 + seed * 4 + flicker * 12,
    sway: Math.sin(t * 0.0043 + phase) * 1.5,
    ember: fraction(t * 0.00027 + seed),
  };
}

// Broken reflection bands share a deterministic clock, with wider distortion
// and less coherent light on rough water. Call with zero time for reduced motion.
export function sampleWaterReflection(time = 0, index = 0, roughness = 0) {
  const t = Number.isFinite(time) ? time : 0;
  const row = Number.isFinite(index) ? index : 0;
  const sea = Number.isFinite(roughness) ? clamp(roughness, 0, 1) : 0;
  const phase = row * 2.399963;
  return {
    offset: Math.sin(t * 1.8 + phase) * (1.2 + sea * 3.8),
    width: 0.55 + (Math.sin(t * 1.1 + phase) + 1) * 0.2,
    alpha: (0.42 + (Math.sin(t * 1.5 + phase) + 1) * 0.29) * (1 - sea * 0.55),
  };
}

export function sampleSeaLife(time, index) {
  const phase = (((time + index * 2.7) % 22) + 22) % 22;
  const visible = phase < 11;
  return {
    visible,
    x: Math.sin(time * 0.18 + index * 1.7) * 34,
    y: Math.cos(time * 0.13 + index) * 12,
    swim: Math.sin(time * 3.1 + index * 2),
    opacity: visible ? Math.min(1, phase / 1.5, (11 - phase) / 1.5) : 0,
  };
}

const SHORE_HABITATS = new Map(
  Object.entries({
    temperate: ["horse", "fox", "deer", "boar"],
    alpine: ["goat", "deer", "fox"],
    tropical: ["boar", "deer"],
    arid: ["horse", "goat"],
    marsh: ["boar", "deer"],
    volcanic: ["goat", "fox"],
  }),
);

export function shoreAnimalProfile(biome = "temperate", index = 0) {
  const id = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  const habitat = SHORE_HABITATS.get(biome) || SHORE_HABITATS.get("temperate");
  const species = habitat[id % habitat.length];
  return {
    species,
    pack: species === "fox" ? 1 : 1 + (id % 3),
    pace: species === "fox" ? 1.2 : species === "boar" ? 0.75 : 1,
  };
}

export function sampleShoreAnimal(time = 0, index = 0) {
  const t = Number.isFinite(time) ? time : 0;
  const id = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  // Walk out, browse, then return. Ease to a stop before changing direction;
  // the gait follows distance travelled, so resting animals keep planted feet.
  const phase = (((t * (0.85 + (id % 3) * 0.06) + id * 5.7) % 32) + 32) % 32;
  const returning = phase >= 16;
  const progress = Math.min(1, (returning ? phase - 16 : phase) / 10);
  const eased = progress * progress * (3 - 2 * progress);
  const distance = 30 * eased;
  const walk = 4 * progress * (1 - progress);
  const grazing = Math.max(0, (returning ? phase - 26 : phase - 10) / 6);
  const graze = Math.sin(grazing * Math.PI) ** 2;
  const stride = (returning ? 30 + distance : distance) * 0.78 + id * 1.9;
  return {
    x: returning ? 15 - distance : distance - 15,
    y: Math.sin((returning ? 1 - eased : eased) * Math.PI) * 3,
    step: Math.sin(stride) * walk,
    facing: returning ? -1 : 1,
    walk,
    graze,
    bob: Math.cos(stride * 2) * walk * 0.22,
    breath: Math.sin(t * 1.6 + id) * 0.12,
    tail: Math.sin(t * 2.1 + id * 2.3) * 0.18,
    legs: [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5].map((offset) => ({
      swing: Math.cos(stride + offset) * walk * 2.4,
      lift: Math.max(0, Math.sin(stride + offset)) * walk * 1.6,
    })),
  };
}

// How far each painted figure reaches from the point between its hooves, in
// its own units before it is mirrored to face west and scaled: every pose
// sampleShoreAnimal produces, with antlers, grazing heads and swinging tails.
// The renderer test checks every painted point against these.
export const SHORE_ANIMAL_REACH = Object.freeze({
  deer: Object.freeze({ left: -16, right: 34, top: -38, bottom: 5 }),
  horse: Object.freeze({ left: -23, right: 29, top: -34, bottom: 5 }),
  goat: Object.freeze({ left: -18, right: 31, top: -36, bottom: 5 }),
  boar: Object.freeze({ left: -21, right: 28, top: -21, bottom: 5 }),
  fox: Object.freeze({ left: -32, right: 24, top: -21, bottom: 7 }),
});

// Where one member of a shore group stands at a moment, how large it is
// painted, and the world rectangle its figure can cover. Later members trail
// down and to the east of the leader, each a little smaller.
export function placeShoreAnimal(animal, member, time) {
  const pose = sampleShoreAnimal(time * animal.pace, animal.index * 3 + member);
  const size = (animal.species === "fox" ? 0.62 : 0.82) * (1 - member * 0.1);
  const x = animal.x + pose.x + member * 28;
  const y = animal.y + pose.y + member * 12;
  const reach = Object.hasOwn(SHORE_ANIMAL_REACH, animal.species)
    ? SHORE_ANIMAL_REACH[animal.species]
    : SHORE_ANIMAL_REACH.deer;
  const back = reach.left * size;
  const front = reach.right * size;
  return {
    member,
    pose,
    size,
    x,
    y,
    left: x + (pose.facing < 0 ? -front : back),
    right: x + (pose.facing < 0 ? -back : front),
    top: y + reach.top * size,
    bottom: y + reach.bottom * size,
  };
}

// Presentation-only motion, sampled in seconds. No simulation state or random
// numbers: a vessel's pose is independent of frame rate and world wrapping.
export function sampleShipMotion({
  time = 0,
  seed = 0,
  roughness = 0,
  windStrength = 0,
  speed = 0,
  anchored = false,
  reducedMotion = false,
  swell = 0,
} = {}) {
  const t = reducedMotion ? 0 : time;
  const sea = clamp(roughness, 0, 1);
  const wind = clamp(windStrength / 0.22, 0, 1);
  const underway = anchored ? 0 : clamp(speed / 150, 0, 1);
  // A building storm arc sends long swells ahead of the front, so the hull
  // starts working before the local sea state actually roughens.
  const arcSwell = clamp(Number.isFinite(swell) ? swell : 0, 0, 1);
  const amplitude = reducedMotion
    ? 0
    : (0.25 + sea * 0.75) * (1 + arcSwell * 0.9) * (anchored ? 0.35 : 1);
  const phase = seed * 2.399963;
  const swellWave = Math.sin(t * 1.65 + phase);
  // One slow pressure envelope drives every wind-sensitive material. Keep it
  // separate from hull swell, so pennants still catch gusts while at anchor.
  const gust = reducedMotion
    ? 0
    : wind *
      (Math.sin(t * 1.1 + phase) * 0.7 + Math.sin(t * 2.3 + phase) * 0.3);
  return {
    heave:
      amplitude *
      (swellWave * 1.6 +
        Math.sin(t * 2.7 + phase) * 0.35 +
        Math.sin(t * 0.55 + phase) * arcSwell * 0.8),
    roll: amplitude * Math.sin(t * 1.4 + phase + 0.7) * 0.075,
    pitch: amplitude * Math.cos(t * 1.65 + phase) * (0.035 + underway * 0.025),
    gust,
    billow: (0.45 + wind * 1.55) * (1 + gust * 0.16),
    flutter: reducedMotion
      ? 0
      : Math.sin(t * 8 + phase) * wind * (0.45 + gust * 0.2),
    spray: wind * (0.55 + gust * 0.35),
    wake: underway,
  };
}

// Scrambling deck crew. Figures hurry between the rail and the mast as a
// squall builds, each appearing one by one and keeping a stable patrol so the
// scramble reads as work rather than jitter. Presentation only: deterministic
// in (time, index, intensity), no simulation state.
export function sampleDeckCrew(time, index, intensity = 0) {
  const t = Number.isFinite(time) ? time : 0;
  const level = clamp(Number.isFinite(intensity) ? intensity : 0, 0, 1);
  const id = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  if (level <= 0.05) return { along: 0, side: 1, step: 0, alpha: 0 };
  const station = -0.3 + (id % 4) * 0.13;
  const patrol = 0.07 + (id % 3) * 0.03;
  const cycle = Math.sin(t * (1.4 + level * 1.6) + id * 1.79);
  return {
    along: station + cycle * patrol,
    side: id % 2 ? 1 : -1,
    step: Math.sin(t * (7 + level * 5) + id * 2.3),
    alpha: clamp((level - 0.12 - id * 0.14) * 1.6, 0, 1),
  };
}

// Newest point first. Resolve every point against its predecessor so a wake
// follows a turn across the first meridian without a line across the chart.
export function buildWakeRibbon(trail, time, worldWidth) {
  const sections = [];
  let previousX = trail[0]?.x ?? 0;
  for (const point of trail) {
    const age = (time - point.time) / 1000;
    const lifetime = (point.lifetime ?? 5000) / 1000;
    if (age < 0 || age >= lifetime) continue;
    const x = nearestWrapped(point.x, previousX, worldWidth);
    previousX = x;
    const strength = Number.isFinite(point.strength)
      ? clamp(point.strength, 0, 1)
      : 1;
    sections.push({
      x,
      y: point.y,
      seed: point.time * 0.001,
      width: (2 + age * 5.5) * (0.45 + strength * 0.55),
      alpha: (1 - age / lifetime) ** 2 * 0.48 * strength,
      ...(point.breakBefore ? { breakBefore: true } : {}),
    });
  }
  return sections;
}
