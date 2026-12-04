import test from "node:test";
import assert from "node:assert/strict";
import {
  harborDevelopment,
  harborHasBeacon,
  harborProfile,
} from "../src/core/harbors.js";
import { ports } from "../src/world-data.js";
import { PORT_NAMES } from "../src/names.js";

test("every named harbor has a stable architectural identity", () => {
  const kinds = new Set();
  for (const name of Object.values(PORT_NAMES)) {
    const profile = harborProfile(name);
    assert.ok(profile);
    assert.equal(harborProfile(name), profile);
    assert.ok(Object.isFrozen(profile));
    assert.ok(Number.isInteger(profile.variant));
    kinds.add(profile.kind);
  }
  assert.equal(kinds.size, 11);
  assert.equal(harborProfile("Unknown"), null);
  assert.equal(harborProfile(), null);
  assert.equal(harborProfile(PORT_NAMES.velquorin).kind, "canals");
  assert.equal(harborProfile(PORT_NAMES.mirelune).kind, "marsh");
  assert.notEqual(
    harborProfile(PORT_NAMES.velquorin).variant,
    harborProfile(PORT_NAMES.verdigate).variant,
  );
});

test("harbor development defaults safely for older evolution callers", () => {
  const expected = {
    level: 1,
    crisis: false,
    scar: null,
    dredged: false,
    shipyard: false,
    tradingPost: false,
    docks: 1,
    cargo: 4,
    workers: 5,
    boats: 2,
    warehouses: false,
    cranes: false,
    foundries: false,
    fortifications: false,
  };
  assert.deepEqual(harborDevelopment(), expected);
  for (const level of [undefined, NaN, Infinity, "3"])
    assert.deepEqual(harborDevelopment({ level }), expected);
  assert.notEqual(harborDevelopment(), harborDevelopment());
});

test("prosperity increases docks, freight and activity with bounded levels", () => {
  const poor = harborDevelopment({ level: -10 });
  const rich = harborDevelopment({ level: 100 });
  assert.equal(poor.level, 0);
  assert.equal(rich.level, 3);
  assert.equal(harborDevelopment({ level: 2.9 }).level, 2);
  for (const channel of ["docks", "cargo", "workers", "boats"])
    assert.ok(rich[channel] > poor[channel]);
  for (const channel of ["warehouses", "cranes", "fortifications"])
    assert.equal(rich[channel], true);
  assert.equal(rich.foundries, false);
});

test("investment remains visible during crises but harbor activity contracts", () => {
  const input = {
    level: 0,
    warehouses: true,
    cranes: true,
    foundries: true,
    fortifications: true,
    crisis: true,
  };
  const development = harborDevelopment(input);
  assert.equal(development.cargo, 1);
  assert.equal(development.workers, 2);
  assert.equal(development.boats, 1);
  for (const channel of ["warehouses", "cranes", "foundries", "fortifications"])
    assert.equal(development[channel], true);
  assert.equal(input.level, 0);
});

test("an unresolved crisis scar marks the harbor and contracts activity", () => {
  for (const scar of ["strike", "quarantine", "collapse"]) {
    const development = harborDevelopment({ level: 2, scar });
    assert.equal(development.scar, scar);
    assert.equal(development.crisis, true);
    assert.equal(development.workers, 2);
  }
  assert.equal(harborDevelopment({ scar: "flood" }).scar, null);
  assert.equal(harborDevelopment({ scar: "flood" }).crisis, false);
});

test("only a few ports keep a night beacon", () => {
  const lit = ports.filter((port) => harborHasBeacon(port.name));
  assert.deepEqual(lit.map((port) => port.name).sort(), [
    PORT_NAMES.eoswatch,
    PORT_NAMES.mirravel,
    PORT_NAMES.pearlspirel,
    PORT_NAMES.veyrgloam,
  ]);
  assert.equal(harborHasBeacon(PORT_NAMES.velquorin), false);
  assert.equal(harborHasBeacon("Unknown"), false);
  assert.equal(harborHasBeacon(), false);
});

test("captain-funded harbor works add berths, craft, cranes and warehouses", () => {
  const plain = harborDevelopment({ level: 1 });
  const worked = harborDevelopment({
    level: 1,
    dredged: true,
    shipyard: true,
    tradingPost: true,
  });
  assert.equal(worked.docks, plain.docks + 1);
  assert.equal(worked.boats, plain.boats + 3);
  assert.equal(worked.workers, plain.workers + 2);
  assert.equal(worked.cranes, true);
  assert.equal(worked.warehouses, true);
  assert.equal(
    harborDevelopment({ level: 1, dredged: true, crisis: true }).boats,
    1,
  );
  assert.equal(harborDevelopment({ dredged: "yes" }).dredged, false);
});
