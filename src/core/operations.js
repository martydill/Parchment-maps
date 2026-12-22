import { clamp } from "./math.js";
import {
  applyCrewVoyage,
  createCrewState,
  crewVoyageModifiers,
  crewWeeklyWage,
  normalizeCrewState,
  WAGE_PERIOD_DAYS,
} from "./crew.js";
import {
  estimateVoyageWatches,
  tunedDays,
  watchesToDays,
} from "./voyage-time.js";
import { lateDeliveryGraceDays } from "./contracts.js";

const FACTION_PRIVILEGES = Object.freeze([
  {
    standing: 10,
    label: "Trusted factor",
    privilege: "Warehousing",
    contractReward: 0.05,
  },
  {
    standing: 25,
    label: "Favored captain",
    privilege: "Customs exemption · exclusive cargo · better credit",
    contractReward: 0.1,
    intelDiscount: 0.15,
  },
  {
    standing: 45,
    label: "Chartered ally",
    privilege: "Armed escorts · restricted ship upgrades",
    contractReward: 0.15,
    intelDiscount: 0.25,
  },
]);

export const SHIP_COMPONENTS = Object.freeze({
  hull: { label: "Hull", repairCost: 2 },
  rigging: { label: "Rigging", repairCost: 2 },
  rudder: { label: "Rudder", repairCost: 2 },
  fittings: { label: "Cargo fittings", repairCost: 2 },
  weapons: { label: "Weapons", repairCost: 2 },
});

export const COMBAT_ENEMY_PROFILES = Object.freeze({
  privateers: {
    id: "privateers",
    label: "Hungry privateers",
    description: "They want a quick prize more than blood.",
    parleyMultiplier: 0.82,
    fleeModifier: 0.03,
    fightModifier: -0.08,
    strengths: [1, 2, 3],
    cargoPreference: ["provisions", "spice", "silk"],
  },
  desperate: {
    id: "desperate",
    label: "Desperate pirates",
    description: "Their hull rides low and their crew looks reckless.",
    parleyMultiplier: 1.18,
    fleeModifier: -0.03,
    fightModifier: 0.12,
    strengths: [1, 2],
    cargoPreference: ["medicine", "provisions", "fittings"],
  },
  cutters: {
    id: "cutters",
    label: "Fast cutters",
    description: "Lean sails and shallow keels make them hard to shake.",
    parleyMultiplier: 1,
    fleeModifier: -0.12,
    fightModifier: -0.02,
    strengths: [1, 2],
    cargoPreference: ["tea", "spice", "pearls"],
  },
  boarders: {
    id: "boarders",
    label: "Boarding brutes",
    description: "Grapnels hang ready from their rails.",
    parleyMultiplier: 1.1,
    fleeModifier: -0.05,
    fightModifier: 0.18,
    strengths: [2, 3],
    cargoPreference: ["iron", "fittings", "garments"],
  },
  smugglers: {
    id: "smugglers",
    label: "Mistaken smugglers",
    description: "They are dangerous, but not eager for witnesses.",
    parleyMultiplier: 0.72,
    fleeModifier: 0.06,
    fightModifier: -0.15,
    strengths: [1, 2],
    cargoPreference: ["salt", "ore", "grain"],
  },
});

// Each crew temperament suits certain hulls: fast cutters and smugglers do
// not sail heavy boarding ships, and boarding brutes need a ship big enough
// to carry a boarding party.
export function combatEnemyProfile(seed = 0, strength = 1) {
  const tier = Math.min(3, Math.max(1, Math.floor(Number(strength) || 1)));
  const profiles = Object.values(COMBAT_ENEMY_PROFILES).filter((profile) =>
    profile.strengths.includes(tier),
  );
  const roll = encounterRoll(Number(seed) + strength * 19);
  return profiles[
    Math.min(profiles.length - 1, Math.floor(roll * profiles.length))
  ];
}

function normalizeCombatProfile(profile) {
  if (!profile) return COMBAT_ENEMY_PROFILES.privateers;
  if (typeof profile === "string")
    return COMBAT_ENEMY_PROFILES[profile] || COMBAT_ENEMY_PROFILES.privateers;
  return { ...COMBAT_ENEMY_PROFILES.privateers, ...profile };
}

export const ROUTE_PLANS = Object.freeze({
  balanced: {
    id: "balanced",
    label: "Balanced passage",
    description: "Sail standard watches with ordinary rations and maintenance.",
    daysMultiplier: 1,
    provisionMultiplier: 1,
    damageMultiplier: 1,
    roughnessMultiplier: 1,
    moraleMultiplier: 1,
    speedMultiplier: 1,
    hostileRiskMultiplier: 1,
    defenseBonus: 0,
    componentBias: {},
  },
  fast: {
    id: "fast",
    label: "Fast passage",
    description:
      "Crowd on sail to arrive sooner, accepting tired hands and strained rigging.",
    daysMultiplier: 0.78,
    provisionMultiplier: 0.95,
    damageMultiplier: 1.22,
    roughnessMultiplier: 1.08,
    moraleMultiplier: 1.12,
    speedMultiplier: 1.08,
    hostileRiskMultiplier: 1.08,
    defenseBonus: 0,
    componentBias: { rigging: 0.55, rudder: 0.12 },
  },
  cautious: {
    id: "cautious",
    label: "Cautious soundings",
    description:
      "Slow for leadsmen and sheltered water, spending more stores to spare the ship.",
    daysMultiplier: 1.28,
    provisionMultiplier: 1.18,
    damageMultiplier: 0.68,
    roughnessMultiplier: 0.72,
    moraleMultiplier: 0.9,
    speedMultiplier: 0.92,
    hostileRiskMultiplier: 0.9,
    defenseBonus: 0,
    componentBias: { hull: -0.2, rigging: -0.2, rudder: -0.18 },
  },
  rationing: {
    id: "rationing",
    label: "Hard rationing",
    description:
      "Stretch stores with thin meals, risking morale and loyalty if the voyage drags.",
    daysMultiplier: 1,
    provisionMultiplier: 0.62,
    damageMultiplier: 1,
    roughnessMultiplier: 1,
    moraleMultiplier: 1.35,
    moraleFlatPenalty: 4,
    speedMultiplier: 0.96,
    hostileRiskMultiplier: 1,
    defenseBonus: 0,
    componentBias: {},
  },
  battle: {
    id: "battle",
    label: "Prize-ready watch",
    description:
      "Keep marines armed and lookouts doubled, slowing the run while discouraging raiders.",
    daysMultiplier: 1.12,
    provisionMultiplier: 1.08,
    damageMultiplier: 1.04,
    roughnessMultiplier: 1.03,
    moraleMultiplier: 1.05,
    speedMultiplier: 0.94,
    hostileRiskMultiplier: 0.72,
    defenseBonus: 0.65,
    componentBias: { weapons: 0.3, rigging: 0.12 },
  },
});

function freshComponentCondition(value = 100) {
  return Object.fromEntries(
    Object.keys(SHIP_COMPONENTS).map((key) => [key, value]),
  );
}

export function shipCondition(components) {
  const values = Object.keys(SHIP_COMPONENTS).map(
    (key) => components?.[key] ?? 100,
  );
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function componentEfficiency(condition = 100) {
  return clamp(0.45 + (clamp(Number(condition), 0, 100) / 100) * 0.55, 0.45, 1);
}

export function createOperationsState() {
  return {
    provisions: 14,
    condition: 100,
    components: freshComponentCondition(),
    morale: 75,
    wagesDueDay: 1 + WAGE_PERIOD_DAYS,
    wageArrears: 0,
    crew: createCrewState(),
    obligations: [],
    nextObligationId: 1,
    routePlan: "balanced",
    // Day of the most recent repair, or 0. Drives the fresh canvas patches
    // shown on the hull at sea; absent from older saves and normalized to 0.
    patchedDay: 0,
    // Morale already taken at sea by short rations on the current passage,
    // so landfall settles only the rest. Absent from older saves: 0.
    hungerCharged: 0,
  };
}

export function normalizeOperationsState(value) {
  const fresh = createOperationsState();
  if (!value || typeof value !== "object") return fresh;
  const legacyCondition = clamp(
    Number(value.condition ?? fresh.condition),
    0,
    100,
  );
  const components = freshComponentCondition(legacyCondition);
  for (const key of Object.keys(SHIP_COMPONENTS))
    components[key] = clamp(
      Number(value.components?.[key] ?? legacyCondition),
      0,
      100,
    );
  return {
    provisions: clamp(Number(value.provisions ?? fresh.provisions), 0, 30),
    condition: shipCondition(components),
    components,
    morale: clamp(Number(value.morale ?? fresh.morale), 0, 100),
    wagesDueDay: Math.max(
      1,
      Math.floor(value.wagesDueDay ?? fresh.wagesDueDay),
    ),
    wageArrears: Math.max(0, Math.floor(value.wageArrears ?? 0)),
    crew: normalizeCrewState(value.crew),
    obligations: Array.isArray(value.obligations) ? value.obligations : [],
    nextObligationId: Math.max(1, Math.floor(value.nextObligationId ?? 1)),
    routePlan: normalizeRoutePlan(value.routePlan),
    patchedDay: Math.max(0, Math.floor(Number(value.patchedDay) || 0)),
    hungerCharged: Math.max(0, Number(value.hungerCharged) || 0),
  };
}

export function applyComponentDamage(operations, damage = {}) {
  const next = normalizeOperationsState(operations);
  const applied = {};
  for (const key of Object.keys(SHIP_COMPONENTS)) {
    const amount = clamp(Math.round(Number(damage[key] || 0)), 0, 100);
    const before = next.components[key];
    next.components[key] = clamp(before - amount, 0, 100);
    applied[key] = before - next.components[key];
  }
  next.condition = shipCondition(next.components);
  return { operations: next, applied };
}

export function factionPrivilege(standing = 0) {
  let privilege = {
    standing: 0,
    label: "Unproven",
    privilege: "No port privileges",
    contractReward: 0,
    intelDiscount: 0,
  };
  for (const candidate of FACTION_PRIVILEGES)
    if (standing >= candidate.standing)
      privilege = { intelDiscount: 0, ...candidate };
  return privilege;
}

export function adjustedContractReward(reward, standing = 0) {
  return Math.round(reward * (1 + factionPrivilege(standing).contractReward));
}

// What an on-time delivery pays: the posted reward with the sponsor's
// standing privilege and any officer bonus, rounded as delivery rounds it.
// Boards show this figure so the payout matches the promise.
export function promisedContractReward(
  contract,
  standing = 0,
  rewardMultiplier = 1,
) {
  return Math.round(
    adjustedContractReward(contract.reward, standing) * rewardMultiplier,
  );
}

export function adjustedIntelCost(cost, bestLocalStanding = 0) {
  return Math.max(
    1,
    Math.round(cost * (1 - factionPrivilege(bestLocalStanding).intelDiscount)),
  );
}

export function intelligenceFreshness(report, day) {
  const remaining = report.expiresDay - day;
  if (remaining < 0) return { label: "Expired", reliability: 0 };
  const lifetime = Math.max(1, report.expiresDay - (report.boughtDay ?? day));
  const reliability = clamp(remaining / lifetime, 0, 1);
  if (reliability <= 0.34) return { label: "Stale", reliability };
  if (reliability <= 0.67) return { label: "Aging", reliability };
  return { label: "Current", reliability };
}

export function normalizeRoutePlan(value) {
  return ROUTE_PLANS[value] ? value : "balanced";
}

export function routePlanEffects(planId) {
  return ROUTE_PLANS[normalizeRoutePlan(planId)];
}

// What a route plan does to a whole passage, relative to a balanced one.
// Plans change both the days at sea and the stores eaten per watch, so their
// per-watch rates alone mislead: a fast passage eats a little less per day
// and spends far fewer days at sea.
export function routePlanTotals(planId) {
  const plan = routePlanEffects(planId);
  const days = plan.daysMultiplier / plan.speedMultiplier;
  return {
    days,
    stores: days * plan.provisionMultiplier,
    wear: plan.damageMultiplier * plan.roughnessMultiplier,
  };
}

// Provisions, wear and crew workload are charged per watch (half a day).
// `days` in the result is the calendar estimate shown to the player.
function voyageRequirements(
  distance,
  stats,
  watches = estimateVoyageWatches(distance, {
    maxSpeed: stats.maxSpeed,
    ...routePlanEffects(stats.routePlan),
  }),
) {
  const plan = routePlanEffects(stats.routePlan);
  const provisionsNeeded = Math.max(
    1,
    Math.ceil(
      ((watches * 2) / Math.max(0.7, stats.crewComfort)) *
        (stats.crewProvisionMultiplier ?? 1) *
        (stats.provisionMultiplier ?? 1) *
        plan.provisionMultiplier,
    ),
  );
  return { days: watchesToDays(watches), watches, provisionsNeeded };
}

// How the stores stand partway through a passage, so a captain at sea can
// see the shortage that will be settled at landfall.
export function voyageProvisionStatus(provisions, watches, shipStats = {}) {
  const stats = { ...shipStats, crewComfort: shipStats.crewComfort ?? 1 };
  const plan = routePlanEffects(stats.routePlan);
  const elapsed = Math.max(1, Math.floor(Number(watches) || 0));
  const { provisionsNeeded } = voyageRequirements(0, stats, elapsed);
  const stores = Math.max(0, Number(provisions) || 0);
  const perWatch =
    (2 / Math.max(0.7, stats.crewComfort)) *
    (stats.crewProvisionMultiplier ?? 1) *
    (stats.provisionMultiplier ?? 1) *
    plan.provisionMultiplier;
  const shortage = Math.max(0, provisionsNeeded - stores);
  return {
    used: Math.min(stores, provisionsNeeded),
    shortage,
    watchesLeft: shortage
      ? 0
      : Math.floor((stores - provisionsNeeded) / Math.max(0.01, perWatch)),
    moralePenalty: Math.round(
      shortage * 7 * (stats.moraleLossMultiplier ?? 1) * plan.moraleMultiplier,
    ),
  };
}

export function estimateVoyageReadiness(distance, stats, routePlan) {
  const plan = routePlanEffects(routePlan ?? stats.routePlan);
  const plannedStats = { ...stats, routePlan: plan.id };
  const requirements = voyageRequirements(distance, plannedStats);
  return {
    ...requirements,
    conditionRisk: Math.ceil(
      (distance / 260 / Math.max(0.5, stats.stormResistance)) *
        plan.damageMultiplier *
        plan.roughnessMultiplier,
    ),
  };
}

export function weatherRoughness(weather, stormResistance = 1) {
  return (
    Math.max(0, Number(weather?.roughness || 0)) /
    Math.max(0.5, stormResistance)
  );
}

function encounterRoll(seed) {
  const value = Math.sin(Number(seed || 0) * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

export function resolveHostileEncounter({
  distance,
  risk = 0.18,
  defense = 0,
  seed = 0,
  attackBonus = 0,
}) {
  const exposure = clamp((distance / 1600) * risk, 0, 0.82);
  const deterrence = clamp(defense * 0.16, 0, 0.55);
  const encountered = encounterRoll(seed) < exposure * (1 - deterrence);
  if (!encountered)
    return {
      encountered: false,
      repelled: false,
      conditionDamage: 0,
      componentDamage: {},
      moraleChange: 0,
      coinsLost: 0,
    };

  const attackStrength =
    1 +
    Math.max(0, Math.floor(Number(attackBonus) || 0)) +
    Math.floor(encounterRoll(seed + 1) * 3);
  const repelled = defense >= attackStrength;
  const conditionDamage = repelled
    ? Math.max(0, attackStrength - defense)
    : 3 + attackStrength * 2;
  return {
    encountered: true,
    attackStrength,
    repelled,
    conditionDamage,
    componentDamage: {
      hull: Math.ceil(conditionDamage * 0.7),
      weapons: Math.floor(conditionDamage * 0.3),
    },
    moraleChange: repelled ? 4 : -8 - attackStrength * 2,
    coinsLost: repelled ? 0 : 8 + attackStrength * 7,
  };
}

// Running is never free: a clean escape still strains the rigging and the
// crew, and being run down costs a share of the purse as well as a toll, so
// fleeing stays a real decision for a wealthy captain.
const FLEE_BASE_CHANCE = 0.12;
const FLEE_MIN_CHANCE = 0.08;
export const FLEE_MAX_CHANCE = 0.75;
const FLEE_CAUGHT_PURSE_SHARE = 0.1;

export function fleeCaughtCoins(coins, strength) {
  const purse = Math.max(0, Math.floor(Number(coins) || 0));
  return Math.min(
    purse,
    10 + strength * 8 + Math.round(purse * FLEE_CAUGHT_PURSE_SHARE),
  );
}

function fleeEscapeChance({
  strength,
  maxSpeed,
  morale,
  raiders,
  tacticalBonus,
  waters,
}) {
  return clamp(
    FLEE_BASE_CHANCE +
      maxSpeed / 420 +
      morale / 500 -
      strength * 0.1 +
      raiders.fleeModifier +
      tacticalBonus * 0.04 +
      waters,
    FLEE_MIN_CHANCE,
    FLEE_MAX_CHANCE,
  );
}

// The lowest encounter roll that still repels the raiders.
function fightWinThreshold({
  strength,
  defense,
  morale,
  raiders,
  tacticalBonus,
  waters,
}) {
  return (
    strength +
    0.65 +
    raiders.fightModifier -
    waters -
    (defense + morale / 55 + tacticalBonus)
  );
}

// What a captain can know before choosing: the odds of the gamble and the
// consequence of each branch, never the result of this encounter's own roll.
export function combatActionOdds(options = {}) {
  const { action } = options;
  if (action !== "flee" && action !== "fight") {
    const certain = resolveCombatAction(options);
    return { chance: 1, success: certain, failure: null };
  }
  const strength = clamp(Math.floor(Number(options.attackStrength ?? 1)), 1, 3);
  const terms = {
    strength,
    defense: Number(options.defense) || 0,
    maxSpeed: Number(options.maxSpeed) || 0,
    morale: Number(options.morale ?? 50),
    raiders: normalizeCombatProfile(options.profile),
    tacticalBonus: Number(options.officerBonus) || 0,
    waters: Number(options.locationAdvantage) || 0,
  };
  // A flee succeeds on a low roll; a fight is won on a high one.
  const chance =
    action === "flee"
      ? fleeEscapeChance(terms)
      : clamp(1 - fightWinThreshold(terms), 0, 1);
  const successRoll = action === "flee" ? 0 : 0.999999;
  const failureRoll = action === "flee" ? 0.999999 : 0;
  return {
    chance,
    success:
      chance > 0
        ? resolveCombatAction({ ...options, roll: successRoll })
        : null,
    failure:
      chance < 1
        ? resolveCombatAction({ ...options, roll: failureRoll })
        : null,
  };
}

export function resolveCombatAction({
  action,
  attackStrength = 1,
  defense = 0,
  maxSpeed = 0,
  morale = 50,
  coins = 0,
  seed = 0,
  profile,
  cargoValue = 0,
  officerBonus = 0,
  locationAdvantage = 0,
  roll: forcedRoll,
}) {
  const strength = clamp(Math.floor(Number(attackStrength)), 1, 3);
  const availableCoins = Math.max(0, Math.floor(Number(coins)));
  const raiders = normalizeCombatProfile(profile);
  const roll = Number.isFinite(forcedRoll)
    ? clamp(forcedRoll, 0, 0.999999)
    : encounterRoll(seed + 7);
  const tacticalBonus = Number(officerBonus) || 0;
  const waters = Number(locationAdvantage) || 0;

  if (action === "flee") {
    const escapeChance = fleeEscapeChance({
      strength,
      maxSpeed,
      morale,
      raiders,
      tacticalBonus,
      waters,
    });
    const escaped = roll < escapeChance;
    return escaped
      ? combatResult(
          "escaped",
          "You found open water and broke pursuit, but the chase strained the rigging and wore on the crew.",
          {
            componentDamage: { rigging: 1 + strength },
            moraleChange: -1,
          },
          "The ship would find open water and break pursuit, at some strain to the rigging and crew.",
        )
      : caughtResult(availableCoins, strength, cargoValue);
  }

  if (action === "parley") {
    const ransom = Math.max(
      1,
      Math.round((10 + strength * 8) * raiders.parleyMultiplier),
    );
    const demand = Math.min(availableCoins, ransom);
    // A short purse buys no discount: what the strongbox cannot cover, the
    // raiders strip from the ship, in proportion to the shortfall.
    const shortfall = (ransom - demand) / ransom;
    const stripped = {
      componentDamage: {
        fittings: Math.max(1, Math.round((5 + strength * 2) * shortfall)),
      },
      cargoLossRisk: cargoValue ? Math.round(55 * shortfall) / 100 : 0,
    };
    if (!demand)
      return combatResult(
        "parleyed",
        "Finding no coin aboard, the raiders took their payment from the ship.",
        { ...stripped, moraleChange: -5 },
        "With no coin aboard, the raiders would take their payment from the ship.",
      );
    if (shortfall)
      return combatResult(
        "parleyed",
        `The raiders took all ${demand} crowns aboard and stripped the ship for the rest of their ${ransom}-crown ransom.`,
        {
          ...stripped,
          coinsLost: demand,
          moraleChange: -1 - Math.round(4 * shortfall),
        },
        `The raiders want ${ransom} crowns: they would take all ${demand} aboard and strip the ship for the rest.`,
      );
    return combatResult(
      "parleyed",
      `The raiders accepted ${demand} crowns and sheered away.`,
      { coinsLost: demand, moraleChange: -1 },
      `The raiders would take ${demand} crowns and sheer away.`,
    );
  }

  if (action === "fight") {
    const won =
      roll >=
      fightWinThreshold({
        strength,
        defense,
        morale,
        raiders,
        tacticalBonus,
        waters,
      });
    return won
      ? combatResult(
          "repelled",
          "Disciplined fire drove the raiders away before they could board.",
          {
            componentDamage: { weapons: strength, rigging: strength },
            moraleChange: 5,
            prizeValue: Math.max(
              0,
              Math.round(4 + strength * 6 + cargoValue * 0.08),
            ),
          },
          "Disciplined fire would drive the raiders off before they could board.",
        )
      : combatResult(
          "boarded",
          "The defense faltered and raiders swept across the deck.",
          {
            componentDamage: {
              hull: 4 + strength * 2,
              weapons: 3 + strength * 2,
              fittings: 2 + strength,
            },
            moraleChange: -8 - strength * 2,
            coinsLost: Math.min(availableCoins, 10 + strength * 8),
            cargoLossRisk: cargoValue ? 0.45 + strength * 0.1 : 0,
          },
          "The raiders would sweep across the deck and plunder the ship.",
        );
  }

  // Striking the colors yields the prize the raiders came for. With cargo
  // aboard they take a share of it and leave the strongbox; with an empty
  // hold they settle for a smaller purse than a parley would cost.
  const laden = Boolean(cargoValue);
  const purse = laden ? 0 : Math.min(availableCoins, 7 + strength * 6);
  return combatResult(
    "surrendered",
    laden
      ? "You struck your colors. The raiders came aboard and spared the crew and the strongbox."
      : surrenderedEmptyHold(purse),
    {
      componentDamage: { fittings: 2 + strength },
      moraleChange: -4,
      coinsLost: purse,
      cargoLossRisk: laden ? 0.35 + strength * 0.08 : 0,
    },
    laden
      ? "You would strike your colors; the raiders may take a share of the cargo but leave the strongbox."
      : purse
        ? "You would strike your colors; with an empty hold, the raiders take a small purse."
        : "You would strike your colors; with an empty hold and purse, the raiders strip some fittings.",
  );
}

// Striking with nothing in the hold: the raiders settle for the purse, or,
// when it is empty too, for whatever fittings they can pry loose.
export function surrenderedEmptyHold(purse) {
  return purse
    ? "You struck your colors. Finding the hold empty, the raiders took a small purse and spared the crew."
    : "You struck your colors. Finding the hold and the strongbox empty, the raiders stripped some fittings and spared the crew.";
}

// Run down while fleeing: the strongbox is plundered only if it holds coin.
function caughtResult(availableCoins, strength, cargoValue) {
  const coinsLost = fleeCaughtCoins(availableCoins, strength);
  return combatResult(
    "caught",
    coinsLost
      ? "The raiders ran the ship down as the crew crowded on sail, raked her and plundered the strongbox."
      : "The raiders ran the ship down as the crew crowded on sail and raked her, but found the strongbox empty.",
    {
      componentDamage: {
        rigging: 8 + strength * 4,
        hull: 3 + strength * 3,
      },
      moraleChange: -6 - strength * 3,
      coinsLost,
      cargoLossRisk: cargoValue ? 0.4 + strength * 0.12 : 0,
    },
    coinsLost
      ? "The raiders would run the ship down, rake her and plunder the strongbox."
      : "The raiders would run the ship down and rake her; the strongbox holds nothing to take.",
  );
}

function combatResult(outcome, description, effects, preview = description) {
  return Object.assign(
    {
      componentDamage: {},
      moraleChange: 0,
      coinsLost: 0,
      cargoLossRisk: 0,
      prizeValue: 0,
    },
    effects,
    {
      outcome,
      description,
      // The same outcome told as a possibility, for previews before choosing.
      preview,
    },
  );
}

// `watches` is the passage length in watches; `days` is accepted from older
// callers as the same unit.
export function resolveVoyageOperations(
  operations,
  { distance, watches, days, roughness, stats, routePlan },
) {
  const next = normalizeOperationsState(operations);
  const plan = routePlanEffects(routePlan ?? next.routePlan);
  const crewModifiers = crewVoyageModifiers(next.crew);
  const { watches: plannedWatches, provisionsNeeded } = voyageRequirements(
    distance,
    { ...stats, routePlan: plan.id },
    watches ?? days,
  );
  days = plannedWatches;
  const provisionsUsed = Math.min(next.provisions, provisionsNeeded);
  const shortage = provisionsNeeded - provisionsUsed;
  next.provisions -= provisionsUsed;

  const damage = clamp(
    Math.round(
      (distance / 330 +
        (roughness * plan.roughnessMultiplier * distance) /
          Math.max(150, stats.stormResistance * 850)) *
        (stats.damageMultiplier ?? 1) *
        plan.damageMultiplier,
    ),
    0,
    35,
  );
  const rawWeights = {
    hull: 1.15 + roughness * 0.2 + (plan.componentBias.hull ?? 0),
    rigging: 0.9 + roughness * 0.45 + (plan.componentBias.rigging ?? 0),
    rudder: 0.85 + roughness * 0.15 + (plan.componentBias.rudder ?? 0),
    fittings: 0.8 + roughness * 0.25 + (plan.componentBias.fittings ?? 0),
    weapons: 0.45 + (plan.componentBias.weapons ?? 0),
  };
  const weightAverage =
    Object.values(rawWeights).reduce((sum, weight) => sum + weight, 0) /
    Object.keys(rawWeights).length;
  const componentDamage = Object.fromEntries(
    Object.entries(rawWeights).map(([key, weight]) => [
      key,
      Math.round((damage * weight) / weightAverage),
    ]),
  );
  const damaged = applyComponentDamage(next, componentDamage);
  Object.assign(next, damaged.operations);
  next.crew = applyCrewVoyage(next.crew, {
    days,
    roughness: roughness * plan.roughnessMultiplier,
    shortage,
  });
  const repairs = Math.min(
    crewModifiers.repairCapacity,
    Math.floor(damage / 2),
  );
  if (repairs) {
    next.components.hull = clamp(next.components.hull + repairs, 0, 100);
    next.components.rigging = clamp(next.components.rigging + repairs, 0, 100);
    next.condition = shipCondition(next.components);
  }
  const comfortRecovery = (stats.crewComfort - 1) * days * 3;
  const moraleChange =
    comfortRecovery -
    (days * 1.5 + shortage * 7 + damage * 0.25) *
      (stats.moraleLossMultiplier ?? 1) *
      plan.moraleMultiplier -
    (plan.moraleFlatPenalty ?? 0) +
    // Short rations already charged at sea are not charged twice.
    next.hungerCharged;
  next.morale = clamp(next.morale + moraleChange, 0, 100);
  next.hungerCharged = 0;

  return {
    operations: next,
    provisionsNeeded,
    provisionsUsed,
    shortage,
    damage,
    routePlan: plan.id,
    componentDamage: damaged.applied,
    repairs,
    speedMultiplier:
      clamp(0.7 + next.morale / 250, 0.7, 1.08) *
      Math.min(
        componentEfficiency(next.components.rigging),
        componentEfficiency(next.components.rudder),
      ) *
      plan.speedMultiplier,
  };
}

// A faction favor must be repaid with a call at one of its ports within this
// many days.
export const OBLIGATION_DAYS = tunedDays(4);

// Wages fall due every seven days. A week's pay (and the morale and loyalty it
// buys or costs) covers seven days of WATCHES_PER_DAY watches.
export function processWages(operations, day, coins, wage) {
  const next = normalizeOperationsState(operations);
  wage ??= crewWeeklyWage(next.crew);
  let paid = 0;
  let missed = 0;
  while (day >= next.wagesDueDay) {
    if (coins >= wage) {
      coins -= wage;
      paid += wage;
      next.morale = clamp(next.morale + 8, 0, 100);
      for (const group of Object.values(next.crew.groups))
        group.loyalty = clamp(group.loyalty + 6, 0, 100);
    } else {
      next.wageArrears += wage;
      missed += wage;
      next.morale = clamp(next.morale - 28, 0, 100);
      for (const group of Object.values(next.crew.groups))
        group.loyalty = clamp(group.loyalty - 18, 0, 100);
    }
    next.wagesDueDay += WAGE_PERIOD_DAYS;
  }
  // Back pay is settled once the current wages are met, a week's pay at a
  // time, so a purse that recovers clears the debt (and the mutiny pressure
  // it feeds) instead of carrying it forever.
  let arrearsPaid = 0;
  if (!missed && wage > 0) {
    while (next.wageArrears > 0) {
      const installment = Math.min(next.wageArrears, wage);
      if (coins < installment) break;
      coins -= installment;
      next.wageArrears -= installment;
      arrearsPaid += installment;
      next.morale = clamp(next.morale + 4, 0, 100);
    }
  }
  paid += arrearsPaid;
  return { operations: next, coins, paid, missed, arrearsPaid };
}

export function repairOperations(operations, coins) {
  const next = normalizeOperationsState(operations);
  let repaired = 0;
  while (coins >= 2 && next.condition < 100) {
    const key = Object.keys(SHIP_COMPONENTS).sort(
      (left, right) => next.components[left] - next.components[right],
    )[0];
    next.components[key] += 1;
    coins -= SHIP_COMPONENTS[key].repairCost;
    repaired += 1;
    next.condition = shipCondition(next.components);
  }
  return { operations: next, coins, repaired };
}

export function repairShipComponent(operations, coins, component) {
  const next = normalizeOperationsState(operations);
  const definition = SHIP_COMPONENTS[component];
  if (!definition)
    return {
      ok: false,
      reason: "Unknown ship component.",
      operations: next,
      coins,
    };
  const missing = 100 - next.components[component];
  const repaired = Math.min(missing, Math.floor(coins / definition.repairCost));
  next.components[component] += repaired;
  next.condition = shipCondition(next.components);
  return {
    ok: true,
    operations: next,
    coins: coins - repaired * definition.repairCost,
    repaired,
    component,
  };
}

// The most stores a ship can carry, and what a harbor charges for each.
export const PROVISION_CAPACITY = 30;
export const PROVISION_PRICE = 3;

export function buyProvisions(operations, coins, units = 5) {
  const next = normalizeOperationsState(operations);
  const purchased = Math.max(
    0,
    Math.min(
      units,
      PROVISION_CAPACITY - next.provisions,
      Math.floor(coins / PROVISION_PRICE),
    ),
  );
  next.provisions += purchased;
  return {
    operations: next,
    coins: coins - purchased * PROVISION_PRICE,
    purchased,
  };
}

export function contractOutcome(contract, day, standing = 0) {
  const lateness = day - contract.deadline;
  const fullReward = adjustedContractReward(contract.reward, standing);
  if (lateness <= 0)
    return {
      grade: "On time",
      reward: fullReward,
      standing: contract.influence,
      completed: true,
    };
  if (lateness <= lateDeliveryGraceDays(contract))
    return {
      grade: "Late",
      reward: Math.round(fullReward * 0.55),
      standing: -1,
      completed: false,
    };
  return {
    grade: contract.perishable ? "Spoiled" : "Defaulted",
    reward: 0,
    standing: -3,
    completed: false,
  };
}

export function maybeCreateObligation(operations, faction, standing, day) {
  const next = normalizeOperationsState(operations);
  if (
    standing < 25 ||
    next.obligations.some((item) => item.faction === faction)
  )
    return { operations: next, obligation: null };
  const obligation = {
    id: `O${next.nextObligationId++}`,
    faction,
    dueDay: day + OBLIGATION_DAYS,
    fulfilled: false,
  };
  next.obligations.push(obligation);
  return { operations: next, obligation };
}

export function processObligations(operations, day) {
  const next = normalizeOperationsState(operations);
  const failed = next.obligations.filter(
    (item) => !item.fulfilled && !item.failed && day > item.dueDay,
  );
  for (const item of failed) item.failed = true;
  return { operations: next, failed };
}

export function fulfillObligationsAtPort(operations, factions, day) {
  const next = normalizeOperationsState(operations);
  const fulfilled = next.obligations.filter(
    (item) =>
      !item.fulfilled &&
      !item.failed &&
      day <= item.dueDay &&
      factions.includes(item.faction),
  );
  for (const item of fulfilled) item.fulfilled = true;
  return { operations: next, fulfilled };
}
