import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createSaveData,
  loadButtonLabel,
  manualSaveFor,
  parseSave,
  serializeSave,
} from "../src/core/persistence.js";
import { createGameState } from "../src/core/state.js";
import {
  readStoredSave,
  restoreGame,
  restoreMerchants,
  restoreShipPosition,
  restoreShortage,
} from "../src/game/save-game.js";
import { goods, HOME_PORT, ports } from "../src/world-data.js";

// A save written by the game itself (see test/fixtures/README.md).
const fixture = readFileSync(
  new URL("./fixtures/save-current.json", import.meta.url),
  "utf8",
);
const loadFixture = () => JSON.parse(fixture);

function createDeps(overrides = {}) {
  const calls = { scenario: 0, occupation: [], voyageTime: 0 };
  const deps = {
    mapSeed: "fixture-seed",
    mapTransform: { point: (x, y) => ({ x: x + 1000, y: y + 7 }) },
    generateScenario(seed) {
      calls.scenario += 1;
      return { generatedFor: seed };
    },
    applyWarOccupation(template, victor) {
      calls.occupation.push([template, victor]);
    },
    regionalPortSpecifications: () =>
      ports.map((port) => ({
        name: port.name,
        infrastructure: 1,
        labor: 1,
        population: port.population,
        extractiveGoods: [],
      })),
    cargoCapacities: () => ({ hold: 40, concealed: 0 }),
    normalizeVoyageTimeState() {
      calls.voyageTime += 1;
    },
    onLand: () => false,
    wrapX: (x) => x,
    ...overrides,
  };
  return { deps, calls };
}

test("a current save restores the game, ship and merchants as saved", () => {
  const saved = loadFixture();
  const game = createGameState();
  const { deps, calls } = createDeps();
  const restored = restoreGame(game, saved, deps);

  assert.equal(game.day, saved.game.day);
  assert.equal(game.coins, saved.game.coins);
  assert.equal(game.voyageId, saved.game.voyageId);
  assert.equal(game.mapSeed, "fixture-seed");
  assert.equal(restored.savedMapSeed, "fixture-seed");
  assert.equal(restored.gameStarted, saved.gameStarted);
  assert.equal(restored.recoveredFromLand, false);
  assert.equal(restored.ship.x, saved.ship.x);
  assert.equal(restored.ship.y, saved.ship.y);
  assert.equal(restored.merchants.length, saved.merchants.length);
  for (const [index, merchant] of restored.merchants.entries()) {
    assert.equal(merchant.x, saved.merchants[index].x);
    assert.ok(merchant.rivalId);
    assert.ok(merchant.vesselClass);
  }
  assert.equal(calls.voyageTime, 1);
  // A seeded scenario in the save is kept (a replacement is prepared anyway).
  assert.deepEqual(game.scenario, saved.game.scenario);
});

test("restoring is idempotent: a restored game saves and restores unchanged", () => {
  const first = createGameState();
  const { deps } = createDeps();
  const restored = restoreGame(first, loadFixture(), deps);
  const resaved = parseSave(
    serializeSave(
      createSaveData({
        game: first,
        ship: restored.ship,
        merchants: restored.merchants,
        worldEvents: { shortage: restored.shortage },
        exploredMap: null,
        gameStarted: restored.gameStarted,
        mapSeed: "fixture-seed",
      }),
    ),
  );
  const second = createGameState();
  const again = restoreGame(second, resaved, createDeps().deps);
  assert.deepEqual(
    JSON.parse(JSON.stringify(second)),
    JSON.parse(JSON.stringify(first)),
  );
  assert.deepEqual(again.ship, restored.ship);
  assert.deepEqual(again.merchants, restored.merchants);
});

test("a save from before seeded maps moves the ship and merchants onto the map", () => {
  const saved = loadFixture();
  delete saved.mapSeed;
  delete saved.game.mapSeed;
  saved.ship.trail = [[1, 2]];
  const game = createGameState();
  const restored = restoreGame(game, saved, createDeps().deps);
  assert.equal(restored.savedMapSeed, undefined);
  assert.equal(restored.ship.x, saved.ship.x + 1000);
  assert.equal(restored.ship.y, saved.ship.y + 7);
  assert.deepEqual(restored.ship.trail, []);
  assert.equal(restored.merchants[0].x, saved.merchants[0].x + 1000);
  // The game itself now belongs to the current world's seed.
  assert.equal(game.mapSeed, "fixture-seed");
});

test("saves missing later systems receive working defaults", () => {
  const saved = loadFixture();
  for (const key of [
    "voyageLedger",
    "marketNotes",
    "factionWars",
    "flagship",
    "voyageId",
    "quests",
    "legacyProgress",
    "fleet",
    "warehouses",
    "scenario",
    "productionReports",
    "economy",
  ])
    delete saved.game[key];
  saved.game.laws = { amberConvoy: true };
  saved.game.windStrength = "gusty";
  delete saved.game.cargo.silk;
  saved.game.cargoCost.silk = "not a list";
  const game = createGameState();
  const { deps } = createDeps();
  restoreGame(game, saved, deps);

  assert.equal(game.laws.charter, true, "the old convoy law becomes a charter");
  assert.equal(game.windStrength, 0.14);
  assert.equal(game.cargo.silk, 0);
  assert.deepEqual(game.cargoCost.silk, []);
  assert.match(game.voyageId, /\S/);
  assert.ok(game.flagship?.name);
  assert.deepEqual(game.legacyProgress, {
    piratesRepelled: 0,
    fleetRevenue: 0,
    fleetDeliveries: 0,
  });
  assert.ok(game.factionWars?.wars, "border wars catch up to the campaign");
  assert.ok(Array.isArray(game.voyageLedger.entries ?? []));
  assert.deepEqual(game.productionReports, {});
  for (const port of ports)
    for (const key of Object.keys(goods))
      assert.ok(game.economy[port.name][key], `${port.name} ${key}`);
  // With no scenario in the save the voyage gets a working one.
  assert.ok(game.scenario);
});

test("settled border wars re-install their occupying councils", async () => {
  const saved = loadFixture();
  const game = createGameState();
  const { deps } = createDeps();
  restoreGame(game, saved, deps);
  const { FACTION_WARS } = await import("../src/core/faction-wars.js");
  const [warId] = Object.keys(game.factionWars.wars);
  assert.ok(warId, "the fixture has at least one border war");
  const victor = FACTION_WARS[warId].ports[0];
  saved.game.factionWars = structuredClone(game.factionWars);
  saved.game.factionWars.wars[warId] = {
    ...saved.game.factionWars.wars[warId],
    phase: "settled",
    victor,
  };
  const { deps: second, calls } = createDeps();
  restoreGame(createGameState(), saved, second);
  assert.deepEqual(calls.occupation, [[FACTION_WARS[warId], victor]]);
});

test("restoreShipPosition anchors a ship whose saved water is now land", () => {
  const savedShip = {
    x: 50,
    y: 60,
    angle: "north",
    speed: 99,
    trail: [[1, 1]],
  };
  const restored = restoreShipPosition(savedShip, {
    mapPosition: null,
    onLand: (x, y) => x === 50 && y === 60,
    wrapX: (x) => x,
  });
  assert.equal(restored.recoveredFromLand, true);
  assert.notDeepEqual([restored.ship.x, restored.ship.y], [50, 60]);
  assert.equal(restored.ship.anchored, true);
  assert.equal(restored.ship.speed, 0);
  assert.equal(restored.ship.angle, 0);
  assert.deepEqual(restored.ship.trail, []);
  assert.equal(savedShip.x, 50, "the saved data is not modified");
});

test("restoreShipPosition falls back to the home spawn when stranded", () => {
  const { ship } = restoreShipPosition(
    { x: 1, y: 1, angle: 2, speed: 3 },
    {
      mapPosition: null,
      onLand: (x, y) => !(x === HOME_PORT.spawnX && y === HOME_PORT.spawnY),
      wrapX: (x) => x,
    },
  );
  assert.deepEqual([ship.x, ship.y], [HOME_PORT.spawnX, HOME_PORT.spawnY]);
  assert.deepEqual(ship.trail, []);
});

test("restoreMerchants names hulls, assigns classes and carries sightings", () => {
  const game = { merchantSightings: { m2: { name: "An old name" } } };
  const merchants = restoreMerchants(
    [
      { id: "m2", name: "An old name", x: 5, y: 6 },
      { id: "bad", name: "Keeps", vesselClass: "carrack", x: 1, y: 1 },
    ],
    game,
  );
  assert.equal(merchants[1].vesselClass, "carrack");
  assert.ok(merchants[0].vesselClass);
  assert.equal(game.merchantSightings.m2.name, merchants[0].name);
  assert.deepEqual([merchants[0].x, merchants[0].y], [5, 6]);
  const moved = restoreMerchants([{ id: "m1", x: 1, y: 2 }], {}, (x, y) => ({
    x: x * 10,
    y: y * 10,
  }));
  assert.deepEqual([moved[0].x, moved[0].y], [10, 20]);
});

test("restoreShortage reads both current and pre-rename shortage records", () => {
  assert.deepEqual(
    restoreShortage({ shortage: { active: 1, startDay: "4" } }),
    {
      active: true,
      startDay: 4,
    },
  );
  assert.deepEqual(restoreShortage({ ironShortage: { active: true } }), {
    active: true,
    startDay: 0,
  });
  assert.deepEqual(restoreShortage(undefined), { active: false, startDay: 0 });
});

function memoryStorage(initial = {}) {
  const values = { ...initial };
  return {
    values,
    getItem: (key) => values[key] ?? null,
    setItem(key, value) {
      values[key] = value;
      return true;
    },
  };
}
const keys = { saveKey: "save", backupKey: "backup" };

test("readStoredSave returns a readable save and nothing when there is none", () => {
  assert.deepEqual(readStoredSave(memoryStorage(), keys), {
    saved: null,
    keptUnreadable: false,
  });
  const result = readStoredSave(memoryStorage({ save: fixture }), keys);
  assert.equal(result.keptUnreadable, false);
  assert.equal(result.saved.mapSeed, "fixture-seed");
});

test("readStoredSave keeps an unreadable save under the backup key", () => {
  const storage = memoryStorage({ save: '{"version":99}' });
  assert.deepEqual(readStoredSave(storage, keys), {
    saved: null,
    keptUnreadable: true,
  });
  assert.equal(storage.values.backup, '{"version":99}');
});

test("readStoredSave treats a refusing storage as having no save", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const storage = {
    getItem() {
      throw new Error("SecurityError");
    },
  };
  assert.deepEqual(readStoredSave(storage, keys), {
    saved: null,
    keptUnreadable: false,
  });
  assert.equal(warn.mock.callCount(), 1);
});

test("a manual save is offered only on the world it was made on", () => {
  const save = (overrides = {}) =>
    serializeSave({
      ...createSaveData({
        game: { day: 7 },
        ship: { x: 1, y: 2 },
        merchants: [],
        worldEvents: {},
        exploredMap: null,
        gameStarted: true,
        mapSeed: "north",
      }),
      ...overrides,
    });
  assert.equal(manualSaveFor(save(), "north").game.day, 7);
  assert.equal(manualSaveFor(save(), "south"), null);
  assert.equal(manualSaveFor(save({ gameStarted: false }), "north"), null);
  assert.equal(
    manualSaveFor(
      save({ mapSeed: undefined, game: { mapSeed: "north" } }),
      "north",
    ).game.mapSeed,
    "north",
  );
  assert.equal(manualSaveFor(save({ mapSeed: undefined }), "north"), null);
  assert.equal(manualSaveFor(null, "north"), null);
  assert.equal(manualSaveFor("{not json", "north"), null);
});

test("the load button names the manual save's day", () => {
  assert.equal(loadButtonLabel({ game: { day: 12 } }), "Load game · Day 12");
  assert.equal(loadButtonLabel({ game: { day: 3.6 } }), "Load game · Day 3");
  assert.equal(loadButtonLabel(null), "Load game");
  assert.equal(loadButtonLabel({ game: { day: 0 } }), "Load game");
  assert.equal(loadButtonLabel({ game: {} }), "Load game");
});
