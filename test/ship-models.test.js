import test from "node:test";
import assert from "node:assert/strict";
import {
  getShipModelProfile,
  SHIP_MODEL_IDS,
  SHIP_MODEL_PROFILES,
  timberShades,
} from "../src/core/ship-models.js";

test("every ship class has a distinct, immutable 3D rig and hull profile", () => {
  assert.deepEqual(SHIP_MODEL_IDS, [
    "cutter",
    "sloop",
    "carrack",
    "barque",
    "brig",
    "dhow",
    "indiaman",
  ]);
  for (const id of SHIP_MODEL_IDS) {
    const profile = SHIP_MODEL_PROFILES[id];
    assert.ok(profile.length > 0);
    assert.ok(profile.beam > 0);
    assert.ok(profile.masts.length > 0);
    assert.ok(Object.isFrozen(profile));
    assert.ok(Object.isFrozen(profile.masts));
    assert.ok(profile.masts.every(Object.isFrozen));
    assert.equal(getShipModelProfile(id), profile);
  }
  assert.notEqual(
    SHIP_MODEL_PROFILES.carrack.length,
    SHIP_MODEL_PROFILES.sloop.length,
  );
  assert.equal(SHIP_MODEL_PROFILES.dhow.outrigger, true);
  assert.equal(SHIP_MODEL_PROFILES.brig.guns, true);
});

test("unknown ship classes choose a stable seeded profile with safe fallback", () => {
  assert.equal(
    getShipModelProfile("unknown", 3),
    getShipModelProfile("unknown", 3),
  );
  assert.equal(getShipModelProfile("unknown", 0), SHIP_MODEL_PROFILES.cutter);
  assert.equal(getShipModelProfile("unknown", -1), SHIP_MODEL_PROFILES.sloop);
  assert.equal(
    getShipModelProfile("unknown", Number.NaN),
    SHIP_MODEL_PROFILES.cutter,
  );
  assert.equal(
    getShipModelProfile("unknown", Infinity),
    SHIP_MODEL_PROFILES.cutter,
  );
});

test("each ship class has its own frozen timber, canvas, and bulwark livery", () => {
  const keys = ["bottom", "topside", "sheer", "deck", "bulwark", "cap", "sail"];
  for (const id of SHIP_MODEL_IDS) {
    const { livery, bulwark } = SHIP_MODEL_PROFILES[id];
    assert.ok(Object.isFrozen(livery), id);
    assert.ok(Object.isFrozen(livery.cabin), id);
    for (const key of keys) assert.match(livery[key], /^#[0-9a-f]{6}$/, id);
    assert.match(livery.cabin.top, /^#[0-9a-f]{6}$/, id);
    assert.match(livery.cabin.side, /^#[0-9a-f]{6}$/, id);
    assert.ok(bulwark > 0.4 && bulwark < 1.5, id);
  }
  // No two classes share a topside-deck-sail combination.
  const signatures = SHIP_MODEL_IDS.map((id) => {
    const { livery } = SHIP_MODEL_PROFILES[id];
    return `${livery.topside}${livery.deck}${livery.sail}`;
  });
  assert.equal(new Set(signatures).size, SHIP_MODEL_IDS.length);
  for (const key of ["topside", "deck", "sail"])
    assert.ok(
      new Set(SHIP_MODEL_IDS.map((id) => SHIP_MODEL_PROFILES[id].livery[key]))
        .size >= 5,
      key,
    );
  assert.equal(SHIP_MODEL_PROFILES.carrack.forecastle, true);
  assert.ok(
    SHIP_MODEL_PROFILES.carrack.bulwark > SHIP_MODEL_PROFILES.sloop.bulwark,
  );
});

test("timber shades vary around one pigment and clamp each channel", () => {
  const shades = timberShades("#806040");
  assert.equal(shades.length, 5);
  assert.equal(shades[0], "#806040");
  assert.equal(new Set(shades).size, 5);
  assert.ok(Object.isFrozen(shades));
  for (const shade of shades) assert.match(shade, /^#[0-9a-f]{6}$/);
  // A narrower spread keeps every plank closer to the base pigment.
  const channel = (hex) => Number.parseInt(hex.slice(1, 3), 16);
  const range = (list) =>
    Math.max(...list.map(channel)) - Math.min(...list.map(channel));
  assert.ok(range(timberShades("#806040", 0.4)) < range(shades));
  assert.deepEqual(timberShades("#806040", 0), Array(5).fill("#806040"));
  assert.ok(timberShades("#ffffff").every((shade) => shade.length === 7));
  assert.equal(timberShades("#ffffff")[3], "#ffffff");
  assert.deepEqual(timberShades("rgb(1,2,3)"), ["rgb(1,2,3)"]);
});
