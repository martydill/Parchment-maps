import assert from "node:assert/strict";
import test from "node:test";

import { combatAftermath } from "../src/core/combat-aftermath.js";

const components = {
  hull: 100,
  rigging: 100,
  rudder: 100,
  fittings: 100,
  weapons: 100,
};

test("a defeat reports every applied loss with what remains", () => {
  const report = combatAftermath({
    outcome: "boarded",
    description: "The raiders swept across your deck.",
    coinsBefore: 300,
    coinsAfter: 240,
    componentsBefore: components,
    componentsAfter: { ...components, hull: 88, rigging: 79.6 },
    moraleBefore: 75,
    moraleAfter: 53,
    cargoSeized: { name: "Moonspice", cost: 24 },
  });
  assert.equal(report.defeat, true);
  assert.equal(report.report, true);
  assert.equal(report.title, "Boarded and plundered");
  assert.deepEqual(
    report.losses.map((line) => [line.label, line.value, line.detail]),
    [
      ["Crowns taken", "−60", "purse now 240"],
      ["Cargo seized", "1 Moonspice", "bought for 24 crowns"],
      ["Hull", "−12%", "now 88%"],
      ["Rigging", "−20%", "now 80%"],
      ["Crew morale", "−22", "now 53"],
    ],
  );
  assert.deepEqual(report.gains, []);
  assert.match(report.notice, /Crowns taken −60 · Cargo seized 1 Moonspice/);
});

test("caught and surrendered are defeats; escapes and victories are notices", () => {
  assert.equal(
    combatAftermath({ outcome: "caught" }).title,
    "Run down by raiders",
  );
  assert.equal(combatAftermath({ outcome: "surrendered" }).report, true);
  const escape = combatAftermath({
    outcome: "escaped",
    description: "You broke pursuit.",
    componentsBefore: components,
    componentsAfter: { ...components, rigging: 97 },
    moraleBefore: 70,
    moraleAfter: 69,
  });
  assert.equal(escape.report, false);
  assert.equal(escape.title, "Broke pursuit");
  assert.equal(
    escape.notice,
    "You broke pursuit. Rigging −3% · Crew morale −1.",
  );
  const parley = combatAftermath({
    outcome: "parleyed",
    coinsBefore: 50,
    coinsAfter: 20,
  });
  assert.equal(parley.report, false);
  assert.equal(parley.title, "Paid off the raiders");
  assert.equal(parley.losses[0].value, "−30");
});

test("a won duel reports salvage and morale as gains, not losses", () => {
  const won = combatAftermath({
    outcome: "boarded",
    victory: true,
    description: "Prize taken.",
    coinsBefore: 100,
    coinsAfter: 160,
    prizeValue: 60,
    moraleBefore: 60,
    moraleAfter: 66,
  });
  assert.equal(won.defeat, false);
  assert.equal(won.report, false);
  assert.equal(won.title, "Raiders repelled");
  assert.deepEqual(won.losses, []);
  assert.deepEqual(
    won.gains.map((line) => line.value),
    ["+60", "+6"],
  );
});

test("foundering, missing data and unknown outcomes are handled", () => {
  const sinking = combatAftermath({
    outcome: "boarded",
    componentsBefore: { hull: 10 },
    componentsAfter: { hull: 0 },
    founders: true,
    cargoSeized: { name: "Grain", cost: 0 },
  });
  assert.equal(sinking.losses.at(-1).value, "Foundering");
  assert.equal(sinking.losses[0].detail, "");
  const empty = combatAftermath();
  assert.equal(empty.title, "Encounter resolved");
  assert.equal(empty.report, false);
  assert.equal(empty.notice, "");
});

test("costly escapes and wounded crews earn the full report", () => {
  const battered = combatAftermath({
    outcome: "escaped",
    description: "You opened the range.",
    componentsBefore: { hull: 99, rigging: 90 },
    componentsAfter: { hull: 52, rigging: 88 },
  });
  assert.equal(battered.defeat, false);
  assert.equal(battered.report, true);
  assert.equal(battered.title, "Broke pursuit");
  const wounded = combatAftermath({ outcome: "escaped", crewInjured: 3 });
  assert.equal(wounded.report, true);
  assert.deepEqual(wounded.losses[0], {
    label: "Crew wounded",
    value: "3 hands",
    detail: "resting until they heal",
  });
  assert.equal(
    combatAftermath({ outcome: "escaped", crewInjured: 1 }).losses[0].value,
    "1 hand",
  );
  assert.equal(
    combatAftermath({
      outcome: "escaped",
      componentsBefore: { hull: 99 },
      componentsAfter: { hull: 90 },
    }).report,
    false,
  );
});
