import assert from "node:assert/strict";
import test from "node:test";
import { DEBUG_DAMAGE_PRESETS } from "../src/data/debug-presets.js";
import { calculateShipStats, SHIP_CLASSES } from "../src/core/upgrades.js";
import { createShipCondition } from "../src/game/ship-condition.js";
import { createFixture } from "./helpers/game-fixture.js";

function setup({ contractCargo = 0, watches = 4, roughness = 0.2 } = {}) {
  const fixture = createFixture();
  let time = 1000;
  const condition = createShipCondition({
    ...fixture,
    contractCargoCount: () => contractCargo,
    currentWeather: () => ({ roughness }),
    settledVoyageWatches: () => watches,
    now: () => time,
  });
  return {
    ...fixture,
    condition,
    advance: (ms) => (time += ms),
  };
}

test("applyShipUpgrades copies the derated stats onto the ship and sight", () => {
  const { condition, game, ship, visibility } = setup();
  visibility.lastRadius = 50;
  const stats = condition.applyShipUpgrades();
  assert.equal(game.holdMax, stats.holdMax);
  assert.equal(ship.maxSpeed, stats.maxSpeed);
  assert.equal(ship.accel, stats.accel);
  assert.equal(ship.turnRate, stats.turnRate);
  assert.equal(visibility.eyeHeightM, stats.visibilityHeightM);
  assert.equal(visibility.horizonKm, 3.57 * Math.sqrt(stats.visibilityHeightM));
  assert.equal(visibility.lastRadius, -1);
});

test("worn rigging and rudder slow and stiffen the ship", () => {
  const { condition, game } = setup();
  const sound = condition.operationalShipStats();
  game.operations.components.rigging = 10;
  game.operations.components.rudder = 10;
  const worn = condition.operationalShipStats();
  assert.ok(worn.maxSpeed < sound.maxSpeed);
  assert.ok(worn.turnRate < sound.turnRate);
  const base = calculateShipStats(game.shipUpgrades);
  assert.equal(sound.holdMax, base.holdMax, "hold space is never derated");
});

test("debug damage presets override the damage picture and hull readout", () => {
  const { condition, session } = setup();
  const sound = condition.shipDamageState();
  session.debugDamagePreset = DEBUG_DAMAGE_PRESETS.critical;
  assert.notDeepEqual(condition.shipDamageState(), sound);
  assert.equal(condition.hullConditionReadout(), 6);
  session.debugDamagePreset = DEBUG_DAMAGE_PRESETS.patched;
  assert.ok(condition.shipDamageState());
});

test("passage wear grows with distance and rough weather", () => {
  const calm = setup({ roughness: 0.05 }).condition;
  const rough = setup({ roughness: 0.95 }).condition;
  const short = calm.passageWear(100, 2);
  const long = calm.passageWear(2000, 2);
  const stormy = rough.passageWear(2000, 2);
  const provisions = (result) => result.operations.operations.provisions;
  assert.ok(provisions(long) <= provisions(short));
  assert.ok(stormy.roughness > long.roughness);
  assert.ok(
    stormy.operations.operations.components.hull <=
      long.operations.operations.components.hull,
  );
});

test("the hull readout previews the passage's wear only while underway", () => {
  const { condition, game, session, advance } = setup({ roughness: 1 });
  game.operations.components.hull = 80;
  assert.equal(condition.hullConditionReadout(), 80, "not departed");
  game.departedFromPort = "Somewhere";
  game.voyageDistance = condition.PASSAGE_SETTLE_DISTANCE;
  assert.equal(condition.hullConditionReadout(), 80, "too short to settle");
  game.voyageDistance = 40000;
  const atSea = condition.hullConditionReadout();
  assert.ok(atSea < 80, "a long stormy passage wears the hull");
  // The projection is sampled, not recomputed every frame.
  game.voyageDistance = 100;
  assert.equal(condition.hullConditionReadout(), atSea);
  advance(500);
  assert.ok(condition.hullConditionReadout() > atSea, "resampled");
  session.currentPort = { name: "Somewhere" };
  game.voyageDistance = 40000;
  advance(500);
  assert.equal(condition.hullConditionReadout(), 80, "docked: settled already");
});

test("damage taken mid-sample refreshes the passage projection at once", () => {
  const { condition, game } = setup({ roughness: 1 });
  game.operations.components.hull = 100;
  game.departedFromPort = "Somewhere";
  game.voyageDistance = 40000;
  const before = condition.hullConditionReadout();
  // A duel settles its damage onto the hull; the HUD must not keep showing
  // the cached pre-fight projection for the rest of the sample window.
  game.operations.components.hull = 70;
  const after = condition.hullConditionReadout();
  assert.ok(
    after < before - 20,
    `expected the drop to show (${before} → ${after})`,
  );
});

test("hull lost in a duel shows before it is applied", () => {
  const { condition, game, session } = setup();
  game.operations.components.hull = 90;
  session.broadside = { player: { maxHull: 100, hull: 70 } };
  assert.equal(condition.hullConditionReadout(), 60);
  session.broadside = { player: { maxHull: 100, hull: 0 } };
  assert.equal(condition.hullConditionReadout(), 0, "never below zero");
  game.operations.components.hull = undefined;
  session.broadside = null;
  assert.equal(condition.hullConditionReadout(), 0);
});

test("active class, hold capacity and cargo count follow the upgrades", () => {
  const { condition, game } = setup({ contractCargo: 3 });
  assert.equal(
    condition.activeShipClass(),
    SHIP_CLASSES[game.shipUpgrades.activeClass],
  );
  game.holdMax = 40;
  const open = condition.cargoCapacities();
  game.shipUpgrades.equipped.cargo = "smugglers-lockers";
  const lockers = condition.cargoCapacities();
  assert.notDeepEqual(lockers, open);
  game.cargo.silk = 5;
  assert.ok(condition.cargoCount() >= 8, "goods plus commission cargo");
});

test("stores are previewed only on a passage under way", () => {
  const { condition, game, ship, session } = setup({ watches: 20 });
  assert.equal(condition.seaProvisionStatus(), null, "not departed");
  game.departedFromPort = "Somewhere";
  assert.equal(condition.seaProvisionStatus(), null, "still anchored");
  ship.anchored = false;
  const status = condition.seaProvisionStatus();
  assert.ok(status && typeof status === "object");
  session.currentPort = { name: "Somewhere" };
  assert.equal(condition.seaProvisionStatus(), null, "docked");
});

test("short rations take morale at sea, and landfall does not charge them twice", () => {
  let watches = 1;
  const fixture = createFixture();
  const condition = createShipCondition({
    ...fixture,
    contractCargoCount: () => 0,
    currentWeather: () => ({ roughness: 0 }),
    settledVoyageWatches: () => watches,
    now: () => 0,
  });
  const { game, ship } = fixture;
  Object.assign(game.operations, { provisions: 0, morale: 75 });
  // Docked or anchored, nothing is eaten and nothing is charged.
  assert.equal(condition.chargeSeaHunger(), 0);
  game.departedFromPort = "Somewhere";
  ship.anchored = false;
  const first = condition.chargeSeaHunger();
  assert.ok(first > 0);
  assert.equal(game.operations.morale, 75 - first);
  assert.equal(game.operations.hungerCharged, first);
  // The same watch charges nothing more; the next one does.
  assert.equal(condition.chargeSeaHunger(), 0);
  watches = 2;
  const second = condition.chargeSeaHunger();
  assert.ok(second > 0);
  const atSea = game.operations.morale;
  assert.equal(atSea, 75 - first - second);

  // Landfall settles the passage's other strains but not the hunger again.
  const fed = condition.passageWear(400, 2).operations;
  game.operations.hungerCharged = 0;
  const unfed = condition.passageWear(400, 2).operations;
  assert.equal(fed.operations.hungerCharged, 0);
  assert.ok(unfed.operations.morale > 0);
  assert.equal(fed.operations.morale - unfed.operations.morale, first + second);
});

test("the hull warning threshold is twenty percent", () => {
  assert.equal(setup().condition.HULL_CRITICAL, 20);
});
