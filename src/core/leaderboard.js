import { LEGACY_PATHS } from "./legacies.js";

// The hall of fame keeps the best voyages across games. It lives in its own
// storage key so starting a new voyage, which clears the save, keeps it.
export const LEADERBOARD_LIMIT = 20;

export const LEADERBOARD_OUTCOMES = Object.freeze({
  foundered: "Foundered",
  legacy: "Legacy fulfilled",
  retired: "Retired",
});

// Renown weighs a voyage's whole record rather than its purse alone, so a
// captain who built a fleet or fulfilled a legacy outranks one who hoarded.
export const RENOWN_WEIGHTS = Object.freeze({
  coin: 1,
  ship: 1000,
  contract: 50,
  discovery: 100,
  port: 25,
  pirate: 75,
  quest: 150,
  legacy: 5000,
});

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function text(value, fallback, limit = 60) {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, limit)
    : fallback;
}

export function calculateRenown(entry) {
  const w = RENOWN_WEIGHTS;
  return (
    count(entry?.coins) * w.coin +
    count(entry?.ships) * w.ship +
    count(entry?.contracts) * w.contract +
    count(entry?.discoveries) * w.discovery +
    count(entry?.ports) * w.port +
    count(entry?.pirates) * w.pirate +
    count(entry?.quests) * w.quest +
    (entry?.legacy ? w.legacy : 0)
  );
}

// The vessels under the captain's command: the flagship, unless she has
// foundered with nothing to replace her, and every fleet ship.
export function shipsInCommand(game) {
  const fleet = Array.isArray(game?.fleet?.ships) ? game.fleet.ships.length : 0;
  return fleet + (game?.shipwreck ? 0 : 1);
}

// Summarize a finished voyage. `voyageId` ties repeat recordings of the same
// voyage (a legacy fulfilled, then the ship later lost) to one entry.
export function createLeaderboardEntry(game = {}, options = {}) {
  const outcome = LEADERBOARD_OUTCOMES[options.outcome]
    ? options.outcome
    : "retired";
  const legacyPath =
    game.legacy?.capstoneComplete && LEGACY_PATHS[game.legacy.selected];
  const entry = {
    voyageId: text(options.voyageId ?? game.voyageId, "", 80),
    outcome,
    shipName: text(
      game.shipwreck?.shipName ?? game.flagship?.name,
      "Your ship",
    ),
    day: Math.max(1, count(game.day)),
    coins: count(game.coins),
    ships: shipsInCommand(game),
    contracts: count(game.completedContracts),
    discoveries: Object.keys(game.discoveries?.found || {}).length,
    ports: Array.isArray(game.quests?.visitedPorts)
      ? game.quests.visitedPorts.length
      : 0,
    pirates: count(game.legacyProgress?.piratesRepelled),
    quests: Array.isArray(game.quests?.completed)
      ? game.quests.completed.length
      : 0,
    legacy: legacyPath ? legacyPath.name : null,
    cause: text(options.cause ?? game.shipwreck?.cause, "", 160),
    endedAt: text(options.endedAt, "", 40),
  };
  entry.renown = calculateRenown(entry);
  return entry;
}

export function normalizeLeaderboardEntry(value) {
  if (!value || typeof value !== "object") return null;
  const entry = {
    voyageId: text(value.voyageId, "", 80),
    outcome: LEADERBOARD_OUTCOMES[value.outcome] ? value.outcome : "retired",
    shipName: text(value.shipName, "Your ship"),
    day: Math.max(1, count(value.day)),
    coins: count(value.coins),
    ships: count(value.ships),
    contracts: count(value.contracts),
    discoveries: count(value.discoveries),
    ports: count(value.ports),
    pirates: count(value.pirates),
    quests: count(value.quests),
    legacy: text(value.legacy, null),
    cause: text(value.cause, "", 160),
    endedAt: text(value.endedAt, "", 40),
  };
  entry.renown = calculateRenown(entry);
  return entry;
}

// Highest renown first; on a tie the quicker voyage, then the richer purse.
export function compareLeaderboardEntries(a, b) {
  return b.renown - a.renown || a.day - b.day || b.coins - a.coins;
}

export function normalizeLeaderboard(value) {
  const entries = Array.isArray(value) ? value : value?.entries;
  if (!Array.isArray(entries)) return [];
  return entries
    .map(normalizeLeaderboardEntry)
    .filter(Boolean)
    .sort(compareLeaderboardEntries)
    .slice(0, LEADERBOARD_LIMIT);
}

// Add a voyage, replacing an earlier entry for the same voyage. Returns the
// new board and the entry's 1-based rank, or null when it did not place.
export function addLeaderboardEntry(board, entry, limit = LEADERBOARD_LIMIT) {
  const normalized = normalizeLeaderboardEntry(entry);
  const existing = normalizeLeaderboard(board);
  if (!normalized) return { board: existing, rank: null, entry: null };
  const others = normalized.voyageId
    ? existing.filter((item) => item.voyageId !== normalized.voyageId)
    : existing;
  const sorted = [...others, normalized].sort(compareLeaderboardEntries);
  const index = sorted.indexOf(normalized);
  return {
    board: sorted.slice(0, limit),
    rank: index < limit ? index + 1 : null,
    entry: normalized,
  };
}

export function parseLeaderboard(serialized) {
  if (!serialized) return [];
  try {
    return normalizeLeaderboard(JSON.parse(serialized));
  } catch {
    return [];
  }
}

export function serializeLeaderboard(board) {
  return JSON.stringify({ version: 1, entries: normalizeLeaderboard(board) });
}

// A voyage worth remembering has left the first day behind or earned
// something; a captain who restarts at once leaves no entry.
export function voyageWorthRecording(game) {
  return (
    count(game?.day) > 1 ||
    count(game?.completedContracts) > 0 ||
    Boolean(game?.shipwreck) ||
    Boolean(game?.legacy?.capstoneComplete)
  );
}

// A voyage's identity on the board. Saves from before the leaderboard have
// none and receive one when they are restored.
export function createVoyageId(now = Date.now(), random = Math.random) {
  const stamp = Math.max(0, Math.floor(Number(now) || 0)).toString(36);
  const salt = Math.floor(random() * 36 ** 6)
    .toString(36)
    .padStart(6, "0");
  return `v${stamp}${salt}`;
}

export function findLeaderboardRank(board, voyageId) {
  if (!voyageId) return null;
  const index = normalizeLeaderboard(board).findIndex(
    (entry) => entry.voyageId === voyageId,
  );
  return index < 0 ? null : index + 1;
}
