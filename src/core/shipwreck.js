import { normalizeOperationsState, shipCondition } from "./operations.js";
import { createShipIdentity } from "./ship-identity.js";
import {
  SHIP_CLASSES,
  createShipUpgradeState,
  normalizeShipUpgradeState,
} from "./upgrades.js";

// A vessel founders once its hull has nothing left to give. Every other
// component can be shot away and the ship still floats.
export const FOUNDER_HULL = 0;
// Survivors who take over another vessel arrive shaken.
export const SHIPWRECK_MORALE_LOSS = 15;

export function isFoundering(operations) {
  const hull = Number(operations?.components?.hull);
  return Number.isFinite(hull) && hull <= FOUNDER_HULL;
}

// The survivors transfer to the soundest vessel of the fleet: the best
// hull first, then overall condition, then the earliest commissioned.
export function chooseReplacementShip(fleet) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  const afloat = ships.filter((ship) => ship && !isFoundering(ship.operations));
  if (!afloat.length) return null;
  return [...afloat].sort(
    (a, b) =>
      (b.operations?.components?.hull ?? 0) -
        (a.operations?.components?.hull ?? 0) ||
      (b.operations?.condition ?? 0) - (a.operations?.condition ?? 0) ||
      String(a.id).localeCompare(String(b.id)),
  )[0];
}

export function normalizeShipwreckState(value) {
  if (!value || typeof value !== "object") return null;
  const day = Math.max(1, Math.floor(Number(value.day) || 1));
  return {
    day,
    shipName:
      typeof value.shipName === "string" && value.shipName
        ? value.shipName
        : "Your ship",
    cause:
      typeof value.cause === "string" && value.cause
        ? value.cause
        : "She was lost at sea.",
  };
}

// What the captain still owns once the flagship is gone: the hulls laid up
// in the yard, with their wear, and the fittings that were not aboard her.
// The hull under sail and the gear fitted to her go down together.
function survivingShipyard(shipUpgrades) {
  if (!shipUpgrades || typeof shipUpgrades !== "object")
    return { laidUp: [], hullWear: {}, fittings: [] };
  const upgrades = normalizeShipUpgradeState(shipUpgrades);
  const sunk = new Set(Object.values(upgrades.equipped));
  return {
    laidUp: upgrades.ownedClasses.filter((id) => id !== upgrades.activeClass),
    hullWear: upgrades.hullWear,
    fittings: upgrades.owned.filter((id) => !sunk.has(id)),
  };
}

// A hull's soundness from its laid-up wear; one with no record is sound.
function laidUpCondition(wear) {
  return wear && Object.keys(wear).length ? shipCondition(wear) : 100;
}

// Folds the captain's surviving hulls and fittings into the ship that now
// carries the flag. A class she already is replaces the laid-up one.
function withSurvivingShipyard(shipUpgrades, yard) {
  const upgrades = normalizeShipUpgradeState(shipUpgrades);
  for (const id of yard.laidUp)
    if (!upgrades.ownedClasses.includes(id)) upgrades.ownedClasses.push(id);
  for (const id of yard.fittings)
    if (!upgrades.owned.includes(id)) upgrades.owned.push(id);
  return normalizeShipUpgradeState({
    ...upgrades,
    hullWear: { ...yard.hullWear, ...upgrades.hullWear },
  });
}

// Settle a lost flagship. With another vessel in the fleet the captain takes
// command of it; failing that, the soundest hull laid up in the yard, at the
// harbor she last sailed from. With neither the voyage is over and
// `game.shipwreck` records why. The flagship's cargo goes down with her
// either way, as do her hull and the fittings aboard her.
export function resolveShipwreck(game, { day = 1, cause = "" } = {}) {
  const lostName = game?.flagship?.name || "Your ship";
  const wreck = normalizeShipwreckState({ day, shipName: lostName, cause });
  game.cargoLots = [];
  const yard = survivingShipyard(game.shipUpgrades);
  const replacement = chooseReplacementShip(game.fleet);
  if (!replacement) {
    if (yard.laidUp.length) return boardLaidUpHull(game, yard, day, lostName);
    game.shipwreck = wreck;
    return { ended: true, lost: lostName, replacement: null };
  }
  const fleet = game.fleet;
  fleet.ships = fleet.ships.filter((ship) => ship !== replacement);
  for (const [specialistId, shipId] of Object.entries(
    fleet.captainAssignments || {},
  ))
    if (shipId === replacement.id)
      delete fleet.captainAssignments[specialistId];
  game.shipUpgrades = withSurvivingShipyard(replacement.shipUpgrades, yard);
  const operations = normalizeOperationsState(replacement.operations);
  operations.morale = Math.max(0, operations.morale - SHIPWRECK_MORALE_LOSS);
  operations.routePlan = game.operations?.routePlan ?? operations.routePlan;
  game.operations = operations;
  game.flagship = createShipIdentity({ day, name: replacement.name });
  game.shipwreck = null;
  return {
    ended: false,
    lost: lostName,
    replacement: {
      id: replacement.id,
      name: replacement.name,
      x: replacement.x,
      y: replacement.y,
      route: Boolean(replacement.route),
      port:
        replacement.status === "sailing"
          ? null
          : replacement.homePort || replacement.origin || null,
    },
  };
}

// The survivors make their way back to the harbor she last sailed from and
// take out the soundest hull the captain keeps in the yard, with standard
// gear and empty stores.
function boardLaidUpHull(game, yard, day, lostName) {
  const classId = [...yard.laidUp].sort(
    (a, b) =>
      laidUpCondition(yard.hullWear[b]) - laidUpCondition(yard.hullWear[a]),
  )[0];
  const fresh = createShipUpgradeState();
  const hullWear = { ...yard.hullWear };
  const wear = hullWear[classId];
  delete hullWear[classId];
  game.shipUpgrades = withSurvivingShipyard(
    { ...fresh, activeClass: classId, ownedClasses: [classId], hullWear },
    yard,
  );
  const operations = normalizeOperationsState(game.operations);
  for (const key of Object.keys(operations.components))
    operations.components[key] = Number.isFinite(wear?.[key]) ? wear[key] : 100;
  operations.condition = shipCondition(operations.components);
  operations.provisions = 0;
  operations.morale = Math.max(0, operations.morale - SHIPWRECK_MORALE_LOSS);
  game.operations = operations;
  const name = SHIP_CLASSES[classId].vesselName;
  game.flagship = createShipIdentity({ day, name });
  game.shipwreck = null;
  return {
    ended: false,
    lost: lostName,
    replacement: {
      id: null,
      name,
      x: undefined,
      y: undefined,
      route: false,
      port: game.departedFromPort || null,
    },
  };
}
