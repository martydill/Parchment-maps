import assert from "node:assert/strict";
import test from "node:test";

import {
  OBLIGATION_DAYS,
  applyComponentDamage,
  adjustedContractReward,
  promisedContractReward,
  adjustedIntelCost,
  buyProvisions,
  combatActionOdds,
  fleeCaughtCoins,
  FLEE_MAX_CHANCE,
  voyageProvisionStatus,
  combatEnemyProfile,
  componentEfficiency,
  contractOutcome,
  createOperationsState,
  estimateVoyageReadiness,
  factionPrivilege,
  fulfillObligationsAtPort,
  intelligenceFreshness,
  maybeCreateObligation,
  normalizeOperationsState,
  processObligations,
  processWages,
  repairOperations,
  repairShipComponent,
  resolveCombatAction,
  routePlanEffects,
  routePlanTotals,
  ROUTE_PLANS,
  resolveHostileEncounter,
  resolveVoyageOperations,
  normalizeRoutePlan,
  shipCondition,
  weatherRoughness,
} from "../src/core/operations.js";

test("operations state normalizes old and invalid saves", () => {
  assert.deepEqual(normalizeOperationsState(null), createOperationsState());
  assert.deepEqual(normalizeOperationsState({}), createOperationsState());
  const state = normalizeOperationsState({
    provisions: 99,
    condition: -4,
    morale: 200,
    wagesDueDay: 0,
    obligations: {},
  });
  assert.equal(state.provisions, 30);
  assert.equal(state.condition, 0);
  assert.deepEqual(state.components, {
    hull: 0,
    rigging: 0,
    rudder: 0,
    fittings: 0,
    weapons: 0,
  });
  assert.equal(state.morale, 100);
  assert.equal(state.wagesDueDay, 1);
  assert.deepEqual(state.obligations, []);
  const partial = normalizeOperationsState({
    provisions: 4,
    condition: 80,
    morale: 60,
    wagesDueDay: 12,
    wageArrears: 7,
    obligations: [{ id: "O1" }],
    nextObligationId: 3,
  });
  assert.equal(partial.wageArrears, 7);
  assert.equal(partial.nextObligationId, 3);
  assert.equal(partial.obligations.length, 1);
  assert.equal(partial.components.hull, 80);
  assert.equal(partial.routePlan, "balanced");
  assert.equal(
    normalizeOperationsState({ routePlan: "fast" }).routePlan,
    "fast",
  );
  assert.equal(
    normalizeOperationsState({ routePlan: "reckless" }).routePlan,
    "balanced",
  );

  const componentSave = normalizeOperationsState({
    condition: 70,
    components: {
      hull: 20,
      rigging: 40,
      rudder: 60,
      fittings: 80,
      weapons: 120,
    },
  });
  assert.deepEqual(componentSave.components, {
    hull: 20,
    rigging: 40,
    rudder: 60,
    fittings: 80,
    weapons: 100,
  });
  assert.equal(componentSave.condition, 60);
});

test("component condition determines aggregate condition and efficiency", () => {
  assert.equal(
    shipCondition({
      hull: 100,
      rigging: 80,
      rudder: 60,
      fittings: 40,
      weapons: 20,
    }),
    60,
  );
  assert.equal(shipCondition(), 100);
  assert.equal(componentEfficiency(100), 1);
  assert.equal(componentEfficiency(0), 0.45);
  assert.equal(componentEfficiency(-20), 0.45);
  assert.equal(componentEfficiency(200), 1);
});

test("component damage is bounded and updates overall condition", () => {
  const result = applyComponentDamage(createOperationsState(), {
    hull: 12.4,
    rigging: -5,
    rudder: 200,
    unknown: 50,
  });
  assert.deepEqual(result.applied, {
    hull: 12,
    rigging: 0,
    rudder: 100,
    fittings: 0,
    weapons: 0,
  });
  assert.equal(result.operations.components.hull, 88);
  assert.equal(result.operations.components.rudder, 0);
  assert.equal(result.operations.condition, 77.6);
});

test("faction ranks grant escalating contract and intelligence benefits", () => {
  assert.equal(factionPrivilege(9).label, "Unproven");
  assert.equal(factionPrivilege(10).label, "Trusted factor");
  assert.equal(factionPrivilege(25).label, "Favored captain");
  assert.equal(factionPrivilege(45).label, "Chartered ally");
  assert.equal(adjustedContractReward(100, 45), 115);
  assert.equal(adjustedIntelCost(100, 25), 85);
  assert.equal(adjustedIntelCost(2, 45), 2);
});

test("intelligence visibly decays before expiry", () => {
  const report = { boughtDay: 2, expiresDay: 8 };
  assert.equal(intelligenceFreshness(report, 3).label, "Current");
  assert.equal(intelligenceFreshness(report, 5).label, "Aging");
  assert.equal(intelligenceFreshness(report, 7).label, "Stale");
  assert.equal(intelligenceFreshness(report, 9).label, "Expired");
  assert.equal(intelligenceFreshness({ expiresDay: 4 }, 4).label, "Stale");
});

test("voyages consume supplies and convert comfort and weather into consequences", () => {
  assert.deepEqual(
    estimateVoyageReadiness(621, {
      crewComfort: 1,
      stormResistance: 1,
    }),
    { days: 1, watches: 1, provisionsNeeded: 2, conditionRisk: 3 },
  );
  // Readiness reports calendar days; costs are charged per watch.
  const long = estimateVoyageReadiness(2500, {
    crewComfort: 1,
    stormResistance: 1,
  });
  assert.equal(long.watches, 3);
  assert.equal(long.days, 1);
  const result = resolveVoyageOperations(createOperationsState(), {
    distance: 2500,
    watches: 2,
    roughness: 0.8,
    stats: { crewComfort: 1, stormResistance: 1 },
  });
  assert.equal(result.provisionsUsed, 4);
  assert.ok(result.damage > 0);
  assert.ok(result.componentDamage.hull > 0);
  assert.ok(result.componentDamage.rigging > 0);
  assert.ok(result.operations.condition < 100);
  assert.ok(result.operations.morale < 75);

  const hungry = resolveVoyageOperations(
    { ...createOperationsState(), provisions: 0 },
    {
      distance: 620,
      days: 1,
      roughness: 0,
      stats: { crewComfort: 1.5, stormResistance: 2 },
    },
  );
  assert.ok(hungry.shortage > 0);
  assert.ok(hungry.operations.morale < result.operations.morale);
  // Hunger already charged at sea is credited back, once.
  const charged = resolveVoyageOperations(
    { ...createOperationsState(), provisions: 0, hungerCharged: 14 },
    {
      distance: 620,
      days: 1,
      roughness: 0,
      stats: { crewComfort: 1.5, stormResistance: 2 },
    },
  );
  assert.equal(
    charged.operations.morale,
    Math.min(100, hungry.operations.morale + 14),
  );
  assert.equal(charged.operations.hungerCharged, 0);
  assert.equal(normalizeOperationsState({}).hungerCharged, 0);
  assert.equal(
    normalizeOperationsState({ hungerCharged: "x" }).hungerCharged,
    0,
  );
  const capped = resolveVoyageOperations(createOperationsState(), {
    distance: 100000,
    days: 100,
    roughness: 10,
    stats: { crewComfort: 0.1, stormResistance: 0.1 },
  });
  assert.equal(capped.damage, 35);
  assert.equal(capped.repairs, 1);
  assert.equal(capped.operations.condition, 65.4);
  assert.ok(capped.speedMultiplier < 0.7);
});

test("route plans change readiness estimates and voyage consequences", () => {
  assert.equal(normalizeRoutePlan("cautious"), "cautious");
  assert.equal(normalizeRoutePlan("unknown"), "balanced");
  assert.equal(
    routePlanEffects("battle").defenseBonus,
    ROUTE_PLANS.battle.defenseBonus,
  );

  const stats = { crewComfort: 1, stormResistance: 1 };
  const balanced = estimateVoyageReadiness(2500, stats, "balanced");
  const fast = estimateVoyageReadiness(2500, stats, "fast");
  const cautious = estimateVoyageReadiness(2500, stats, "cautious");
  const rationing = estimateVoyageReadiness(2500, stats, "rationing");

  assert.ok(fast.watches < balanced.watches);
  assert.ok(fast.conditionRisk > balanced.conditionRisk);
  assert.ok(cautious.watches > balanced.watches);
  assert.ok(cautious.conditionRisk < balanced.conditionRisk);
  assert.ok(rationing.provisionsNeeded < balanced.provisionsNeeded);

  const baseVoyage = resolveVoyageOperations(createOperationsState(), {
    distance: 2500,
    roughness: 0.8,
    stats,
    routePlan: "balanced",
  });
  const fastVoyage = resolveVoyageOperations(createOperationsState(), {
    distance: 2500,
    roughness: 0.8,
    stats,
    routePlan: "fast",
  });
  const cautiousVoyage = resolveVoyageOperations(createOperationsState(), {
    distance: 2500,
    roughness: 0.8,
    stats,
    routePlan: "cautious",
  });
  const rationedVoyage = resolveVoyageOperations(createOperationsState(), {
    distance: 2500,
    roughness: 0.8,
    stats,
    routePlan: "rationing",
  });
  const plannedStateVoyage = resolveVoyageOperations(
    { ...createOperationsState(), routePlan: "cautious" },
    {
      distance: 2500,
      roughness: 0.8,
      stats,
    },
  );
  const battleVoyage = resolveVoyageOperations(createOperationsState(), {
    distance: 2500,
    roughness: 0.8,
    stats,
    routePlan: "battle",
  });

  assert.equal(fastVoyage.routePlan, "fast");
  assert.ok(
    fastVoyage.componentDamage.rigging > baseVoyage.componentDamage.rigging,
  );
  assert.ok(cautiousVoyage.damage < baseVoyage.damage);
  assert.ok(rationedVoyage.provisionsNeeded < baseVoyage.provisionsNeeded);
  assert.ok(rationedVoyage.operations.morale < baseVoyage.operations.morale);
  assert.equal(plannedStateVoyage.routePlan, "cautious");
  assert.equal(battleVoyage.routePlan, "battle");
  assert.ok(
    battleVoyage.componentDamage.weapons > baseVoyage.componentDamage.weapons,
  );
});

test("weather roughness uses explicit weather data and storm resistance", () => {
  assert.equal(weatherRoughness({ roughness: 0.5 }, 2), 0.25);
  assert.equal(weatherRoughness({ roughness: 0.5 }, 0.1), 1);
  assert.equal(weatherRoughness({}, 1), 0);
});

test("defensive armament deters and repels hostile encounters", () => {
  let encounterSeed = 0;
  while (
    !resolveHostileEncounter({
      distance: 1600,
      risk: 0.8,
      defense: 0,
      seed: encounterSeed,
    }).encountered
  )
    encounterSeed += 1;

  const unarmed = resolveHostileEncounter({
    distance: 1600,
    risk: 0.8,
    defense: 0,
    seed: encounterSeed,
  });
  assert.equal(unarmed.encountered, true);
  assert.equal(unarmed.repelled, false);
  assert.ok(unarmed.conditionDamage > 0);
  assert.ok(unarmed.coinsLost > 0);
  assert.ok(unarmed.moraleChange < 0);

  const armed = resolveHostileEncounter({
    distance: 1600,
    risk: 0.8,
    defense: 3,
    seed: encounterSeed,
  });
  if (armed.encountered) {
    assert.equal(armed.repelled, true);
    assert.equal(armed.coinsLost, 0);
    assert.ok(armed.moraleChange > 0);
  }

  assert.deepEqual(
    resolveHostileEncounter({
      distance: 0,
      risk: 0.8,
      defense: 0,
      seed: encounterSeed,
    }),
    {
      encountered: false,
      repelled: false,
      conditionDamage: 0,
      componentDamage: {},
      moraleChange: 0,
      coinsLost: 0,
    },
  );
});

test("combat actions offer escape, negotiation, fighting, and surrender", () => {
  const defaults = resolveCombatAction({});
  assert.equal(defaults.outcome, "surrendered");
  assert.equal(defaults.coinsLost, 0);

  const bounded = resolveCombatAction({
    action: "surrender",
    attackStrength: 99,
    coins: -10,
  });
  assert.equal(bounded.componentDamage.fittings, 5);

  assert.equal(
    resolveCombatAction({
      action: "flee",
      attackStrength: 1,
      maxSpeed: 300,
      morale: 100,
      seed: 1,
    }).outcome,
    "escaped",
  );
  const caught = resolveCombatAction({
    action: "flee",
    attackStrength: 3,
    maxSpeed: 0,
    morale: 0,
    coins: 50,
    seed: 1,
  });
  assert.equal(caught.outcome, "caught");
  assert.ok(caught.componentDamage.rigging > 0);

  const parley = resolveCombatAction({
    action: "parley",
    attackStrength: 2,
    coins: 100,
  });
  assert.equal(parley.outcome, "parleyed");
  assert.equal(parley.coinsLost, 21);
  assert.ok(parley.description.includes("21 crowns"));

  const penniless = resolveCombatAction({
    action: "parley",
    attackStrength: 2,
  });
  assert.equal(penniless.coinsLost, 0);
  assert.ok(penniless.componentDamage.fittings > 0);

  // A purse short of the ransom is emptied and the rest stripped from the
  // ship, so one crown cannot buy off a full demand.
  const shortPurse = resolveCombatAction({
    action: "parley",
    attackStrength: 2,
    coins: 1,
    cargoValue: 40,
  });
  assert.equal(shortPurse.coinsLost, 1);
  assert.ok(shortPurse.componentDamage.fittings > 0);
  assert.ok(
    shortPurse.componentDamage.fittings <= penniless.componentDamage.fittings,
  );
  assert.ok(shortPurse.cargoLossRisk > 0 && shortPurse.cargoLossRisk <= 0.55);
  assert.ok(shortPurse.moraleChange < -1);
  assert.ok(shortPurse.description.includes("21-crown ransom"));
  assert.equal(parley.componentDamage.fittings, undefined);

  const victory = resolveCombatAction({
    action: "fight",
    attackStrength: 1,
    defense: 3,
    morale: 100,
  });
  assert.equal(victory.outcome, "repelled");
  assert.equal(victory.moraleChange, 5);
  assert.ok(victory.prizeValue > 0);

  const defeat = resolveCombatAction({
    action: "fight",
    attackStrength: 3,
    defense: 0,
    morale: 0,
    coins: 100,
  });
  assert.equal(defeat.outcome, "boarded");
  assert.ok(defeat.componentDamage.hull > 0);

  const surrendered = resolveCombatAction({
    action: "surrender",
    attackStrength: 2,
    coins: 10,
  });
  assert.equal(surrendered.outcome, "surrendered");
  assert.equal(surrendered.coinsLost, 10);
});

test("combat profiles change ransom, chase, and prize stakes", () => {
  const privateer = combatEnemyProfile(12, 2);
  assert.ok(privateer.id);
  assert.ok(privateer.cargoPreference.length > 0);

  const easyParley = resolveCombatAction({
    action: "parley",
    attackStrength: 2,
    coins: 100,
    profile: "smugglers",
  });
  const hardParley = resolveCombatAction({
    action: "parley",
    attackStrength: 2,
    coins: 100,
    profile: "desperate",
  });
  assert.ok(easyParley.coinsLost < hardParley.coinsLost);

  const fastCutters = resolveCombatAction({
    action: "flee",
    attackStrength: 2,
    maxSpeed: 100,
    morale: 50,
    seed: 9,
    profile: "cutters",
    cargoValue: 60,
  });
  assert.equal(fastCutters.outcome, "caught");
  assert.ok(fastCutters.cargoLossRisk > 0);

  const gunnerVictory = resolveCombatAction({
    action: "fight",
    attackStrength: 2,
    defense: 1.2,
    morale: 60,
    seed: 4,
    profile: { id: "custom", label: "Custom raider", fightModifier: -0.2 },
    officerBonus: 1,
    locationAdvantage: 0.08,
    cargoValue: 100,
  });
  assert.equal(gunnerVictory.outcome, "repelled");
  assert.ok(gunnerVictory.prizeValue > 0);
});

test("weekly wages, provisions, and repairs create predictable operating costs", () => {
  // A wage period's pay covers twelve watches (two days of six watches).
  assert.equal(createOperationsState().wagesDueDay, 3);
  const wages = processWages(createOperationsState(), 3, 35);
  assert.equal(wages.paid, 31);
  assert.equal(wages.coins, 4);
  assert.equal(wages.operations.morale, 83);
  const missed = processWages(createOperationsState(), 3, 5);
  assert.equal(missed.missed, 31);
  assert.equal(missed.operations.wageArrears, 31);
  assert.equal(missed.operations.morale, 47);
  // Days 3, 5 and 7 all fall due by day 8.
  const multiple = processWages(createOperationsState(), 8, 400);
  assert.equal(multiple.paid, 93);
  assert.equal(multiple.operations.wagesDueDay, 9);
  assert.equal(multiple.arrearsPaid, 0);

  const provisioned = buyProvisions(
    { ...createOperationsState(), provisions: 10 },
    12,
  );
  assert.equal(provisioned.purchased, 4);
  assert.equal(provisioned.coins, 0);
  const repaired = repairOperations(
    {
      ...createOperationsState(),
      condition: 90,
      components: {
        hull: 90,
        rigging: 90,
        rudder: 90,
        fittings: 90,
        weapons: 90,
      },
    },
    9,
  );
  assert.equal(repaired.repaired, 4);
  assert.equal(repaired.coins, 1);
  assert.equal(repairOperations(createOperationsState(), 100).repaired, 0);
  const targeted = repairShipComponent(
    {
      ...createOperationsState(),
      components: {
        hull: 80,
        rigging: 90,
        rudder: 100,
        fittings: 100,
        weapons: 100,
      },
    },
    15,
    "hull",
  );
  assert.equal(targeted.ok, true);
  assert.equal(targeted.repaired, 7);
  assert.equal(targeted.operations.components.hull, 87);
  assert.equal(targeted.coins, 1);
  assert.equal(
    repairShipComponent(createOperationsState(), 10, "mast").ok,
    false,
  );
  assert.equal(
    buyProvisions({ ...createOperationsState(), provisions: 30 }, 100)
      .purchased,
    0,
  );
});

test("contracts resolve to on-time, late, and defaulted outcomes", () => {
  const contract = { reward: 100, influence: 8, deadline: 5 };
  assert.deepEqual(contractOutcome(contract, 5, 10), {
    grade: "On time",
    reward: 105,
    standing: 8,
    completed: true,
  });
  assert.equal(contractOutcome(contract, 6).reward, 55);
  assert.equal(contractOutcome(contract, 7).grade, "Defaulted");
});

test("favored factions create obligations that can be fulfilled or failed", () => {
  let result = maybeCreateObligation(createOperationsState(), "Guild", 25, 3);
  assert.equal(result.obligation.dueDay, 3 + OBLIGATION_DAYS);
  // One six-watch day: about as long as the four two-watch days it replaced.
  assert.equal(OBLIGATION_DAYS, 1);
  assert.equal(
    maybeCreateObligation(result.operations, "Guild", 50, 4).obligation,
    null,
  );
  const fulfilled = fulfillObligationsAtPort(result.operations, ["Guild"], 4);
  assert.equal(fulfilled.fulfilled.length, 1);
  assert.equal(
    fulfillObligationsAtPort(result.operations, ["Other"], 12).fulfilled.length,
    0,
  );
  assert.equal(
    fulfillObligationsAtPort(fulfilled.operations, ["Guild"], 4).fulfilled
      .length,
    0,
  );

  result = maybeCreateObligation(createOperationsState(), "League", 25, 1);
  const failed = processObligations(result.operations, 10);
  assert.equal(failed.failed.length, 1);
  assert.equal(processObligations(failed.operations, 11).failed.length, 0);
  assert.equal(
    maybeCreateObligation(createOperationsState(), "Minor", 24, 1).obligation,
    null,
  );
});

test("repair patch days persist through normalization and older saves", () => {
  assert.equal(createOperationsState().patchedDay, 0);
  assert.equal(normalizeOperationsState({}).patchedDay, 0);
  assert.equal(normalizeOperationsState(null).patchedDay, 0);
  assert.equal(normalizeOperationsState({ patchedDay: 12 }).patchedDay, 12);
  assert.equal(normalizeOperationsState({ patchedDay: 9.7 }).patchedDay, 9);
  assert.equal(normalizeOperationsState({ patchedDay: -4 }).patchedDay, 0);
  assert.equal(
    normalizeOperationsState({ patchedDay: "yesterday" }).patchedDay,
    0,
  );
  const damaged = applyComponentDamage(
    normalizeOperationsState({ patchedDay: 12 }),
    { hull: 10 },
  );
  assert.equal(damaged.operations.patchedDay, 12);
});

test("raider crews suit the hull they sail", () => {
  const seen = { 1: new Set(), 2: new Set(), 3: new Set() };
  for (const strength of [1, 2, 3])
    for (let seed = 0; seed < 400; seed++) {
      const profile = combatEnemyProfile(seed, strength);
      assert.ok(profile.strengths.includes(strength));
      seen[strength].add(profile.id);
    }
  // A heavy boarding ship is never crewed by fast cutters or smugglers, and
  // a light raider never carries a boarding party.
  assert.deepEqual([...seen[3]].sort(), ["boarders", "privateers"]);
  assert.ok(!seen[1].has("boarders"));
  assert.ok(seen[2].has("cutters") && seen[2].has("boarders"));
  // Out-of-range strengths fall back to the nearest tier.
  assert.ok(combatEnemyProfile(5, 9).strengths.includes(3));
  assert.ok(combatEnemyProfile(5, "x").strengths.includes(1));
});

test("perishable cargo delivered late has spoiled and earns nothing", () => {
  const contract = { reward: 100, influence: 5, deadline: 4, perishable: true };
  assert.equal(contractOutcome(contract, 4).grade, "On time");
  const spoiled = contractOutcome(contract, 5);
  assert.equal(spoiled.grade, "Spoiled");
  assert.equal(spoiled.reward, 0);
  assert.equal(spoiled.completed, false);
  assert.ok(spoiled.standing < 0);
  // Ordinary cargo a day late is still paid in part.
  const late = contractOutcome({ ...contract, perishable: false }, 5);
  assert.equal(late.grade, "Late");
  assert.ok(late.reward > 0);
});

test("combat odds describe both branches without revealing the encounter roll", () => {
  const base = {
    attackStrength: 2,
    maxSpeed: 40,
    morale: 60,
    coins: 80,
    cargoValue: 50,
  };
  const flee = combatActionOdds({ ...base, action: "flee" });
  assert.ok(flee.chance >= 0.12 && flee.chance <= 0.86);
  assert.equal(flee.success.outcome, "escaped");
  assert.equal(flee.failure.outcome, "caught");
  // Every seed resolves to one of the two previewed branches.
  for (const seed of [1, 2, 3, 40, 500]) {
    const outcome = resolveCombatAction({
      ...base,
      action: "flee",
      seed,
    }).outcome;
    assert.ok(["escaped", "caught"].includes(outcome));
  }

  const even = combatActionOdds({
    ...base,
    action: "fight",
    attackStrength: 1,
    defense: 0,
    morale: 55,
  });
  assert.ok(even.chance > 0 && even.chance < 1);
  assert.equal(even.success.outcome, "repelled");
  assert.equal(even.failure.outcome, "boarded");

  const hopeless = combatActionOdds({
    ...base,
    action: "fight",
    attackStrength: 3,
    morale: 0,
  });
  assert.equal(hopeless.chance, 0);
  assert.equal(hopeless.success, null);
  assert.equal(hopeless.failure.outcome, "boarded");

  const certain = combatActionOdds({
    ...base,
    action: "fight",
    attackStrength: 1,
    defense: 5,
  });
  assert.equal(certain.chance, 1);
  assert.equal(certain.failure, null);

  const parley = combatActionOdds({ ...base, action: "parley" });
  assert.equal(parley.chance, 1);
  assert.equal(parley.success.outcome, "parleyed");
  assert.equal(parley.failure, null);

  const fallback = combatActionOdds();
  assert.equal(fallback.success.outcome, "surrendered");
  const defaults = combatActionOdds({ action: "flee" });
  assert.equal(defaults.success.outcome, "escaped");
  assert.equal(
    resolveCombatAction({ action: "flee", roll: 5 }).outcome,
    "caught",
  );
});

test("provision status previews the landfall shortage while underway", () => {
  const fed = voyageProvisionStatus(14, 2, { crewComfort: 1 });
  assert.equal(fed.used, 4);
  assert.equal(fed.shortage, 0);
  assert.equal(fed.watchesLeft, 5);
  assert.equal(fed.moralePenalty, 0);

  const hungry = voyageProvisionStatus(0, 3, {});
  assert.equal(hungry.used, 0);
  assert.equal(hungry.shortage, 6);
  assert.equal(hungry.watchesLeft, 0);
  assert.equal(hungry.moralePenalty, 42);

  const garbage = voyageProvisionStatus("x", "y");
  assert.equal(garbage.shortage, 2);
  const softened = voyageProvisionStatus(0, 1, { moraleLossMultiplier: 0.5 });
  assert.equal(softened.moralePenalty, 7);
});

test("promised contract rewards match what an on-time delivery pays", () => {
  const contract = { reward: 126, deadline: 3, influence: 8 };
  for (const standing of [0, 30, 80])
    for (const multiplier of [1, 1.06])
      assert.equal(
        promisedContractReward(contract, standing, multiplier),
        Math.round(contractOutcome(contract, 3, standing).reward * multiplier),
      );
  assert.equal(promisedContractReward(contract), 126);
  assert.ok(promisedContractReward(contract, 80) > 126);
});

test("fleeing is costly: escapes strain the ship and capture takes a share of the purse", () => {
  const escape = resolveCombatAction({
    action: "flee",
    attackStrength: 2,
    maxSpeed: 300,
    morale: 100,
    roll: 0,
  });
  assert.equal(escape.outcome, "escaped");
  assert.equal(escape.componentDamage.rigging, 3);
  assert.equal(escape.moraleChange, -1);
  assert.equal(escape.coinsLost, 0);

  const caught = resolveCombatAction({
    action: "flee",
    attackStrength: 2,
    maxSpeed: 300,
    morale: 100,
    coins: 2000,
    cargoValue: 100,
    roll: 0.999,
  });
  assert.equal(caught.outcome, "caught");
  assert.deepEqual(caught.componentDamage, { rigging: 16, hull: 9 });
  assert.equal(caught.moraleChange, -12);
  // 10 + 8 per strength, plus a tenth of the purse.
  assert.equal(caught.coinsLost, 226);
  assert.ok(Math.abs(caught.cargoLossRisk - 0.64) < 1e-12);

  // The toll never exceeds the purse, and an empty purse loses nothing.
  assert.equal(fleeCaughtCoins(15, 3), 15);
  assert.equal(fleeCaughtCoins(0, 1), 0);
  assert.equal(fleeCaughtCoins(-5, 1), 0);
  assert.equal(fleeCaughtCoins("x", 1), 0);
  assert.equal(fleeCaughtCoins(100, 1), 28);

  // Even the fastest ship with the best crew is never certain to escape.
  const best = combatActionOdds({
    action: "flee",
    attackStrength: 1,
    maxSpeed: 1000,
    morale: 100,
  });
  assert.equal(best.chance, FLEE_MAX_CHANCE);
  // A starting cutter (175 speed, 75 morale) against an armed corsair now
  // escapes about half the time.
  const starter = combatActionOdds({
    action: "flee",
    attackStrength: 2,
    maxSpeed: 175,
    morale: 75,
  });
  assert.ok(starter.chance > 0.4 && starter.chance < 0.55, starter.chance);
});

test("surrender gives up cargo before the strongbox and costs less than a parley", () => {
  const laden = resolveCombatAction({
    action: "surrender",
    attackStrength: 2,
    coins: 200,
    cargoValue: 120,
  });
  assert.equal(laden.coinsLost, 0);
  assert.ok(laden.cargoLossRisk > 0);
  const empty = resolveCombatAction({
    action: "surrender",
    attackStrength: 2,
    coins: 200,
  });
  const parley = resolveCombatAction({
    action: "parley",
    attackStrength: 2,
    coins: 200,
  });
  assert.equal(empty.cargoLossRisk, 0);
  assert.ok(empty.coinsLost > 0);
  assert.ok(empty.coinsLost < parley.coinsLost);
  assert.match(empty.description, /hold empty/);
});

test("combat previews describe outcomes as possibilities", () => {
  for (const action of ["flee", "parley", "fight", "surrender"]) {
    const { success, failure } = combatActionOdds({
      action,
      attackStrength: 2,
      coins: 100,
      cargoValue: action === "surrender" ? 50 : 0,
    });
    for (const result of [success, failure].filter(Boolean)) {
      assert.match(result.preview, /would/);
      assert.notEqual(result.preview, result.description);
    }
  }
  const penniless = resolveCombatAction({
    action: "parley",
    attackStrength: 1,
  });
  assert.match(penniless.preview, /would take their payment/);
});

test("an attack bonus sends stronger raiders without changing who is met", () => {
  for (let seed = 0; seed < 200; seed++) {
    const base = resolveHostileEncounter({ distance: 1600, risk: 1, seed });
    const strong = resolveHostileEncounter({
      distance: 1600,
      risk: 1,
      seed,
      attackBonus: 1,
    });
    assert.equal(strong.encountered, base.encountered);
    if (!base.encountered) continue;
    assert.equal(strong.attackStrength, base.attackStrength + 1);
    assert.ok(strong.coinsLost > base.coinsLost);
  }
  const ignored = resolveHostileEncounter({
    distance: 1600,
    risk: 1,
    seed: 3,
    attackBonus: "x",
  });
  assert.deepEqual(
    ignored,
    resolveHostileEncounter({ distance: 1600, risk: 1, seed: 3 }),
  );
});

test("route plan totals weigh days at sea against stores per watch", () => {
  const balanced = routePlanTotals("balanced");
  assert.deepEqual(balanced, { days: 1, stores: 1, wear: 1 });
  const fast = routePlanTotals("fast");
  assert.ok(fast.days < 0.8 && fast.stores < 0.75);
  const cautious = routePlanTotals("cautious");
  assert.ok(cautious.stores > 1.5 && cautious.wear < 0.6);
  // Hard rationing and a fast passage use similar stores overall.
  assert.ok(Math.abs(routePlanTotals("rationing").stores - fast.stores) < 0.1);
  assert.deepEqual(routePlanTotals("unknown"), balanced);
});

test("an empty purse is not plundered in the telling", () => {
  const broke = resolveCombatAction({
    action: "surrender",
    attackStrength: 2,
    coins: 0,
  });
  assert.equal(broke.coinsLost, 0);
  assert.match(broke.description, /strongbox empty/);
  assert.doesNotMatch(broke.description, /purse/);
  assert.match(broke.preview, /empty hold and purse/);

  const caughtBroke = resolveCombatAction({
    action: "flee",
    attackStrength: 3,
    maxSpeed: 0,
    morale: 0,
    coins: 0,
    seed: 1,
  });
  assert.equal(caughtBroke.outcome, "caught");
  assert.equal(caughtBroke.coinsLost, 0);
  assert.match(caughtBroke.description, /found the strongbox empty/);
  assert.match(caughtBroke.preview, /holds nothing/);

  const caughtRich = resolveCombatAction({
    action: "flee",
    attackStrength: 3,
    maxSpeed: 0,
    morale: 0,
    coins: 200,
    seed: 1,
  });
  assert.ok(caughtRich.coinsLost > 0);
  assert.match(caughtRich.description, /plundered the strongbox/);
});

test("wage arrears are settled from the purse once current wages are met", () => {
  const owing = { ...createOperationsState(), wageArrears: 40, morale: 50 };
  // Not yet due: back pay alone is settled, a week's wage at a time.
  const settled = processWages(owing, 1, 100, 31);
  assert.equal(settled.arrearsPaid, 40);
  assert.equal(settled.paid, 40);
  assert.equal(settled.coins, 60);
  assert.equal(settled.operations.wageArrears, 0);
  assert.equal(settled.operations.morale, 58);

  // Due wages come first; what remains pays down only whole installments.
  const partial = processWages(owing, 3, 70, 31);
  assert.equal(partial.paid, 62);
  assert.equal(partial.arrearsPaid, 31);
  assert.equal(partial.coins, 8);
  assert.equal(partial.operations.wageArrears, 9);

  // A missed wage settles no back pay at all.
  const missed = processWages(owing, 3, 20, 31);
  assert.equal(missed.arrearsPaid, 0);
  assert.equal(missed.coins, 20);
  assert.equal(missed.operations.wageArrears, 71);

  // An empty purse or a crew drawing no wage leaves the debt standing.
  assert.equal(processWages(owing, 1, 0, 31).operations.wageArrears, 40);
  assert.equal(processWages(owing, 1, 500, 0).operations.wageArrears, 40);
});
