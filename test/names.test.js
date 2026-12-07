import assert from "node:assert/strict";
import test from "node:test";
import {
  generateFleetShipName,
  isletName,
  ISLET_KINDS,
  ISLET_WORDS,
  FLEET_NAME_PREFIXES,
  FLEET_NAME_NOUNS,
  merchantShipName,
  RESERVED_SHIP_NAMES,
  restoredMerchantShipName,
  RIVAL_SHIP_NAMES,
} from "../src/names.js";

test("generateFleetShipName returns an Adjective Noun pair drawn from the banks", () => {
  const name = generateFleetShipName(0, []);
  const [prefix, noun] = name.split(" ");
  assert.ok(
    FLEET_NAME_PREFIXES.includes(prefix),
    `${prefix} is a known prefix`,
  );
  assert.ok(FLEET_NAME_NOUNS.includes(noun), `${noun} is a known noun`);
});

test("generateFleetShipName is deterministic for a fixed seed", () => {
  assert.equal(generateFleetShipName(123, []), generateFleetShipName(123, []));
});

test("different seeds can yield different names", () => {
  const names = new Set(
    [0, 1, 2, 3, 4].map((seed) => generateFleetShipName(seed, [])),
  );
  assert.ok(names.size > 1);
});

test("generateFleetShipName skips any name passed in the avoid list", () => {
  const first = generateFleetShipName(7, []);
  const second = generateFleetShipName(7, [first]);
  assert.notEqual(first, second);
});

test("generateFleetShipName keeps names unique as a fleet grows", () => {
  const taken = [];
  for (let seed = 0; seed < 60; seed += 1) {
    taken.push(generateFleetShipName(seed, taken));
  }
  assert.equal(new Set(taken).size, taken.length);
});

test("the reserved roster is a non-empty list of already-taken ship names", () => {
  assert.ok(RESERVED_SHIP_NAMES.length > 0);
  for (const name of RESERVED_SHIP_NAMES) {
    assert.equal(typeof name, "string");
    assert.ok(name.length > 0);
  }
});

test("the rival roster is distinct and never overlaps generated fleet names", () => {
  assert.equal(new Set(RIVAL_SHIP_NAMES).size, RIVAL_SHIP_NAMES.length);
  for (const name of RIVAL_SHIP_NAMES.slice(9))
    assert.ok(!FLEET_NAME_PREFIXES.includes(name.split(" ")[0]), name);
  for (const name of RIVAL_SHIP_NAMES)
    assert.ok(RESERVED_SHIP_NAMES.includes(name), name);
});

test("merchantShipName gives every lane of a large map a distinct name", () => {
  const names = Array.from({ length: 34 }, (_, lane) => merchantShipName(lane));
  assert.equal(new Set(names).size, 34);
  assert.ok(names.every((name) => !/\d/.test(name)));
  assert.equal(merchantShipName(0), RIVAL_SHIP_NAMES[0]);
  assert.equal(merchantShipName(-3), RIVAL_SHIP_NAMES[0]);
  assert.equal(merchantShipName("x"), RIVAL_SHIP_NAMES[0]);
  const laps = RIVAL_SHIP_NAMES.length;
  assert.equal(merchantShipName(laps), `${RIVAL_SHIP_NAMES[0]} 2`);
});

test("restoredMerchantShipName migrates old numbered names and keeps others", () => {
  assert.equal(
    restoredMerchantShipName("Amber Heron 2", 9),
    merchantShipName(9),
  );
  assert.equal(
    restoredMerchantShipName("Reed Swan 2", 17),
    merchantShipName(17),
  );
  assert.equal(restoredMerchantShipName("Amber Heron", 0), "Amber Heron");
  // A name that does not match the old formula for its lane is left alone.
  assert.equal(restoredMerchantShipName("Amber Heron 2", 3), "Amber Heron 2");
  assert.equal(restoredMerchantShipName("Custom Name", 12), "Custom Name");
  assert.equal(restoredMerchantShipName(undefined, 12), merchantShipName(12));
  assert.equal(restoredMerchantShipName("", 2.7), merchantShipName(2));
});

test("islet names read as places and stay distinct", () => {
  const names = Array.from({ length: 200 }, (_, index) => isletName(index));
  assert.equal(new Set(names).size, names.length);
  for (const name of names) assert.doesNotMatch(name, /\d/);
  assert.equal(isletName(0), `${ISLET_WORDS[0]} ${ISLET_KINDS[0]}`);
  assert.equal(isletName(-4), isletName(0));
  assert.equal(isletName("x"), isletName(0));
  assert.match(isletName(ISLET_WORDS.length * ISLET_KINDS.length), /^Outer /);
});
