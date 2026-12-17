import test from "node:test";
import { BIOME_IDS } from "../src/core/biomes.js";
import assert from "node:assert/strict";
import {
  sampleDeckCrew,
  sampleShipMotion,
  buildWakeRibbon,
  coastFaceDepth,
  sampleCoastalBird,
  sampleCreatureAppearance,
  coastalFlockSize,
  sampleLighthouse,
  MAX_LIGHTHOUSE_REACH,
  sampleSeaLife,
  placeShoreAnimal,
  sampleShoreAnimal,
  SHORE_ANIMAL_REACH,
  shoreAnimalProfile,
  sampleWaterReflection,
} from "../src/core/seascape.js";

test("reflection bands move deterministically and lose coherence in rough water", () => {
  const calm = sampleWaterReflection(2, 3, 0);
  assert.deepEqual(sampleWaterReflection(2, 3, 0), calm);
  assert.notDeepEqual(sampleWaterReflection(3, 3, 0), calm);
  assert.notDeepEqual(sampleWaterReflection(2, 4, 0), calm);
  const rough = sampleWaterReflection(2, 3, 1);
  assert.ok(Math.abs(rough.offset) > Math.abs(calm.offset));
  assert.ok(rough.alpha < calm.alpha);
  for (let index = -5; index < 30; index++) {
    for (const sea of [0, 0.5, 1]) {
      const ripple = sampleWaterReflection(index * 0.73, index, sea);
      assert.ok(ripple.width >= 0.55 && ripple.width <= 0.95);
      assert.ok(ripple.alpha > 0 && ripple.alpha <= 1);
      assert.ok(Math.abs(ripple.offset) <= 5);
    }
  }
});

test("reflection samples normalize invalid values and out-of-range weather", () => {
  const still = sampleWaterReflection();
  assert.deepEqual(sampleWaterReflection(NaN, Infinity, NaN), still);
  assert.deepEqual(sampleWaterReflection(0, 0, -10), still);
  assert.deepEqual(
    sampleWaterReflection(0, 0, 10),
    sampleWaterReflection(0, 0, 1),
  );
});

test("coast faces vary by island and keep small satellites low", () => {
  assert.deepEqual(
    Array.from({ length: 6 }, (_, index) => coastFaceDepth(index)),
    [31, 36, 41, 46, 51, 56],
  );
  assert.equal(coastFaceDepth(6), coastFaceDepth(0));
  assert.equal(coastFaceDepth(3, true), 22);
  assert.ok(coastFaceDepth(3, true) < coastFaceDepth(3));
});

test("coastal birds vary in number and formation while circling", () => {
  const still = sampleCoastalBird(0, 2, 0);
  assert.deepEqual(sampleCoastalBird(0, 2, 0), still);
  assert.notDeepEqual(sampleCoastalBird(1, 2, 0), still);
  assert.ok(
    new Set(Array.from({ length: 12 }, (_, index) => coastalFlockSize(index)))
      .size >= 4,
  );
  assert.ok(coastalFlockSize(0) < coastalFlockSize(7));
  for (let time = -30; time <= 30; time += 0.5) {
    for (let flock = 0; flock < 4; flock++) {
      for (let bird = 0; bird < coastalFlockSize(flock); bird++) {
        const pose = sampleCoastalBird(time, flock, bird);
        assert.ok(Object.values(pose).every(Number.isFinite));
        assert.ok(Math.abs(pose.x) <= 85);
        assert.ok(Math.abs(pose.y) <= 32);
        assert.ok(Math.abs(pose.wing) <= 1);
        assert.ok(pose.size >= 6.6 && pose.size <= 8);
      }
    }
  }
  assert.notDeepEqual(sampleCoastalBird(0, 0, 2), sampleCoastalBird(0, 1, 2));
});

test("beacons have stable individual sweep speeds and ranges", () => {
  const first = sampleLighthouse(0, 0);
  assert.deepEqual(sampleLighthouse(0, 0), first);
  assert.notEqual(sampleLighthouse(0, 1).reach, first.reach);
  assert.notEqual(
    sampleLighthouse(1000, 1).angle - sampleLighthouse(0, 1).angle,
    sampleLighthouse(1000, 0).angle - first.angle,
  );
});

test("lighthouse profiles mix open fire, fixed lamps and distinct rotating optics", () => {
  const profiles = Array.from({ length: 32 }, (_, index) =>
    sampleLighthouse(0, index),
  );
  assert.equal(profiles.filter(({ kind }) => kind === "flame").length, 8);
  // Every port's glass is tinted slightly differently, even within a family.
  assert.ok(new Set(profiles.map(({ color }) => color)).size > 24);
  assert.notEqual(profiles[0].color, profiles[8].color);
  assert.ok(profiles.some(({ reach }) => reach < 50));
  assert.ok(profiles.some(({ reach }) => reach > 270));
  assert.ok(profiles.some(({ beamWidth }) => beamWidth > 0.4));
  assert.ok(
    profiles.some(({ beamWidth, beams }) => beams > 0 && beamWidth < 0.05),
  );
  // Optics cast a single beam or an opposed pair, never a star of arms.
  assert.ok(profiles.every(({ beams }) => beams <= 2));
  for (const count of [1, 2])
    assert.ok(profiles.some(({ beams }) => beams === count));
  for (const { beams, beamSpacing } of profiles)
    assert.equal(beamSpacing, beams ? (Math.PI * 2) / beams : 0);
  assert.deepEqual(
    new Set(profiles.map(({ pattern }) => pattern)),
    new Set(["sweep", "steady", "flash", "swing"]),
  );
  assert.deepEqual(
    new Set(profiles.map(({ edge }) => edge)),
    new Set(["even", "soft", "crisp"]),
  );
  assert.ok(profiles.some(({ core }) => core > 0.8));
  assert.ok(profiles.some(({ beams, core }) => beams > 0 && core === 0));
  // Hues span green, red and blue-leaning lights, not only warm whites.
  const channels = profiles.map(({ color }) => color.split(",").map(Number));
  assert.ok(channels.some(([r, g]) => g > r + 35));
  assert.ok(channels.some(([r, g, b]) => r > g + 60 && r > b + 80));
  assert.ok(channels.some(([r, , b]) => b > r + 15));
  // Beam colors stay muted: tinted whites rather than saturated lamps.
  profiles.forEach(({ kind }, index) => {
    if (kind === "flame") return;
    const rgb = channels[index];
    assert.ok(Math.max(...rgb) - Math.min(...rgb) < 130);
    assert.ok(Math.min(...rgb) > 120);
  });
  // Beam widths span from hairline pencils to broad fans.
  const widths = profiles
    .filter(({ beams }) => beams > 0)
    .map(({ beamWidth }) => beamWidth);
  assert.ok(Math.max(...widths) > Math.min(...widths) * 20);
  assert.ok(Math.min(...widths) < 0.02 && Math.max(...widths) > 0.45);
  const rotating = profiles.filter(({ rotationSpeed }) => rotationSpeed !== 0);
  assert.ok(rotating.some(({ rotationSpeed }) => rotationSpeed < 0));
  const speeds = rotating.map(({ rotationSpeed }) => Math.abs(rotationSpeed));
  assert.ok(Math.max(...speeds) > Math.min(...speeds) * 6);
  // Even the same optical family has different proportions at another port.
  assert.notEqual(profiles[0].reach, profiles[8].reach);
  assert.notEqual(profiles[0].beamWidth, profiles[8].beamWidth);
});

test("flashing optics burst in groups and sector lights swing within an arc", () => {
  const flashing = sampleLighthouse(0, 3);
  assert.equal(flashing.pattern, "flash");
  assert.ok(flashing.pulse > 0.99);
  const pulses = Array.from(
    { length: 600 },
    (_, step) => sampleLighthouse(step * 10, 3).pulse,
  );
  assert.ok(Math.min(...pulses) >= 0.22 && Math.max(...pulses) <= 1);
  assert.ok(pulses.filter((pulse) => pulse < 0.25).length > 300);
  // Two separate bursts in the first cycle: peak, trough, peak.
  const bursts = pulses.filter(
    (pulse, step) => step > 0 && pulse > 0.9 && pulses[step - 1] <= 0.9,
  ).length;
  assert.ok(bursts >= 2);
  assert.ok(sampleLighthouse(1000, 3).angle !== flashing.angle);
  for (const index of [0, 2, 4, 7])
    assert.equal(sampleLighthouse(1234, index).pulse, 1);

  const swing = sampleLighthouse(0, 7);
  assert.equal(swing.pattern, "swing");
  assert.equal(swing.rotationSpeed, 0);
  const bearings = Array.from(
    { length: 400 },
    (_, step) => sampleLighthouse(step * 250, 7).angle - swing.angle,
  );
  assert.ok(Math.max(...bearings) > 0.6 && Math.max(...bearings) <= 0.85);
  assert.ok(Math.min(...bearings) < -0.6 && Math.min(...bearings) >= -0.85);
});

test("flames flicker in place and fixed lanterns keep their bearing", () => {
  const fixed = Array.from({ length: 30 }, (_, index) => index).filter(
    (index) => sampleLighthouse(0, index).pattern === "steady",
  );
  assert.deepEqual(fixed, [1, 5, 6, 9, 13, 14, 17, 21, 22, 25, 29]);
  for (const index of fixed) {
    const still = sampleLighthouse(0, index);
    const later = sampleLighthouse(1234, index);
    assert.equal(later.angle, still.angle);
    assert.equal(later.rotationSpeed, 0);
    assert.equal(later.reach, still.reach);
    assert.equal(later.pulse, 1);
    assert.notEqual(later.intensity, still.intensity);
    if (still.kind === "flame") {
      assert.equal(still.beams, 0);
      assert.equal(still.beamWidth, 0);
      assert.notEqual(later.flameHeight, still.flameHeight);
      assert.notEqual(later.sway, still.sway);
      assert.notEqual(later.ember, still.ember);
    } else assert.equal(still.beams, 1);
  }
});

test("lighthouse sampling normalizes invalid inputs and bounds all effects", () => {
  assert.deepEqual(sampleLighthouse(), sampleLighthouse(0, 0));
  assert.deepEqual(sampleLighthouse(NaN, Infinity), sampleLighthouse());
  assert.deepEqual(sampleLighthouse(Infinity, NaN), sampleLighthouse());
  assert.deepEqual(sampleLighthouse(100, -3.9), sampleLighthouse(100, 3));
  for (let index = 0; index < 64; index++) {
    for (const time of [-60000, 0, 250, 1750, 60000]) {
      const sample = sampleLighthouse(time, index);
      assert.deepEqual(sampleLighthouse(time, index), sample);
      const numbers = Object.values(sample).filter(
        (value) => typeof value === "number",
      );
      assert.ok(numbers.every(Number.isFinite));
      assert.ok(sample.reach > 0 && sample.reach < MAX_LIGHTHOUSE_REACH);
      assert.ok(sample.glowRadius * 1.8 < MAX_LIGHTHOUSE_REACH);
      assert.ok(sample.intensity >= 0.76 && sample.intensity <= 1.04);
      assert.ok(sample.flameHeight > 6 && sample.flameHeight < 14);
      assert.ok(Math.abs(sample.sway) <= 1.5);
      assert.ok(sample.ember >= 0 && sample.ember < 1);
      assert.ok(sample.pulse >= 0.22 && sample.pulse <= 1);
      assert.ok(/^\d+,\d+,\d+$/.test(sample.color));
      assert.ok(sample.beamWidth * 1.3 < Math.PI / 4);
    }
  }
});

test("sea life and shore animals move deterministically within their locations", () => {
  assert.equal(sampleSeaLife(0, 0).visible, true);
  assert.equal(sampleSeaLife(15, 0).visible, false);
  assert.equal(sampleSeaLife(15, 0).opacity, 0);
  assert.equal(sampleSeaLife(22, 0).visible, sampleSeaLife(0, 0).visible);
  assert.ok(sampleSeaLife(0.5, 0).opacity > 0);
  assert.ok(sampleSeaLife(10.5, 0).opacity > 0);
  for (let index = 0; index < 8; index++) {
    for (let time = -30; time < 30; time += 0.5) {
      const sea = sampleSeaLife(time, index);
      const shore = sampleShoreAnimal(time, index);
      assert.ok(Math.abs(sea.x) <= 34 && Math.abs(sea.y) <= 12);
      assert.ok(sea.opacity >= 0 && sea.opacity <= 1);
      assert.ok(Math.abs(shore.x) <= 15 && Math.abs(shore.y) <= 4);
      assert.ok([-1, 1].includes(shore.facing));
      assert.ok(Math.abs(shore.step) <= 1);
    }
  }
});

test("shore group members trail their leader and bound the figures they paint", () => {
  const facings = new Set();
  for (const species of [
    "deer",
    "horse",
    "goat",
    "boar",
    "fox",
    "unknown",
    "constructor",
  ]) {
    const reach = Object.hasOwn(SHORE_ANIMAL_REACH, species)
      ? SHORE_ANIMAL_REACH[species]
      : SHORE_ANIMAL_REACH.deer;
    const animal = { x: 120, y: -40, index: 5, pace: 0.75, species };
    for (let member = 0; member < 3; member++)
      for (let time = -3; time < 45; time += 0.7) {
        const figure = placeShoreAnimal(animal, member, time);
        const pose = sampleShoreAnimal(time * 0.75, 15 + member);
        const size = (species === "fox" ? 0.62 : 0.82) * (1 - member * 0.1);
        assert.deepEqual(figure.pose, pose);
        assert.equal(figure.member, member);
        assert.equal(figure.size, size);
        assert.equal(figure.x, 120 + pose.x + member * 28);
        assert.equal(figure.y, -40 + pose.y + member * 12);
        // A figure facing west is the eastward one mirrored about its hooves.
        const [back, front] =
          pose.facing > 0
            ? [figure.x - figure.left, figure.right - figure.x]
            : [figure.right - figure.x, figure.x - figure.left];
        assert.ok(Math.abs(back + reach.left * size) < 1e-9);
        assert.ok(Math.abs(front - reach.right * size) < 1e-9);
        assert.ok(Math.abs(figure.top - figure.y - reach.top * size) < 1e-9);
        assert.ok(
          Math.abs(figure.bottom - figure.y - reach.bottom * size) < 1e-9,
        );
        facings.add(pose.facing);
      }
  }
  assert.deepEqual([...facings].sort(), [-1, 1]);
  for (const reach of Object.values(SHORE_ANIMAL_REACH)) {
    assert.ok(reach.left < 0 && reach.right > 0);
    assert.ok(reach.top < 0 && reach.bottom > 0);
  }
});

test("wildlife habitats include five species with solitary foxes and different paces", () => {
  const species = new Set();
  for (const biome of BIOME_IDS) {
    for (let index = 0; index < 12; index++) {
      const profile = shoreAnimalProfile(biome, index);
      species.add(profile.species);
      assert.deepEqual(shoreAnimalProfile(biome, index), profile);
      assert.ok(profile.pack >= 1 && profile.pack <= 3);
      assert.ok(profile.pace >= 0.75 && profile.pace <= 1.2);
      if (profile.species === "fox") assert.equal(profile.pack, 1);
    }
  }
  assert.deepEqual([...species].sort(), [
    "boar",
    "deer",
    "fox",
    "goat",
    "horse",
  ]);
  assert.equal(shoreAnimalProfile("alpine", 0).species, "goat");
  assert.equal(shoreAnimalProfile("marsh", 0).species, "boar");
  assert.equal(shoreAnimalProfile("tropical", 0).species, "boar");
  assert.equal(shoreAnimalProfile("arid", 0).species, "horse");
  assert.ok(
    shoreAnimalProfile("temperate", 3).pace <
      shoreAnimalProfile("temperate", 1).pace,
  );
  assert.deepEqual(shoreAnimalProfile("unknown", 0), shoreAnimalProfile());
  assert.deepEqual(shoreAnimalProfile(undefined, NaN), shoreAnimalProfile());
  assert.deepEqual(
    shoreAnimalProfile(undefined, Infinity),
    shoreAnimalProfile(),
  );
  assert.deepEqual(
    shoreAnimalProfile("alpine", -2.9),
    shoreAnimalProfile("alpine", 2),
  );
});

test("shore animals pause to graze with planted feet and ease into their return", () => {
  const atPhase = (phase) => sampleShoreAnimal(phase / 0.85, 0);
  const resting = atPhase(13);
  assert.equal(resting.walk, 0);
  assert.equal(resting.graze, 1);
  assert.equal(resting.x, 15);
  assert.deepEqual(resting.legs, atPhase(14).legs);
  assert.equal(atPhase(5).facing, 1);
  assert.equal(atPhase(21).facing, -1);
  assert.equal(atPhase(29).graze, 1);
  assert.equal(atPhase(29).x, -15);
  const walking = atPhase(5);
  assert.equal(walking.walk, 1);
  assert.equal(walking.graze, 0);
  assert.ok(new Set(walking.legs.map(({ swing }) => swing)).size === 4);
  for (const boundary of [0, 10, 16, 26, 32]) {
    const before = atPhase(boundary - 0.001);
    const after = atPhase(boundary + 0.001);
    assert.ok(Math.abs(after.x - before.x) < 0.001);
    assert.ok(Math.abs(after.y - before.y) < 0.001);
    assert.ok(before.walk < 0.001 && after.walk < 0.001);
    assert.ok(before.graze < 0.001 && after.graze < 0.001);
  }
});

test("shore poses are deterministic, finite and bounded across cycles and invalid inputs", () => {
  assert.deepEqual(sampleShoreAnimal(), sampleShoreAnimal(0, 0));
  assert.deepEqual(sampleShoreAnimal(NaN, Infinity), sampleShoreAnimal());
  assert.deepEqual(sampleShoreAnimal(Infinity, NaN), sampleShoreAnimal());
  assert.deepEqual(sampleShoreAnimal(12, -3.9), sampleShoreAnimal(12, 3));
  assert.notDeepEqual(sampleShoreAnimal(4, 1), sampleShoreAnimal(4, 2));
  for (let index = 0; index < 12; index++) {
    for (let time = -80; time <= 80; time += 0.25) {
      const pose = sampleShoreAnimal(time, index);
      assert.deepEqual(pose, sampleShoreAnimal(time, index));
      assert.ok(Math.abs(pose.x) <= 15 && Math.abs(pose.y) <= 3);
      assert.ok(pose.walk >= 0 && pose.walk <= 1);
      assert.ok(pose.graze >= 0 && pose.graze <= 1);
      assert.ok(Math.abs(pose.bob) <= 0.22);
      assert.ok(Math.abs(pose.tail) <= 0.18);
      assert.ok(Math.abs(pose.breath) <= 0.12);
      for (const value of Object.values(pose).filter(
        (v) => typeof v === "number",
      ))
        assert.ok(Number.isFinite(value));
      for (const leg of pose.legs) {
        assert.ok(Math.abs(leg.swing) <= 2.4);
        assert.ok(leg.lift >= 0 && leg.lift <= 1.6);
      }
    }
  }
});

test("creatures surface briefly on a repeatable staggered cycle", () => {
  const first = sampleCreatureAppearance(0, 0);
  assert.ok(first.rise > 0 && first.rise <= 1);
  assert.deepEqual(sampleCreatureAppearance(18000, 0), first);
  assert.deepEqual(sampleCreatureAppearance(-18000, 0), first);
  assert.equal(sampleCreatureAppearance(4000, 0).rise, 0);
  assert.notEqual(sampleCreatureAppearance(0, 1).phase, first.phase);
  for (let time = -18000; time <= 18000; time += 250)
    assert.ok(sampleCreatureAppearance(time, 2).rise >= 0);
});

test("ship motion is deterministic, bounded and independent of frame rate", () => {
  assert.deepEqual(sampleShipMotion(), sampleShipMotion({ time: 0 }));
  for (let time = 0; time < 60; time += 0.25) {
    const options = {
      time,
      seed: 4,
      roughness: 1,
      windStrength: 0.22,
      speed: 150,
    };
    const pose = sampleShipMotion(options);
    assert.deepEqual(pose, sampleShipMotion(options));
    assert.ok(Object.values(pose).every(Number.isFinite));
    assert.ok(Math.abs(pose.heave) <= 1.95);
    assert.ok(Math.abs(pose.roll) <= 0.075);
    assert.ok(Math.abs(pose.pitch) <= 0.06);
    assert.ok(pose.billow >= 1.64 && pose.billow <= 2.36);
    assert.equal(pose.wake, 1);
  }
});

test("rough weather increases motion, while an anchored ship has no wake", () => {
  const options = { time: 2, speed: 100, windStrength: 0.1 };
  const calm = sampleShipMotion(options);
  const storm = sampleShipMotion({ ...options, roughness: 1 });
  const anchored = sampleShipMotion({
    ...options,
    roughness: 1,
    anchored: true,
  });
  assert.ok(Math.abs(storm.roll) > Math.abs(calm.roll));
  assert.ok(Math.abs(storm.heave) > Math.abs(calm.heave));
  assert.ok(Math.abs(anchored.heave) < Math.abs(storm.heave));
  assert.equal(anchored.wake, 0);
  assert.notDeepEqual(sampleShipMotion({ ...options, seed: 1 }), calm);
});

test("one gust envelope coordinates billow, flutter amplitude and spray", () => {
  const wind = 0.7;
  for (let time = 0; time < 30; time += 0.2) {
    const pose = sampleShipMotion({ time, windStrength: wind * 0.22 });
    assert.ok(Math.abs(pose.gust) <= wind);
    assert.equal(pose.billow, (0.45 + wind * 1.55) * (1 + pose.gust * 0.16));
    assert.equal(pose.spray, wind * (0.55 + pose.gust * 0.35));
    assert.equal(
      pose.flutter,
      Math.sin(time * 8) * wind * (0.45 + pose.gust * 0.2),
    );
    const anchored = sampleShipMotion({
      time,
      windStrength: wind * 0.22,
      anchored: true,
      speed: 150,
    });
    assert.equal(anchored.gust, pose.gust);
    assert.equal(anchored.billow, pose.billow);
    assert.equal(anchored.flutter, pose.flutter);
    assert.equal(anchored.spray, pose.spray);
    assert.equal(anchored.wake, 0);
  }
  const still = sampleShipMotion({
    time: 7,
    windStrength: 0.22,
    reducedMotion: true,
  });
  assert.equal(still.gust, 0);
  assert.equal(still.flutter, 0);
  assert.equal(still.spray, 0.55);
  const calm = sampleShipMotion({ time: 7, windStrength: 0 });
  assert.equal(Math.abs(calm.gust), 0);
  assert.equal(Math.abs(calm.flutter), 0);
  assert.equal(calm.spray, 0);
});

test("reduced motion freezes the model and cloth at every time and seed", () => {
  const options = {
    seed: 7,
    roughness: 1,
    windStrength: 0.22,
    speed: 90,
    reducedMotion: true,
  };
  const still = sampleShipMotion(options);
  assert.deepEqual(still, sampleShipMotion({ ...options, time: 99 }));
  for (const key of ["heave", "roll", "pitch", "flutter"])
    assert.equal(Math.abs(still[key]), 0);
  assert.equal(still.billow, 2);
  assert.equal(still.wake, 0.6);
});

test("motion clamps excessive and negative environmental inputs", () => {
  assert.deepEqual(
    sampleShipMotion({ roughness: -2, speed: -100, windStrength: -1 }),
    sampleShipMotion(),
  );
  assert.deepEqual(
    sampleShipMotion({ roughness: 5, speed: 1000, windStrength: 10 }),
    sampleShipMotion({ roughness: 1, speed: 150, windStrength: 0.22 }),
  );
});

test("wake expands and fades, discarding expired and future samples", () => {
  const trail = [
    { x: 15, y: 10, time: 10000 },
    { x: 12, y: 11, time: 9000 },
    { x: 9, y: 12, time: 6000 },
    { x: 6, y: 13, time: 5000 },
    { x: 3, y: 14, time: 11000 },
  ];
  const original = structuredClone(trail);
  const wake = buildWakeRibbon(trail, 10000, 1000);
  assert.equal(wake.length, 3);
  assert.equal(wake[0].width, 2);
  assert.equal(wake[0].alpha, 0.48);
  for (let i = 1; i < wake.length; i++) {
    assert.ok(wake[i].width > wake[i - 1].width);
    assert.ok(wake[i].alpha < wake[i - 1].alpha);
    assert.equal(wake[i].y, trail[i].y);
  }
  assert.deepEqual(trail, original);
  assert.deepEqual(buildWakeRibbon([], 10000, 1000), []);
});

test("wake follows turns through either world seam, including later cycles", () => {
  for (const [coordinates, expected] of [
    [
      [2, 998, 993],
      [2, -2, -7],
    ],
    [
      [998, 2, 7],
      [998, 1002, 1007],
    ],
    [
      [2002, 1998, 1993],
      [2002, 1998, 1993],
    ],
  ]) {
    const trail = coordinates.map((x, i) => ({
      x,
      y: i * 2,
      time: 10000 - i * 100,
    }));
    assert.deepEqual(
      buildWakeRibbon(trail, 10000, 1000).map(({ x }) => x),
      expected,
    );
  }
});

test("wake width and foam strength follow vessel speed with safe defaults", () => {
  const trail = [
    { x: 10, y: 0, time: 10000, strength: 1 },
    { x: 8, y: 0, time: 9000, strength: 0.5 },
    { x: 6, y: 0, time: 8000, strength: -1 },
    { x: 4, y: 0, time: 7000, strength: 2 },
    { x: 2, y: 0, time: 6000, strength: Number.NaN },
  ];
  const sections = buildWakeRibbon(trail, 10000, 100);
  assert.equal(sections[0].width, 2);
  assert.deepEqual(
    sections.map(({ seed }) => seed),
    [10, 9, 8, 7, 6],
  );
  assert.ok(sections[1].width < (2 + 5.5) * 1);
  assert.ok(sections[1].alpha < 0.48);
  assert.equal(sections[2].alpha, 0);
  // A surging hull's wake widens up to 1.3× strength but grows no brighter.
  assert.equal(sections[3].width, (2 + 3 * 5.5) * (0.45 + 1.3 * 0.55));
  assert.ok(sections[3].alpha <= 0.48);
  assert.equal(sections[4].width, 2 + 4 * 5.5);
  assert.ok(sections.every(({ width, alpha }) => width > 0 && alpha >= 0));
});

test("storm arc swell deepens the hull's heave without changing its phase", () => {
  const calm = sampleShipMotion({ time: 4.2, seed: 3, roughness: 0.2 });
  const swelly = sampleShipMotion({
    time: 4.2,
    seed: 3,
    roughness: 0.2,
    swell: 1,
  });
  assert.ok(Math.abs(swelly.heave) > Math.abs(calm.heave));
  assert.ok(swelly.roll !== calm.roll || swelly.pitch !== calm.pitch);
  // The long swell component keeps its own slower period, visible as a
  // different heave at a moment the short waves return to the same phase.
  const later = sampleShipMotion({ time: 7.4, seed: 3, roughness: 0.2 });
  const laterSwell = sampleShipMotion({
    time: 7.4,
    seed: 3,
    roughness: 0.2,
    swell: 1,
  });
  assert.ok(Math.abs(laterSwell.heave - later.heave) > 0.01);
  // Swell never reverses direction or misbehaves out of range.
  for (const swell of [-3, NaN, 12]) {
    const clamped = sampleShipMotion({ time: 1, swell });
    assert.ok(Number.isFinite(clamped.heave));
    assert.ok(Math.abs(clamped.heave) <= 4.4);
  }
  assert.equal(sampleShipMotion({ swell: 1, reducedMotion: true }).heave, 0);
});

test("deck crew appear one by one as the scramble intensifies", () => {
  const idle = sampleDeckCrew(10, 0, 0);
  assert.equal(idle.alpha, 0);
  const first = sampleDeckCrew(10, 0, 0.6);
  const last = sampleDeckCrew(10, 4, 0.6);
  assert.ok(first.alpha > 0);
  assert.equal(last.alpha, 0, "the fifth hand waits for a full squall");
  const all = sampleDeckCrew(10, 4, 1);
  assert.ok(all.alpha > 0);
  for (let index = 0; index < 6; index++) {
    const pose = sampleDeckCrew(12.5, index, 1);
    assert.ok(pose.alpha > 0 && pose.alpha <= 1);
    assert.ok(Math.abs(pose.along) < 0.5);
    assert.ok(Math.abs(pose.step) <= 1);
    assert.deepEqual(sampleDeckCrew(12.5, index, 1), pose);
    assert.notDeepEqual(sampleDeckCrew(13.5, index, 1), pose);
  }
  assert.equal(sampleDeckCrew(NaN, -3, NaN).alpha, 0);
});
