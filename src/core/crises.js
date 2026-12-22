import { PORT_NAMES } from "../names.js";
import { watchesToDays } from "./voyage-time.js";
import { clamp } from "./math.js";

// Days of warning before a crisis turns active.
const CRISIS_WARNING_DAYS = watchesToDays(3);

export const CRISIS_TEMPLATES = Object.freeze({
  loomUnrest: crisis({
    title: "The Starweave Compact",
    port: PORT_NAMES.velquorin,
    good: "silk",
    startDay: 12,
    activeDays: 7,
    warning:
      "Loom workers and silk factors are deadlocked over wages. Both sides are quietly gathering allies.",
    active:
      "The starweave houses have closed. Silk production is failing while demonstrations fill the quays.",
    ignored: `The strike broke without agreement. Skilled weavers are leaving ${PORT_NAMES.velquorin} and output remains weakened.`,
    intervention: {
      label: "Broker a relief compact · 90 crowns",
      cost: 90,
      result:
        "Your relief fund secured an accord. The looms reopen under safer terms and the workforce rallies.",
    },
    cargoIntervention: {
      label: "Deliver strike provisions",
      requirements: { grain: 3, tea: 1 },
      result:
        "Your food and tea wagons kept both pickets and negotiators at the table. The compact holds because the city ate while it argued.",
    },
    activeModifiers: { price: 1.5, production: -1.8, consumption: 0.2 },
    resolvedModifiers: { price: 0.94, production: 0.35, consumption: 0 },
    ignoredModifiers: { price: 1.16, production: -0.3, consumption: 0 },
    resolvedRegional: { unrest: -18, labor: 0.08 },
    ignoredRegional: { unrest: 14, labor: -0.08 },
    scar: {
      kind: "strike",
      label: "Shuttered looms",
      description:
        "Boarded weaving halls and torn strike banners line the quays. The harbor beacon burns low on rationed oil.",
      portPrice: 1.06,
      lighthouse: "guttering",
    },
  }),
  fenFever: crisis({
    title: `The ${PORT_NAMES.mirelune} Fever`,
    port: PORT_NAMES.mirelune,
    good: "medicine",
    startDay: 25,
    activeDays: 8,
    warning:
      "Reedboat healers report a spreading marsh fever and warn that local tincture stores will not last.",
    active:
      "Marsh fever has reached the crowded canals. Medicine is scarce, labor is failing, and families are fleeing.",
    ignored: `The fever burned itself out after a bitter season. ${PORT_NAMES.mirelune} lost workers and confidence in its harbor council.`,
    intervention: {
      label: "Fund quarantine barges · 110 crowns",
      cost: 110,
      result:
        "Quarantine barges and paid healers contained the fever. Trade resumes under new public-health rules.",
    },
    cargoIntervention: {
      label: "Land emergency medicine",
      requirements: { medicine: 2, herbs: 2 },
      result: `Your medicines and fresh herbs stocked the quarantine barges before the fever outran the healers. ${PORT_NAMES.mirelune} remembers the captain who brought cures, not coin.`,
    },
    activeModifiers: { price: 1.65, production: -0.4, consumption: 1.6 },
    resolvedModifiers: { price: 0.9, production: 0.2, consumption: 0.15 },
    ignoredModifiers: { price: 1.12, production: -0.15, consumption: 0.2 },
    resolvedRegional: { unrest: -12, labor: 0.05 },
    ignoredRegional: { unrest: 18, labor: -0.12, populationRate: -0.025 },
    scar: {
      kind: "quarantine",
      label: "Quarantine harbor",
      description:
        "Yellow fever flags fly over emptied canals. Pilots keep the beacon only as a warning lamp.",
      portPrice: 1.08,
      lighthouse: "guttering",
    },
  }),
  delversCollapse: crisis({
    title: "The Delvers’ Reckoning",
    port: PORT_NAMES.drazhOvek,
    good: "iron",
    startDay: 39,
    activeDays: 9,
    warning:
      "Surveyors have condemned the oldest galleries, but foundry syndicates continue demanding record extraction.",
    active:
      "Three deep galleries have collapsed. Rescue crews need capital while iron production and the Amber Run seize up.",
    ignored: `The sealed galleries remain abandoned. ${PORT_NAMES.drazhOvek} survives, but its iron trade is permanently diminished.`,
    intervention: {
      label: "Finance rescue and new supports · 140 crowns",
      cost: 140,
      result:
        "Your engineers reached the trapped delvers and installed safer supports. A modernized mine emerges from the disaster.",
    },
    cargoIntervention: {
      label: "Deliver rescue supports",
      requirements: { timber: 3, iron: 2 },
      result:
        "Your timber and iron reached the minehead before the lower galleries failed. Rescue crews shored up the delvings and carried survivors into daylight.",
    },
    activeModifiers: { price: 1.58, production: -2, consumption: 0.3 },
    resolvedModifiers: { price: 0.93, production: 0.45, consumption: 0 },
    ignoredModifiers: { price: 1.2, production: -0.4, consumption: 0 },
    resolvedRegional: { unrest: -16, infrastructure: 1 },
    ignoredRegional: { unrest: 20, labor: -0.1 },
    scar: {
      kind: "collapse",
      label: "Collapsed galleries",
      description:
        "Spoil heaps and soot bury the minehead. The beacon keepers left with the delvers, and the tower is dark.",
      portPrice: 1.1,
      lighthouse: "dark",
    },
  }),
});

function freezeCargoIntervention(intervention) {
  return Object.freeze({
    ...intervention,
    requirements: Object.freeze({ ...intervention.requirements }),
  });
}

// Template timings were written for one-watch days; convert them to the
// six-watch calendar so each crisis keeps its length in play time.
function crisis(data) {
  return Object.freeze({
    ...data,
    startDay: watchesToDays(data.startDay),
    activeDays: watchesToDays(data.activeDays),
    intervention: Object.freeze(data.intervention),
    cargoIntervention: freezeCargoIntervention(data.cargoIntervention),
    activeModifiers: Object.freeze(data.activeModifiers),
    resolvedModifiers: Object.freeze(data.resolvedModifiers),
    ignoredModifiers: Object.freeze(data.ignoredModifiers),
    resolvedRegional: Object.freeze(data.resolvedRegional),
    ignoredRegional: Object.freeze(data.ignoredRegional),
    scar: Object.freeze(data.scar),
  });
}

export function createCrisisState() {
  return {
    arcs: Object.fromEntries(
      Object.entries(CRISIS_TEMPLATES).map(([id, template]) => [
        id,
        createArc(id, template),
      ]),
    ),
  };
}

function createArc(id, template) {
  return {
    id,
    phase: "dormant",
    startDay: template.startDay,
    activeDay: null,
    endDay: null,
    outcome: null,
  };
}

export function normalizeCrisisState(value) {
  const normalized = createCrisisState();
  if (!value || typeof value !== "object") return normalized;
  for (const id of Object.keys(normalized.arcs))
    normalized.arcs[id] = normalizeArc(id, value.arcs?.[id]);
  return normalized;
}

function normalizeArc(id, saved) {
  const fresh = createArc(id, CRISIS_TEMPLATES[id]);
  if (!saved || typeof saved !== "object") return fresh;
  const phase = ["dormant", "warning", "active", "aftermath"].includes(
    saved.phase,
  )
    ? saved.phase
    : fresh.phase;
  fresh.phase = phase;
  fresh.startDay = Math.max(
    1,
    Math.floor(Number(saved.startDay ?? fresh.startDay)),
  );
  fresh.activeDay = finiteDay(saved.activeDay);
  fresh.endDay = finiteDay(saved.endDay);
  fresh.outcome =
    phase === "aftermath" && ["resolved", "ignored"].includes(saved.outcome)
      ? saved.outcome
      : null;
  return fresh;
}

function finiteDay(value) {
  return Number.isFinite(Number(value))
    ? Math.max(1, Math.floor(Number(value)))
    : null;
}

export function advanceCrises(state, day) {
  const normalized = normalizeCrisisState(state);
  const transitions = [];
  for (const [id, arc] of Object.entries(normalized.arcs)) {
    const template = CRISIS_TEMPLATES[id];
    if (arc.phase === "dormant" && day >= arc.startDay) {
      arc.phase = "warning";
      arc.activeDay = arc.startDay + CRISIS_WARNING_DAYS;
      transitions.push({ id, phase: "warning" });
    }
    if (arc.phase === "warning" && day >= arc.activeDay) {
      arc.phase = "active";
      arc.endDay = arc.activeDay + template.activeDays - 1;
      transitions.push({ id, phase: "active" });
    }
    if (arc.phase === "active" && day > arc.endDay) {
      arc.phase = "aftermath";
      arc.outcome = "ignored";
      transitions.push({ id, phase: "aftermath", outcome: "ignored" });
    }
  }
  return { state: normalized, transitions };
}

export function interveneInCrisis(state, id, coins, day) {
  const normalized = normalizeCrisisState(state);
  const arc = normalized.arcs[id];
  const template = CRISIS_TEMPLATES[id];
  if (!arc || !template)
    return { ok: false, reason: "Unknown regional crisis.", state: normalized };
  if (arc.phase !== "active")
    return {
      ok: false,
      reason: "This crisis cannot be influenced at present.",
      state: normalized,
    };
  if (coins < template.intervention.cost)
    return {
      ok: false,
      reason: "Not enough crowns to fund this intervention.",
      state: normalized,
    };
  arc.phase = "aftermath";
  arc.outcome = "resolved";
  arc.endDay = Math.max(arc.activeDay, Math.floor(day));
  return {
    ok: true,
    cost: template.intervention.cost,
    coins: coins - template.intervention.cost,
    state: normalized,
    arc,
    template,
  };
}

export function cargoInterventionStatus(template, cargoLots = []) {
  const requirements = template?.cargoIntervention?.requirements || {};
  const aboard = cargoLots.reduce((counts, lot) => {
    if (lot?.key) counts[lot.key] = (counts[lot.key] || 0) + 1;
    return counts;
  }, {});
  const missing = {};
  for (const [key, needed] of Object.entries(requirements)) {
    const remaining = Math.max(0, Math.floor(needed) - (aboard[key] || 0));
    if (remaining > 0) missing[key] = remaining;
  }
  return {
    requirements: { ...requirements },
    aboard,
    missing,
    ready: Object.keys(requirements).length > 0 && !Object.keys(missing).length,
  };
}

export function interveneInCrisisWithCargo(state, id, cargoLots, day) {
  const normalized = normalizeCrisisState(state);
  const arc = normalized.arcs[id];
  const template = CRISIS_TEMPLATES[id];
  const lots = Array.isArray(cargoLots) ? cargoLots : [];
  if (!arc || !template)
    return {
      ok: false,
      reason: "Unknown regional crisis.",
      state: normalized,
      cargoLots: lots,
    };
  if (arc.phase !== "active")
    return {
      ok: false,
      reason: "This crisis cannot be supplied at present.",
      state: normalized,
      cargoLots: lots,
    };
  const status = cargoInterventionStatus(template, lots);
  if (!status.ready)
    return {
      ok: false,
      reason: "Required relief cargo is not aboard.",
      state: normalized,
      cargoLots: lots,
      status,
    };
  const remainingNeeds = { ...template.cargoIntervention.requirements };
  const consumedLotIds = [];
  const remainingLots = [];
  for (const lot of lots) {
    if (remainingNeeds[lot?.key] > 0) {
      remainingNeeds[lot.key] -= 1;
      consumedLotIds.push(lot.id);
    } else {
      remainingLots.push(lot);
    }
  }
  arc.phase = "aftermath";
  arc.outcome = "resolved";
  arc.endDay = Math.max(arc.activeDay, Math.floor(day));
  return {
    ok: true,
    state: normalized,
    cargoLots: remainingLots,
    consumedLotIds,
    status,
    arc,
    template,
  };
}

// Every market quote and harbor beacon asks this, so only the crises that
// name the port are normalized.
export function crisisAtPort(state, portName) {
  const crises = [];
  for (const [id, template] of Object.entries(CRISIS_TEMPLATES)) {
    if (template.port !== portName) continue;
    const arc = normalizeArc(id, state?.arcs?.[id]);
    if (arc.phase !== "dormant") crises.push({ ...arc, template });
  }
  return crises;
}

export function crisisEconomyModifiers(state, portName, good) {
  const modifiers = { price: 1, production: 0, consumption: 0 };
  for (const arc of crisisAtPort(state, portName)) {
    // An unresolved crisis leaves the whole harbor poorer: every good costs
    // more, not only the commodity at the heart of the crisis.
    if (arc.phase === "aftermath" && arc.outcome === "ignored")
      modifiers.price *= arc.template.scar.portPrice;
    if (arc.template.good !== good || arc.phase === "warning") continue;
    const effect =
      arc.phase === "active"
        ? arc.template.activeModifiers
        : arc.outcome === "resolved"
          ? arc.template.resolvedModifiers
          : arc.template.ignoredModifiers;
    modifiers.price *= effect.price;
    modifiers.production += effect.production;
    modifiers.consumption += effect.consumption;
  }
  return modifiers;
}

export function applyCrisisAftermath(regionalState, template, outcome) {
  const effects =
    outcome === "resolved"
      ? template.resolvedRegional
      : template.ignoredRegional;
  regionalState.unrest = clamp(regionalState.unrest + effects.unrest, 0, 100);
  regionalState.labor = clamp(
    regionalState.labor + (effects.labor || 0),
    0.35,
    1.5,
  );
  regionalState.infrastructure = clamp(
    regionalState.infrastructure + (effects.infrastructure || 0),
    0,
    3,
  );
  regionalState.population = Math.max(
    1000,
    Math.round(regionalState.population * (1 + (effects.populationRate || 0))),
  );
  return regionalState;
}

export const LIGHTHOUSE_CONDITIONS = Object.freeze({
  renewed: Object.freeze({
    label: "Relit and renewed",
    strength: 1.15,
    beams: true,
  }),
  lit: Object.freeze({ label: "Burning", strength: 1, beams: true }),
  guttering: Object.freeze({
    label: "Guttering on rationed oil",
    strength: 0.4,
    beams: false,
  }),
  dark: Object.freeze({ label: "Dark", strength: 0, beams: false }),
});

const LIGHTHOUSE_SEVERITY = ["renewed", "lit", "guttering", "dark"];

// Summarizes the visible, lasting marks crises leave on a harbor: the scar
// painted into its illustration, the harbor-wide price surcharge, and the
// condition of its beacon. Derived from crisis state so saves need no field.
export function portAftermath(state, portName) {
  const arcs = crisisAtPort(state, portName).filter(
    (arc) => arc.phase === "aftermath",
  );
  const ignored = arcs.filter((arc) => arc.outcome === "ignored");
  const resolved = arcs.filter((arc) => arc.outcome === "resolved");
  let lighthouse = resolved.length ? "renewed" : "lit";
  for (const arc of ignored) {
    const condition = arc.template.scar.lighthouse;
    if (
      LIGHTHOUSE_SEVERITY.indexOf(condition) >
      LIGHTHOUSE_SEVERITY.indexOf(lighthouse)
    )
      lighthouse = condition;
  }
  const scar = ignored.length
    ? ignored[ignored.length - 1].template.scar
    : null;
  return {
    scar: scar?.kind ?? null,
    scars: ignored.map((arc) => ({ id: arc.id, ...arc.template.scar })),
    renewed: resolved.map((arc) => arc.id),
    priceMultiplier: ignored.reduce(
      (product, arc) => product * arc.template.scar.portPrice,
      1,
    ),
    lighthouse,
    beacon: LIGHTHOUSE_CONDITIONS[lighthouse],
  };
}
