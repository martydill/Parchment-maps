import { clamp, hashString as hash } from "./math.js";
import { WATCHES_PER_DAY } from "./voyage-time.js";

export const QUALITY_GRADES = Object.freeze({
  poor: { label: "Poor", value: 0.72 },
  common: { label: "Common", value: 1 },
  fine: { label: "Fine", value: 1.24 },
  masterwork: { label: "Masterwork", value: 1.55 },
});

export const PROVENANCE_GRADES = Object.freeze({
  ordinary: { label: "Ordinary provenance", value: 1 },
  notable: { label: "Notable provenance", value: 1.08 },
  renowned: { label: "Renowned provenance", value: 1.18 },
});

const PRODUCER_TITLES = Object.freeze([
  "Harbor Factors",
  "Guildhall Lot",
  "Old Quay House",
  "Crown Exchange",
  "Seaward Cooperative",
  "Lantern Market",
]);

const LEGAL_LABELS = Object.freeze({
  legal: "Legal",
  embargoed: "Embargoed",
  counterfeit: "Counterfeit",
});

export const CARGO_COMPARTMENTS = Object.freeze({
  main: {
    label: "Main hold",
    description: "General stowage without special protection.",
  },
  secured: {
    label: "Secured racks",
    description: "Braced storage that halves breakage risk.",
  },
  dry: {
    label: "Dry locker",
    description: "Ventilated storage that slows spoilage.",
  },
  concealed: {
    label: "Concealed locker",
    description: "Hidden storage that sharply reduces customs risk.",
  },
});

export function createCargoLot({
  key,
  cost,
  origin,
  day,
  sequence = 0,
  good = {},
}) {
  const roll = hash(`${key}:${origin}:${day}:${cost}:${sequence}`);
  const special = roll % 100 < 38;
  const qualityKeys = Object.keys(QUALITY_GRADES);
  const quality = special
    ? qualityKeys[(roll >>> 5) % qualityKeys.length]
    : "common";
  const provenanceGrade =
    roll % 29 === 0 ? "renowned" : roll % 7 === 0 ? "notable" : "ordinary";
  let legalStatus = "legal";
  if (special && roll % 17 === 0) legalStatus = "counterfeit";
  else if (special && roll % 11 === 0) legalStatus = "embargoed";

  return {
    id: `${day}-${key}-${roll.toString(36)}`,
    key,
    cost,
    origin,
    acquiredDay: day,
    age: 0,
    quality,
    provenance: {
      producer: `${origin} ${PRODUCER_TITLES[(roll >>> 12) % PRODUCER_TITLES.length]}`,
      grade: provenanceGrade,
    },
    legalStatus,
    fragility: special
      ? clamp(good.fragility || ((roll >>> 9) % 4) / 4, 0, 1)
      : 0,
    factionOwner:
      special && roll % 7 === 0 ? good.faction || "Independent Factors" : null,
    perishRate: good.perishRate || 0,
    compartment: "main",
  };
}

export function normalizeCargoLot(
  lot,
  key,
  good = {},
  fallbackOrigin = "Unknown",
  day = 1,
  sequence = 0,
) {
  const source = lot && typeof lot === "object" ? lot : {};
  const origin =
    typeof source.origin === "string" && source.origin
      ? source.origin
      : fallbackOrigin;
  const provenance =
    source.provenance && typeof source.provenance === "object"
      ? source.provenance
      : {};
  source.id ||= `legacy-${key}-${sequence}`;
  source.key = key;
  source.cost = Number.isFinite(Number(source.cost))
    ? Number(source.cost)
    : good.base || 0;
  source.origin = origin;
  const acquiredDay = Number(source.acquiredDay);
  source.acquiredDay =
    Number.isFinite(acquiredDay) && acquiredDay >= 1
      ? Math.floor(acquiredDay)
      : Math.max(1, Math.floor(Number(day) || 1));
  source.age = Math.max(0, Number(source.age) || 0);
  source.quality = QUALITY_GRADES[source.quality] ? source.quality : "common";
  source.provenance = {
    producer:
      typeof provenance.producer === "string" && provenance.producer
        ? provenance.producer
        : `${origin} Harbor Factors`,
    grade: PROVENANCE_GRADES[provenance.grade] ? provenance.grade : "ordinary",
  };
  source.legalStatus = LEGAL_LABELS[source.legalStatus]
    ? source.legalStatus
    : "legal";
  source.fragility = clamp(Number(source.fragility) || 0, 0, 1);
  source.factionOwner =
    typeof source.factionOwner === "string" && source.factionOwner
      ? source.factionOwner
      : null;
  const perishRate = Number(source.perishRate);
  source.perishRate =
    Number.isFinite(perishRate) && perishRate >= 0
      ? perishRate
      : Math.max(0, Number(good.perishRate) || 0);
  source.compartment = CARGO_COMPARTMENTS[source.compartment]
    ? source.compartment
    : "main";
  return source;
}

export function cargoCompartmentCapacities(
  holdMax,
  { concealedLocker = false } = {},
) {
  const capacity = Math.max(0, Math.floor(holdMax));
  const secured = Math.min(3, capacity);
  const dry = Math.min(3, Math.max(0, capacity - secured));
  const concealed = concealedLocker
    ? Math.min(2, Math.max(0, capacity - secured - dry))
    : 0;
  return {
    main: Math.max(0, capacity - secured - dry - concealed),
    secured,
    dry,
    concealed,
  };
}

export function compartmentUsage(lots) {
  const usage = Object.fromEntries(
    Object.keys(CARGO_COMPARTMENTS).map((key) => [key, 0]),
  );
  for (const lot of lots)
    usage[lot.compartment] = (usage[lot.compartment] || 0) + 1;
  return usage;
}

export function normalizeCargoCompartments(lots, capacities) {
  const usage = Object.fromEntries(
    Object.keys(CARGO_COMPARTMENTS).map((key) => [key, 0]),
  );
  for (const lot of lots) {
    const requested = CARGO_COMPARTMENTS[lot.compartment]
      ? lot.compartment
      : "main";
    const available = Object.keys(CARGO_COMPARTMENTS).find(
      (key) => usage[key] < (capacities[key] || 0),
    );
    const compartment =
      usage[requested] < (capacities[requested] || 0) ? requested : available;
    lot.compartment = compartment || "main";
    usage[lot.compartment] = (usage[lot.compartment] || 0) + 1;
  }
  return lots;
}

export function moveCargoLot(lots, lotId, compartment, capacities) {
  const lot = lots.find((candidate) => candidate.id === lotId);
  if (!lot) return { ok: false, reason: "Cargo lot not found." };
  if (!CARGO_COMPARTMENTS[compartment])
    return { ok: false, reason: "Unknown cargo compartment." };
  if (lot.compartment === compartment) return { ok: true, lot };
  const usage = compartmentUsage(lots);
  if (usage[compartment] >= (capacities[compartment] || 0))
    return { ok: false, reason: "That compartment is full." };
  lot.compartment = compartment;
  return { ok: true, lot };
}

export function bestCargoCompartment(lot, capacities, lots) {
  const usage = compartmentUsage(lots);
  const preferences =
    lot.legalStatus !== "legal"
      ? ["concealed", "secured", "main", "dry"]
      : lot.perishRate
        ? ["dry", "secured", "main", "concealed"]
        : lot.fragility
          ? ["secured", "main", "dry", "concealed"]
          : ["main", "secured", "dry", "concealed"];
  return (
    preferences.find((key) => usage[key] < (capacities[key] || 0)) || "main"
  );
}

export function normalizeCargoLots(
  game,
  goods,
  fallbackOrigin = "Unknown",
  capacities,
) {
  game.cargoLots = Array.isArray(game.cargoLots)
    ? game.cargoLots.filter((lot) => lot && typeof lot === "object")
    : [];
  const byKey = Object.groupBy
    ? Object.groupBy(game.cargoLots, (lot) => lot.key)
    : game.cargoLots.reduce((groups, lot) => {
        (groups[lot.key] ||= []).push(lot);
        return groups;
      }, {});
  for (const key of Object.keys(goods)) {
    const expected = Math.max(0, game.cargo[key] || 0);
    const existing = byKey[key] || [];
    for (let index = existing.length; index < expected; index += 1) {
      game.cargoLots.push(
        normalizeCargoLot(
          {
            cost: game.cargoCost[key]?.[index] ?? goods[key].base,
          },
          key,
          goods[key],
          fallbackOrigin,
          game.day,
          index,
        ),
      );
    }
  }
  game.cargoLots = game.cargoLots
    .filter((lot) => goods[lot.key])
    .map((lot, index) =>
      normalizeCargoLot(
        lot,
        lot.key,
        goods[lot.key],
        fallbackOrigin,
        game.day,
        index,
      ),
    );
  if (capacities) normalizeCargoCompartments(game.cargoLots, capacities);
  syncCargoCounts(game, goods);
  return game.cargoLots;
}

export function syncCargoCounts(game, goods) {
  for (const key of Object.keys(goods)) {
    const lots = game.cargoLots.filter((lot) => lot.key === key);
    game.cargo[key] = lots.length;
    game.cargoCost[key] = lots.map((lot) => lot.cost);
  }
}

// Adds recovered cargo (a discovery sample, salved goods, etc.) to the hold,
// respecting total capacity. Each lot is placed in the best available
// compartment, mirroring the purchase flow. Returns how many actually went
// aboard versus requested, so callers can report partial/overflow cases.
export function grantCargo(
  game,
  goodKey,
  units,
  goods,
  capacities,
  { origin = "Survey", day = 1 } = {},
) {
  const good = goods[goodKey];
  if (!good) return { granted: 0, requested: units, reason: "Unknown good." };
  const total = Object.values(capacities).reduce(
    (sum, slots) => sum + (Number(slots) || 0),
    0,
  );
  const space = Math.max(0, total - (game.cargoLots?.length || 0));
  const granted = Math.min(Math.max(0, Math.floor(units)), space);
  for (let index = 0; index < granted; index += 1) {
    const lot = createCargoLot({
      key: goodKey,
      cost: good.base,
      origin,
      day,
      sequence: game.cargoLots.length,
      good,
    });
    lot.compartment = bestCargoCompartment(lot, capacities, game.cargoLots);
    game.cargoLots.push(lot);
  }
  syncCargoCounts(game, goods);
  return { granted, requested: units };
}

export function cargoValueMultiplier(lot, destination, good = {}) {
  let multiplier = QUALITY_GRADES[lot.quality]?.value || 1;
  multiplier *= PROVENANCE_GRADES[lot.provenance?.grade]?.value || 1;
  multiplier *= Math.max(
    0.25,
    1 - lot.age * (lot.perishRate || good.perishRate || 0),
  );
  if (lot.legalStatus === "embargoed") multiplier *= 1.38;
  if (lot.legalStatus === "counterfeit") multiplier *= 0.82;
  if (good.premiumPorts?.includes(destination)) multiplier *= 1.22;
  // The market a lot was bought in knows it as its own stock: it pays no
  // more than its standard rate, less a reseller's discount, so a fine lot
  // can never be sold straight back for more than it cost. Faults still
  // count against it there.
  if (lot.origin === destination) return Math.min(1, multiplier) * 0.94;
  return multiplier;
}

export function cargoCondition(lot, good = {}) {
  const perishRate = Math.max(
    0,
    Number(lot.perishRate) || good.perishRate || 0,
  );
  if (!perishRate) return { id: "stable", label: "Shelf-stable", freshness: 1 };
  const freshness = Math.max(0, 1 - (Number(lot.age) || 0) * perishRate);
  if (freshness >= 0.85) return { id: "fresh", label: "Fresh", freshness };
  if (freshness >= 0.6) return { id: "sound", label: "Sound", freshness };
  if (freshness >= 0.3) return { id: "stale", label: "Stale", freshness };
  return { id: "spoiled", label: "Spoiled", freshness };
}

export function ageCargo(lots, days) {
  for (const lot of lots) {
    const protection = lot.compartment === "dry" ? 0.45 : 1;
    lot.age = Math.max(0, (lot.age || 0) + days * protection);
  }
}

export function resolveVoyageCargo(
  lots,
  { distance, roughness = 0, inspectionRisk = 1, seed = 0 },
) {
  const lost = [];
  const confiscated = [];
  const counterfeits = [];
  const remaining = [];
  for (const lot of lots) {
    const roll =
      (hash(`${lot.id}:${seed}:${Math.round(distance)}`) % 10000) / 10000;
    const breakProtection = lot.compartment === "secured" ? 0.45 : 1;
    const breakRisk = clamp(
      (lot.fragility || 0) * breakProtection * roughness * (distance / 1800),
      0,
      0.8,
    );
    const inspectionRoll =
      (hash(`${lot.id}:inspection:${seed}`) % 10000) / 10000;
    const illegal = lot.legalStatus !== "legal";
    const concealment = lot.compartment === "concealed" ? 0.2 : 1;
    if (roll < breakRisk) lost.push(lot);
    else if (
      illegal &&
      inspectionRoll < clamp(0.16 * inspectionRisk * concealment, 0.02, 1)
    ) {
      confiscated.push(lot);
      if (lot.legalStatus === "counterfeit") counterfeits.push(lot);
    } else remaining.push(lot);
  }
  return { remaining, lost, confiscated, counterfeits };
}

export function cargoLotDescription(lot) {
  const condition = cargoCondition(lot);
  const details = [
    QUALITY_GRADES[lot.quality]?.label || "Common",
    condition.label,
    lot.provenance?.producer || `from ${lot.origin}`,
  ];
  const provenance = PROVENANCE_GRADES[lot.provenance?.grade];
  if (provenance && lot.provenance.grade !== "ordinary")
    details.push(provenance.label);
  // Lots age once per watch (spoilage is tuned to that pace), and the dry
  // locker ages them at a fraction of it; report whole calendar days.
  const days = Math.floor((Number(lot.age) || 0) / WATCHES_PER_DAY);
  if (days >= 1) details.push(`${days}d old`);
  if (lot.fragility)
    details.push(lot.fragility >= 0.7 ? "very fragile" : "fragile");
  if (lot.legalStatus !== "legal" && LEGAL_LABELS[lot.legalStatus])
    details.push(LEGAL_LABELS[lot.legalStatus]);
  if (lot.factionOwner) details.push(`${lot.factionOwner} cargo`);
  if (CARGO_COMPARTMENTS[lot.compartment])
    details.push(CARGO_COMPARTMENTS[lot.compartment].label);
  return details.join(" · ");
}
