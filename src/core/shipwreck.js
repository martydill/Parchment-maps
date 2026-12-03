import { normalizeOperationsState } from "./operations.js";
import { createShipIdentity } from "./ship-identity.js";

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

// Settle a lost flagship. With another vessel in the fleet the captain takes
// command of it; otherwise the voyage is over and `game.shipwreck` records
// why. The flagship's cargo goes down with her either way.
export function resolveShipwreck(game, { day = 1, cause = "" } = {}) {
  const lostName = game?.flagship?.name || "Your ship";
  const wreck = normalizeShipwreckState({ day, shipName: lostName, cause });
  game.cargoLots = [];
  const replacement = chooseReplacementShip(game.fleet);
  if (!replacement) {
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
  game.shipUpgrades = replacement.shipUpgrades;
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
