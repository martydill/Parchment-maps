import assert from "node:assert/strict";
import test from "node:test";

import {
  FIRST_DAYS_RAID_SHELTER,
  RAIDER_CHASE_SPEED,
  RAIDER_GIVE_UP_DISTANCE,
  advanceRaider,
  createSeaRaidState,
  earlyRaidShelter,
  maxRaiderStrength,
  normalizeSeaRaidState,
  raidChance,
  rollRaiderStrength,
  spawnRaider,
} from "../src/core/sea-raiders.js";

test("sea raid state restores valid pursuit and repairs older saves", () => {
  assert.deepEqual(normalizeSeaRaidState(undefined), createSeaRaidState());
  assert.deepEqual(normalizeSeaRaidState("bad"), createSeaRaidState());
  assert.deepEqual(normalizeSeaRaidState({ raider: { x: NaN } }), {
    raider: null,
    checkedThisVoyage: false,
    duel: null,
  });
  const state = normalizeSeaRaidState({
    checkedThisVoyage: 1,
    raider: {
      x: 10,
      y: 20,
      angle: 0,
      seed: 7,
      attackStrength: 9,
      mode: "chase",
      discarded: true,
    },
  });
  assert.deepEqual(state, {
    checkedThisVoyage: true,
    raider: {
      x: 10,
      y: 20,
      angle: 0,
      seed: 7,
      attackStrength: 3,
      mode: "chase",
    },
    duel: null,
  });
  assert.equal(
    normalizeSeaRaidState({ raider: { ...state.raider, mode: "lost" } }).raider,
    null,
  );
});

test("wealth and route risk attract raiders while deterrence lowers odds", () => {
  const ordinary = raidChance({ risk: 0.2 });
  assert.ok(raidChance({ risk: 0.34, cargoValue: 100 }) > ordinary);
  assert.ok(raidChance({ risk: 0.2, deterrence: 0.7 }) < ordinary);
  assert.equal(raidChance({ risk: 9, cargoValue: 900 }), 0.7);
  assert.equal(raidChance({ risk: -9 }), 0.08);
});

test("raider appears ahead in open water, including near the map seam", () => {
  const player = { x: 1990, y: 100, angle: 0 };
  const raider = spawnRaider({
    player,
    worldWidth: 2000,
    isOpen: (_x, y) => y > 100,
    seed: 1,
    attackStrength: 7,
  });
  assert.ok(raider.x > 1990);
  assert.ok(raider.y > 100);
  assert.equal(raider.attackStrength, 3);
  assert.equal(raider.mode, "patrol");
  assert.ok(Math.abs(Math.abs(raider.angle) - Math.PI) < 0.2);
  assert.equal(
    spawnRaider({ player, worldWidth: 2000, isOpen: () => false, seed: 1 }),
    null,
  );
});

test("raider can be spotted, catch the player, or be evaded", () => {
  const raider = {
    x: 900,
    y: 100,
    angle: 0,
    seed: 3,
    attackStrength: 2,
    mode: "patrol",
  };
  const base = {
    raider,
    player: { x: 10, y: 100 },
    dt: 0.1,
    worldWidth: 1000,
    sightRange: 200,
    hasSight: true,
    isOpen: () => true,
  };
  const sighting = advanceRaider(base);
  assert.equal(sighting.event, "spotted");
  assert.equal(sighting.raider.mode, "chase");
  assert.ok(sighting.raider.x > raider.x);
  assert.deepEqual(
    advanceRaider({
      ...base,
      raider: sighting.raider,
      player: { x: sighting.raider.x + 10, y: 100 },
    }),
    { raider: null, event: "caught" },
  );
  assert.deepEqual(
    advanceRaider({
      ...base,
      raider: { ...raider, mode: "chase" },
      player: { x: 500, y: 700 },
    }),
    { raider: null, event: "escaped" },
  );
  // Just inside the give-up distance the chase goes on, at chase speed.
  const pressing = advanceRaider({
    ...base,
    worldWidth: 10000,
    raider: { ...raider, x: 0, y: 100, mode: "chase" },
    player: { x: RAIDER_GIVE_UP_DISTANCE - 1, y: 100 },
  });
  assert.equal(pressing.event, null);
  assert.ok(Math.abs(pressing.raider.x - RAIDER_CHASE_SPEED * base.dt) < 1e-9);
});

test("patrols pass by, respect sight, and steer away from land", () => {
  const raider = {
    x: 100,
    y: 100,
    angle: 0,
    seed: 1,
    attackStrength: 1,
    mode: "patrol",
  };
  const base = {
    raider,
    player: { x: 300, y: 100 },
    dt: 1,
    worldWidth: 1000,
    sightRange: 250,
    hasSight: false,
    isOpen: (x) => x <= 105,
  };
  const blocked = advanceRaider(base);
  assert.equal(blocked.event, null);
  assert.equal(blocked.raider.mode, "patrol");
  assert.ok(blocked.raider.x <= 105);
  const cannotAdvance = advanceRaider({
    ...base,
    isOpen: (x) => x > 150 && x < 200,
  });
  assert.equal(cannotAdvance.raider.x, 100);
  assert.deepEqual(advanceRaider({ ...base, player: { x: 700, y: 1400 } }), {
    raider: null,
    event: "passed",
  });
});

test("a broadside duel saved mid-fight survives normalization", () => {
  const state = { player: {}, enemy: {} };
  const stats = { defense: 1, maxSpeed: 175 };
  assert.deepEqual(
    normalizeSeaRaidState({
      duel: { state, attackStrength: 7.5, seed: 12, stats, extra: true },
    }).duel,
    { state, attackStrength: 3, seed: 12, stats },
  );
  assert.equal(
    normalizeSeaRaidState({ duel: { state, seed: 12, stats } }).duel
      .attackStrength,
    1,
  );
  for (const duel of [
    "bad",
    { seed: 1, stats },
    { state: "bad", seed: 1, stats },
    { state, seed: Number.NaN, stats },
    { state, seed: 1 },
    { state, seed: 1, stats: "bad" },
  ])
    assert.equal(normalizeSeaRaidState({ duel }).duel, null);
});

test("raiders grow stronger with the captain's progress", () => {
  assert.equal(maxRaiderStrength(), 1);
  assert.equal(maxRaiderStrength({ day: 7, completedContracts: 3 }), 1);
  assert.equal(maxRaiderStrength({ day: 8 }), 2);
  assert.equal(maxRaiderStrength({ day: 2, completedContracts: 4 }), 2);
  assert.equal(maxRaiderStrength({ day: 16 }), 3);
  assert.equal(maxRaiderStrength({ day: 9, completedContracts: 10 }), 3);
  assert.equal(maxRaiderStrength({ day: "x", completedContracts: null }), 1);
});

test("raider strength rolls stay within the allowed range", () => {
  assert.equal(rollRaiderStrength(0.99, { day: 1 }), 1);
  assert.equal(rollRaiderStrength(0, { day: 10 }), 1);
  assert.equal(rollRaiderStrength(0.6, { day: 10 }), 2);
  assert.equal(rollRaiderStrength(1, { day: 30 }), 3);
  assert.equal(rollRaiderStrength(0.4, { day: 30 }), 2);
  assert.equal(rollRaiderStrength(-1, { day: 30 }), 1);
  assert.equal(rollRaiderStrength(Number.NaN), 1);
});

test("the opening voyages are sheltered from raiders", () => {
  assert.equal(earlyRaidShelter(), 0);
  assert.equal(earlyRaidShelter({ day: 3, completedContracts: 0 }), 0);
  assert.equal(
    earlyRaidShelter({ day: 3, completedContracts: 1 }),
    FIRST_DAYS_RAID_SHELTER,
  );
  assert.equal(earlyRaidShelter({ day: 6, completedContracts: 0 }), 1);
  assert.equal(earlyRaidShelter({ day: 4, graceDays: 4 }), 1);
  assert.equal(earlyRaidShelter({ day: "x", completedContracts: "y" }), 0);
  const ordinary = raidChance({ risk: 0.2 });
  assert.equal(raidChance({ risk: 0.2, shelter: 0 }), 0);
  assert.equal(raidChance({ risk: 0.2, shelter: 0.5 }), ordinary / 2);
  assert.equal(raidChance({ risk: 0.2, shelter: 4 }), ordinary);
  assert.equal(raidChance({ risk: 0.2, shelter: "x" }), 0);
});
