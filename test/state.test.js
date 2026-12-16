import assert from "node:assert/strict";
import test from "node:test";

import {
  addNews,
  cargoCount,
  changeStanding,
  createGameState,
  normalizeCampaignCounters,
  STARTING_COINS,
  unreadNewsBadge,
} from "../src/core/state.js";
import {
  createSaveData,
  parseSave,
  SAVE_VERSION,
  savedMapSeed,
  serializeSave,
} from "../src/core/persistence.js";

test("createGameState returns independent complete state objects", () => {
  const first = createGameState();
  const second = createGameState();
  first.cargo.iron = 3;
  first.news.push({ title: "Changed" });
  assert.equal(second.cargo.iron, 0);
  assert.deepEqual(second.news, []);
  assert.deepEqual(second.warehouses, {});
  assert.equal(first.day, 1);
  assert.equal(first.holdMax, 18);
  assert.equal(first.voyageDistance, 0);
  assert.equal(first.timeOfDay, 0.5);
  assert.equal(first.voyageDayProgress, 0);
  assert.equal(first.voyageDaysElapsed, 0);
  assert.equal(first.firstMeridianCrossed, false);
});

test("cargoCount includes trade and sealed contract cargo", () => {
  const game = createGameState();
  game.cargo = { spice: 2, iron: 3, silk: 1 };
  assert.equal(cargoCount(game, 4), 10);
});

test("addNews prepends entries and enforces the configured history limit", () => {
  const game = createGameState();
  for (let index = 0; index < 5; index += 1)
    addNews(game, `Title ${index}`, "Body", 3);
  assert.equal(game.news.length, 3);
  assert.equal(game.news[0].title, "Title 4");
  assert.equal(game.news[0].day, 1);
});

test("changeStanding initializes, adjusts, and clamps faction standing", () => {
  const game = createGameState();
  assert.equal(changeStanding(game, "Guild", 20), 20);
  assert.equal(changeStanding(game, "Guild", 200), 100);
  assert.equal(changeStanding(game, "Guild", -250), -100);
});

test("helping a faction costs standing with its rival", () => {
  const game = createGameState();
  changeStanding(game, "Deep Delvers’ Union", 10);
  assert.equal(game.factionStanding["Deep Delvers’ Union"], 10);
  assert.equal(game.factionStanding["Black Hammer Compact"], -5);
  changeStanding(game, "Deep Delvers’ Union", -4);
  assert.equal(game.factionStanding["Black Hammer Compact"], -5);
});

test("full game saves round-trip through JSON", () => {
  const game = createGameState();
  game.coins = 777;
  const save = createSaveData({
    game,
    ship: { x: 42, y: 84, trail: [{ x: 40, y: 80 }] },
    merchants: [{ id: "M1", distance: 125 }],
    worldEvents: { shortage: { active: true } },
    exploredMap: "data:image/png;base64,map",
    gameStarted: true,
    mapSeed: "charted-world",
  });

  const restored = parseSave(serializeSave(save));
  assert.equal(restored.version, SAVE_VERSION);
  assert.equal(restored.game.coins, 777);
  assert.equal(restored.ship.x, 42);
  assert.equal(restored.merchants[0].distance, 125);
  assert.equal(restored.worldEvents.shortage.active, true);
  assert.equal(restored.exploredMap, "data:image/png;base64,map");
  assert.equal(restored.gameStarted, true);
  assert.equal(restored.mapSeed, "charted-world");
  assert.match(restored.savedAt, /^\d{4}-\d{2}-\d{2}T/);
});

test("invalid or incompatible saves are ignored", () => {
  assert.equal(parseSave(null), null);
  assert.equal(parseSave("{broken"), null);
  assert.equal(parseSave(JSON.stringify({ version: SAVE_VERSION + 1 })), null);
  assert.equal(
    parseSave(
      JSON.stringify({
        version: SAVE_VERSION,
        game: {},
        ship: {},
        merchants: {},
        worldEvents: {},
        gameStarted: true,
      }),
    ),
    null,
  );
});

test("normalizeCampaignCounters repairs damaged counters and keeps valid ones", () => {
  const broken = normalizeCampaignCounters({
    coins: "lots",
    day: -4,
    completedContracts: 2.9,
    failedContracts: null,
  });
  assert.equal(broken.coins, STARTING_COINS);
  assert.equal(broken.day, 1);
  assert.equal(broken.completedContracts, 2);
  assert.equal(broken.failedContracts, 0);

  const valid = normalizeCampaignCounters({
    coins: 845.6,
    day: 12,
    completedContracts: 5,
    failedContracts: 1,
  });
  assert.deepEqual(
    [valid.coins, valid.day, valid.completedContracts, valid.failedContracts],
    [845, 12, 5, 1],
  );
  assert.equal(normalizeCampaignCounters({ coins: -30, day: 0 }).coins, 0);
  assert.equal(normalizeCampaignCounters({ day: Infinity }).day, 1);
});

test("savedMapSeed reads the world seed a save was made on", () => {
  const save = (extra) =>
    serializeSave({
      version: 1,
      game: {},
      ship: {},
      merchants: [],
      worldEvents: {},
      gameStarted: true,
      ...extra,
    });
  assert.equal(savedMapSeed(save({ mapSeed: "tide-42" })), "tide-42");
  assert.equal(savedMapSeed(save({ game: { mapSeed: "older" } })), "older");
  assert.equal(savedMapSeed(save({})), null);
  assert.equal(savedMapSeed(save({ mapSeed: "" })), null);
  assert.equal(savedMapSeed(save({ mapSeed: 7 })), null);
  assert.equal(savedMapSeed("not json"), null);
  assert.equal(savedMapSeed(null), null);
});

test("news counts as unread until the ledger clears it, capped by the history", () => {
  const game = createGameState();
  assert.equal(game.unreadNews, 0);
  assert.equal(unreadNewsBadge(game.unreadNews), "");
  addNews(game, "One", "Body", 3);
  assert.equal(game.unreadNews, 1);
  assert.equal(unreadNewsBadge(game.unreadNews), "1");
  for (let index = 0; index < 5; index++) addNews(game, "More", "Body", 3);
  assert.equal(game.unreadNews, 3, "no more unread than the news held");
  assert.equal(unreadNewsBadge(12), "9+");
  assert.equal(unreadNewsBadge(-2), "");
  assert.equal(unreadNewsBadge("junk"), "");
});

test("restored saves without an unread count start with none", () => {
  const old = { coins: 10, day: 3, news: [{ day: 1, title: "x", body: "y" }] };
  assert.equal(normalizeCampaignCounters(old).unreadNews, 0);
  const inflated = { ...old, unreadNews: 40 };
  assert.equal(normalizeCampaignCounters(inflated).unreadNews, 1);
  const noNews = { coins: 10, day: 3, unreadNews: 2 };
  assert.equal(normalizeCampaignCounters(noNews).unreadNews, 0);
});
