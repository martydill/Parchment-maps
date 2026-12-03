import assert from "node:assert/strict";
import test from "node:test";

import {
  FOUNDER_HULL,
  SHIPWRECK_MORALE_LOSS,
  chooseReplacementShip,
  isFoundering,
  normalizeShipwreckState,
  resolveShipwreck,
} from "../src/core/shipwreck.js";
import { createOperationsState } from "../src/core/operations.js";

function operations(hull, extra = {}) {
  const ops = createOperationsState();
  ops.components.hull = hull;
  return Object.assign(ops, extra);
}

function fleetShip(id, hull, extra = {}) {
  return {
    id,
    name: `Vessel ${id}`,
    classId: "cutter",
    shipUpgrades: { activeClass: "cutter", ownedClasses: ["cutter"] },
    operations: operations(hull),
    x: 120,
    y: 340,
    route: { legs: [] },
    status: "sailing",
    homePort: "Mirelune",
    origin: "Kavren Quay",
    ...extra,
  };
}

test("a ship founders only once her hull is gone", () => {
  assert.equal(FOUNDER_HULL, 0);
  assert.equal(isFoundering(operations(0)), true);
  assert.equal(isFoundering(operations(-3)), true);
  assert.equal(isFoundering(operations(1)), false);
  assert.equal(isFoundering(operations(Number.NaN)), false);
  assert.equal(isFoundering({}), false);
  assert.equal(isFoundering(null), false);
});

test("the soundest fleet vessel is chosen to take the flag", () => {
  assert.equal(chooseReplacementShip(null), null);
  assert.equal(chooseReplacementShip({ ships: "nope" }), null);
  assert.equal(chooseReplacementShip({ ships: [] }), null);
  assert.equal(
    chooseReplacementShip({ ships: [fleetShip("F1", 0), null] }),
    null,
  );
  const weak = fleetShip("F1", 40);
  const strong = fleetShip("F2", 90);
  assert.equal(chooseReplacementShip({ ships: [weak, strong] }), strong);
  // Equal hulls fall back to overall condition, then the earliest id.
  const worn = fleetShip("F3", 90);
  worn.operations.condition = 60;
  assert.equal(chooseReplacementShip({ ships: [worn, strong] }), strong);
  const twin = fleetShip("F0", 90);
  assert.equal(chooseReplacementShip({ ships: [strong, twin] }), twin);
  const bare = { id: "F9" };
  const other = { id: "F8" };
  assert.equal(chooseReplacementShip({ ships: [bare, other] }), other);
});

test("shipwreck records normalize from older or damaged saves", () => {
  assert.equal(normalizeShipwreckState(undefined), null);
  assert.equal(normalizeShipwreckState("sunk"), null);
  assert.deepEqual(normalizeShipwreckState({}), {
    day: 1,
    shipName: "Your ship",
    cause: "She was lost at sea.",
  });
  assert.deepEqual(
    normalizeShipwreckState({
      day: 12.7,
      shipName: "Gull",
      cause: "Holed by raiders.",
    }),
    { day: 12, shipName: "Gull", cause: "Holed by raiders." },
  );
  assert.equal(normalizeShipwreckState({ day: -4 }).day, 1);
});

test("losing the last ship ends the voyage and sinks her cargo", () => {
  const game = {
    flagship: { name: "Gull" },
    cargoLots: [{ key: "silk" }],
    fleet: { ships: [] },
    operations: operations(0),
  };
  const result = resolveShipwreck(game, { day: 9, cause: "Holed." });
  assert.deepEqual(result, { ended: true, lost: "Gull", replacement: null });
  assert.deepEqual(game.cargoLots, []);
  assert.deepEqual(game.shipwreck, {
    day: 9,
    shipName: "Gull",
    cause: "Holed.",
  });
  // A game without a fleet or a named flagship still ends cleanly.
  const bare = {};
  assert.equal(resolveShipwreck(bare).ended, true);
  assert.equal(bare.shipwreck.shipName, "Your ship");
});

test("with another vessel the captain takes command of it", () => {
  const sailing = fleetShip("F2", 80);
  const laidUp = fleetShip("F3", 70, { status: "laidUp", route: null });
  const game = {
    flagship: { name: "Gull" },
    cargoLots: [{ key: "silk" }],
    operations: operations(0, { routePlan: "fast" }),
    fleet: {
      ships: [sailing, laidUp],
      captainAssignments: { gunner: "F2", factor: "F3" },
    },
  };
  const result = resolveShipwreck(game, { day: 14, cause: "Storm." });
  assert.equal(result.ended, false);
  assert.equal(result.lost, "Gull");
  assert.deepEqual(result.replacement, {
    id: "F2",
    name: "Vessel F2",
    x: 120,
    y: 340,
    route: true,
    port: null,
  });
  assert.deepEqual(game.fleet.ships, [laidUp]);
  assert.deepEqual(game.fleet.captainAssignments, { factor: "F3" });
  assert.equal(game.shipUpgrades, sailing.shipUpgrades);
  assert.equal(game.operations.components.hull, 80);
  assert.equal(game.operations.morale, 75 - SHIPWRECK_MORALE_LOSS);
  assert.equal(game.operations.routePlan, "fast");
  assert.equal(game.flagship.name, "Vessel F2");
  assert.equal(game.shipwreck, null);
  assert.deepEqual(game.cargoLots, []);

  // A vessel laid up in harbor is boarded at her home port, or her origin.
  game.operations = operations(0);
  game.operations.morale = 5;
  delete game.operations.routePlan;
  const next = resolveShipwreck(game, { day: 15 });
  assert.equal(next.replacement.port, "Mirelune");
  assert.equal(next.replacement.route, false);
  assert.equal(game.operations.morale, 75 - SHIPWRECK_MORALE_LOSS);
  assert.equal(game.fleet.ships.length, 0);

  const orphan = {
    operations: null,
    fleet: {
      ships: [fleetShip("F4", 50, { status: "repairing", homePort: null })],
    },
  };
  assert.equal(resolveShipwreck(orphan).replacement.port, "Kavren Quay");
  orphan.operations = operations(0);
  orphan.fleet.ships = [
    fleetShip("F5", 50, { status: "laidUp", homePort: null, origin: null }),
  ];
  assert.equal(resolveShipwreck(orphan).replacement.port, null);
});
