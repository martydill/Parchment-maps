import assert from "node:assert/strict";
import test from "node:test";

import {
  createMaritimeHazardState,
  currentAtPosition,
  courseLegHazard,
  hazardAhead,
  markHazardEncounter,
  normalizeMaritimeHazardState,
  resolveUnderwayHazard,
  roughSeaAtPosition,
  shoalAtPosition,
  shouldTriggerStorm,
  stormCycle,
} from "../src/core/maritime-hazards.js";

test("maritime hazard state normalizes legacy and malformed saves", () => {
  assert.deepEqual(
    normalizeMaritimeHazardState(null),
    createMaritimeHazardState(),
  );
  assert.deepEqual(
    normalizeMaritimeHazardState("bad"),
    createMaritimeHazardState(),
  );
  assert.deepEqual(
    normalizeMaritimeHazardState({
      lastStormCycle: 2.8,
      lastStormDay: 9.7,
      lastShoalDistance: 140.5,
      encounters: -3,
    }),
    {
      lastStormCycle: 2,
      lastStormDay: 9,
      lastShoalDistance: 140.5,
      encounters: 0,
    },
  );
  assert.deepEqual(
    normalizeMaritimeHazardState({}),
    createMaritimeHazardState(),
  );
});

test("rough sea exposure follows visible zones across the world seam", () => {
  const seas = [
    { x: 990, y: 100, rx: 80, ry: 40, strength: 1.2 },
    { x: 15, y: 100, rx: 20, ry: 20 },
  ];
  assert.deepEqual(roughSeaAtPosition({ x: 10, y: 100 }, seas, 1000), {
    index: 0,
    exposure: 0.75,
    strength: 1.2,
  });
  assert.equal(roughSeaAtPosition({ x: 400, y: 400 }, seas, 1000), null);
});

test("lookouts warn about the first hazard on the current heading", () => {
  const options = {
    position: { x: 0, y: 100 },
    heading: 0,
    distance: 200,
    shoals: [[160, 100, 30, 30, "Needle Bank"]],
    roughSeas: [{ x: 90, y: 100, rx: 40, ry: 40 }],
    worldWidth: 1000,
  };
  assert.deepEqual(hazardAhead(options), {
    type: "storm",
    name: "Squall waters",
    distance: 75,
  });
  assert.deepEqual(hazardAhead({ ...options, roughSeas: [] }), {
    type: "shoal",
    name: "Needle Bank",
    distance: 150,
  });
  assert.equal(hazardAhead({ ...options, heading: Math.PI }), null);
});

test("slowing or steering clear avoids underway damage", () => {
  assert.equal(
    resolveUnderwayHazard({ type: "shoal", exposure: 0.9, speed: 45 }),
    null,
  );
  assert.equal(
    resolveUnderwayHazard({ type: "shoal", exposure: 0.39, speed: 175 }),
    null,
  );
  assert.equal(
    resolveUnderwayHazard({ type: "storm", exposure: 0.9, speed: 95 }),
    null,
  );
  assert.equal(
    resolveUnderwayHazard({ type: "storm", exposure: 0.54, speed: 175 }),
    null,
  );
  assert.equal(
    resolveUnderwayHazard({ type: "unknown", exposure: 1, speed: 175 }),
    null,
  );
  const grounded = resolveUnderwayHazard({
    type: "shoal",
    exposure: 0.9,
    speed: 130,
  });
  assert.ok(grounded.componentDamage.hull > 0);
  assert.ok(grounded.componentDamage.rudder > 0);
  assert.ok(grounded.speedMultiplier < 1);
  const squall = resolveUnderwayHazard({
    type: "storm",
    exposure: 0.8,
    speed: 150,
    stormResistance: 1.4,
    seamanship: 0.5,
  });
  assert.ok(squall.componentDamage.rigging > 0);
  assert.ok(squall.speedMultiplier < 1);
});

test("currents blend nearby vectors and wrap across the world seam", () => {
  const currents = [
    [990, 100, 0, "East Stream"],
    [100, 100, Math.PI / 2, "North Drift"],
  ];
  const result = currentAtPosition({ x: 10, y: 100 }, currents, 1000, 200);
  assert.ok(result.x > 0);
  assert.ok(result.y > 0);
  assert.equal(result.label, "East Stream");
  assert.deepEqual(currentAtPosition({ x: 500, y: 500 }, currents, 1000, 50), {
    x: 0,
    y: 0,
    strength: 0,
    label: null,
  });
});

test("currents act to the edge of their reach on either axis, and no further", () => {
  const currents = [[500, 500, 0, "Stream"]];
  const at = (x, y) => currentAtPosition({ x, y }, currents, 1000, 100);
  // Just inside the reach along each axis, and across the seam.
  assert.ok(at(500, 400.001).strength > 0);
  assert.ok(at(599.999, 500).strength > 0);
  assert.ok(at(500, 599.999).label === "Stream");
  const seam = currentAtPosition(
    { x: 50, y: 500 },
    [[960, 500, 0, "Seam"]],
    1000,
    100,
  );
  assert.equal(seam.label, "Seam");
  // At the reach and past it, on one axis or diagonally inside the box.
  for (const [x, y] of [
    [500, 400],
    [600, 500],
    [500, 601.5],
    [398, 500],
    [575, 575],
  ])
    assert.deepEqual(at(x, y), { x: 0, y: 0, strength: 0, label: null });
});

test("shoal exposure uses elliptical bounds and wrapped longitude", () => {
  const shoals = [
    [990, 100, 40, 20, "Seam Bank"],
    [300, 300, 30, 30, null],
  ];
  const seam = shoalAtPosition({ x: 10, y: 100 }, shoals, 1000);
  assert.equal(seam.name, "Seam Bank");
  assert.equal(seam.exposure, 0.5);
  assert.equal(
    shoalAtPosition({ x: 300, y: 300 }, shoals, 1000).name,
    "Unmarked shallows",
  );
  assert.equal(shoalAtPosition({ x: 500, y: 500 }, shoals, 1000), null);
  const overlapping = shoalAtPosition(
    { x: 100, y: 100 },
    [
      [110, 100, 40, 40, "Outer Bank"],
      [100, 100, 20, 20, "Inner Bank"],
      [115, 100, 40, 40, "Lesser Bank"],
    ],
    1000,
  );
  assert.equal(overlapping.name, "Inner Bank");
});

test("storms trigger once per sufficiently rough weather cycle", () => {
  assert.equal(stormCycle(1, 0), 0);
  // A six-watch day advances the cycle as six of the original days did.
  assert.equal(stormCycle(2, 400), 1);
  assert.equal(stormCycle(4, 400), 5);
  assert.equal(
    shouldTriggerStorm(createMaritimeHazardState(), {
      day: 1,
      voyageDistance: 0,
      roughness: 0.6,
    }),
    true,
  );
  assert.equal(
    shouldTriggerStorm(
      { lastStormCycle: 0, lastStormDay: -10 },
      {
        day: 1,
        voyageDistance: 0,
        roughness: 0.6,
      },
    ),
    false,
  );
  assert.equal(
    shouldTriggerStorm(
      { lastStormCycle: -1, lastStormDay: 1 },
      {
        // Within the one-day cooldown (three watches, rounded up).
        day: 1,
        voyageDistance: 0,
        roughness: 0.6,
      },
    ),
    false,
  );
  assert.equal(
    shouldTriggerStorm(createMaritimeHazardState(), {
      day: 1,
      voyageDistance: 0,
      roughness: 0.5,
    }),
    false,
  );
});

test("hazard encounters update the matching persistent cooldown", () => {
  const storm = markHazardEncounter(createMaritimeHazardState(), {
    type: "storm",
    cycle: 3,
    voyageDistance: 400,
    day: 12,
  });
  assert.deepEqual(storm, {
    lastStormCycle: 3,
    lastStormDay: 12,
    lastShoalDistance: -1_000_000_000,
    encounters: 1,
  });
  assert.deepEqual(
    markHazardEncounter(storm, {
      type: "shoal",
      cycle: 4,
      voyageDistance: 700,
    }),
    {
      lastStormCycle: 3,
      lastStormDay: 12,
      lastShoalDistance: 700,
      encounters: 2,
    },
  );
});

test("course legs report the first charted shoal or squall along them", () => {
  const shoals = [[500, 100, 40, 30, "Whispering Sand"]];
  const roughSeas = [{ x: 300, y: 100, rx: 50, ry: 50 }];
  const east = { position: { x: 0, y: 100 }, heading: 0, worldWidth: 2000 };
  assert.deepEqual(
    courseLegHazard({ ...east, distance: 1000, shoals }).name,
    "Whispering Sand",
  );
  assert.equal(
    courseLegHazard({ ...east, distance: 1000, shoals, roughSeas }).type,
    "storm",
  );
  assert.equal(courseLegHazard({ ...east, distance: 300, shoals }), null);
  assert.equal(
    courseLegHazard({ ...east, heading: Math.PI / 2, distance: 1000, shoals }),
    null,
  );
  // A zero-length leg samples only where the ship is.
  assert.equal(
    courseLegHazard({
      position: { x: 500, y: 100 },
      heading: 0,
      distance: "bad",
      shoals,
      worldWidth: 2000,
    }).distance,
    0,
  );
});
