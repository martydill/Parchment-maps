import { tunedDays } from "./voyage-time.js";
import { clamp } from "./math.js";
import { damageNoise } from "./ship-damage.js";
import { SHIP_NAMES } from "../names.js";

// Ship identity: the player's chosen name and livery, a logbook of major
// events, and battle honors that permanently change the vessel's look. All of
// it is persisted on the game state and normalized for older saves.

export const SHIP_NAME_MAX_LENGTH = 28;
export const DEFAULT_SHIP_NAME = SHIP_NAMES.starter;
export const LOGBOOK_LIMIT = 80;
const LOG_TITLE_LIMIT = 80;
const LOG_DETAIL_LIMIT = 240;
export const PORTS_VISITED_LIMIT = 200;
// A passage at least this long earns its own logbook line.
const LONG_PASSAGE_DAYS = tunedDays(10);
// Hull loss in a single action that leaves a lasting scar.
const SCAR_HULL_LOSS = 12;
export const MAX_BATTLE_SCARS = 6;
// Hull condition at or below this survived counts as nearly foundering.
const SURVIVOR_HULL = 28;

const HULL_PAINTS = Object.freeze({
  timber: Object.freeze({ label: "Oiled timber", color: null }),
  tar: Object.freeze({ label: "Tarred black", color: "#2e2723" }),
  admiralty: Object.freeze({ label: "Admiralty blue", color: "#2f4660" }),
  oxblood: Object.freeze({ label: "Oxblood red", color: "#6e2a22" }),
  verdigris: Object.freeze({ label: "Verdigris green", color: "#3f6152" }),
  ochre: Object.freeze({ label: "Ochre yellow", color: "#a77a2c" }),
  bone: Object.freeze({ label: "Bone white", color: "#d6cbb0" }),
});

const SAIL_CLOTHS = Object.freeze({
  canvas: Object.freeze({ label: "Plain canvas", color: "#eadbb8" }),
  ivory: Object.freeze({ label: "Bleached ivory", color: "#f4eee0" }),
  tanbark: Object.freeze({ label: "Tanbark red", color: "#b9744a" }),
  sable: Object.freeze({ label: "Sable grey", color: "#7a6f64" }),
  crimson: Object.freeze({ label: "Crimson", color: "#a8463a" }),
  azure: Object.freeze({ label: "Azure", color: "#8fa9c4" }),
});

const SAIL_PATTERNS = Object.freeze({
  plain: Object.freeze({ label: "Plain cloth" }),
  bordered: Object.freeze({ label: "Trim-colored border" }),
});

const TRIM_COLORS = Object.freeze({
  vermilion: Object.freeze({ label: "Vermilion", color: "#b84a30" }),
  gold: Object.freeze({ label: "Gold leaf", color: "#c99a3a" }),
  white: Object.freeze({ label: "Chalk white", color: "#ece3cc" }),
  royal: Object.freeze({ label: "Royal blue", color: "#3c5f9a" }),
  emerald: Object.freeze({ label: "Emerald", color: "#3f8a5a" }),
  black: Object.freeze({ label: "Pitch black", color: "#2a2420" }),
});

const FIGUREHEADS = Object.freeze({
  none: Object.freeze({ label: "No figurehead" }),
  maiden: Object.freeze({ label: "Sea maiden" }),
  lion: Object.freeze({ label: "Lion" }),
  eagle: Object.freeze({ label: "Eagle" }),
  serpent: Object.freeze({ label: "Sea serpent" }),
  dolphin: Object.freeze({ label: "Dolphin" }),
});

export const LIVERY_OPTIONS = Object.freeze({
  hull: HULL_PAINTS,
  sails: SAIL_CLOTHS,
  sailPattern: SAIL_PATTERNS,
  trim: TRIM_COLORS,
  figurehead: FIGUREHEADS,
});

export const LIVERY_LABELS = Object.freeze({
  hull: "Hull paint",
  sails: "Sailcloth",
  sailPattern: "Sail pattern",
  trim: "Trim & pennant",
  figurehead: "Figurehead",
});

// Crowns a shipwright charges to change each part of the livery.
export const LIVERY_PRICES = Object.freeze({
  hull: 30,
  sails: 24,
  sailPattern: 12,
  trim: 10,
  figurehead: 45,
});

export const DEFAULT_LIVERY = Object.freeze({
  hull: "timber",
  sails: "canvas",
  sailPattern: "plain",
  trim: "vermilion",
  figurehead: "none",
});

export const LOG_KINDS = Object.freeze({
  christening: "Christening",
  rename: "Renaming",
  livery: "Refit",
  battle: "Battle",
  evasion: "Evasion",
  storm: "Storm",
  landfall: "Landfall",
  passage: "Passage",
  discovery: "Discovery",
  honor: "Honor",
  milestone: "Milestone",
});

export const SHIP_HONORS = Object.freeze([
  Object.freeze({
    id: "battle-pennant",
    name: "Battle Pennant",
    description:
      "Repelled a raider. A crimson swallowtail flies from the masthead.",
    earned: (record) => record.battlesWon >= 1,
  }),
  Object.freeze({
    id: "victory-stars",
    name: "Victory Stars",
    description:
      "Five raiders repelled. Gilded stars along the stern tally every victory.",
    earned: (record) => record.battlesWon >= 5,
  }),
  Object.freeze({
    id: "gilded-bow",
    name: "Gilded Bow",
    description:
      "Ten raiders repelled. The bow and figurehead are leafed in gold.",
    earned: (record) => record.battlesWon >= 10,
  }),
  Object.freeze({
    id: "swift-streamer",
    name: "Swift Streamer",
    description:
      "Slipped three pursuing raiders. A long sky-blue streamer flies astern.",
    earned: (record) => record.raidersEvaded >= 3,
  }),
  Object.freeze({
    id: "storm-sewn",
    name: "Storm-Sewn Canvas",
    description:
      "Weathered three storms. The sailmaker's patches are kept as a mark of pride.",
    earned: (record) => record.stormsWeathered >= 3,
  }),
  Object.freeze({
    id: "battle-scars",
    name: "Battle Scars",
    description:
      "Survived close actions. Healed timber scars are left unpainted on the hull.",
    earned: (record) => record.battleScars >= 2,
  }),
  Object.freeze({
    id: "survivor",
    name: "Survivor's Scorch",
    description:
      "Kept afloat with a crippled hull. Smoke-blackened gunwales remember the day.",
    earned: (record) => record.lowestHull <= SURVIVOR_HULL,
  }),
]);

const HONOR_IDS = new Set(SHIP_HONORS.map((honor) => honor.id));

const wholeDay = (value, fallback = 1) =>
  Number.isFinite(Number(value)) && value !== null && value !== ""
    ? Math.max(1, Math.floor(Number(value)))
    : fallback;
const count = (value) =>
  Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;

// Keep letters, digits, spaces, and a little punctuation; collapse runs of
// whitespace; and cap the length so the name fits the register heading.
export function sanitizeShipName(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[^\p{L}\p{N} '’\-.&]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, SHIP_NAME_MAX_LENGTH)
    .trim();
}

function createRecord() {
  return {
    battlesFought: 0,
    battlesWon: 0,
    raidersEvaded: 0,
    stormsWeathered: 0,
    battleScars: 0,
    lowestHull: 100,
    voyages: 0,
    discoveries: 0,
    portsVisited: [],
  };
}

function logEntry(day, kind, title, detail = "") {
  return {
    day: wholeDay(day),
    kind,
    title: String(title).slice(0, LOG_TITLE_LIMIT),
    detail: String(detail).slice(0, LOG_DETAIL_LIMIT),
  };
}

export function createShipIdentity({ day = 1, name = DEFAULT_SHIP_NAME } = {}) {
  const shipName = sanitizeShipName(name) || DEFAULT_SHIP_NAME;
  return {
    name: shipName,
    christenedDay: wholeDay(day),
    livery: { ...DEFAULT_LIVERY },
    record: createRecord(),
    honors: {},
    logbook: [
      logEntry(
        day,
        "christening",
        `${shipName} is christened`,
        "A fresh register is opened and the first page of the log inked.",
      ),
    ],
  };
}

export function normalizeLivery(value) {
  const livery = { ...DEFAULT_LIVERY };
  if (!value || typeof value !== "object") return livery;
  for (const [key, options] of Object.entries(LIVERY_OPTIONS))
    if (Object.hasOwn(options, value[key])) livery[key] = value[key];
  return livery;
}

function normalizeRecord(value) {
  const record = createRecord();
  if (!value || typeof value !== "object") return record;
  for (const key of [
    "battlesFought",
    "battlesWon",
    "raidersEvaded",
    "stormsWeathered",
    "voyages",
    "discoveries",
  ])
    record[key] = count(value[key]);
  record.battleScars = Math.min(MAX_BATTLE_SCARS, count(value.battleScars));
  record.lowestHull = Number.isFinite(Number(value.lowestHull))
    ? clamp(Number(value.lowestHull), 0, 100)
    : 100;
  record.portsVisited = [
    ...new Set(
      (Array.isArray(value.portsVisited) ? value.portsVisited : []).filter(
        (port) => typeof port === "string" && port,
      ),
    ),
  ].slice(0, PORTS_VISITED_LIMIT);
  record.battlesFought = Math.max(record.battlesFought, record.battlesWon);
  return record;
}

// Older saves have no identity at all; they still keep any raiders already
// repelled, and the honors those victories earned are awarded on load.
export function normalizeShipIdentity(
  value,
  { day = 1, piratesRepelled = 0, name = DEFAULT_SHIP_NAME } = {},
) {
  if (!value || typeof value !== "object") {
    const fresh = createShipIdentity({ day, name });
    fresh.record.battlesWon = count(piratesRepelled);
    fresh.record.battlesFought = fresh.record.battlesWon;
    awardEarnedHonors(fresh, day);
    return fresh;
  }
  const identity = {
    name: sanitizeShipName(value.name) || DEFAULT_SHIP_NAME,
    christenedDay: wholeDay(value.christenedDay),
    livery: normalizeLivery(value.livery),
    record: normalizeRecord(value.record),
    honors: {},
    logbook: (Array.isArray(value.logbook) ? value.logbook : [])
      .filter(
        (entry) =>
          entry &&
          Object.hasOwn(LOG_KINDS, entry.kind) &&
          typeof entry.title === "string" &&
          entry.title,
      )
      .map((entry) =>
        logEntry(
          entry.day,
          entry.kind,
          entry.title,
          typeof entry.detail === "string" ? entry.detail : "",
        ),
      )
      .slice(0, LOGBOOK_LIMIT),
  };
  const repelled = count(piratesRepelled);
  if (repelled > identity.record.battlesWon) {
    identity.record.battlesWon = repelled;
    identity.record.battlesFought = Math.max(
      identity.record.battlesFought,
      repelled,
    );
  }
  if (value.honors && typeof value.honors === "object")
    for (const [id, awarded] of Object.entries(value.honors))
      if (HONOR_IDS.has(id)) identity.honors[id] = wholeDay(awarded);
  awardEarnedHonors(identity, day);
  return identity;
}

export function recordLogEntry(identity, { day, kind, title, detail = "" }) {
  if (
    !identity ||
    !Object.hasOwn(LOG_KINDS, kind) ||
    typeof title !== "string" ||
    !title.trim()
  )
    return null;
  const entry = logEntry(day, kind, title.trim(), detail);
  identity.logbook.unshift(entry);
  identity.logbook.length = Math.min(identity.logbook.length, LOGBOOK_LIMIT);
  return entry;
}

// Newly earned honors are stamped with the day and written into the log.
export function awardEarnedHonors(identity, day) {
  const awarded = [];
  for (const honor of SHIP_HONORS) {
    if (identity.honors[honor.id] || !honor.earned(identity.record)) continue;
    identity.honors[honor.id] = wholeDay(day);
    recordLogEntry(identity, {
      day,
      kind: "honor",
      title: `Honor awarded: ${honor.name}`,
      detail: honor.description,
    });
    awarded.push(honor);
  }
  return awarded;
}

export function earnedHonors(identity) {
  return SHIP_HONORS.filter((honor) => identity?.honors?.[honor.id]).map(
    (honor) => ({ ...honor, day: identity.honors[honor.id] }),
  );
}

export function renameShip(identity, name, day) {
  const next = sanitizeShipName(name);
  if (!next) return { ok: false, reason: "A ship needs a name." };
  if (next === identity.name)
    return { ok: false, reason: "She already bears that name." };
  const previous = identity.name;
  identity.name = next;
  recordLogEntry(identity, {
    day,
    kind: "rename",
    title: `Renamed ${next}`,
    detail: `Formerly ${previous}.`,
  });
  return { ok: true, name: next };
}

export function liveryCost(current, next) {
  const from = normalizeLivery(current);
  const to = normalizeLivery({ ...from, ...next });
  return Object.keys(LIVERY_PRICES).reduce(
    (total, key) => total + (from[key] === to[key] ? 0 : LIVERY_PRICES[key]),
    0,
  );
}

// Repainting needs a shipwright, so callers only offer it in port.
export function applyLivery(identity, changes, { day = 1, coins = 0 } = {}) {
  if (!changes || typeof changes !== "object")
    return { ok: false, reason: "Choose a new livery first.", cost: 0 };
  for (const [key, option] of Object.entries(changes))
    if (!Object.hasOwn(LIVERY_OPTIONS, key))
      return { ok: false, reason: `Unknown livery part: ${key}.`, cost: 0 };
    else if (!Object.hasOwn(LIVERY_OPTIONS[key], option))
      return { ok: false, reason: `Unknown ${LIVERY_LABELS[key]}.`, cost: 0 };
  const next = { ...identity.livery, ...changes };
  const cost = liveryCost(identity.livery, next);
  if (!cost)
    return { ok: false, reason: "That is already her livery.", cost: 0 };
  if (cost > coins)
    return { ok: false, reason: `The refit costs ${cost} crowns.`, cost };
  const changed = Object.keys(LIVERY_PRICES).filter(
    (key) => identity.livery[key] !== next[key],
  );
  identity.livery = next;
  const carved = changed.includes("figurehead") && next.figurehead !== "none";
  recordLogEntry(identity, {
    day,
    kind: "livery",
    title: carved
      ? `${/^[aeiou]/.test(next.figurehead) ? "An" : "A"} ${FIGUREHEADS[next.figurehead].label.toLowerCase()} figurehead is carved`
      : `${identity.name} is repainted`,
    detail: changed
      .map(
        (key) =>
          `${LIVERY_LABELS[key]}: ${LIVERY_OPTIONS[key][next[key]].label}`,
      )
      .join(" · "),
  });
  return { ok: true, cost, changed };
}

export function noteHullCondition(identity, hull) {
  if (!Number.isFinite(Number(hull))) return [];
  identity.record.lowestHull = Math.min(
    identity.record.lowestHull,
    clamp(Number(hull), 0, 100),
  );
  return [];
}

const BATTLE_TITLES = Object.freeze({
  repelled: "Raider repelled",
  escaped: "Broke away from a raider",
  parleyed: "Parley with a raider",
  boarded: "Boarded by raiders",
  holed: "Holed by a raider",
  caught: "Overhauled by raiders",
  surrendered: "Struck colors to raiders",
  sunk: "Sank a raider",
  struck: "A raider struck her colors",
  captured: "Captured a raider",
  drivenOff: "Drove off a raider",
});

// What the log and the news call each way a sea encounter can end.
export function battleTitle(outcome) {
  return BATTLE_TITLES[outcome] || "Sea battle";
}

export function recordBattle(
  identity,
  {
    day,
    outcome,
    victory = false,
    description = "",
    hullBefore = 100,
    hullAfter = 100,
  },
) {
  identity.record.battlesFought += 1;
  // Instant actions report "repelled"; broadside duels flag their victories.
  if (outcome === "repelled" || victory) identity.record.battlesWon += 1;
  // Breaking away from a boarding or a duel outruns a raider as surely as
  // shaking one off during the chase.
  if (outcome === "escaped") identity.record.raidersEvaded += 1;
  const before = Number(hullBefore);
  const after = Number(hullAfter);
  const loss =
    Number.isFinite(before) && Number.isFinite(after) ? before - after : 0;
  const scarred = loss >= SCAR_HULL_LOSS;
  if (scarred)
    identity.record.battleScars = Math.min(
      MAX_BATTLE_SCARS,
      identity.record.battleScars + 1,
    );
  noteHullCondition(identity, after);
  recordLogEntry(identity, {
    day,
    kind: "battle",
    title: battleTitle(outcome),
    detail: `${description}${scarred ? " The hull took lasting scars." : ""}`,
  });
  return awardEarnedHonors(identity, day);
}

export function recordRaiderEvaded(identity, { day }) {
  identity.record.raidersEvaded += 1;
  recordLogEntry(identity, {
    day,
    kind: "evasion",
    title: "Outran a raider",
    detail: "Seamanship and a clean course shook off a hostile ship.",
  });
  return awardEarnedHonors(identity, day);
}

export function recordStormWeathered(
  identity,
  { day, label = "Storm", detail = "", hullAfter },
) {
  identity.record.stormsWeathered += 1;
  noteHullCondition(identity, hullAfter);
  recordLogEntry(identity, {
    day,
    kind: "storm",
    title: `Weathered ${label.toLowerCase()}`,
    detail,
  });
  return awardEarnedHonors(identity, day);
}

export function recordPortCall(identity, { day, port, origin = null, days }) {
  if (typeof port !== "string" || !port) return [];
  identity.record.voyages += 1;
  if (!identity.record.portsVisited.includes(port)) {
    identity.record.portsVisited.push(port);
    identity.record.portsVisited.length = Math.min(
      identity.record.portsVisited.length,
      PORTS_VISITED_LIMIT,
    );
    recordLogEntry(identity, {
      day,
      kind: "landfall",
      title: `First landfall at ${port}`,
      detail: origin ? `Arrived from ${origin}.` : "",
    });
  }
  const passage = count(days);
  if (passage >= LONG_PASSAGE_DAYS)
    recordLogEntry(identity, {
      day,
      kind: "passage",
      title: `${passage}-day passage to ${port}`,
      detail: origin ? `A long haul out of ${origin}.` : "A long haul.",
    });
  return awardEarnedHonors(identity, day);
}

export function recordDiscoveryLog(identity, { day, name, detail = "" }) {
  if (typeof name !== "string" || !name) return [];
  identity.record.discoveries += 1;
  recordLogEntry(identity, {
    day,
    kind: "discovery",
    title: `Discovered ${name}`,
    detail,
  });
  return awardEarnedHonors(identity, day);
}

export function recordMilestone(identity, { day, title, detail = "" }) {
  recordLogEntry(identity, { day, kind: "milestone", title, detail });
  return awardEarnedHonors(identity, day);
}

// --- Presentation ---------------------------------------------------------------

export function liveryColors(livery) {
  const normalized = normalizeLivery(livery);
  return {
    hull: HULL_PAINTS[normalized.hull].color,
    sails: SAIL_CLOTHS[normalized.sails].color,
    trim: TRIM_COLORS[normalized.trim].color,
    bordered: normalized.sailPattern === "bordered",
    figurehead: normalized.figurehead,
  };
}

// Healed scars sit on the upper strakes; each has a stable place so a scar
// never wanders between frames or sessions.
export function honorScarLayout(scars, seed = 17) {
  const total = Math.min(MAX_BATTLE_SCARS, count(scars));
  return Array.from({ length: total }, (_, index) => ({
    side: damageNoise(seed, 500 + index) < 0.5 ? -1 : 1,
    along: -0.34 + damageNoise(seed, 520 + index) * 0.66,
    height: 0.42 + damageNoise(seed, 540 + index) * 0.38,
    length: 1.6 + damageNoise(seed, 560 + index) * 1.6,
    tilt: (damageNoise(seed, 580 + index) - 0.5) * 0.9,
  }));
}

// Whether one sail cloth cell carries a kept storm patch.
export function isHonorPatchCell(patches, mastIndex, panel, cell) {
  const fraction = Math.min(0.3, count(patches) * 0.05);
  if (!fraction) return false;
  return damageNoise(mastIndex * 37 + panel * 11 + cell, 610) < fraction;
}

// The renderer's view of earned honors, or null when none are earned.
export function shipHonorVisuals(identity) {
  const honors = identity?.honors || {};
  const record = identity?.record || createRecord();
  if (!Object.keys(honors).some((id) => HONOR_IDS.has(id))) return null;
  return {
    pennant: Boolean(honors["battle-pennant"]),
    stars: honors["victory-stars"] ? clamp(count(record.battlesWon), 5, 12) : 0,
    gilded: Boolean(honors["gilded-bow"]),
    streamer: Boolean(honors["swift-streamer"]),
    patches: honors["storm-sewn"]
      ? clamp(count(record.stormsWeathered), 3, 6)
      : 0,
    scars: honors["battle-scars"]
      ? honorScarLayout(record.battleScars || 2)
      : [],
    scorch: Boolean(honors.survivor),
  };
}

export function shipIdentitySummary(identity) {
  const record = identity.record;
  const plural = (value, word, many = `${word}s`) =>
    `${value} ${value === 1 ? word : many}`;
  return [
    `Christened Day ${identity.christenedDay}`,
    `${plural(record.battlesWon, "victory", "victories")} in ${plural(record.battlesFought, "action")}`,
    `${plural(record.raidersEvaded, "raider")} outrun`,
    `${plural(record.stormsWeathered, "storm")} weathered`,
    `${plural(record.portsVisited.length, "port")} visited`,
    `${plural(record.discoveries, "discovery", "discoveries")}`,
  ];
}

// A plain-text extract of the log, for players to share their ship's story.
export function formatLogbook(identity, { vesselName = "", limit = 20 } = {}) {
  const honors = earnedHonors(identity);
  const lines = [
    `${identity.name}${vesselName ? ` — ${vesselName}` : ""}`,
    shipIdentitySummary(identity).join(" · "),
  ];
  if (honors.length)
    lines.push(
      `Honors: ${honors.map((honor) => `${honor.name} (Day ${honor.day})`).join(", ")}`,
    );
  lines.push("");
  for (const entry of identity.logbook.slice(0, Math.max(0, limit)))
    lines.push(
      `Day ${entry.day} — ${entry.title}${entry.detail ? `: ${entry.detail}` : ""}`,
    );
  return lines.join("\n").trimEnd();
}
