import assert from "node:assert/strict";
import test from "node:test";
import { FACTION_NAMES, PORT_NAMES } from "../src/names.js";

import {
  officerAbilityUnlocked,
  adjustSpecialistLoyalty,
  createSpecialistState,
  OFFICER_AMBITIONS,
  officerRequestNeedingAction,
  normalizeSpecialistState,
  resolveSpecialistEvent,
  SPECIALIST_ROSTER,
  specialistCombatBonus,
  specialistExplorationBonus,
  specialistPower,
  specialistRewardMultiplier,
  specialistVoyageModifiers,
  specialistsAboard,
} from "../src/core/specialists.js";

test("specialist roster supplies a named character for every officer role", () => {
  assert.equal(SPECIALIST_ROSTER.length, 8);
  assert.deepEqual(
    SPECIALIST_ROSTER.map((officer) => officer.role),
    [
      "Navigator",
      "Purser",
      "Boatswain",
      "Gunner",
      "Surgeon",
      "Factor",
      "Smuggler",
      "Naturalist",
    ],
  );
  for (const officer of SPECIALIST_ROSTER) {
    assert.ok(officer.name);
    assert.ok(officer.emblem);
    assert.ok(officer.benefit);
    assert.ok(officer.flaw);
    assert.ok(officer.ambition);
    assert.ok(officer.relationship);
  }
});

test("specialist state normalizes legacy and invalid saves", () => {
  assert.deepEqual(normalizeSpecialistState(), createSpecialistState());
  const state = normalizeSpecialistState({
    officers: [
      { id: "navigator", loyalty: 200, events: -2 },
      { id: "gunner", loyalty: -5, events: 2.8 },
    ],
    lastEventDay: -4,
  });
  assert.equal(state.officers[0].loyalty, 100);
  assert.equal(state.officers[0].events, 0);
  assert.equal(state.officers[3].loyalty, 0);
  assert.equal(state.officers[3].events, 2);
  assert.equal(state.lastEventDay, 0);
});

test("loyalty scales all specialist mechanical benefits", () => {
  const state = createSpecialistState();
  assert.equal(specialistPower(state, "missing"), 0);
  assert.ok(specialistCombatBonus(state) > 0);
  assert.ok(specialistExplorationBonus(state) > 0);
  assert.ok(specialistRewardMultiplier(state) > 1);
  const modifiers = specialistVoyageModifiers(state);
  assert.ok(modifiers.distanceMultiplier < 1);
  assert.ok(modifiers.provisionMultiplier < 1);
  assert.ok(modifiers.damageMultiplier < 1);
  assert.ok(modifiers.moraleLossMultiplier < 1);
  assert.equal(
    adjustSpecialistLoyalty(state, "unknown", 5).officers[0].loyalty,
    60,
  );
  assert.equal(
    adjustSpecialistLoyalty(state, "gunner", -80).officers[3].loyalty,
    0,
  );
});

// Officers act every four days (the old seven-day cadence in play time).
test("regular personal events reflect loyalty and rotate through officers", () => {
  // An officer steps forward every seven watches: every other six-watch day.
  const early = resolveSpecialistEvent(createSpecialistState(), 1);
  assert.equal(early.event, null);
  const positive = resolveSpecialistEvent(early.state, 2);
  assert.match(positive.event.title, /Eira Voss/);
  assert.equal(positive.event.morale, 1);
  assert.equal(resolveSpecialistEvent(positive.state, 3).event, null);

  let low = adjustSpecialistLoyalty(createSpecialistState(), "purser", -30);
  low.lastEventDay = 2;
  const negative = resolveSpecialistEvent(low, 4);
  assert.match(negative.event.title, /Silas Quill/);
  assert.equal(negative.event.coins, -3);
  assert.equal(negative.state.officers[1].events, 1);

  let favored = adjustSpecialistLoyalty(createSpecialistState(), "factor", 20);
  favored.lastEventDay = 26;
  const factor = resolveSpecialistEvent(favored, 28);
  assert.equal(factor.event.coins, 3);
});

test("officer request flags the captain only when action is possible", () => {
  const state = createSpecialistState();
  const [first, second] = state.officers;
  const destination = OFFICER_AMBITIONS[first.id].destination;
  assert.equal(officerRequestNeedingAction(state, destination), null);
  assert.equal(officerRequestNeedingAction(undefined), null);

  first.ambition = { status: "accepted", offeredDay: 3, deadline: 9 };
  assert.equal(officerRequestNeedingAction(state), null);
  assert.equal(officerRequestNeedingAction(state, "Elsewhere"), null);
  assert.equal(officerRequestNeedingAction(state, destination), first);

  second.ambition = { status: "offered", offeredDay: 4, deadline: 10 };
  assert.equal(officerRequestNeedingAction(state), second);
  assert.equal(officerRequestNeedingAction(state, destination), second);

  for (const status of ["completed", "refused", "failed"]) {
    first.ambition.status = status;
    second.ambition.status = status;
    assert.equal(officerRequestNeedingAction(state, destination), null);
  }
});

test("officers commanding fleet vessels lend the flagship nothing", () => {
  const specialists = normalizeSpecialistState({
    officers: [
      { id: "gunner", loyalty: 100, ambition: { status: "completed" } },
      { id: "navigator", loyalty: 100 },
    ],
  });
  const game = {
    specialists,
    fleet: { captainAssignments: { gunner: "ship-1" } },
  };
  const aboard = specialistsAboard(game);
  assert.deepEqual(aboard.away, ["gunner"]);
  assert.equal(specialistPower(aboard, "gunner"), 0);
  assert.equal(officerAbilityUnlocked(aboard, "gunner"), false);
  assert.equal(specialistCombatBonus(aboard), 0);
  assert.equal(specialistPower(aboard, "navigator"), 1, "still aboard");
  assert.ok(specialistCombatBonus(specialists) > 0, "full roster unchanged");
  assert.equal(specialistsAboard({ specialists }).away, undefined);
  assert.equal(
    specialistsAboard({ specialists, fleet: { captainAssignments: null } })
      .away,
    undefined,
  );
  assert.deepEqual(
    normalizeSpecialistState({ away: ["nobody", "gunner", "gunner"] }).away,
    ["gunner"],
    "unknown and repeated ids are dropped",
  );
  assert.equal(normalizeSpecialistState({ away: "gunner" }).away, undefined);
});

test("every officer hails from a real port and serves a real faction", () => {
  const ports = new Set(Object.values(PORT_NAMES));
  const factions = new Set(Object.values(FACTION_NAMES));
  for (const officer of SPECIALIST_ROSTER) {
    assert.ok(ports.has(officer.origin), `${officer.id}: ${officer.origin}`);
    assert.ok(
      factions.has(officer.relationship),
      `${officer.id}: ${officer.relationship}`,
    );
  }
});
