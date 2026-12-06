import assert from "node:assert/strict";
import test from "node:test";

import {
  LEADERBOARD_LIMIT,
  RENOWN_WEIGHTS,
  addLeaderboardEntry,
  calculateRenown,
  compareLeaderboardEntries,
  createLeaderboardEntry,
  createVoyageId,
  findLeaderboardRank,
  normalizeLeaderboard,
  normalizeLeaderboardEntry,
  parseLeaderboard,
  serializeLeaderboard,
  shipsInCommand,
  voyageWorthRecording,
} from "../src/core/leaderboard.js";
import { createGameState } from "../src/core/state.js";

function finishedGame(overrides = {}) {
  const game = createGameState();
  Object.assign(game, {
    voyageId: "v-test",
    day: 42,
    coins: 3200,
    completedContracts: 6,
    fleet: { ships: [{ id: "a" }, { id: "b" }] },
    discoveries: { found: { reef: {}, wreck: {} } },
    quests: { visitedPorts: ["A", "B", "C"], completed: ["q1"] },
    legacyProgress: { piratesRepelled: 4 },
    flagship: { name: "Gull" },
    ...overrides,
  });
  return game;
}

function entry(values) {
  return normalizeLeaderboardEntry({ voyageId: "x", ...values });
}

test("an entry summarizes a finished voyage", () => {
  const result = createLeaderboardEntry(finishedGame(), {
    outcome: "retired",
    endedAt: "2026-12-06",
  });
  assert.deepEqual(
    {
      ...result,
      renown: undefined,
    },
    {
      voyageId: "v-test",
      outcome: "retired",
      shipName: "Gull",
      day: 42,
      coins: 3200,
      ships: 3,
      contracts: 6,
      discoveries: 2,
      ports: 3,
      pirates: 4,
      quests: 1,
      legacy: null,
      cause: "",
      endedAt: "2026-12-06",
      renown: undefined,
    },
  );
  assert.equal(
    result.renown,
    3200 +
      3 * RENOWN_WEIGHTS.ship +
      6 * RENOWN_WEIGHTS.contract +
      2 * RENOWN_WEIGHTS.discovery +
      3 * RENOWN_WEIGHTS.port +
      4 * RENOWN_WEIGHTS.pirate +
      RENOWN_WEIGHTS.quest,
  );
});

test("a wreck counts no flagship and keeps its cause", () => {
  const game = finishedGame({
    fleet: { ships: [] },
    shipwreck: { day: 9, shipName: "Petrel", cause: "Holed on a reef." },
  });
  assert.equal(shipsInCommand(game), 0);
  const result = createLeaderboardEntry(game, { outcome: "foundered" });
  assert.equal(result.ships, 0);
  assert.equal(result.outcome, "foundered");
  assert.equal(result.cause, "Holed on a reef.");
  assert.equal(result.shipName, "Petrel");
});

test("a fulfilled legacy is named and adds renown", () => {
  const game = finishedGame({
    legacy: {
      selected: "fleetAdmiral",
      capstoneComplete: true,
      endingSeen: true,
      sandbox: false,
    },
  });
  const crowned = createLeaderboardEntry(game, { outcome: "legacy" });
  const plain = createLeaderboardEntry(finishedGame());
  assert.equal(crowned.legacy, "Fleet Admiral");
  assert.equal(crowned.renown - plain.renown, RENOWN_WEIGHTS.legacy);
});

test("missing or damaged state falls back to safe values", () => {
  const result = createLeaderboardEntry(undefined, { outcome: "bogus" });
  assert.equal(result.outcome, "retired");
  assert.equal(result.shipName, "Your ship");
  assert.equal(result.day, 1);
  assert.equal(result.ships, 1);
  assert.equal(result.ports, 0);
  assert.equal(result.quests, 0);
  assert.equal(result.voyageId, "");
  assert.equal(shipsInCommand(null), 1);
  assert.equal(calculateRenown(null), 0);
  assert.equal(
    createLeaderboardEntry({ coins: -50, day: "x" }, { voyageId: "given" })
      .voyageId,
    "given",
  );
  assert.equal(createLeaderboardEntry({ coins: -50 }).coins, 0);
});

test("normalizing an entry repairs fields and recomputes renown", () => {
  assert.equal(normalizeLeaderboardEntry(null), null);
  assert.equal(normalizeLeaderboardEntry("nope"), null);
  const repaired = normalizeLeaderboardEntry({
    outcome: "sunk",
    shipName: "  ",
    coins: "250",
    ships: -3,
    legacy: "",
    renown: 999999,
  });
  assert.equal(repaired.outcome, "retired");
  assert.equal(repaired.shipName, "Your ship");
  assert.equal(repaired.coins, 250);
  assert.equal(repaired.ships, 0);
  assert.equal(repaired.legacy, null);
  assert.equal(repaired.renown, 250);
});

test("entries rank by renown, then fewer days, then crowns", () => {
  const rich = entry({ coins: 500, day: 10 });
  const quick = entry({ coins: 400, day: 5, contracts: 2 });
  const slow = entry({ coins: 400, day: 9, contracts: 2 });
  const tiedOnRenown = entry({ coins: 500, day: 10 });
  assert.ok(compareLeaderboardEntries(quick, slow) < 0);
  assert.ok(compareLeaderboardEntries(rich, quick) > 0);
  assert.equal(compareLeaderboardEntries(rich, tiedOnRenown), 0);
  const richer = { ...entry({ day: 5 }), renown: 100, coins: 90 };
  const poorer = { ...entry({ day: 5 }), renown: 100, coins: 10 };
  assert.ok(compareLeaderboardEntries(richer, poorer) < 0);
});

test("adding an entry reports its rank and replaces the same voyage", () => {
  let { board, rank } = addLeaderboardEntry(
    [],
    entry({ voyageId: "a", coins: 100 }),
  );
  assert.equal(rank, 1);
  ({ board, rank } = addLeaderboardEntry(
    board,
    entry({ voyageId: "b", coins: 900 }),
  ));
  assert.equal(rank, 1);
  assert.deepEqual(
    board.map((item) => item.voyageId),
    ["b", "a"],
  );
  ({ board, rank } = addLeaderboardEntry(
    board,
    entry({ voyageId: "a", coins: 2000 }),
  ));
  assert.equal(rank, 1);
  assert.equal(board.length, 2);
  assert.equal(findLeaderboardRank(board, "b"), 2);
  assert.equal(findLeaderboardRank(board, "missing"), null);
  assert.equal(findLeaderboardRank(board, ""), null);
});

test("entries without a voyage id never replace one another", () => {
  let { board } = addLeaderboardEntry([], { coins: 10 });
  ({ board } = addLeaderboardEntry(board, { coins: 20 }));
  assert.equal(board.length, 2);
});

test("the board keeps only the best voyages", () => {
  const board = Array.from({ length: LEADERBOARD_LIMIT }, (_, index) =>
    entry({ voyageId: `v${index}`, coins: 1000 + index }),
  );
  const low = addLeaderboardEntry(board, entry({ voyageId: "low", coins: 1 }));
  assert.equal(low.rank, null);
  assert.equal(low.board.length, LEADERBOARD_LIMIT);
  assert.equal(findLeaderboardRank(low.board, "low"), null);
  const high = addLeaderboardEntry(
    board,
    entry({ voyageId: "top", coins: 9e6 }),
  );
  assert.equal(high.rank, 1);
  assert.equal(high.board.length, LEADERBOARD_LIMIT);
  assert.equal(addLeaderboardEntry(board, entry({}), 3).board.length, 3);
});

test("an invalid entry leaves the board unchanged", () => {
  const result = addLeaderboardEntry([entry({ coins: 5 })], null);
  assert.equal(result.rank, null);
  assert.equal(result.entry, null);
  assert.equal(result.board.length, 1);
});

test("the board round-trips through storage and survives damage", () => {
  const board = [
    entry({ voyageId: "a", coins: 10 }),
    entry({ voyageId: "b", coins: 99 }),
  ];
  const restored = parseLeaderboard(serializeLeaderboard(board));
  assert.deepEqual(
    restored.map((item) => item.voyageId),
    ["b", "a"],
  );
  assert.deepEqual(parseLeaderboard(null), []);
  assert.deepEqual(parseLeaderboard("{not json"), []);
  assert.deepEqual(parseLeaderboard('{"entries":"no"}'), []);
  assert.deepEqual(normalizeLeaderboard([null, 3, entry({})]).length, 1);
  assert.deepEqual(normalizeLeaderboard(undefined), []);
});

test("only voyages that went somewhere are worth recording", () => {
  assert.equal(voyageWorthRecording(createGameState()), false);
  assert.equal(voyageWorthRecording(null), false);
  assert.equal(voyageWorthRecording({ day: 2 }), true);
  assert.equal(voyageWorthRecording({ day: 1, completedContracts: 1 }), true);
  assert.equal(voyageWorthRecording({ day: 1, shipwreck: {} }), true);
  assert.equal(
    voyageWorthRecording({ day: 1, legacy: { capstoneComplete: true } }),
    true,
  );
});

test("voyage ids are distinct and well formed", () => {
  assert.equal(
    createVoyageId(0, () => 0),
    "v0000000",
  );
  assert.match(createVoyageId(), /^v[0-9a-z]+$/);
  assert.equal(createVoyageId("bad", () => 0.5).startsWith("v0"), true);
  assert.notEqual(
    createVoyageId(1000, () => 0.1),
    createVoyageId(1000, () => 0.2),
  );
});
