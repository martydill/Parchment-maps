import { rivalSchemeModifiers } from "./fortune.js";
import { tunedDays, watchesToDays } from "./voyage-time.js";
import {
  SHIP_NAMES,
  FACTION_NAMES,
  PERSON_NAMES,
  HOUSE_NAMES,
} from "../names.js";
import { clamp, hashString as hash } from "./math.js";

export const RIVAL_CAPTAINS = Object.freeze([
  {
    id: "vale",
    captain: PERSON_NAMES.ilyraVale,
    house: HOUSE_NAMES.valeMaritimeExchange,
    vessel: SHIP_NAMES.amberHeron,
    faction: FACTION_NAMES.syrrelwakeOarwrightPact,
    style: "Shortage runner",
    description: "Moves quickly when a port is desperate and prices are high.",
  },
  {
    id: "voss",
    captain: PERSON_NAMES.torrenVoss,
    house: HOUSE_NAMES.vossNorthernFactors,
    vessel: SHIP_NAMES.silverWake,
    faction: FACTION_NAMES.narthkelAdmiralty,
    style: "Route specialist",
    description: "Builds dependable northern routes and remembers every favor.",
  },
  {
    id: "cassian",
    captain: PERSON_NAMES.mirelleVaelix,
    house: HOUSE_NAMES.vaelixCrownCompany,
    vessel: SHIP_NAMES.crownPetrel,
    faction: FACTION_NAMES.pearlSenate,
    style: "Political trader",
    description:
      "Uses influence and advance intelligence to secure choice cargo.",
  },
  {
    id: "reed",
    captain: "Captain Fen Reed",
    house: "Reedwater Cooperative",
    vessel: "Moss Lantern",
    faction: "Reedboat Families",
    style: "Relief merchant",
    description:
      "Supplies neglected ports and rewards captains who render aid.",
  },
  {
    id: "brass",
    captain: "Master Orik Brass",
    house: "Brass & Anvil Shipping",
    vessel: "Iron Minnow",
    faction: FACTION_NAMES.deepDelversUnion,
    style: "Industrial carrier",
    description:
      "Feeds workshops with bulk inputs and competes fiercely on price.",
  },
  {
    id: "serein",
    captain: "Sera Serein",
    house: "Serein Quiet Ventures",
    vessel: "Velvet Gull",
    faction: "Velvet Circle",
    style: "Information broker",
    description:
      "Treats every manifest as leverage and every meeting as a bargain.",
  },
  {
    id: "nacre",
    captain: "Captain Nadi Nacre",
    house: "Nacre Coast Combine",
    vessel: "Pearl Cormorant",
    faction: FACTION_NAMES.pearlSenate,
    style: "Luxury factor",
    description:
      "Chases rare, high-quality cargo and prestigious destinations.",
  },
  {
    id: "flint",
    captain: "Captain Rusk Flint",
    house: "Flint Free Traders",
    vessel: "Ashen Star",
    faction: "Free Captains' Brotherhood",
    style: "Aggressive speculator",
    description: "Floods promising markets before slower captains can arrive.",
  },
  {
    id: "morrow",
    captain: "Auntie Elian Morrow",
    house: "Morrow Family Caravels",
    vessel: "Reed Swan",
    faction: "Reedboat Families",
    style: "Patient networker",
    description:
      "Cultivates friendships and profits from steady repeat business.",
  },
]);

// Each captain's personality: the scheme they reach for first, whether a
// warm friendship hides a knife, and the lines that narrate their arc. Lines
// use {captain}, {house}, {vessel} and {faction} placeholders.
export const RIVAL_PERSONAS = Object.freeze({
  vale: {
    scheme: "undercut",
    treacherous: false,
    notice:
      "{captain} has started asking harbor clerks which shortages you chase.",
    entangled:
      "{captain} toasts you in public and cuts your prices in private. The {vessel} now works your markets on purpose.",
    duel: "{captain} has nailed a challenge to the harbor board: one running fight, winner takes the shortage trade.",
    merger:
      "{captain} proposes pooling holds with the {house} so neither of you arrives second to a famine again.",
  },
  voss: {
    scheme: "shadow",
    treacherous: false,
    notice:
      "{captain} has had your departures copied into the {house} route book.",
    entangled:
      "{captain} keeps the {vessel} a day behind you on every run, learning your lanes by heart.",
    duel: "{captain} says the northern lanes can hold only one of you, and offers to settle it broadside to broadside.",
    merger:
      "{captain} offers to fold the {house} routes into yours: his ships, your charts, one ledger.",
  },
  cassian: {
    scheme: "rumor",
    treacherous: true,
    notice:
      "{captain} asked a Senate clerk for your manifests. Politely, of course.",
    entangled:
      "{captain} now greets you by name in every harbor and seems to know your cargo before you unload it.",
    hint: "{captain} smiles a little too warmly. Clerks say the {house} keeps a second ledger with your name in it.",
    duel: "{captain} has stopped pretending. She invites you to settle matters at sea, with witnesses from the {faction}.",
    merger:
      "{captain} offers a seat on the {house} board, so the two of you can stop competing for the same favors.",
    betrayal:
      "{captain} sold your manifests to the highest bidder and her agents are flooding your best market. The friendship was a lever all along.",
  },
  reed: {
    scheme: "shadow",
    treacherous: false,
    notice:
      "{captain} has been following your wake to see which ports you neglect.",
    entangled:
      "{captain} keeps turning up a tide after you, arguing that the small harbors deserve better captains than either of you.",
    duel: "{captain} has had enough of your price games and asks you to meet the {vessel} at sea to settle it.",
    merger:
      "{captain} asks you to join the {house}: your hulls, their relief lists, and no harbor left hungry.",
  },
  brass: {
    scheme: "undercut",
    treacherous: false,
    notice:
      "{captain} has had dockhands count every crate you unload. Workshops talk.",
    entangled:
      "{captain} is shipping bulk below cost into your markets, betting your purse runs out before his does.",
    duel: "{captain} bellows from the {vessel}'s rail: settle this hull to hull, or stop selling in his ports.",
    merger:
      "{captain} offers an anvil-and-anchor partnership: the {house} hauls the bulk, you skim the margin.",
  },
  serein: {
    scheme: "rumor",
    treacherous: true,
    notice:
      "{captain} paid a harbor boy to bring her your sailing times. She left a thank-you note.",
    entangled:
      "{captain} trades you gossip that turns out to be true, which is exactly what worries the old hands.",
    hint: "{captain} has been buying debts in ports you rely on. Nobody can say why.",
    duel: "{captain} sends a velvet card: she would rather end this rivalry in person, at sea, before breakfast.",
    merger:
      "{captain} proposes that the {house} and your ledger share every secret from now on.",
    betrayal:
      "{captain} sold your sailing times to every rival on the water and spread word that your cargo is tainted. You were her bargain.",
  },
  nacre: {
    scheme: "undercut",
    treacherous: false,
    notice:
      "{captain} sniffed at your cargo on the quay, then bought the same goods twice as fine.",
    entangled:
      "{captain} is undercutting you in the markets you prize, purely to prove her pearls outshine your crates.",
    duel: "{captain} challenges you to a contest of seamanship. The prize: the right to call the luxury lanes your own.",
    merger:
      "{captain} offers the {house}'s prestige in exchange for your reach. A merger of taste and tonnage.",
  },
  flint: {
    scheme: "undercut",
    treacherous: true,
    notice:
      "{captain} floods any market you favor before you can make port. He laughs about it in taverns.",
    entangled:
      "{captain} buys you a drink, calls you the only honest captain left, and asks which market you plan to hit next.",
    hint: "The {vessel} has been loading cargo you were going to sell. {captain} insists it is coincidence.",
    duel: "{captain} has had enough talk. He will meet you at sea, and the loser leaves the Free Captains' lanes.",
    merger:
      "{captain} wants a partnership: your patience, his nerve, one fortune between you.",
    betrayal:
      "{captain} used every secret you shared to dump cargo in your best market and laughed about it on the quay.",
  },
  morrow: {
    scheme: "rumor",
    treacherous: false,
    notice:
      "{captain} asked the harbor wives about you. Kindly, but thoroughly.",
    entangled:
      "{captain} keeps telling ports that her family has served them longer than you have, and they are listening.",
    duel: "{captain} says even patient families have limits, and sends her eldest grandson with a formal challenge.",
    merger:
      "{captain} offers to adopt your trade into the {house}: family rates, family loyalty, family dividends.",
  },
});

const RIVAL_ARC_STAGES = Object.freeze([
  "Strangers",
  "Noticed",
  "Entangled",
  "Reckoning",
]);
const ARC_STAGE_BEATS = [0, 2, 5, 8];
const SCHEME_KINDS = ["undercut", "shadow", "rumor"];
// Day counts below were tuned when a day was one watch; watchesToDays keeps
// their length in play time now that a day is six watches.
const SCHEME_DAYS = Object.freeze({
  shadow: watchesToDays(6),
  undercut: watchesToDays(4),
  rumor: watchesToDays(6),
});
const ARC_OUTCOMES = ["duel-won", "duel-lost", "merged", "betrayed"];
const ARC_PATHS = ["duel", "merger", "betrayal"];
export const UNDERCUT_MULTIPLIER = 0.86;
const UNDERCUT_STOCK = 5;
const RUMOR_STANDING_PENALTY = 3;
const BETRAYAL_STANDING_PENALTY = 6;
export const RUMOR_ANSWER_COST = 6;
const MERGER_DIVIDEND_SHARE = 0.2;
const RELIANCE_WINDOW = watchesToDays(24);
const PATH_THRESHOLD = 20;

function rivalById(rivalId) {
  return RIVAL_CAPTAINS.find((rival) => rival.id === rivalId) || null;
}

export function fillRivalLine(rival, text) {
  if (!rival || !text) return "";
  return text
    .replaceAll("{captain}", rival.captain)
    .replaceAll("{house}", rival.house)
    .replaceAll("{vessel}", rival.vessel)
    .replaceAll("{faction}", rival.faction);
}

function freshArc() {
  return { beats: 0, stage: 0, path: null, outcome: null, outcomeDay: 0 };
}

function freshCaptain() {
  return {
    relationship: 0,
    reputation: 20,
    wealth: 120,
    deliveries: 0,
    lastAidDay: 0,
    lastMetDay: 0,
    dividends: 0,
    arc: freshArc(),
    scheme: null,
    sighting: null,
  };
}

export function createRivalState() {
  return {
    captains: Object.fromEntries(
      RIVAL_CAPTAINS.map((rival) => [rival.id, freshCaptain()]),
    ),
    claims: [],
    playerTrades: [],
    playerVoyages: [],
    lastSchemeDay: 0,
  };
}

function wholeNumber(value, fallback, min = 0) {
  const number = Math.floor(Number(value ?? fallback));
  return Math.max(min, Number.isFinite(number) ? number : fallback);
}

function normalizeArc(value) {
  const arc = freshArc();
  if (!value || typeof value !== "object") return arc;
  arc.beats = wholeNumber(value.beats, 0);
  arc.stage = clamp(wholeNumber(value.stage, 0), 0, 3);
  arc.path = ARC_PATHS.includes(value.path) ? value.path : null;
  arc.outcome = ARC_OUTCOMES.includes(value.outcome) ? value.outcome : null;
  arc.outcomeDay = arc.outcome ? wholeNumber(value.outcomeDay, 0) : 0;
  return arc;
}

function normalizeScheme(value) {
  if (!value || typeof value !== "object") return null;
  if (!SCHEME_KINDS.includes(value.kind)) return null;
  const scheme = {
    kind: value.kind,
    day: wholeNumber(value.day, 0),
    untilDay: wholeNumber(value.untilDay, 0),
  };
  if (value.kind === "shadow") {
    if (typeof value.from !== "string" || typeof value.to !== "string")
      return null;
    scheme.from = value.from;
    scheme.to = value.to;
    return scheme;
  }
  if (typeof value.port !== "string") return null;
  scheme.port = value.port;
  if (value.kind === "undercut") {
    if (typeof value.goodKey !== "string") return null;
    scheme.goodKey = value.goodKey;
  }
  return scheme;
}

function normalizeSighting(value) {
  if (!value || typeof value !== "object") return null;
  const x = Number(value.x);
  const y = Number(value.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    x,
    y,
    day: wholeNumber(value.day, 0),
    line: typeof value.line === "string" ? value.line : "",
    place: typeof value.place === "string" ? value.place : "",
  };
}

export function normalizeRivalState(value) {
  const fresh = createRivalState();
  if (!value || typeof value !== "object") return fresh;
  for (const rival of RIVAL_CAPTAINS) {
    const saved = value.captains?.[rival.id];
    if (!saved) continue;
    fresh.captains[rival.id] = {
      relationship: clamp(Number(saved.relationship ?? 0), -100, 100),
      reputation: clamp(Number(saved.reputation ?? 20), 0, 100),
      wealth: Math.max(0, Math.floor(Number(saved.wealth ?? 120))),
      deliveries: Math.max(0, Math.floor(Number(saved.deliveries ?? 0))),
      lastAidDay: Math.max(0, Math.floor(Number(saved.lastAidDay ?? 0))),
      lastMetDay: Math.max(0, Math.floor(Number(saved.lastMetDay ?? 0))),
      dividends: wholeNumber(saved.dividends, 0),
      arc: normalizeArc(saved.arc),
      scheme: normalizeScheme(saved.scheme),
      sighting: normalizeSighting(saved.sighting),
    };
  }
  fresh.claims = (Array.isArray(value.claims) ? value.claims : [])
    .filter(
      (claim) =>
        fresh.captains[claim?.rivalId] &&
        typeof claim.port === "string" &&
        typeof claim.goodKey === "string",
    )
    .map((claim) => ({
      rivalId: claim.rivalId,
      port: claim.port,
      goodKey: claim.goodKey,
      day: Math.max(0, Math.floor(Number(claim.day ?? 0))),
      units: Math.max(1, Math.floor(Number(claim.units ?? 1))),
    }))
    .slice(-24);
  fresh.playerTrades = (
    Array.isArray(value.playerTrades) ? value.playerTrades : []
  )
    .filter(
      (trade) =>
        typeof trade?.port === "string" && typeof trade.goodKey === "string",
    )
    .map((trade) => ({
      port: trade.port,
      goodKey: trade.goodKey,
      units: wholeNumber(trade.units, 1, 1),
      day: wholeNumber(trade.day, 0),
    }))
    .slice(-40);
  fresh.playerVoyages = (
    Array.isArray(value.playerVoyages) ? value.playerVoyages : []
  )
    .filter(
      (voyage) =>
        typeof voyage?.from === "string" &&
        typeof voyage.to === "string" &&
        voyage.from !== voyage.to,
    )
    .map((voyage) => ({
      from: voyage.from,
      to: voyage.to,
      day: wholeNumber(voyage.day, 0),
    }))
    .slice(-30);
  fresh.lastSchemeDay = wholeNumber(value.lastSchemeDay, 0);
  return fresh;
}

export function rivalForMerchant(merchant) {
  if (!merchant) return null;
  return (
    RIVAL_CAPTAINS.find((rival) => rival.id === merchant.rivalId) ||
    RIVAL_CAPTAINS.find((rival) => rival.vessel === merchant.name) ||
    null
  );
}

function arcSettled(captain) {
  return captain.arc.outcome === "merged" || captain.arc.outcome === "duel-won";
}

// Which markets, lanes and harbors the player leans on: the targets a rival
// picks when it decides to make trouble.
export function playerReliance(state, day) {
  const next = state?.playerTrades ? state : normalizeRivalState(state);
  const markets = new Map();
  for (const trade of next.playerTrades) {
    if (day - trade.day > RELIANCE_WINDOW || trade.day > day) continue;
    const key = `${trade.port}\u0000${trade.goodKey}`;
    markets.set(key, (markets.get(key) || 0) + trade.units);
  }
  let market = null;
  for (const [key, units] of markets) {
    if (units < 3 || (market && units <= market.units)) continue;
    const [port, goodKey] = key.split("\u0000");
    market = { port, goodKey, units };
  }
  const routes = new Map();
  const harbors = new Map();
  for (const voyage of next.playerVoyages) {
    if (day - voyage.day > RELIANCE_WINDOW * 2 || voyage.day > day) continue;
    const [a, b] = [voyage.from, voyage.to].sort();
    const key = `${a}\u0000${b}`;
    routes.set(key, (routes.get(key) || 0) + 1);
    harbors.set(voyage.to, (harbors.get(voyage.to) || 0) + 1);
  }
  let route = null;
  for (const [key, count] of routes) {
    if (route && count <= route.count) continue;
    const [from, to] = key.split("\u0000");
    route = { from, to, count };
  }
  let haunt = null;
  for (const [port, count] of harbors) {
    if (haunt && count <= haunt.count) continue;
    haunt = { port, count };
  }
  return { market, route, haunt };
}

export function recordPlayerTrade(state, { port, goodKey, units, day }) {
  const next = normalizeRivalState(state);
  if (typeof port !== "string" || typeof goodKey !== "string") return next;
  next.playerTrades.push({
    port,
    goodKey,
    units: wholeNumber(units, 1, 1),
    day: wholeNumber(day, 0),
  });
  next.playerTrades = next.playerTrades.slice(-40);
  return next;
}

export function recordPlayerVoyage(state, { from, to, day }) {
  const next = normalizeRivalState(state);
  if (typeof from !== "string" || typeof to !== "string" || from === to)
    return next;
  next.playerVoyages.push({ from, to, day: wholeNumber(day, 0) });
  next.playerVoyages = next.playerVoyages.slice(-30);
  return next;
}

function choosePath(state, rival, day, events) {
  const captain = state.captains[rival.id];
  const persona = RIVAL_PERSONAS[rival.id];
  if (captain.arc.path || captain.arc.outcome || captain.arc.stage < 3) return;
  if (captain.relationship <= -PATH_THRESHOLD) {
    captain.arc.path = "duel";
    events.push({
      type: "arc",
      path: "duel",
      rivalId: rival.id,
      title: `${rival.captain} calls you out`,
      body: fillRivalLine(rival, persona.duel),
    });
    return;
  }
  if (captain.relationship < PATH_THRESHOLD) return;
  if (!persona.treacherous) {
    captain.arc.path = "merger";
    events.push({
      type: "arc",
      path: "merger",
      rivalId: rival.id,
      title: `${rival.house} proposes a merger`,
      body: fillRivalLine(rival, persona.merger),
    });
    return;
  }
  const reliance = playerReliance(state, day);
  captain.arc.path = "betrayal";
  captain.arc.outcome = "betrayed";
  captain.arc.outcomeDay = day;
  captain.relationship = -70;
  captain.reputation = clamp(captain.reputation + 10, 0, 100);
  captain.scheme = reliance.market
    ? {
        kind: "undercut",
        port: reliance.market.port,
        goodKey: reliance.market.goodKey,
        day,
        untilDay: day + watchesToDays(8),
      }
    : null;
  events.push({
    type: "betrayal",
    rivalId: rival.id,
    port: reliance.market?.port || null,
    goodKey: reliance.market?.goodKey || null,
    rumorPort: reliance.haunt?.port || reliance.market?.port || null,
    standingPenalty: BETRAYAL_STANDING_PENALTY,
    title: `${rival.captain} betrays you`,
    body: fillRivalLine(rival, persona.betrayal),
  });
}

// Every meaningful brush with a captain moves their story along. Stages only
// advance; the reckoning picks a path from how the relationship stands.
function advanceArc(state, rivalId, amount, day, events) {
  const rival = rivalById(rivalId);
  const captain = state.captains[rivalId];
  if (!rival || !captain || captain.arc.outcome) return events;
  const persona = RIVAL_PERSONAS[rivalId];
  captain.arc.beats += amount;
  while (
    captain.arc.stage < 3 &&
    captain.arc.beats >= ARC_STAGE_BEATS[captain.arc.stage + 1]
  ) {
    captain.arc.stage += 1;
    if (captain.arc.stage === 1)
      events.push({
        type: "arc",
        stage: 1,
        rivalId,
        title: `${rival.captain} takes notice`,
        body: fillRivalLine(rival, persona.notice),
      });
    else if (captain.arc.stage === 2) {
      const warm = persona.treacherous && captain.relationship >= 0;
      events.push({
        type: "arc",
        stage: 2,
        rivalId,
        title: `Entangled with ${rival.house}`,
        body: fillRivalLine(
          rival,
          warm ? `${persona.entangled} ${persona.hint}` : persona.entangled,
        ),
      });
    }
  }
  choosePath(state, rival, day, events);
  return events;
}

export function recordRivalDelivery(
  state,
  rivalId,
  { port, goodKey, units, day, unitValue = 10 },
) {
  const next = normalizeRivalState(state);
  const captain = next.captains[rivalId];
  if (!captain) return next;
  const value = Math.max(1, Math.round(units * unitValue * 0.18));
  captain.deliveries += 1;
  captain.wealth += value;
  captain.reputation = clamp(captain.reputation + (units >= 6 ? 2 : 1), 0, 100);
  if (captain.arc.outcome === "merged")
    captain.dividends += Math.max(
      1,
      Math.round(units * unitValue * MERGER_DIVIDEND_SHARE),
    );
  next.claims.push({ rivalId, port, goodKey, units, day });
  // Rival claims stay current as long as six two-watch days did.
  next.claims = next.claims
    .filter((claim) => day - claim.day <= tunedDays(6))
    .slice(-24);
  return next;
}

export function recordPlayerCompetition(state, { port, goodKey, day }) {
  const next = normalizeRivalState(state);
  const claim = [...next.claims]
    .reverse()
    .find(
      (entry) =>
        entry.port === port &&
        entry.goodKey === goodKey &&
        day - entry.day >= 0 &&
        day - entry.day <= 3,
    );
  if (!claim || arcSettled(next.captains[claim.rivalId]))
    return { state: next, rivalId: null, relationshipChange: 0, events: [] };
  const captain = next.captains[claim.rivalId];
  captain.relationship = clamp(captain.relationship - 3, -100, 100);
  captain.reputation = clamp(captain.reputation - 1, 0, 100);
  const events = advanceArc(next, claim.rivalId, 1, day, []);
  return {
    state: next,
    rivalId: claim.rivalId,
    relationshipChange: -3,
    events,
  };
}

export function aidRival(state, rivalId, day, coins, cost = 9) {
  const next = normalizeRivalState(state);
  const captain = next.captains[rivalId];
  if (!captain)
    return { ok: false, reason: "Unknown rival captain.", state: next, coins };
  if (captain.lastAidDay > 0 && day - captain.lastAidDay < watchesToDays(7))
    return {
      ok: false,
      reason: "This house has already received aid recently.",
      state: next,
      coins,
    };
  if (coins < cost)
    return { ok: false, reason: "Not enough crowns.", state: next, coins };
  captain.lastAidDay = day;
  captain.lastMetDay = day;
  captain.relationship = clamp(captain.relationship + 10, -100, 100);
  const events = advanceArc(next, rivalId, 1, day, []);
  return { ok: true, state: next, coins: coins - cost, cost, events };
}

export function tradeRivalIntelligence(state, rivalId, day, coins, cost = 8) {
  const next = normalizeRivalState(state);
  const captain = next.captains[rivalId];
  if (!captain)
    return { ok: false, reason: "Unknown rival captain.", state: next, coins };
  if (coins < cost)
    return { ok: false, reason: "Not enough crowns.", state: next, coins };
  captain.lastMetDay = day;
  captain.relationship = clamp(captain.relationship + 2, -100, 100);
  const events = advanceArc(next, rivalId, 1, day, []);
  return { ok: true, state: next, coins: coins - cost, cost, events };
}

function schemeFor(kind, reliance, day) {
  if (kind === "undercut" && reliance.market)
    return {
      kind,
      port: reliance.market.port,
      goodKey: reliance.market.goodKey,
      day,
      untilDay: day + SCHEME_DAYS.undercut,
    };
  if (kind === "shadow" && reliance.route)
    return {
      kind,
      from: reliance.route.from,
      to: reliance.route.to,
      day,
      untilDay: day + SCHEME_DAYS.shadow,
    };
  if (kind === "rumor" && reliance.haunt)
    return {
      kind,
      port: reliance.haunt.port,
      day,
      untilDay: day + SCHEME_DAYS.rumor,
    };
  return null;
}

function schemeEvent(rival, scheme, goodName) {
  if (scheme.kind === "undercut")
    return {
      type: "scheme",
      kind: "undercut",
      rivalId: rival.id,
      port: scheme.port,
      goodKey: scheme.goodKey,
      stock: UNDERCUT_STOCK,
      title: `${rival.house} undercuts you`,
      body: `${rival.captain} is dumping ${goodName(scheme.goodKey)} into ${scheme.port}, the market you rely on. Prices there will sag through Day ${scheme.untilDay}.`,
    };
  if (scheme.kind === "shadow")
    return {
      type: "scheme",
      kind: "shadow",
      rivalId: rival.id,
      from: scheme.from,
      to: scheme.to,
      title: `The ${rival.vessel} shadows your route`,
      body: `${rival.captain} has put the ${rival.vessel} on your ${scheme.from}–${scheme.to} run, hoping to make port before you and skim your buyers.`,
    };
  return {
    type: "scheme",
    kind: "rumor",
    rivalId: rival.id,
    port: scheme.port,
    standingPenalty: RUMOR_STANDING_PENALTY,
    title: `Rumors from ${rival.house}`,
    body: `${rival.captain} is telling ${scheme.port} that your holds are short-weighted and your crew unpaid. Expect a cooler welcome until you answer the whispers.`,
  };
}

// One day of rival ambition: expire old schemes, let simmering reckonings pick
// a path, and give at most one hostile captain the chance to make trouble.
// A rich captain's fortune (`pressure`, 0 to 1) makes schemes likelier and
// lets envy outlast a merely warm relationship.
export function advanceRivalDay(
  state,
  { day, goodName = (key) => key, pressure = 0 } = {},
) {
  const { thresholdBonus, toleranceBonus } = rivalSchemeModifiers(pressure);
  const next = normalizeRivalState(state);
  const events = [];
  for (const rival of RIVAL_CAPTAINS) {
    const captain = next.captains[rival.id];
    if (captain.scheme && captain.scheme.untilDay < day) captain.scheme = null;
    choosePath(next, rival, day, events);
  }
  if (day - next.lastSchemeDay < watchesToDays(2))
    return { state: next, events };
  const reliance = playerReliance(next, day);
  let chosen = null;
  for (const rival of RIVAL_CAPTAINS) {
    const captain = next.captains[rival.id];
    if (arcSettled(captain) || captain.scheme) continue;
    if (
      captain.arc.path === "merger" ||
      captain.relationship >= 15 + toleranceBonus
    )
      continue;
    const roll = hash(`${day}:${rival.id}:scheme`) % 100;
    const threshold =
      18 + thresholdBonus + Math.max(0, -captain.relationship) / 2;
    const margin = threshold - roll;
    if (margin <= 0 || (chosen && margin <= chosen.margin)) continue;
    const preferred = RIVAL_PERSONAS[rival.id].scheme;
    const kinds = [preferred, ...SCHEME_KINDS.filter((k) => k !== preferred)];
    const scheme = kinds
      .map((kind) => schemeFor(kind, reliance, day))
      .find(Boolean);
    if (scheme) chosen = { rival, scheme, margin };
  }
  if (!chosen) return { state: next, events };
  next.captains[chosen.rival.id].scheme = chosen.scheme;
  next.lastSchemeDay = day;
  events.push(schemeEvent(chosen.rival, chosen.scheme, goodName));
  advanceArc(next, chosen.rival.id, 1, day, events);
  return { state: next, events };
}

function schemeActive(scheme, day) {
  return Boolean(scheme) && day >= scheme.day && day <= scheme.untilDay;
}

export function rivalPriceMultiplier(state, port, goodKey, day) {
  let multiplier = 1;
  for (const captain of Object.values(state?.captains || {})) {
    const scheme = captain.scheme;
    if (
      scheme?.kind === "undercut" &&
      scheme.port === port &&
      scheme.goodKey === goodKey &&
      schemeActive(scheme, day)
    )
      multiplier *= UNDERCUT_MULTIPLIER;
  }
  return Math.max(0.72, multiplier);
}

// Where a shadowing captain's next leg should go from `origin`, if anywhere.
export function rivalShadowTarget(state, rivalId, origin, day) {
  const scheme = state?.captains?.[rivalId]?.scheme;
  if (scheme?.kind !== "shadow" || !schemeActive(scheme, day)) return null;
  if (origin === scheme.from) return scheme.to;
  if (origin === scheme.to) return scheme.from;
  return null;
}

export function activeRivalRumors(state, port, day) {
  return RIVAL_CAPTAINS.filter((rival) => {
    const scheme = state?.captains?.[rival.id]?.scheme;
    return (
      scheme?.kind === "rumor" &&
      scheme.port === port &&
      schemeActive(scheme, day)
    );
  }).map((rival) => ({
    rivalId: rival.id,
    port,
    untilDay: state.captains[rival.id].scheme.untilDay,
  }));
}

export function answerRivalRumor(
  state,
  rivalId,
  { port, day, coins, cost = RUMOR_ANSWER_COST },
) {
  const next = normalizeRivalState(state);
  const captain = next.captains[rivalId];
  if (!captain)
    return { ok: false, reason: "Unknown rival captain.", state: next, coins };
  const scheme = captain.scheme;
  if (
    scheme?.kind !== "rumor" ||
    scheme.port !== port ||
    !schemeActive(scheme, day)
  )
    return {
      ok: false,
      reason: "No whispers from this house to answer here.",
      state: next,
      coins,
    };
  if (coins < cost)
    return { ok: false, reason: "Not enough crowns.", state: next, coins };
  captain.scheme = null;
  captain.relationship = clamp(captain.relationship - 2, -100, 100);
  captain.reputation = clamp(captain.reputation - 2, 0, 100);
  const events = advanceArc(next, rivalId, 1, day, []);
  return {
    ok: true,
    state: next,
    coins: coins - cost,
    cost,
    standingRestored: RUMOR_STANDING_PENALTY,
    events,
  };
}

function duelStrength(captain) {
  return 3 + captain.reputation / 12 + (captain.wealth > 300 ? 1 : 0);
}

export function rivalDuelOdds(state, rivalId, strength) {
  const captain = state?.captains?.[rivalId];
  if (!captain) return 0;
  return clamp(
    0.5 + (Number(strength || 0) - duelStrength(captain)) * 0.08,
    0.2,
    0.85,
  );
}

export function resolveRivalDuel(state, rivalId, { day, strength, coins }) {
  const next = normalizeRivalState(state);
  const rival = rivalById(rivalId);
  const captain = next.captains[rivalId];
  if (!rival || !captain)
    return { ok: false, reason: "Unknown rival captain.", state: next, coins };
  if (captain.arc.path !== "duel" || captain.arc.outcome)
    return {
      ok: false,
      reason: `${rival.captain} has issued no challenge.`,
      state: next,
      coins,
    };
  const chance = rivalDuelOdds(next, rivalId, strength);
  const won = (hash(`duel:${rivalId}:${day}`) % 1000) / 1000 < chance;
  captain.arc.outcomeDay = day;
  captain.scheme = null;
  if (won) {
    const prize = clamp(Math.round(captain.wealth * 0.4), 20, 180);
    captain.wealth = Math.max(0, captain.wealth - prize);
    captain.reputation = clamp(captain.reputation - 20, 0, 100);
    captain.arc.outcome = "duel-won";
    return {
      ok: true,
      won: true,
      chance,
      state: next,
      coins: coins + prize,
      prize,
      loss: 0,
      hullDamage: 4,
      title: `${rival.captain} strikes their colors`,
      body: `You outsailed the ${rival.vessel}. ${rival.captain} pays ${prize} crowns and the ${rival.house} withdraws from your lanes for good.`,
    };
  }
  const loss = Math.min(coins, 20 + Math.round(captain.reputation / 4));
  captain.reputation = clamp(captain.reputation + 12, 0, 100);
  captain.wealth += loss;
  captain.arc.outcome = "duel-lost";
  return {
    ok: true,
    won: false,
    chance,
    state: next,
    coins: coins - loss,
    prize: 0,
    loss,
    hullDamage: 14,
    title: `${rival.captain} wins the duel`,
    body: `The ${rival.vessel} raked your rigging and took ${loss} crowns in forfeit. Every harbor will hear that the ${rival.house} bested you.`,
  };
}

export function rivalMergerCost(state, rivalId) {
  const captain = state?.captains?.[rivalId];
  if (!captain) return 0;
  return Math.min(160, 30 + Math.round(captain.wealth * 0.2));
}

export function acceptRivalMerger(state, rivalId, { day, coins }) {
  const next = normalizeRivalState(state);
  const rival = rivalById(rivalId);
  const captain = next.captains[rivalId];
  if (!rival || !captain)
    return { ok: false, reason: "Unknown rival captain.", state: next, coins };
  if (captain.arc.path !== "merger" || captain.arc.outcome)
    return {
      ok: false,
      reason: `${rival.house} has not proposed a merger.`,
      state: next,
      coins,
    };
  const cost = rivalMergerCost(next, rivalId);
  if (coins < cost)
    return { ok: false, reason: "Not enough crowns.", state: next, coins };
  captain.arc.outcome = "merged";
  captain.arc.outcomeDay = day;
  captain.relationship = Math.max(captain.relationship, 60);
  captain.scheme = null;
  return {
    ok: true,
    state: next,
    coins: coins - cost,
    cost,
    title: `${rival.house} joins your flag`,
    body: `${rival.captain} signs the articles. From now on a fifth of every ${rival.house} delivery is paid to you when you make port.`,
  };
}

export function collectRivalDividends(state) {
  const next = normalizeRivalState(state);
  let coins = 0;
  for (const captain of Object.values(next.captains)) {
    coins += captain.dividends;
    captain.dividends = 0;
  }
  return { state: next, coins };
}

export function recordRivalSighting(
  state,
  rivalId,
  { x, y, day, line, place },
) {
  const captain = state?.captains?.[rivalId];
  if (!captain || !Number.isFinite(x) || !Number.isFinite(y)) return state;
  if (captain.sighting && captain.sighting.day > day) return state;
  captain.sighting = {
    x,
    y,
    day: wholeNumber(day, 0),
    line: String(line || ""),
    place: String(place || ""),
  };
  return state;
}

export function rivalSightings(state, day, maxAge = 12) {
  return RIVAL_CAPTAINS.map((rival) => ({
    rival,
    sighting: state?.captains?.[rival.id]?.sighting,
  }))
    .filter(
      ({ sighting }) =>
        sighting && day - sighting.day <= maxAge && sighting.day <= day,
    )
    .map(({ rival, sighting }) => ({
      rivalId: rival.id,
      rival,
      ...sighting,
      age: day - sighting.day,
    }))
    .sort((a, b) => a.age - b.age || a.rivalId.localeCompare(b.rivalId));
}

// A short line about what a captain is up to, for chart sightings and dossiers.
export function describeRivalActivity(
  state,
  rivalId,
  { origin, destination, cargoName, day, goodName = (key) => key } = {},
) {
  const rival = rivalById(rivalId);
  const captain = state?.captains?.[rivalId];
  if (!rival || !captain) return "";
  const carrying =
    cargoName && destination ? `Carrying ${cargoName} to ${destination}` : "";
  if (captain.arc.outcome === "merged")
    return carrying
      ? `${carrying} under your joint flag.`
      : "Trading under your joint flag.";
  if (captain.arc.outcome === "duel-won")
    return "Humbled after your duel; keeping clear of your lanes.";
  if (captain.arc.path === "duel" && !captain.arc.outcome)
    return `Looking for you. ${rival.captain} has called you out.`;
  if (captain.arc.path === "merger" && !captain.arc.outcome)
    return "Waiting on your answer to a merger.";
  const scheme = schemeActive(captain.scheme, day) ? captain.scheme : null;
  if (scheme?.kind === "shadow")
    return `Shadowing your ${scheme.from}–${scheme.to} run.`;
  if (scheme?.kind === "undercut")
    return `Dumping ${goodName(scheme.goodKey)} in ${scheme.port} to undercut you.`;
  if (scheme?.kind === "rumor")
    return `Spreading tales about you in ${scheme.port}.`;
  if (carrying) return `${carrying}${origin ? ` from ${origin}` : ""}.`;
  return "Working the trade lanes.";
}

export function rivalArcSummary(state, rivalId) {
  const rival = rivalById(rivalId);
  const captain = state?.captains?.[rivalId];
  if (!rival || !captain) return null;
  const { arc } = captain;
  const nextBeats = ARC_STAGE_BEATS[arc.stage + 1] ?? null;
  let line;
  if (arc.outcome === "duel-won")
    line = `You beat ${rival.captain} in a duel. The ${rival.house} keeps clear of you now.`;
  else if (arc.outcome === "duel-lost")
    line = `${rival.captain} beat you in a duel and grows bolder for it.`;
  else if (arc.outcome === "merged")
    line = `The ${rival.house} trades under your flag and pays you a share.`;
  else if (arc.outcome === "betrayed")
    line = `${rival.captain} betrayed your trust. Expect no mercy.`;
  else if (arc.path === "duel")
    line = `${rival.captain} has challenged you. Find the ${rival.vessel} at sea to answer.`;
  else if (arc.path === "merger")
    line = `${rival.captain} has proposed a merger for ${rivalMergerCost(state, rivalId)} crowns.`;
  else if (arc.stage === 3)
    line =
      "The rivalry has come to a head. How you treat them next decides how it ends.";
  else if (arc.stage === 0)
    line = "Barely aware of you. Trade, compete or parley to draw them in.";
  else line = "Your paths keep crossing. Every brush moves the story along.";
  return {
    stage: arc.stage,
    stageLabel: RIVAL_ARC_STAGES[arc.stage],
    beats: arc.beats,
    nextBeats,
    path: arc.path,
    outcome: arc.outcome,
    line,
  };
}

export function rivalRelationshipLabel(value) {
  if (value >= 45) return "Trusted ally";
  if (value >= 15) return "Friendly competitor";
  if (value <= -45) return "Bitter enemy";
  if (value <= -15) return "Hostile rival";
  return "Professional rival";
}
