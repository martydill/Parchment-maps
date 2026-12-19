import { FACTION_NAMES, PORT_NAMES } from "../names.js";
import { jurisdictionLaw } from "./jurisdictions.js";
import { hashString } from "./math.js";

// The Merchant Prince milestone: a shortage at one port, a law that relieves
// it, and the faction whose influence passes that law. Each world seed picks
// its own combination from the generated map so mid-games differ by save.

const SCENARIO_SHORTAGE_MULTIPLIER = 1.72;
export const SCENARIO_LAW_COST = 20;

// Law archetypes share one mechanical shape: once passed, goods flow daily
// from the supplier to the shortage port, prices there fall and the supplier
// pays a little more. Their flavor and strength differ.
export const SCENARIO_LAWS = Object.freeze({
  convoy: Object.freeze({
    kind: "convoy",
    dailyTransfer: 2.6,
    portMultiplier: 0.82,
    supplierMultiplier: 1.06,
    stockRelief: 16,
    protectsRoute: true,
  }),
  tariff: Object.freeze({
    kind: "tariff",
    dailyTransfer: 1.8,
    portMultiplier: 0.76,
    supplierMultiplier: 1.03,
    stockRelief: 12,
    protectsRoute: false,
  }),
  staple: Object.freeze({
    kind: "staple",
    dailyTransfer: 3.4,
    portMultiplier: 0.88,
    supplierMultiplier: 1.12,
    stockRelief: 20,
    protectsRoute: false,
  }),
});

const SHORTAGE_CAUSES = Object.freeze([
  "Storms have scattered the inbound fleets",
  "A warehouse fire has gutted the bonded stores",
  "Hoarders have cornered the harbor supply",
  "A blockade has turned back the regular carriers",
  "Broken supply contracts have left the factors empty-handed",
]);

// A faction's name in running text after "with", "for" or "of": "the Storm
// Captains" and "the Ivory Crown", but "House Lethar" takes no article.
export function theFaction(name) {
  const text = String(name ?? "");
  if (/^the\s/i.test(text)) return "the " + text.slice(4);
  if (/^house\s/i.test(text)) return text;
  return "the " + text;
}

// "the Storm Captains’ petition", "the Furnace Compact’s petition": a plural
// name ending in s takes the apostrophe alone.
export function possessive(name) {
  const text = String(name ?? "");
  return /s$/i.test(text) ? `${text}’` : `${text}’s`;
}

export const LEGACY_SCENARIO = Object.freeze({
  id: "legacy-orvessa-iron",
  port: PORT_NAMES.orvessaQuay,
  good: "iron",
  goodName: "Dwarf-forged Iron",
  suppliers: Object.freeze([PORT_NAMES.narthkel, PORT_NAMES.drazhOvek]),
  supplier: PORT_NAMES.drazhOvek,
  faction: FACTION_NAMES.syrrelwakeOarwrightPact,
  routeName: "The Amber Run",
  multiplier: SCENARIO_SHORTAGE_MULTIPLIER,
  profitTarget: 50,
  title: `${PORT_NAMES.orvessaQuay} Iron Emergency`,
  description: `A collapse at the northern foundries has emptied the crown shipyards. ${PORT_NAMES.orvessaQuay} is paying exceptional prices for dwarf-forged iron.`,
  law: Object.freeze({
    ...SCENARIO_LAWS.convoy,
    title: "Royal Amber Convoy",
    previousTitle: "Private Shipping Ordinance",
    previousText:
      "the Amber Run lacks a permanent escort and crown shipyards depend on irregular iron imports.",
    effect: `protected iron convoys now run between ${PORT_NAMES.orvessaQuay} and ${PORT_NAMES.drazhOvek}.`,
  }),
});

function pick(list, seed, salt) {
  return list[hashString(`${seed}:${salt}`) % list.length];
}

function bareRouteName(name) {
  return String(name || "").replace(/^the\s+/i, "");
}

function lawFor(kind, { port, supplier, routeName, goodName, faction }) {
  const base = SCENARIO_LAWS[kind];
  const lane = routeName ? bareRouteName(routeName) : `${supplier} lane`;
  const lower = goodName.toLowerCase();
  if (kind === "convoy")
    return {
      ...base,
      title: `${lane} Convoy Charter`,
      previousTitle: "Private Shipping Ordinance",
      previousText: `the ${lane} has no standing escort and ${port} depends on irregular ${lower} cargoes.`,
      effect: `${faction} escorts now carry ${lower} from ${supplier} to ${port} each day.`,
    };
  if (kind === "tariff")
    return {
      ...base,
      title: `${port} Free Import Act`,
      previousTitle: "Harbor Duty Schedule",
      previousText: `every cargo of ${lower} landed at ${port} pays a heavy entry duty.`,
      effect: `${lower} enters ${port} duty-free, and ${supplier} factors ship it steadily.`,
    };
  return {
    ...base,
    title: `${supplier} Staple Right`,
    previousTitle: "Open Staple Custom",
    previousText: `${supplier} sells its ${lower} to the highest bidder, wherever they sail from.`,
    effect: `${supplier} must offer its ${lower} to ${port} first; daily shipments now arrive.`,
  };
}

function profitTargetFor(base) {
  const value = Math.round((Number(base) || 18) * 0.56) * 5;
  return Math.min(120, Math.max(30, value));
}

function dominant(factions = []) {
  return factions
    .slice()
    .sort(
      (a, b) => b.influence - a.influence || a.name.localeCompare(b.name),
    )[0];
}

// A port without a market list sells every good.
function traded(port, good) {
  return !port.market || port.market.includes(good);
}

// Laws under which a shortage can be fed freely: the shortage port must take
// any quantity without a permit, and a supplier must not ration or forbid it.
const SHORTAGE_PORT_LAWS = new Set(["legal", "taxed"]);
const SUPPLIER_LAWS = new Set(["legal", "taxed", "licensed"]);

// Whether a port's standing laws let the milestone's trade run through it. A
// rationed or prohibited good would see the cargo confiscated on arrival.
export function scenarioLawAllows(portName, good, dominantFaction, role) {
  const status = jurisdictionLaw(portName, good, { dominantFaction });
  return (role === "supplier" ? SUPPLIER_LAWS : SHORTAGE_PORT_LAWS).has(status);
}

// Every shortage the map supports: a port that imports a good, linked by a
// merchant lane to at least one port that produces it cheaply and lists it
// for sale. Cargo aboard can be sold anywhere, so the shortage port need not.
// Neither port's laws may stand in the way of the trade.
export function scenarioCandidates({ ports, goods, links }) {
  const byName = new Map(ports.map((port) => [port.name, port]));
  const neighbors = new Map(ports.map((port) => [port.name, new Set()]));
  for (const { a, b } of links) {
    if (!byName.has(a) || !byName.has(b) || a === b) continue;
    neighbors.get(a).add(b);
    neighbors.get(b).add(a);
  }
  const candidates = [];
  for (const port of ports) {
    const faction = dominant(port.factions);
    if (!faction) continue;
    for (const good of Object.keys(goods)) {
      if (!((port.demand?.[good] ?? 1) >= 1.2)) continue;
      if (!scenarioLawAllows(port.name, good, faction.name, "port")) continue;
      const suppliers = [...neighbors.get(port.name)]
        .filter((name) => {
          const supplier = byName.get(name);
          return (
            (supplier.demand?.[good] ?? 1) <= 0.9 &&
            traded(supplier, good) &&
            scenarioLawAllows(
              name,
              good,
              dominant(supplier.factions)?.name || "",
              "supplier",
            )
          );
        })
        .sort();
      if (!suppliers.length) continue;
      candidates.push({
        port: port.name,
        good,
        suppliers,
        faction: faction.name,
      });
    }
  }
  return candidates;
}

// Picks the scenario for a world seed. Shortages near the home port are
// preferred so the milestone stays reachable in the mid-game.
export function createMerchantScenario(
  seed,
  { ports, goods, links, homePortName, distance = () => 0, nearest = 8 },
) {
  const candidates = scenarioCandidates({ ports, goods, links });
  if (!candidates.length) return LEGACY_SCENARIO;
  const home = ports.find((port) => port.name === homePortName) || ports[0];
  const portDistance = (name) => {
    const port = ports.find((entry) => entry.name === name);
    return name === home.name ? 0 : distance(home, port);
  };
  const nearbyPorts = [...new Set(candidates.map((entry) => entry.port))]
    .sort((a, b) => portDistance(a) - portDistance(b) || a.localeCompare(b))
    .slice(0, Math.max(1, nearest));
  const pool = candidates.filter((entry) => nearbyPorts.includes(entry.port));
  const chosen = pick(pool, seed, "shortage");
  const byName = (name) => ports.find((port) => port.name === name);
  const supplier = chosen.suppliers
    .slice()
    .sort(
      (a, b) =>
        (byName(a).demand?.[chosen.good] ?? 1) -
          (byName(b).demand?.[chosen.good] ?? 1) || a.localeCompare(b),
    )[0];
  const target = byName(chosen.port);
  const route =
    (target.routes || []).find((entry) => entry.to?.includes(supplier)) ||
    (byName(supplier).routes || []).find((entry) =>
      entry.to?.includes(chosen.port),
    );
  const routeName = route?.name || "";
  const goodName = goods[chosen.good].name;
  const kind = pick(Object.keys(SCENARIO_LAWS), seed, "law");
  const cause = pick(SHORTAGE_CAUSES, seed, "cause");
  return {
    id: `${chosen.port}:${chosen.good}:${kind}`,
    port: chosen.port,
    good: chosen.good,
    goodName,
    suppliers: chosen.suppliers,
    supplier,
    faction: chosen.faction,
    routeName,
    multiplier: SCENARIO_SHORTAGE_MULTIPLIER,
    profitTarget: profitTargetFor(goods[chosen.good].base),
    title: `${chosen.port} ${goodName} Shortage`,
    description: `${cause}. ${chosen.port} is paying exceptional prices for ${goodName.toLowerCase()}.`,
    law: lawFor(kind, {
      port: chosen.port,
      supplier,
      routeName,
      goodName,
      faction: chosen.faction,
    }),
  };
}

function isText(value) {
  return typeof value === "string" && value.length > 0;
}

// Accepts a saved scenario only when it still names known ports and goods.
export function normalizeMerchantScenario(
  saved,
  { portNames = [], goodKeys = [], fallback = LEGACY_SCENARIO } = {},
) {
  if (!saved || typeof saved !== "object") return fallback;
  const ports = new Set(portNames);
  const suppliers = Array.isArray(saved.suppliers)
    ? saved.suppliers.filter((name) => ports.has(name))
    : [];
  const law = saved.law && typeof saved.law === "object" ? saved.law : null;
  const template = SCENARIO_LAWS[law?.kind];
  if (
    !ports.has(saved.port) ||
    !goodKeys.includes(saved.good) ||
    !ports.has(saved.supplier) ||
    !suppliers.length ||
    !isText(saved.faction) ||
    !template ||
    !isText(law.title)
  )
    return fallback;
  const number = (value, fallbackValue) =>
    Number.isFinite(value) && value > 0 ? value : fallbackValue;
  return {
    id: isText(saved.id) ? saved.id : `${saved.port}:${saved.good}`,
    port: saved.port,
    good: saved.good,
    goodName: isText(saved.goodName) ? saved.goodName : saved.good,
    suppliers,
    supplier: saved.supplier,
    faction: saved.faction,
    routeName: typeof saved.routeName === "string" ? saved.routeName : "",
    multiplier: number(saved.multiplier, SCENARIO_SHORTAGE_MULTIPLIER),
    profitTarget: number(saved.profitTarget, 50),
    title: isText(saved.title) ? saved.title : `${saved.port} Shortage`,
    description: isText(saved.description) ? saved.description : "",
    law: {
      ...template,
      title: law.title,
      previousTitle: isText(law.previousTitle)
        ? law.previousTitle
        : "Standing Ordinance",
      previousText: isText(law.previousText) ? law.previousText : "",
      effect: isText(law.effect) ? law.effect : "",
    },
  };
}

// Older saves carry no scenario. One that had already begun the iron
// emergency keeps it; any other is given its seed's scenario.
export function legacyScenarioInProgress(savedGame = {}, savedEvents = {}) {
  const milestone = savedGame.milestone || {};
  return Boolean(
    savedGame.laws?.amberConvoy ||
    milestone.lawChanged ||
    milestone.shortageExploited ||
    milestone.shortageProfit > 0 ||
    savedEvents.ironShortage?.active,
  );
}

// A saved world whose shortage falls on a good its port rations or forbids
// sends the player into confiscation; until the shortage has begun, swap it
// for the scenario the current rules choose.
export function replaceRestrictedScenario(
  scenario,
  { savedGame = {}, savedEvents = {}, replacement } = {},
) {
  if (!scenario || scenario.id === LEGACY_SCENARIO.id || !replacement)
    return scenario;
  if (
    legacyScenarioInProgress(savedGame, savedEvents) ||
    savedEvents.shortage?.active
  )
    return scenario;
  if (scenarioLawAllows(scenario.port, scenario.good, scenario.faction, "port"))
    return scenario;
  const next = replacement();
  return next || scenario;
}

export function scenarioOf(game) {
  return game?.scenario || LEGACY_SCENARIO;
}

// Price multiplier the passed law applies at a port for a good.
export function scenarioLawPriceMultiplier(scenario, passed, portName, good) {
  if (!passed || good !== scenario.good) return 1;
  if (portName === scenario.port) return scenario.law.portMultiplier;
  if (portName === scenario.supplier) return scenario.law.supplierMultiplier;
  return 1;
}

export function scenarioShortagePriceMultiplier(
  scenario,
  active,
  portName,
  good,
) {
  return active && portName === scenario.port && good === scenario.good
    ? scenario.multiplier
    : 1;
}

// Units the law moves today from the supplier's stock to the shortage port.
export function scenarioDailyTransfer(scenario, supplierStock) {
  return Math.min(
    scenario.law.dailyTransfer,
    Math.max(0, (Number(supplierStock) || 0) - 10),
  );
}
