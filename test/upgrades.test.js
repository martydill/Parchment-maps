import assert from "node:assert/strict";
import test from "node:test";

import { createGameState } from "../src/core/state.js";
import { shipCondition } from "../src/core/operations.js";
import {
  BASE_SHIP_STATS,
  buyOrEquipUpgrade,
  buyOrSelectShipClass,
  calculateShipIdentity,
  calculateShipStats,
  createShipUpgradeState,
  findUpgrade,
  FITTING_PRICE_MULTIPLIER,
  normalizeShipUpgradeState,
  SHIP_CLASSES,
  SHIP_PRICE_MULTIPLIER,
  SHIP_IDENTITIES,
  SHIP_UPGRADES,
  UPGRADE_SLOTS,
  shipClassBuildable,
} from "../src/core/upgrades.js";

test("the catalog provides a baseline and multiple tradeoff choices for every slot", () => {
  const lowerIsBetter = new Set(["inspectionRisk", "windDrift"]);
  assert.equal(UPGRADE_SLOTS.length, 7);
  for (const slot of UPGRADE_SLOTS) {
    assert.ok(SHIP_UPGRADES[slot.id].length >= 3);
    assert.equal(SHIP_UPGRADES[slot.id][0].cost, 0);
    for (const item of SHIP_UPGRADES[slot.id].slice(1)) {
      const effects = Object.entries(item.modifiers);
      assert.ok(
        effects.some(
          ([stat, value]) =>
            (lowerIsBetter.has(stat) && value < 0) ||
            (!lowerIsBetter.has(stat) && value > 0),
        ),
      );
      assert.ok(
        effects.some(
          ([stat, value]) =>
            (lowerIsBetter.has(stat) && value > 0) ||
            (!lowerIsBetter.has(stat) && value < 0),
        ),
      );
    }
  }
});

test("default upgrade state calculates baseline ship statistics", () => {
  assert.deepEqual(
    calculateShipStats(createShipUpgradeState()),
    BASE_SHIP_STATS,
  );
});

test("ship classes provide distinct baseline tradeoffs", () => {
  const state = createShipUpgradeState();
  state.activeClass = "carrack";
  state.ownedClasses.push("carrack");
  const carrack = calculateShipStats(state);
  assert.equal(carrack.holdMax, 30);
  assert.equal(carrack.maxSpeed, 157);
  assert.equal(carrack.waterlineLengthFt, 75);
  assert.ok(Math.abs(carrack.turnRate - 2.36) < 1e-12);
  assert.ok(carrack.stormResistance > 1);

  state.activeClass = "barque";
  const barque = calculateShipStats(state);
  assert.equal(barque.visibilityHeightM, 19);
  assert.equal(barque.waterlineLengthFt, 70);
  assert.equal(barque.holdMax, 15);
  assert.ok(barque.crewComfort > 1);

  assert.equal(Object.keys(SHIP_CLASSES).length, 7);
  assert.ok(
    Object.values(SHIP_CLASSES).every(
      (item) => item.vesselName && item.description,
    ),
  );
});

test("equipped upgrades combine benefits and drawbacks", () => {
  const state = createShipUpgradeState();
  state.equipped.hull = "narrow-hull";
  state.equipped.cargo = "reinforced-hold";
  const stats = calculateShipStats(state);
  assert.equal(stats.holdMax, 21);
  assert.equal(stats.maxSpeed, 187);
  assert.ok(Math.abs(stats.stormResistance - 0.82) < 1e-12);
});

test("three aligned fittings establish a ship identity with another tradeoff", () => {
  const state = createShipUpgradeState();
  state.equipped.hull = "narrow-hull";
  state.equipped.sails = "lateen-sails";
  state.equipped.rudder = "balanced-rudder";
  const identity = calculateShipIdentity(state);
  assert.equal(identity.id, "courier");
  assert.equal(identity.name, "Swift courier");
  assert.equal(identity.score, 3);
  assert.equal(identity.required, 3);
  assert.equal(identity.scores.courier, 3);
  assert.deepEqual(identity.modifiers, SHIP_IDENTITIES.courier.modifiers);

  const stats = calculateShipStats(state);
  assert.equal(stats.maxSpeed, 189);
  assert.equal(stats.accel, 144);
  assert.equal(stats.holdMax, 13);
});

test("mixed fittings remain a general merchantman without identity modifiers", () => {
  const state = createShipUpgradeState();
  state.equipped.hull = "narrow-hull";
  state.equipped.cargo = "reinforced-hold";
  const identity = calculateShipIdentity(state);
  assert.equal(identity.id, null);
  assert.equal(identity.name, "General merchantman");
  assert.equal(identity.score, 1);
  assert.deepEqual(identity.modifiers, {});
  assert.match(identity.description, /three compatible/i);
});

test("identity ties resolve consistently by catalog order", () => {
  const state = createShipUpgradeState();
  state.equipped.hull = "reinforced-hull";
  state.equipped.sails = "towering-sails";
  state.equipped.quarters = "expanded-quarters";
  assert.equal(calculateShipIdentity(state).id, "freighter");
});

test("buying deducts coins while owned upgrades can be refitted for free", () => {
  const game = createGameState();
  game.coins = 300;
  const purchase = buyOrEquipUpgrade(game, "sails", "lateen-sails");
  assert.equal(purchase.ok, true);
  assert.equal(purchase.purchased, true);
  assert.equal(game.coins, 50);
  assert.equal(game.shipUpgrades.equipped.sails, "lateen-sails");

  buyOrEquipUpgrade(game, "sails", "patched-sails");
  const refit = buyOrEquipUpgrade(game, "sails", "lateen-sails");
  assert.equal(refit.purchased, false);
  assert.equal(game.coins, 50);
});

test("fittings cost twice their catalogue price and starter fittings stay free", () => {
  assert.equal(FITTING_PRICE_MULTIPLIER, 2);
  const prices = Object.values(SHIP_UPGRADES).map((slot) =>
    slot.map((item) => item.cost),
  );
  for (const slot of prices) assert.equal(slot[0], 0);
  const paid = prices.flatMap((slot) => slot.slice(1));
  assert.equal(Math.min(...paid), 210);
  assert.equal(Math.max(...paid), 480);
  assert.equal(findUpgrade("culverin-battery").cost, 480);
});

test("purchase failures do not mutate coins or equipment", () => {
  const game = createGameState();
  game.coins = 10;
  const poor = buyOrEquipUpgrade(game, "hull", "reinforced-hull");
  assert.deepEqual(poor, { ok: false, reason: "Not enough crowns." });
  assert.equal(game.coins, 10);
  assert.equal(game.shipUpgrades.equipped.hull, "standard-hull");

  assert.equal(
    buyOrEquipUpgrade(game, "missing", "unknown").reason,
    "Unknown ship fitting.",
  );
});

test("ships are purchased once and owned classes can be selected freely", () => {
  const game = createGameState();
  game.coins = 5700;
  game.operations.components.hull = 57;
  game.operations.components.rudder = 40;
  game.operations.condition = 79;
  const purchase = buyOrSelectShipClass(game, "sloop");
  assert.equal(game.operations.components.hull, 100);
  assert.equal(game.operations.components.rudder, 100);
  assert.equal(game.operations.condition, 100);
  assert.equal(purchase.ok, true);
  assert.equal(purchase.purchased, true);
  assert.equal(game.coins, 240);
  assert.equal(game.shipUpgrades.activeClass, "sloop");
  assert.ok(game.shipUpgrades.ownedClasses.includes("sloop"));

  game.operations.components.hull = 64;
  buyOrSelectShipClass(game, "cutter");
  const selected = buyOrSelectShipClass(game, "sloop");
  assert.equal(selected.ok, true);
  assert.equal(selected.purchased, false);
  // Changing between owned vessels repairs nothing.
  assert.equal(game.operations.components.hull, 64);
  assert.equal(game.coins, 240);
});

test("each owned hull keeps her own wear while laid up in the yard", () => {
  const game = createGameState();
  game.coins = 5700;
  game.operations.components.hull = 57;
  buyOrSelectShipClass(game, "sloop");
  assert.equal(game.operations.components.hull, 100, "the new sloop is sound");
  game.operations.components.hull = 30;
  game.operations.components.rigging = 45;
  // Taking the cutter back out brings back her own wear, not the sloop's.
  buyOrSelectShipClass(game, "cutter");
  assert.equal(game.operations.components.hull, 57);
  assert.equal(game.operations.components.rigging, 100);
  assert.equal(
    game.operations.condition,
    shipCondition(game.operations.components),
  );
  assert.deepEqual(Object.keys(game.shipUpgrades.hullWear), ["sloop"]);
  // The record survives a save and a reload.
  game.shipUpgrades = normalizeShipUpgradeState(
    JSON.parse(JSON.stringify(game.shipUpgrades)),
  );
  buyOrSelectShipClass(game, "sloop");
  assert.equal(game.operations.components.hull, 30);
  assert.equal(game.operations.components.rigging, 45);
  assert.equal(game.shipUpgrades.hullWear.cutter.hull, 57);
  assert.equal(game.shipUpgrades.hullWear.sloop, undefined);
});

test("laid-up hull wear from a save is checked before it is used", () => {
  const state = normalizeShipUpgradeState({
    activeClass: "sloop",
    ownedClasses: ["cutter", "sloop"],
    hullWear: {
      cutter: { hull: 140, rigging: -5, rudder: "bad" },
      sloop: { hull: 10 },
      brig: { hull: 50 },
    },
  });
  // Only owned hulls laid up in the yard keep a record, clamped to 0–100.
  assert.deepEqual(state.hullWear, { cutter: { hull: 100, rigging: 0 } });
  assert.deepEqual(normalizeShipUpgradeState({}).hullWear, {});
  assert.deepEqual(
    normalizeShipUpgradeState({ hullWear: { cutter: null } }).hullWear,
    {},
  );
});

test("ship class changes reject invalid, unaffordable, active, and undersized vessels", () => {
  const game = createGameState();
  game.coins = 10;
  assert.equal(
    buyOrSelectShipClass(game, "unknown").reason,
    "Unknown ship class.",
  );
  assert.equal(
    buyOrSelectShipClass(game, "cutter").reason,
    "That ship is already active.",
  );
  assert.equal(buyOrSelectShipClass(game, "brig").reason, "Not enough crowns.");

  game.coins = 6000;
  const tooSmall = buyOrSelectShipClass(game, "sloop", 18);
  assert.equal(
    tooSmall.reason,
    "She carries 18 cargo; that hold takes 13. Sell or store 5 lots first.",
  );
  assert.equal(game.coins, 6000);
  assert.equal(game.shipUpgrades.ownedClasses.includes("sloop"), false);
});

test("a refit cannot reduce capacity below cargo already aboard", () => {
  const game = createGameState();
  game.coins = 500;
  const result = buyOrEquipUpgrade(game, "cargo", "smugglers-lockers", 18);
  assert.equal(result.ok, false);
  assert.match(
    result.reason,
    /^She carries 18 cargo; that hold takes \d+\. Sell or store \d+ lots? first\.$/,
  );
  assert.equal(game.coins, 500);
  assert.equal(game.shipUpgrades.owned.includes("smugglers-lockers"), false);
});

test("normalization repairs missing and invalid saved upgrade data", () => {
  assert.deepEqual(normalizeShipUpgradeState(null), createShipUpgradeState());
  assert.deepEqual(normalizeShipUpgradeState({}), createShipUpgradeState());
  const normalized = normalizeShipUpgradeState({
    equipped: { hull: "narrow-hull", sails: "not-real" },
    owned: ["narrow-hull", "not-real"],
  });
  assert.equal(normalized.equipped.hull, "narrow-hull");
  assert.equal(normalized.equipped.sails, "patched-sails");
  assert.equal(normalized.owned.includes("not-real"), false);
  assert.equal(normalized.activeClass, "cutter");
  assert.deepEqual(normalized.ownedClasses, ["cutter"]);

  const fleet = normalizeShipUpgradeState({
    activeClass: "barque",
    ownedClasses: ["barque", "brig", "not-real"],
  });
  assert.equal(fleet.activeClass, "barque");
  assert.deepEqual(fleet.ownedClasses, ["barque", "brig"]);
});

test("ship prices are seven times the catalogue base", () => {
  assert.equal(SHIP_PRICE_MULTIPLIER, 7);
  assert.deepEqual(
    Object.fromEntries(
      Object.values(SHIP_CLASSES).map((entry) => [entry.id, entry.cost]),
    ),
    {
      cutter: 0,
      sloop: 5460,
      carrack: 7560,
      barque: 6720,
      brig: 8820,
      dhow: 6300,
      galleon: 12950,
    },
  );
});

test("the ocean galleon tops the line and is laid down only at the captain's shipyard", () => {
  const galleon = SHIP_CLASSES.galleon;
  const others = Object.values(SHIP_CLASSES).filter(
    (item) => item.id !== "galleon",
  );
  assert.ok(others.every((item) => item.cost < galleon.cost));
  assert.equal(galleon.requires, "shipyard");
  assert.equal(galleon.deepDraft, true);
  assert.equal(SHIP_CLASSES.brig.requires, null);
  assert.equal(shipClassBuildable(SHIP_CLASSES.brig), true);
  assert.equal(shipClassBuildable(galleon), false);
  assert.equal(shipClassBuildable(galleon, { shipyard: true }), true);

  const state = createShipUpgradeState();
  state.activeClass = "galleon";
  const stats = calculateShipStats(state);
  state.activeClass = "carrack";
  const carrack = calculateShipStats(state);
  assert.ok(stats.holdMax > carrack.holdMax);
  assert.ok(stats.defense > SHIP_CLASSES.brig.modifiers.defense);

  const game = createGameState();
  game.coins = galleon.cost;
  const refused = buyOrSelectShipClass(game, "galleon", 0);
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /shipyard/);
  assert.equal(game.coins, galleon.cost);
  const bought = buyOrSelectShipClass(game, "galleon", 0, { shipyard: true });
  assert.equal(bought.ok, true);
  assert.equal(game.coins, 0);
  // Once owned she can be selected anywhere.
  buyOrSelectShipClass(game, "cutter", 0);
  assert.equal(buyOrSelectShipClass(game, "galleon", 0).ok, true);
});
