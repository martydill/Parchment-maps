import assert from "node:assert/strict";
import test from "node:test";
import { crewVoyageModifiers } from "../src/core/crew.js";
import { goods } from "../src/world-data.js";
import { getTestWorld } from "./helpers/test-world.js";

const ACTIONS = ["flee", "parley", "surrender", "fight"];
const lot = (id, key, cost = 10) => ({ id, key, units: 1, cost });

function engaged(overrides, { strength = 2, seed = 40 } = {}) {
  const world = getTestWorld(overrides);
  world.game.coins = 400;
  const stats = { ...world.operationalShipStats(), defense: 3, maxSpeed: 150 };
  world.beginCombat({ attackStrength: strength, seed }, stats);
  return world;
}

test("opening an encounter counts the crew's fighting quality", () => {
  const world = getTestWorld();
  const stats = { defense: 2, maxSpeed: 120 };
  const combat = world.beginCombat({ attackStrength: 1, seed: 9 }, stats);
  assert.equal(world.session.pendingCombat, combat);
  assert.equal(
    combat.stats.defense,
    2 + crewVoyageModifiers(world.game.operations.crew).defense,
  );
  assert.equal(combat.seed, 9);
  assert.ok(combat.profile.label);
  world.game.departedFromPort = "Port";
  const unseeded = world.beginCombat({ attackStrength: 1 }, stats);
  assert.equal(unseeded.seed, world.game.day + 4 + 31);
  world.game.seaRaid.raider = { x: 1 };
  world.endCombat();
  assert.equal(world.session.pendingCombat, null);
  assert.equal(world.game.seaRaid.raider, null);
});

test("every choice resolves the same way its preview does", () => {
  for (const action of ACTIONS) {
    const world = engaged();
    const result = world.resolveChosenAction(action);
    assert.deepEqual(result, world.previewCombatAction(action), action);
    assert.ok(result.outcome, action);
  }
});

test("the options for a choice carry the encounter, purse and officers", () => {
  const world = engaged();
  const options = world.combatActionOptions("flee");
  assert.equal(options.action, "flee");
  assert.equal(options.attackStrength, 2);
  assert.equal(options.coins, 400);
  assert.equal(options.seed, 40);
  assert.equal(options.officerBonus, world.combatOfficerBonus("flee"));
});

test("previews state settled outcomes plainly and gambles with odds", () => {
  const world = engaged();
  for (const action of ACTIONS) {
    const preview = world.describeCombatPreview(action);
    assert.ok(preview.description.length > 0, action);
    assert.ok(preview.consequence.length > 0, action);
  }
  const flee = world.describeCombatPreview("flee");
  if (/chance/.test(flee.description))
    assert.match(flee.consequence, /^\d+%: .*· {2}\d+%: /);
});

test("consequences list damage, morale, crowns, salvage and cargo risk", () => {
  const world = engaged();
  world.game.operations.components.hull = 5;
  const text = world.describeCombatConsequence("surrender", {
    outcome: "surrendered",
    componentDamage: { hull: 10, sails: 0 },
    moraleChange: -4,
    coinsLost: 30,
    prizeValue: 12,
    cargoLossRisk: 0.25,
  });
  assert.match(text, /^Surrenders/);
  assert.match(text, /Hull -10/);
  assert.match(text, /SHIP FOUNDERS · voyage ends/);
  assert.match(text, /-4 morale/);
  assert.match(text, /\+12 salvage/);
  assert.match(text, /25% cargo risk/);
  assert.match(text, /Gunner loyalty -8$/);
  const brief = world.describeCombatConsequence(
    "flee",
    { outcome: "mystery", moraleChange: 2 },
    false,
  );
  assert.equal(brief, "mystery, +2 morale");
});

test("with a fleet in reserve a foundering means losing the cargo", () => {
  const world = engaged();
  world.game.operations.components.hull = 5;
  world.game.fleet = { ships: [{ id: "F1" }] };
  assert.match(
    world.describeCombatConsequence("fight", {
      outcome: "boarded",
      componentDamage: { hull: 9 },
    }),
    /SHIP FOUNDERS · cargo lost/,
  );
});

test("each officer lends a choice a bonus and a note", () => {
  const world = engaged();
  world.game.specialists.officers = [
    "gunner",
    "navigator",
    "factor",
    "purser",
  ].map((id) => ({ id, loyalty: 100 }));
  const notes = {
    fight: /Gunner/,
    flee: /Navigator/,
    parley: /Factor/,
    surrender: /Purser/,
  };
  for (const [action, note] of Object.entries(notes)) {
    assert.ok(world.combatOfficerBonus(action) > 0, action);
    assert.match(world.combatOfficerNote(action), note);
  }
  assert.equal(world.combatOfficerBonus("pray"), 0);
});

test("fog, rough water and a friendly harbor favor the defender", () => {
  const weather = { visibilityKm: 20, roughness: 0 };
  const world = engaged({ currentWeather: () => weather });
  assert.equal(world.combatLocationAdvantage(), 0);
  Object.assign(weather, { visibilityKm: 4, roughness: 0.5 });
  world.session.nearPort = world.session.currentPort = { name: "Here" };
  assert.ok(Math.abs(world.combatLocationAdvantage() - 0.1) < 1e-9);
});

test("raiders take the cargo they prefer, else the most valuable", () => {
  const world = engaged();
  const [cheap, dear] = Object.keys(goods).sort(
    (a, b) => goods[a].base - goods[b].base,
  );
  assert.equal(world.removeCombatCargo({}), null, "empty hold");
  world.game.cargoLots = [lot("a", cheap), lot("b", dear)];
  assert.equal(world.removeCombatCargo({}).id, "b");
  world.game.cargoLots = [lot("a", cheap), lot("b", dear)];
  assert.equal(world.removeCombatCargo({ cargoPreference: [cheap] }).id, "a");
  assert.deepEqual(
    world.game.cargoLots.map((item) => item.id),
    ["b"],
  );
  assert.equal(world.combatCargoValue(), goods[dear].base);
});

test("a repelled boarding is logged, honored and counted toward legacies", () => {
  const world = engaged();
  const aftermath = world.applyCombatResult("fight", {
    outcome: "repelled",
    victory: true,
    description: "Boarders repelled.",
    componentDamage: { hull: 4 },
    moraleChange: 5,
    coinsLost: 0,
    prizeValue: 60,
    cargoLossRisk: 0,
    crewCasualtyShare: 0,
  });
  assert.equal(world.game.coins, 460);
  assert.equal(world.game.legacyProgress.piratesRepelled, 1);
  assert.equal(world.game.news[0].title, "Sea encounter: Raider repelled");
  assert.match(world.game.news[0].body, /Prize salvage yielded 60 crowns/);
  assert.equal(world.session.pendingShipwreckCause, null);
  assert.ok(aftermath.gains.some((line) => line.label === "Prize salvage"));
});

// A combat seed whose cargo roll lands below the given risk.
function seedRolling(world, below) {
  for (let seed = 1; ; seed++)
    if (world.encounterRollLike(seed + 23) < below) return seed;
}

test("a surrender may cost the cargo raiders want, or find the hold bare", () => {
  const world = engaged();
  const seed = seedRolling(world, 0.5);
  world.beginCombat({ attackStrength: 1, seed }, { defense: 0, maxSpeed: 100 });
  const key = Object.keys(goods)[0];
  world.game.cargoLots = [lot("x", key, 25)];
  const lost = {
    outcome: "surrendered",
    description: "Colors struck.",
    componentDamage: {},
    moraleChange: -6,
    coinsLost: 20,
    prizeValue: 0,
    cargoLossRisk: 0.5,
    crewCasualtyShare: 0,
  };
  const aftermath = world.applyCombatResult("surrender", lost);
  assert.deepEqual(world.game.cargoLots, []);
  assert.match(
    world.game.news[0].body,
    new RegExp(`seized ${goods[key].name}`),
  );
  assert.ok(aftermath.losses.length > 0);
  world.applyCombatResult("surrender", lost);
  assert.match(world.game.news[0].body, /nothing in the hold worth taking/);

  // A roll that spares the cargo must not claim the hold was bare.
  world.game.cargoLots = [lot("y", key, 25)];
  world.applyCombatResult("surrender", { ...lost, cargoLossRisk: 1e-9 });
  assert.equal(world.game.cargoLots.length, 1);
  assert.match(world.game.news[0].body, /left the cargo in the hold untouched/);
  assert.doesNotMatch(world.game.news[0].body, /nothing in the hold/);
});

test("the news names an encounter's outcome in words", () => {
  const world = engaged();
  world.applyCombatResult("fight", {
    outcome: "drivenOff",
    description: "She fled.",
    componentDamage: {},
    moraleChange: 0,
    coinsLost: 0,
    victory: true,
  });
  assert.equal(world.game.news[0].title, "Sea encounter: Drove off a raider");
});

test("a hull holed in the fight leaves a wreck pending", () => {
  const world = engaged();
  world.game.operations.components.hull = 3;
  const aftermath = world.applyCombatResult("fight", {
    outcome: "boarded",
    description: "Overrun.",
    componentDamage: { hull: 50 },
    moraleChange: -10,
    coinsLost: 0,
    prizeValue: 0,
    cargoLossRisk: 0,
    crewCasualtyShare: 0.3,
  });
  assert.equal(
    world.session.pendingShipwreckCause,
    "Raiders holed her below the waterline.",
  );
  assert.equal(aftermath.report, true);
});

test("the duel preview counts the guns a side", () => {
  const world = engaged();
  assert.ok(world.broadsidePreviewGuns() >= 1);
});
