import { FACTION_NAMES } from "../src/names.js";
import assert from "node:assert/strict";
import test from "node:test";

import {
  applyStandingChange,
  chooseFactionCharter,
  contractAcceptBlocker,
  contractConflict,
  factionLore,
  factionRivals,
  factionsAreRivals,
} from "../src/core/factions.js";

test("faction lore gives major and local factions a complete profile", () => {
  const delvers = factionLore({ name: "Deep Delvers’ Union" });
  assert.match(delvers.backstory, /secret compact/);
  assert.match(delvers.history, /Nine-Day Cave-In/);
  assert.match(delvers.motivations, /safety rules/);

  const local = factionLore(
    { name: "Harbor Council", note: "Controls the customs vote" },
    {
      name: "Farport",
      realm: "the Western League",
    },
  );
  assert.match(local.backstory, /Farport/);
  assert.match(local.backstory, /Controls the customs vote\./);
  assert.match(local.history, /Western League/);
  assert.match(local.motivations, /Harbor Council/);

  const sparse = factionLore({}, {});
  assert.match(sparse.backstory, /This faction/);
  assert.doesNotMatch(sparse.backstory, /undefined/);

  const punctuated = factionLore({
    name: "Dock Wardens",
    note: "Keeps the harbor lights burning.",
  });
  assert.doesNotMatch(punctuated.backstory, /burning\.\./);
});

test("local factions in the same port never share lore paragraphs", () => {
  const port = {
    name: "Cindervale Strand",
    realm: "The Thornvayle Compact",
    factions: [
      { name: "Ash Wardens" },
      { name: "Glassblowers’ Hall" },
      { name: "Strand Fishers" },
      { name: "Salt Magistrates" },
    ],
  };
  const lore = port.factions.map((faction) => factionLore(faction, port));
  for (const field of ["backstory", "history", "motivations"]) {
    const texts = lore.map((entry) => entry[field].replace(/^\S+ \S+/, ""));
    assert.equal(new Set(texts).size, texts.length, field);
  }
  for (const entry of lore) {
    for (const text of Object.values(entry)) {
      assert.doesNotMatch(text, /undefined|\s{2}/);
    }
  }
  assert.deepEqual(factionLore(port.factions[2], port), lore[2]);
  assert.match(
    lore[0].backstory,
    /^Ash Wardens grew from .* Cindervale Strand\.\s\S/,
  );
});

test("rivalries are reciprocal and positive standing shifts have consequences", () => {
  assert.equal(
    factionsAreRivals("Deep Delvers’ Union", "Black Hammer Compact"),
    true,
  );
  assert.equal(
    factionsAreRivals("Black Hammer Compact", "Deep Delvers’ Union"),
    true,
  );
  assert.deepEqual(factionRivals("Unaffiliated Factors"), []);
  assert.deepEqual(factionRivals(), []);
  const standings = { "Black Hammer Compact": 3 };
  assert.deepEqual(applyStandingChange(standings, "Deep Delvers’ Union", 7), {
    "Deep Delvers’ Union": 7,
    "Black Hammer Compact": -4,
  });
  assert.equal(standings["Black Hammer Compact"], -1);
  assert.deepEqual(applyStandingChange(standings, "Deep Delvers’ Union", 200), {
    "Deep Delvers’ Union": 93,
    "Black Hammer Compact": -99,
  });
  const fractional = {};
  applyStandingChange(fractional, "Pearl Senate", 0.1);
  assert.equal(fractional["Tideborn Commons"], -1);
});

test("rival contracts are mutually exclusive", () => {
  const contract = { faction: "Free Keel Brotherhood" };
  assert.match(
    contractConflict(contract, [
      { faction: FACTION_NAMES.syrrelwakeOarwrightPact },
    ]),
    /will not share/,
  );
  assert.match(
    contractConflict(contract, [], FACTION_NAMES.syrrelwakeOarwrightPact),
    /charter bars service/,
  );
  assert.equal(contractConflict(contract, [{ faction: "Pearl Senate" }]), null);
  assert.equal(contractConflict(contract, [], "Pearl Senate"), null);
});

test("a single high-standing charter closes rival doors", () => {
  const game = {
    factionStanding: {
      "Deep Delvers’ Union": 45,
      "Black Hammer Compact": 10,
    },
    factionCharter: null,
  };
  const result = chooseFactionCharter(game, "Deep Delvers’ Union");
  assert.equal(result.ok, true);
  assert.equal(game.factionCharter, "Deep Delvers’ Union");
  assert.equal(game.factionStanding["Black Hammer Compact"], -15);
  assert.equal(chooseFactionCharter(game, "Black Hammer Compact").ok, false);
  assert.equal(
    chooseFactionCharter(
      { factionStanding: { Minor: 44 }, factionCharter: null },
      "Minor",
    ).ok,
    false,
  );
  assert.equal(
    chooseFactionCharter({ factionStanding: {}, factionCharter: null }, "Minor")
      .ok,
    false,
  );
  const freshRival = {
    factionStanding: { [FACTION_NAMES.syrrelwakeOarwrightPact]: 45 },
    factionCharter: null,
  };
  assert.equal(
    chooseFactionCharter(freshRival, FACTION_NAMES.syrrelwakeOarwrightPact)
      .changes["Free Keel Brotherhood"],
    -25,
  );
});

test("contractAcceptBlocker explains why the board cannot take a contract", () => {
  const contract = { faction: "Nobody", cargoUnits: 4 };
  assert.equal(contractAcceptBlocker(contract), null, "defaults accept");
  assert.equal(
    contractAcceptBlocker(contract, { holdUsed: 6, holdMax: 10 }),
    null,
    "exactly fills the hold",
  );
  const full = contractAcceptBlocker(contract, { holdUsed: 7, holdMax: 10 });
  assert.equal(full.label, "Not enough hold space");
  assert.match(full.reason, /needs 4, 3 free/);
  assert.match(
    contractAcceptBlocker(contract, { holdUsed: 12, holdMax: 10 }).reason,
    /0 free/,
  );
  assert.equal(
    contractAcceptBlocker({ faction: "Nobody" }, { holdUsed: 10, holdMax: 10 }),
    null,
    "survey work carries no cargo",
  );
  const busy = contractAcceptBlocker(contract, {
    activeContracts: [{ faction: "A" }, { faction: "B" }, { faction: "C" }],
  });
  assert.equal(busy.label, "Contract limit reached");
  const charter = FACTION_NAMES.syrrelwakeOarwrightPact;
  const rival = factionRivals(charter)[0];
  const barred = contractAcceptBlocker(
    { faction: rival, cargoUnits: 1 },
    { charter, activeContracts: [1, 2, 3].map(() => ({ faction: "X" })) },
  );
  assert.equal(barred.label, "Conflicting allegiance", "allegiance first");
});
