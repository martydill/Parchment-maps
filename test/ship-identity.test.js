import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LIVERY,
  DEFAULT_SHIP_NAME,
  LIVERY_PRICES,
  LOGBOOK_LIMIT,
  MAX_BATTLE_SCARS,
  PORTS_VISITED_LIMIT,
  SHIP_HONORS,
  SHIP_NAME_MAX_LENGTH,
  applyLivery,
  awardEarnedHonors,
  createShipIdentity,
  earnedHonors,
  formatLogbook,
  honorScarLayout,
  isHonorPatchCell,
  liveryColors,
  liveryCost,
  normalizeLivery,
  normalizeShipIdentity,
  noteHullCondition,
  recordBattle,
  recordDiscoveryLog,
  recordLogEntry,
  recordMilestone,
  recordPortCall,
  recordRaiderEvaded,
  recordStormWeathered,
  renameShip,
  sanitizeShipName,
  shipHonorVisuals,
  shipIdentitySummary,
} from "../src/core/ship-identity.js";
import { createGameState } from "../src/core/state.js";

test("ship names are trimmed, cleaned, and length-capped", () => {
  assert.equal(sanitizeShipName("  The   Gull's  Wing "), "The Gull's Wing");
  assert.equal(sanitizeShipName("<b>Kraken</b>"), "b Kraken b");
  assert.equal(sanitizeShipName("Ærø & Sons-2."), "Ærø & Sons-2.");
  assert.equal(sanitizeShipName("x".repeat(40)).length, SHIP_NAME_MAX_LENGTH);
  assert.equal(sanitizeShipName("   "), "");
  assert.equal(sanitizeShipName(42), "");
});

test("a new identity is christened with the default livery and log", () => {
  const identity = createShipIdentity({ day: 3, name: "Gull" });
  assert.equal(identity.name, "Gull");
  assert.equal(identity.christenedDay, 3);
  assert.deepEqual(identity.livery, DEFAULT_LIVERY);
  assert.equal(identity.logbook.length, 1);
  assert.equal(identity.logbook[0].kind, "christening");
  assert.equal(createShipIdentity().name, DEFAULT_SHIP_NAME);
  assert.equal(createShipIdentity({ name: "!!" }).name, DEFAULT_SHIP_NAME);
  assert.equal(createGameState().flagship.name, DEFAULT_SHIP_NAME);
});

test("older saves without an identity backfill victories and their honors", () => {
  const identity = normalizeShipIdentity(undefined, {
    day: 40,
    piratesRepelled: 5,
    name: "The Peregrine",
  });
  assert.equal(identity.name, "The Peregrine");
  assert.equal(identity.record.battlesWon, 5);
  assert.equal(identity.record.battlesFought, 5);
  assert.equal(identity.honors["battle-pennant"], 40);
  assert.equal(identity.honors["victory-stars"], 40);
  assert.equal(identity.honors["gilded-bow"], undefined);
  assert.ok(identity.logbook.some((entry) => entry.kind === "honor"));
  assert.equal(normalizeShipIdentity(null).record.battlesWon, 0);
});

test("normalization repairs invalid fields and keeps valid ones", () => {
  const identity = normalizeShipIdentity(
    {
      name: "  Sea  Lark ",
      christenedDay: "x",
      livery: { hull: "oxblood", sails: "rainbow", figurehead: "lion" },
      record: {
        battlesFought: 1,
        battlesWon: 3,
        raidersEvaded: -2,
        stormsWeathered: "4",
        battleScars: 99,
        lowestHull: 140,
        portsVisited: ["A", "A", "", 7, "B"],
      },
      honors: { "storm-sewn": 12, bogus: 3, "battle-scars": "nope" },
      logbook: [
        { day: 5, kind: "battle", title: "Fight", detail: 9 },
        { day: 5, kind: "unknown", title: "Nope" },
        { day: 5, kind: "storm", title: "" },
        null,
        { day: 2, kind: "storm", title: "x".repeat(200), detail: "ok" },
      ],
    },
    { day: 20, piratesRepelled: 1 },
  );
  assert.equal(identity.name, "Sea Lark");
  assert.equal(identity.christenedDay, 1);
  assert.deepEqual(identity.livery, {
    ...DEFAULT_LIVERY,
    hull: "oxblood",
    figurehead: "lion",
  });
  assert.equal(identity.record.battlesFought, 3);
  assert.equal(identity.record.raidersEvaded, 0);
  assert.equal(identity.record.stormsWeathered, 4);
  assert.equal(identity.record.battleScars, MAX_BATTLE_SCARS);
  assert.equal(identity.record.lowestHull, 100);
  assert.deepEqual(identity.record.portsVisited, ["A", "B"]);
  assert.equal(identity.honors["storm-sewn"], 12);
  assert.equal(identity.honors.bogus, undefined);
  // An unreadable award day falls back to day one rather than being lost.
  assert.equal(identity.honors["battle-scars"], 1);
  assert.equal(identity.honors["battle-pennant"], 20);
  assert.equal(identity.logbook.at(-1).title.length, 80);
  assert.ok(identity.logbook.some((entry) => entry.detail === ""));

  const backfilled = normalizeShipIdentity(
    { name: "", record: { battlesWon: 1, lowestHull: "low" } },
    { piratesRepelled: 4 },
  );
  assert.equal(backfilled.name, DEFAULT_SHIP_NAME);
  assert.equal(backfilled.record.battlesWon, 4);
  assert.equal(backfilled.record.battlesFought, 4);
  assert.equal(backfilled.record.lowestHull, 100);
  assert.deepEqual(backfilled.logbook.slice(-1)[0].kind, "honor");
  assert.deepEqual(normalizeShipIdentity({ record: null }).record.voyages, 0);
  assert.deepEqual(normalizeLivery(null), DEFAULT_LIVERY);
});

test("the logbook keeps the newest entries and rejects malformed ones", () => {
  const identity = createShipIdentity();
  assert.equal(
    recordLogEntry(identity, { day: 1, kind: "nope", title: "x" }),
    null,
  );
  assert.equal(recordLogEntry(identity, { day: 1, kind: "storm" }), null);
  assert.equal(
    recordLogEntry(identity, { day: 1, kind: "storm", title: "  " }),
    null,
  );
  assert.equal(recordLogEntry(null, { kind: "storm", title: "x" }), null);
  for (let day = 1; day <= LOGBOOK_LIMIT + 5; day++)
    recordLogEntry(identity, { day, kind: "storm", title: `Gale ${day}` });
  assert.equal(identity.logbook.length, LOGBOOK_LIMIT);
  assert.equal(identity.logbook[0].title, `Gale ${LOGBOOK_LIMIT + 5}`);
  assert.equal(
    recordLogEntry(identity, { day: 0.5, kind: "storm", title: "Dawn" }).day,
    1,
  );
});

test("renaming is logged and rejects empty or unchanged names", () => {
  const identity = createShipIdentity({ name: "Gull" });
  assert.deepEqual(renameShip(identity, "  ", 2), {
    ok: false,
    reason: "A ship needs a name.",
  });
  assert.equal(renameShip(identity, "Gull", 2).ok, false);
  assert.deepEqual(renameShip(identity, "Storm Petrel", 4), {
    ok: true,
    name: "Storm Petrel",
  });
  assert.equal(identity.logbook[0].title, "Renamed Storm Petrel");
  assert.equal(identity.logbook[0].detail, "Formerly Gull.");
});

test("refits cost per changed part and validate every choice", () => {
  const identity = createShipIdentity();
  assert.equal(liveryCost(identity.livery, identity.livery), 0);
  assert.equal(
    liveryCost(identity.livery, { hull: "tar", figurehead: "eagle" }),
    LIVERY_PRICES.hull + LIVERY_PRICES.figurehead,
  );
  assert.equal(applyLivery(identity, null).ok, false);
  assert.match(applyLivery(identity, { mast: "tall" }).reason, /Unknown/);
  assert.match(applyLivery(identity, { hull: "plaid" }).reason, /Hull paint/);
  assert.match(
    applyLivery(identity, { hull: "timber" }, { coins: 999 }).reason,
    /already/,
  );
  const poor = applyLivery(identity, { hull: "tar" }, { coins: 5 });
  assert.equal(poor.ok, false);
  assert.equal(poor.cost, LIVERY_PRICES.hull);
  assert.equal(identity.livery.hull, "timber");

  const painted = applyLivery(
    identity,
    { hull: "tar", sailPattern: "bordered" },
    { day: 6, coins: 500 },
  );
  assert.equal(painted.ok, true);
  assert.equal(painted.cost, LIVERY_PRICES.hull + LIVERY_PRICES.sailPattern);
  assert.deepEqual(painted.changed, ["hull", "sailPattern"]);
  assert.match(identity.logbook[0].title, /repainted/);
  assert.match(identity.logbook[0].detail, /Tarred black/);

  applyLivery(identity, { figurehead: "serpent" }, { day: 7, coins: 500 });
  assert.equal(identity.logbook[0].title, "A sea serpent figurehead is carved");
  applyLivery(identity, { figurehead: "eagle" }, { day: 7, coins: 500 });
  assert.equal(identity.logbook[0].title, "An eagle figurehead is carved");
  applyLivery(identity, { figurehead: "none" }, { day: 8, coins: 500 });
  assert.match(identity.logbook[0].title, /repainted/);
  assert.equal(applyLivery(identity, {}).ok, false);
});

test("battles count victories, scars, and near-foundering", () => {
  const identity = createShipIdentity();
  let awarded = recordBattle(identity, {
    day: 9,
    outcome: "repelled",
    description: "Guns roared.",
    hullBefore: 90,
    hullAfter: 70,
  });
  assert.deepEqual(
    awarded.map((honor) => honor.id),
    ["battle-pennant"],
  );
  assert.equal(identity.record.battleScars, 1);
  assert.match(identity.logbook[1].detail, /lasting scars/);
  assert.equal(identity.logbook[1].title, "Raider repelled");

  awarded = recordBattle(identity, {
    day: 10,
    outcome: "boarded",
    hullBefore: 70,
    hullAfter: 20,
  });
  assert.deepEqual(
    awarded.map((honor) => honor.id),
    ["battle-scars", "survivor"],
  );
  recordBattle(identity, { day: 11, outcome: "mystery" });
  assert.equal(identity.logbook[0].title, "Sea battle");
  recordBattle(identity, {
    day: 11,
    outcome: "parleyed",
    hullBefore: "?",
    hullAfter: "?",
  });
  assert.equal(identity.record.battlesFought, 4);
  assert.equal(identity.record.battlesWon, 1);
  assert.equal(identity.record.lowestHull, 20);
  for (let index = 0; index < 10; index++)
    recordBattle(identity, {
      day: 12,
      outcome: "repelled",
      hullBefore: 100,
      hullAfter: 50,
    });
  assert.equal(identity.record.battleScars, MAX_BATTLE_SCARS);
  assert.ok(identity.honors["gilded-bow"]);
  assert.deepEqual(noteHullCondition(identity, "x"), []);
  assert.equal(identity.record.lowestHull, 20);
});

test("breaking away from a fight counts as outrunning the raider", () => {
  const identity = createShipIdentity();
  recordBattle(identity, { day: 1, outcome: "caught" });
  assert.equal(identity.record.raidersEvaded, 0);
  recordBattle(identity, { day: 2, outcome: "escaped" });
  recordRaiderEvaded(identity, { day: 3 });
  const awarded = recordBattle(identity, { day: 4, outcome: "escaped" });
  assert.equal(identity.record.raidersEvaded, 3);
  assert.equal(identity.record.battlesWon, 0);
  assert.deepEqual(
    awarded.map((honor) => honor.id),
    ["swift-streamer"],
  );
});

test("evasions, storms, landfalls, and discoveries fill the log", () => {
  const identity = createShipIdentity();
  for (let day = 1; day <= 3; day++) recordRaiderEvaded(identity, { day });
  assert.ok(identity.honors["swift-streamer"]);
  assert.equal(identity.logbook[1].kind, "evasion");

  recordStormWeathered(identity, { day: 4, label: "Squall waters" });
  recordStormWeathered(identity, { day: 5, detail: "Hull -4.", hullAfter: 60 });
  const awarded = recordStormWeathered(identity, { day: 6 });
  assert.deepEqual(
    awarded.map((honor) => honor.id),
    ["storm-sewn"],
  );
  assert.ok(
    identity.logbook.some((entry) => entry.title === "Weathered squall waters"),
  );
  assert.equal(identity.record.lowestHull, 60);

  assert.deepEqual(recordPortCall(identity, { day: 7, port: "" }), []);
  recordPortCall(identity, { day: 7, port: "Mirravel", origin: "Heliovar" });
  assert.equal(identity.logbook[0].title, "First landfall at Mirravel");
  assert.equal(identity.logbook[0].detail, "Arrived from Heliovar.");
  recordPortCall(identity, { day: 8, port: "Mirravel", days: 2 });
  assert.equal(identity.logbook[0].title, "First landfall at Mirravel");
  recordPortCall(identity, { day: 20, port: "Mirravel", days: 12 });
  assert.equal(identity.logbook[0].title, "12-day passage to Mirravel");
  assert.equal(identity.logbook[0].detail, "A long haul.");
  recordPortCall(identity, { day: 30, port: "Vesper", origin: "X", days: 10 });
  assert.equal(identity.logbook[0].detail, "A long haul out of X.");
  assert.equal(identity.logbook[1].detail, "Arrived from X.");
  recordPortCall(identity, { day: 31, port: "Nowhere" });
  assert.equal(identity.logbook[0].detail, "");
  assert.equal(identity.record.voyages, 5);
  assert.equal(identity.record.portsVisited.length, 3);

  assert.deepEqual(recordDiscoveryLog(identity, { day: 9 }), []);
  recordDiscoveryLog(identity, { day: 9, name: "Glass Reef" });
  assert.equal(identity.logbook[0].title, "Discovered Glass Reef");
  assert.equal(identity.record.discoveries, 1);
  recordMilestone(identity, { day: 9, title: "Crossed the first meridian" });
  assert.equal(identity.logbook[0].kind, "milestone");
});

test("the ports-visited list stays bounded", () => {
  const identity = createShipIdentity();
  for (let index = 0; index < PORTS_VISITED_LIMIT + 3; index++)
    recordPortCall(identity, { day: 1, port: `Port ${index}` });
  assert.equal(identity.record.portsVisited.length, PORTS_VISITED_LIMIT);
});

test("honors are awarded once and listed with their day", () => {
  const identity = createShipIdentity();
  identity.record.battlesWon = 1;
  assert.equal(awardEarnedHonors(identity, 4).length, 1);
  assert.equal(awardEarnedHonors(identity, 5).length, 0);
  assert.deepEqual(
    earnedHonors(identity).map(({ id, day }) => [id, day]),
    [["battle-pennant", 4]],
  );
  assert.deepEqual(earnedHonors(null), []);
  assert.equal(SHIP_HONORS.length, 7);
});

test("honor visuals describe permanent marks only once earned", () => {
  const identity = createShipIdentity();
  assert.equal(shipHonorVisuals(identity), null);
  assert.equal(shipHonorVisuals(null), null);
  identity.record = {
    ...identity.record,
    battlesWon: 7,
    stormsWeathered: 9,
    battleScars: 3,
  };
  identity.honors = {
    "battle-pennant": 1,
    "victory-stars": 2,
    "gilded-bow": 3,
    "swift-streamer": 4,
    "storm-sewn": 5,
    "battle-scars": 6,
    survivor: 7,
  };
  const visuals = shipHonorVisuals(identity);
  assert.equal(visuals.pennant, true);
  assert.equal(visuals.stars, 7);
  assert.equal(visuals.gilded, true);
  assert.equal(visuals.streamer, true);
  assert.equal(visuals.patches, 6);
  assert.equal(visuals.scars.length, 3);
  assert.equal(visuals.scorch, true);

  const partial = shipHonorVisuals({ honors: { "storm-sewn": 1 } });
  assert.equal(partial.pennant, false);
  assert.equal(partial.stars, 0);
  assert.equal(partial.patches, 3);
  assert.deepEqual(partial.scars, []);
  assert.equal(
    shipHonorVisuals({ honors: { "battle-scars": 1 }, record: {} }).scars
      .length,
    2,
  );
});

test("scar layout and sail patches are deterministic and bounded", () => {
  assert.deepEqual(honorScarLayout(3), honorScarLayout(3));
  assert.equal(honorScarLayout(20).length, MAX_BATTLE_SCARS);
  assert.equal(honorScarLayout("x").length, 0);
  for (const scar of honorScarLayout(6)) {
    assert.ok(Math.abs(scar.along) <= 0.34);
    assert.ok(scar.height >= 0.42 && scar.height <= 0.8);
    assert.ok([-1, 1].includes(scar.side));
  }
  assert.equal(isHonorPatchCell(0, 0, 0, 0), false);
  let patched = 0;
  for (let cell = 0; cell < 400; cell++)
    if (isHonorPatchCell(6, 1, 2, cell)) patched++;
  assert.ok(patched > 60 && patched < 180, String(patched));
  assert.equal(isHonorPatchCell(3, 1, 2, 5), isHonorPatchCell(3, 1, 2, 5));
});

test("livery colors resolve for the renderer", () => {
  assert.deepEqual(liveryColors(DEFAULT_LIVERY), {
    hull: null,
    sails: "#eadbb8",
    trim: "#b84a30",
    bordered: false,
    figurehead: "none",
  });
  const colors = liveryColors({
    hull: "admiralty",
    sails: "crimson",
    sailPattern: "bordered",
    trim: "gold",
    figurehead: "dolphin",
  });
  assert.equal(colors.hull, "#2f4660");
  assert.equal(colors.bordered, true);
  assert.equal(colors.figurehead, "dolphin");
});

test("the shareable log summarizes the ship, honors, and entries", () => {
  const identity = createShipIdentity({ day: 2, name: "Gull" });
  assert.deepEqual(shipIdentitySummary(identity), [
    "Christened Day 2",
    "0 victories in 0 actions",
    "0 raiders outrun",
    "0 storms weathered",
    "0 ports visited",
    "0 discoveries",
  ]);
  recordBattle(identity, { day: 5, outcome: "repelled" });
  recordPortCall(identity, { day: 6, port: "Mirravel" });
  recordDiscoveryLog(identity, { day: 7, name: "Reef" });
  recordRaiderEvaded(identity, { day: 8 });
  recordStormWeathered(identity, { day: 9 });
  assert.deepEqual(shipIdentitySummary(identity).slice(1), [
    "1 victory in 1 action",
    "1 raider outrun",
    "1 storm weathered",
    "1 port visited",
    "1 discovery",
  ]);
  const text = formatLogbook(identity, { vesselName: "Merchant cutter" });
  const lines = text.split("\n");
  assert.equal(lines[0], "Gull — Merchant cutter");
  assert.match(lines[2], /^Honors: Battle Pennant \(Day 5\)$/);
  assert.match(text, /Day 6 — First landfall at Mirravel/);
  assert.match(text, /Day 2 — Gull is christened: /);
  const plain = formatLogbook(createShipIdentity({ name: "Gull" }), {
    limit: 0,
  });
  assert.equal(plain.split("\n")[0], "Gull");
  assert.ok(!plain.includes("Honors"));
  assert.ok(!plain.includes("Day 1 —"));
  assert.equal(
    formatLogbook(createShipIdentity(), { limit: -3 }).split("\n").length,
    2,
  );
  const terse = createShipIdentity({ name: "Gull" });
  recordMilestone(terse, { day: 3, title: "Plain" });
  assert.match(formatLogbook(terse), /Day 3 — Plain\n/);
});

test("broadside duel victories count toward honors with their own titles", () => {
  const identity = createShipIdentity();
  const awarded = recordBattle(identity, {
    day: 3,
    outcome: "sunk",
    victory: true,
  });
  assert.deepEqual(
    awarded.map((honor) => honor.id),
    ["battle-pennant"],
  );
  assert.equal(identity.logbook[1].title, "Sank a raider");
  for (const [outcome, title] of [
    ["struck", "A raider struck her colors"],
    ["captured", "Captured a raider"],
    ["drivenOff", "Drove off a raider"],
  ]) {
    recordBattle(identity, { day: 4, outcome, victory: true });
    assert.equal(identity.logbook[0].title, title);
  }
  recordBattle(identity, { day: 5, outcome: "boarded", victory: false });
  assert.equal(identity.record.battlesWon, 4);
  assert.equal(identity.record.battlesFought, 5);
});
