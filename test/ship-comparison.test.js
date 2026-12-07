import assert from "node:assert/strict";
import test from "node:test";
import {
  compareShipStats,
  formatStatChange,
} from "../src/core/ship-comparison.js";
import {
  BASE_SHIP_STATS,
  SHIP_CLASSES,
  calculateShipStats,
  createShipUpgradeState,
} from "../src/core/upgrades.js";

const statsFor = (activeClass) =>
  calculateShipStats({ ...createShipUpgradeState(), activeClass });

test("a faster, smaller hull reads better on speed and worse on hold", () => {
  const rows = compareShipStats(
    statsFor("cutter"),
    statsFor("sloop"),
    Object.keys(SHIP_CLASSES.sloop.modifiers),
  );
  const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));
  assert.deepEqual(Object.keys(byKey), [
    "holdMax",
    "maxSpeed",
    "accel",
    "turnRate",
    "waterlineLengthFt",
  ]);
  assert.equal(byKey.holdMax.outcome, "worse");
  assert.equal(byKey.holdMax.current, "18");
  assert.equal(byKey.holdMax.next, "13");
  assert.equal(byKey.maxSpeed.outcome, "better");
  assert.match(byKey.maxSpeed.next, / kn$/);
  assert.equal(byKey.turnRate.next, "2.94");
  assert.equal(byKey.waterlineLengthFt.next, "50 ft");
});

test("lower drift and inspection risk count as improvements", () => {
  const current = { ...BASE_SHIP_STATS };
  const candidate = { ...current, windDrift: 0.8, inspectionRisk: 1.2 };
  const rows = compareShipStats(current, candidate, [
    "windDrift",
    "inspectionRisk",
  ]);
  const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));
  assert.equal(byKey.windDrift.outcome, "better");
  assert.equal(byKey.windDrift.next, "80%");
  assert.equal(byKey.inspectionRisk.outcome, "worse");
  assert.equal(byKey.inspectionRisk.next, "120%");
});

test("hold and speed always appear and unchanged rows read as same", () => {
  const stats = statsFor("cutter");
  const rows = compareShipStats(stats, stats);
  assert.deepEqual(
    rows.map((row) => [row.key, row.outcome]),
    [
      ["holdMax", "same"],
      ["maxSpeed", "same"],
    ],
  );
});

test("changes too small to display are not colored", () => {
  const rows = compareShipStats(
    { ...BASE_SHIP_STATS },
    { ...BASE_SHIP_STATS, holdMax: 18.2, defense: 0.3 },
    ["defense", "unknownStat"],
  );
  assert.deepEqual(
    rows.map((row) => [row.key, row.outcome]),
    [
      ["holdMax", "same"],
      ["maxSpeed", "same"],
      ["defense", "same"],
    ],
  );
});

test("missing statistics are read as zero", () => {
  const [hold] = compareShipStats(undefined, { holdMax: 4 });
  assert.equal(hold.current, "0");
  assert.equal(hold.outcome, "better");
  const rows = compareShipStats({}, {}, [
    "accel",
    "visibilityHeightM",
    "stormResistance",
    "crewComfort",
  ]);
  assert.deepEqual(
    rows.map((row) => row.current),
    ["0", "0.0 kn", "0", "0 m", "0%", "0%"],
  );
});

test("fitting changes read in the units the captain sees", () => {
  assert.match(formatStatChange("maxSpeed", 22), /^\+\d+(\.\d)? kn top speed$/);
  assert.match(formatStatChange("maxSpeed", -22), /^-\d+(\.\d)? kn top speed$/);
  assert.equal(
    formatStatChange("stormResistance", -0.18),
    "-18% storm resistance",
  );
  assert.equal(formatStatChange("crewComfort", 0.18), "+18% crew comfort");
  assert.equal(formatStatChange("windDrift", -0.12), "-12% wind drift");
  assert.equal(
    formatStatChange("inspectionRisk", 0.14),
    "+14% inspection risk",
  );
  assert.equal(formatStatChange("holdMax", 6), "+6 hold");
  assert.equal(formatStatChange("accel", -14), "-14 acceleration");
  assert.equal(formatStatChange("turnRate", 0.24), "+0.24 turning");
  assert.equal(formatStatChange("waterlineLengthFt", 30), "+30 ft waterline");
  assert.equal(formatStatChange("visibilityHeightM", 4), "+4 m lookout height");
  assert.equal(formatStatChange("defense", 2), "+2 defense");
  assert.equal(formatStatChange("mystery", 3), "+3 mystery");
  assert.equal(formatStatChange("mystery", "x"), "0 mystery");
});
