import { PORT_NAMES, FACTION_NAMES } from "../names.js";
import {
  estimateVoyageDays,
  estimateVoyageWatches,
  tunedDays,
  WATCHES_PER_DAY,
} from "./voyage-time.js";
import { DISCOVERY_DISPOSITIONS } from "./discoveries.js";

export function createContractOffer({
  origin,
  index,
  day,
  serial,
  destinations,
  cargoNames,
  perishableCargoNames = [],
  getPort,
  distanceBetween,
  estimateDays,
  estimateWatches,
}) {
  const destinationName =
    destinations[(index + day + origin.name.length) % destinations.length];
  const destination = getPort(destinationName);
  const distance = distanceBetween(destination, origin);
  const courier = index === 1;
  // About a third of cargo commissions are perishable: they pay a premium
  // but allow no slack beyond the passage and no late delivery.
  const perishable =
    !courier && (day * 2 + index + origin.name.length) % 3 === 0;
  const cargoUnits = courier ? 1 : 2 + ((day + index + origin.name.length) % 3);
  // Perishables draw on goods that really spoil; without such a list any
  // cargo is marked fresh.
  const perishableNames = perishable ? perishableCargoNames : [];
  const cargoName = courier
    ? "sealed diplomatic pouch"
    : perishableNames.length
      ? perishableNames[
          (day * 3 + index + origin.name.length) % perishableNames.length
        ]
      : cargoNames[(day * 3 + index + origin.name.length) % cargoNames.length];
  const sponsor =
    origin.name === PORT_NAMES.orvessaQuay
      ? FACTION_NAMES.syrrelwakeOarwrightPact
      : origin.factions[Math.min(1, index % origin.factions.length)].name;

  return {
    offer: {
      id: `C${serial}`,
      origin: origin.name,
      destination: destinationName,
      title: `${courier ? "Urgent dispatch" : perishable ? "Perishable consignment" : "Cargo contract"} to ${destinationName}`,
      cargoName:
        perishable && !perishableNames.length
          ? `fresh ${cargoName}`
          : cargoName,
      cargoUnits,
      urgent: courier,
      perishable,
      reward: commissionReward({ distance, cargoUnits, courier, perishable }),
      influence: origin.name === PORT_NAMES.orvessaQuay ? 8 : 5 + index,
      faction: sponsor,
      estimatedDays: estimateDays
        ? estimateDays(distance, { origin, destination })
        : estimateVoyageDays(distance),
      estimatedWatches: estimateWatches
        ? estimateWatches(distance, { origin, destination })
        : estimateVoyageWatches(distance),
      acceptedDay: null,
      deadline: null,
    },
    nextSerial: serial + 1,
  };
}

// Crowns a delivery commission pays: a base fee, the distance sailed and
// the cargo carried, with premiums for urgent dispatches and perishables.
export const PERISHABLE_REWARD_PREMIUM = 1.5;
const COMMISSION_BASE_REWARD = 16;
export function commissionReward({
  distance = 0,
  cargoUnits = 0,
  courier = false,
  perishable = false,
}) {
  // Commissions are steady, low-risk pay; most of a merchant's profit is
  // meant to come from the cargo bought and sold around them.
  const base =
    COMMISSION_BASE_REWARD +
    Math.max(0, Number(distance) || 0) * 0.025 +
    Math.max(0, Number(cargoUnits) || 0) * 3 +
    (courier ? 14 : 0);
  return Math.round(base * (perishable ? PERISHABLE_REWARD_PREMIUM : 1));
}

// Watches of slack beyond the voyage estimate.
// Urgent dispatches pay a premium for a tighter window and perishables allow
// none at all; older saved offers without the flags take the standard slack.
export const STANDARD_DEADLINE_SLACK = 2;
export const URGENT_DEADLINE_SLACK = 1;
export const PERISHABLE_DEADLINE_SLACK = 0;
// The passage estimate assumes an easy cruise at half speed, and deadlines
// round up to a whole day. Perishables must beat it: their window is this
// share of the estimate, which a direct, well-trimmed passage just makes and
// a detour, storm or day ashore does not.
const PERISHABLE_ESTIMATE_SHARE = 0.4;
// Other deliveries are timed for a brisker pace than the half-speed estimate
// players see: about 70% of full speed (0.5 / 0.7 of the estimate). A direct
// passage still makes it comfortably; a storm, a raider, a detour or a day
// ashore can make the ship late. Survey work is not a passage and keeps its
// full allowance.
export const CONTRACT_ESTIMATE_SHARE = 0.5 / 0.7;
// Late deliveries are still paid for this many days past the deadline.
// Perishable cargo has spoiled by then and is refused outright, and an urgent
// dispatch is worthless once its moment has passed.
export const LATE_DELIVERY_GRACE_DAYS = 1;

export function lateDeliveryGraceDays(contract) {
  return contract?.perishable || contract?.urgent
    ? 0
    : LATE_DELIVERY_GRACE_DAYS;
}
// Ledger wording for how long a commission has left. Past the deadline it
// says how late it is and whether a late delivery is still paid.
export function contractTimeLeftLabel(contract, day) {
  const left = Math.floor(Number(contract?.deadline) - Number(day));
  if (!Number.isFinite(left)) return "";
  if (left > 1) return `${left} days remain`;
  if (left === 1) return "1 day remains";
  if (left === 0) return "Due today";
  const late = -left;
  const lateText = `${late} ${late === 1 ? "day" : "days"} overdue`;
  const lastDay = contract.deadline + lateDeliveryGraceDays(contract);
  return day <= lastDay
    ? `${lateText} · late pay through Day ${lastDay}`
    : `${lateText} · lapsed`;
}

// Guild boards list urgent dispatches first; otherwise offers keep the order
// the board posted them in. Returns a new array and leaves the board as is.
export function contractsByUrgency(contracts = []) {
  return [...contracts]
    .map((contract, index) => ({ contract, index }))
    .sort(
      (a, b) =>
        Number(Boolean(b.contract?.urgent)) -
          Number(Boolean(a.contract?.urgent)) || a.index - b.index,
    )
    .map(({ contract }) => contract);
}

// Guild boards post fresh commissions after this many days.
export const CONTRACT_REFRESH_DAYS = tunedDays(2);

export function contractDeadlineSlack(contract) {
  if (contract?.perishable) return PERISHABLE_DEADLINE_SLACK;
  return contract?.urgent ? URGENT_DEADLINE_SLACK : STANDARD_DEADLINE_SLACK;
}

// Deadlines are reckoned in watches (the passage estimate plus slack) and
// rounded up to the end of a calendar day, so a commission's window keeps
// its length in play time. Offers saved before watch estimates use their
// day estimate.
//
// A new captain, still in the opening grace period, gets two extra watches on
// every commission while learning to sail, dock and read the chart.
const NEW_CAPTAIN_DEADLINE_SLACK = 2;
export function contractDeadline(contract, day, { newCaptain = false } = {}) {
  const watches = Number(contract?.estimatedWatches);
  const cruise = Number.isFinite(watches)
    ? Math.max(0, watches)
    : Math.max(0, Number(contract?.estimatedDays) || 0) * WATCHES_PER_DAY;
  const share = contract?.perishable
    ? PERISHABLE_ESTIMATE_SHARE
    : contract?.kind === "survey"
      ? 1
      : CONTRACT_ESTIMATE_SHARE;
  const estimate = Math.ceil(cruise * share);
  return (
    day +
    Math.ceil(
      (estimate +
        contractDeadlineSlack(contract) +
        (newCaptain ? NEW_CAPTAIN_DEADLINE_SLACK : 0)) /
        WATCHES_PER_DAY,
    )
  );
}

// A commission lapses once its grace period has passed. A cargo commission
// bound for the port the ship is docking at is never lapsed by the docking
// itself: it is graded on the arrival day instead.
export function isContractLapsed(contract, day, dockingPortName = null) {
  if (!Number.isFinite(contract?.deadline)) return false;
  if (
    dockingPortName &&
    contract.kind !== "survey" &&
    contract.destination === dockingPortName
  )
    return false;
  return day > contract.deadline + lateDeliveryGraceDays(contract);
}

export function contractOffersForPort({
  cache,
  day,
  createOffer,
  offerCount = 3,
  refreshDays = CONTRACT_REFRESH_DAYS,
}) {
  if (cache && day - cache.refreshedDay < refreshDays) return cache;

  return {
    refreshedDay: day,
    offers: Array.from({ length: offerCount }, (_, index) =>
      createOffer(index),
    ),
  };
}

export function contractCargoCount(contracts) {
  return contracts.reduce((sum, contract) => sum + contract.cargoUnits, 0);
}

export function surveyContractBrief(contract) {
  if (contract.kind !== "survey") return null;
  const survey = contract.survey || {};
  const disposition = DISCOVERY_DISPOSITIONS[survey.disposition];
  return {
    description: survey.description || contract.title,
    instruction:
      survey.target === "exploration"
        ? "Complete shore expeditions at matching sites."
        : disposition
          ? `Find matching discoveries and choose “${disposition.label}”.`
          : "Find and resolve matching discoveries.",
    progress: `${survey.completed?.length || 0}/${survey.required ?? 1} sites recorded`,
  };
}

/* node:coverage disable */
const SURVEY_THEMES = Object.freeze([
  {
    key: "northern-chain",
    title: "Chart northern islands",
    description: "Chart three islands near the northern chain.",
    required: 3,
    target: "exploration",
    match: ({ site }) => site.y < 760,
    rewards: { coins: 135, standing: 8, charter: "Northern survey charter" },
  },
  {
    key: "glasswater-passage",
    title: `Find a safer ${PORT_NAMES.mirravel} passage`,
    description: `Publish reliable bearings for a safer ${PORT_NAMES.mirravel} passage.`,
    required: 1,
    target: "discovery",
    disposition: "share",
    match: ({ site }) =>
      site.route?.destination === PORT_NAMES.mirravel ||
      site.route?.origin === PORT_NAMES.mirravel ||
      String(site.benefit || "")
        .toLowerCase()
        .includes("mirravel"),
    rewards: { coins: 80, standing: 10, route: true },
  },
  {
    key: "navy-reefs",
    title: "Survey reefs for the Royal Navy",
    description:
      "Survey reef hazards and submit the soundings to naval pilots.",
    required: 2,
    target: "exploration",
    match: ({ site }) =>
      String(site.hazards || "")
        .toLowerCase()
        .includes("reef"),
    rewards: {
      coins: 100,
      standing: 9,
      upgradeDiscount: "Sounding gear discount",
    },
  },
  {
    key: "free-keel-secret",
    title: "Keep Free Keel locations secret",
    description:
      "Keep a valuable location secret for the Free Keel Brotherhood.",
    required: 1,
    target: "discovery",
    disposition: "secret",
    match: ({ site }) => site.faction === FACTION_NAMES.freeKeelBrotherhood,
    rewards: { coins: 70, standing: 12, charter: "Free Keel quiet anchorage" },
  },
  {
    key: "deep-delvers-minerals",
    title: "Reveal mineral deposits",
    description: "Reveal mineral deposits for the Deep Delvers’ Union.",
    required: 1,
    target: "discovery",
    disposition: "share",
    match: ({ site }) =>
      site.faction === FACTION_NAMES.deepDelversUnion ||
      site.type === "Hidden resource deposit" ||
      site.route?.good === "ore",
    rewards: { coins: 95, standing: 11, recruit: "Delver prospector" },
  },
  {
    key: "salvage-registry",
    title: "Register salvage rights",
    description:
      "Register salvage sites with the Pearl Senate before wreckers strip them.",
    required: 1,
    target: "discovery",
    disposition: "sell",
    sponsor: FACTION_NAMES.pearlSenate,
    match: ({ site }) =>
      site.type === "Salvage site" || site.route?.good === "fittings",
    rewards: { coins: 125, standing: 9, charter: "Pearl salvage writ" },
  },
  {
    key: "seasonal-fisheries",
    title: "Chart seasonal fisheries",
    description: "Chart seasonal fisheries for the Tideborn Commons.",
    required: 1,
    target: "discovery",
    disposition: "share",
    sponsor: FACTION_NAMES.tidebornCommons,
    match: ({ site }) =>
      Boolean(site.season) || site.route?.good === "provisions",
    rewards: { coins: 70, standing: 10, route: true },
  },
  {
    key: "ruin-index",
    title: "Index drowned ruins",
    description: "Index ruins and old observatories for the Lantern League.",
    required: 2,
    target: "discovery",
    disposition: "share",
    sponsor: FACTION_NAMES.lanternLeague,
    match: ({ site }) =>
      String(site.type || "")
        .toLowerCase()
        .includes("ruin") ||
      String(site.name || "")
        .toLowerCase()
        .includes("observatory"),
    rewards: { coins: 110, standing: 12, recruit: "League antiquarian" },
  },
  {
    key: "hidden-anchorages",
    title: "Mark hidden anchorages",
    description: "Mark hidden anchorages for discreet Free Keel resupply.",
    required: 2,
    target: "discovery",
    disposition: "secret",
    sponsor: FACTION_NAMES.freeKeelBrotherhood,
    match: ({ site }) =>
      site.type === "Uncharted anchorage" ||
      String(site.name || "")
        .toLowerCase()
        .includes("anchorage"),
    rewards: { coins: 100, standing: 14, charter: "Free Keel resupply code" },
  },
  {
    key: "western-approaches",
    title: "Survey western approaches",
    description: `Survey western approaches for packet captains leaving ${PORT_NAMES.orvessaQuay}.`,
    required: 2,
    target: "exploration",
    sponsor: FACTION_NAMES.syrrelwakeOarwrightPact,
    match: ({ site }) => site.x < 1800,
    rewards: { coins: 90, standing: 7, route: true },
  },
  {
    key: "eastern-headlands",
    title: "Map eastern headlands",
    description: "Map eastern headlands for long-haul navigators.",
    required: 2,
    target: "exploration",
    sponsor: FACTION_NAMES.narthkelAdmiralty,
    match: ({ site }) => site.x > 3600,
    rewards: { coins: 110, standing: 8, recruit: "Headland pilot" },
  },
  {
    key: "freshwater-sources",
    title: "Find freshwater sources",
    description: "Find freshwater sources to support longer island crossings.",
    required: 2,
    target: "exploration",
    sponsor: "Chartmakers’ Hall",
    match: ({ site }) =>
      String(site.objective || "")
        .toLowerCase()
        .includes("freshwater"),
    rewards: {
      coins: 80,
      standing: 7,
      upgradeDiscount: "Cask refit discount",
    },
  },
  {
    key: "fogbound-channels",
    title: "Sound fogbound channels",
    description: "Sound fogbound channels before the next convoy season.",
    required: 2,
    target: "exploration",
    sponsor: FACTION_NAMES.narthkelAdmiralty,
    match: ({ site }) =>
      String(site.hazards || "")
        .toLowerCase()
        .includes("fog"),
    rewards: { coins: 110, standing: 9, route: true },
  },
  {
    key: "jungle-medicinals",
    title: "Survey jungle medicinals",
    description:
      "Survey jungle gullies for medicinal plants and safe landing paths.",
    required: 2,
    target: "exploration",
    sponsor: "Communion of the Drowned Bell",
    match: ({ site }) =>
      String(site.hazards || "")
        .toLowerCase()
        .includes("jungle") ||
      String(site.hazards || "")
        .toLowerCase()
        .includes("thornwood"),
    rewards: { coins: 95, standing: 10, recruit: "Shore herbalist" },
  },
  {
    key: "settlement-recognition",
    title: "Confirm new settlements",
    description:
      "Confirm emerging settlements for future feeder-port charters.",
    required: 1,
    target: "discovery",
    disposition: "share",
    sponsor: FACTION_NAMES.syrrelwakeOarwrightPact,
    match: ({ site }) =>
      site.type === "Emerging settlement" ||
      String(site.benefit || "")
        .toLowerCase()
        .includes("feeder port"),
    rewards: { coins: 115, standing: 10, charter: "Feeder-port charter" },
  },
  {
    key: "rare-ecosystems",
    title: "Catalogue rare ecosystems",
    description:
      "Catalogue rare ecosystems for naturalists before traders overrun them.",
    required: 1,
    target: "discovery",
    disposition: "share",
    sponsor: "League of the Hooded Lantern",
    match: ({ site }) =>
      site.type === "Rare ecosystem" || site.route?.good === "medicine",
    rewards: { coins: 85, standing: 11, recruit: "Hooded naturalist" },
  },
  {
    key: "smuggler-coves",
    title: "Identify smuggler coves",
    description: "Identify smuggler coves for confidential underworld charts.",
    required: 1,
    target: "discovery",
    disposition: "secret",
    sponsor: FACTION_NAMES.knivesOfOrraVey,
    match: ({ site }) => site.type === "Smuggler cove",
    rewards: { coins: 130, standing: 8, charter: "Coded cove signals" },
  },
  {
    key: "cliff-traverses",
    title: "Chart cliff traverses",
    description: "Chart cliff traverses for specialist mountain pilots.",
    required: 2,
    target: "exploration",
    sponsor: FACTION_NAMES.deepDelversUnion,
    match: ({ site }) =>
      String(site.hazards || "")
        .toLowerCase()
        .includes("cliff") ||
      String(site.hazards || "")
        .toLowerCase()
        .includes("scree"),
    rewards: { coins: 100, standing: 9, recruit: "Delver climber" },
  },
]);
/* node:coverage enable */

export function surveyContractThemeCount() {
  return SURVEY_THEMES.length;
}

// `hasSites(theme)` says whether a theme still has enough sites that could
// count. The board skips themes the captain has already exhausted, and falls
// back to the rotation's own theme only when every theme is spent.
export function createSurveyContractOffer({
  origin,
  index,
  day,
  serial,
  hasSites = () => true,
}) {
  const start = (day + index + origin.name.length) % SURVEY_THEMES.length;
  const theme =
    SURVEY_THEMES.map(
      (_, step) => SURVEY_THEMES[(start + step) % SURVEY_THEMES.length],
    ).find((candidate) =>
      hasSites({
        key: candidate.key,
        target: candidate.target,
        required: candidate.required,
      }),
    ) ?? SURVEY_THEMES[start];
  const sponsor =
    origin.factions?.[index % Math.max(1, origin.factions.length)]?.name ||
    theme.sponsor ||
    theme.description.match(/for the ([^.]+)\./)?.[1] ||
    "Chartmakers’ Hall";
  return {
    offer: {
      id: `S${serial}`,
      kind: "survey",
      origin: origin.name,
      destination: null,
      title: theme.title,
      cargoName: "survey papers",
      cargoUnits: 0,
      reward: theme.rewards.coins,
      influence: theme.rewards.standing,
      faction: sponsor,
      // Two watches per survey target: one day each.
      estimatedDays: theme.required,
      estimatedWatches: theme.required * WATCHES_PER_DAY,
      acceptedDay: null,
      deadline: null,
      survey: {
        key: theme.key,
        description: theme.description,
        target: theme.target,
        required: theme.required,
        completed: [],
        disposition: theme.disposition || null,
        rewards: theme.rewards,
      },
    },
    nextSerial: serial + 1,
  };
}

// The sites that would still count toward a survey commission, from the
// discovery and exploration sites a world holds, for pointing the captain
// toward them.
// `handled(site, target)` marks sites that can no longer count: a discovery
// whose fate was already decided, or an expedition site already surveyed.
export function surveyMatchingSites(
  contract,
  { discovery = [], exploration = [] } = {},
  { handled = () => false } = {},
) {
  if (contract?.kind !== "survey" || !contract.survey) return [];
  const theme = SURVEY_THEMES.find((item) => item.key === contract.survey.key);
  if (!theme) return [];
  const completed = contract.survey.completed || [];
  const target = contract.survey.target;
  const sites = target === "exploration" ? exploration : discovery;
  return sites.filter(
    (site) =>
      site &&
      !completed.includes(site.id) &&
      theme.match({ site }) &&
      !handled(site, target),
  );
}

export function surveyContractProgress(contract, event) {
  if (contract?.kind !== "survey" || !contract.survey || !event?.site)
    return null;
  if (contract.survey.target !== event.type) return null;
  if (
    contract.survey.disposition &&
    contract.survey.disposition !== event.disposition
  )
    return null;
  const theme = SURVEY_THEMES.find((item) => item.key === contract.survey.key);
  if (!theme || !theme.match(event)) return null;
  if (contract.survey.completed.includes(event.site.id)) return null;
  contract.survey.completed.push(event.site.id);
  const complete = contract.survey.completed.length >= contract.survey.required;
  return {
    complete,
    completed: contract.survey.completed.length,
    required: contract.survey.required,
  };
}

// The delivery a captain should sail for next: the soonest deadline among
// active commissions bound for some other harbor.
export function nextContractDestination(
  contracts = [],
  currentPortName = null,
) {
  const pending = contracts
    .filter(
      (contract) =>
        contract?.destination && contract.destination !== currentPortName,
    )
    .sort(
      (a, b) =>
        (a.deadline ?? Infinity) - (b.deadline ?? Infinity) ||
        a.destination.localeCompare(b.destination),
    );
  return pending[0]?.destination ?? null;
}

// Whether the active deliveries can all arrive by their deadlines in some
// order. travelDays(from, to) gives the days a passage takes (0 for the same
// port). Returns null when some order makes every deadline, otherwise the
// order that misses the fewest and the commissions it would deliver late.
export function deliveryScheduleConflict({
  origin,
  day,
  contracts = [],
  travelDays,
}) {
  const deliveries = contracts.filter(
    (contract) => contract?.destination && Number.isFinite(contract.deadline),
  );
  if (deliveries.length < 2) return null;
  let best = null;
  const visit = (order, remaining) => {
    if (remaining.length) {
      remaining.forEach((contract, index) =>
        visit(
          [...order, contract],
          remaining.filter((_, other) => other !== index),
        ),
      );
      return;
    }
    let at = origin;
    let clock = Number(day) || 0;
    const late = [];
    for (const contract of order) {
      clock +=
        at === contract.destination
          ? 0
          : Math.max(0, Number(travelDays(at, contract.destination)) || 0);
      at = contract.destination;
      if (Math.floor(clock) > Number(contract.deadline)) late.push(contract);
    }
    if (!best || late.length < best.late.length) best = { order, late };
  };
  visit([], deliveries);
  return best.late.length ? best : null;
}
