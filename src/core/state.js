import { WATCHES_PER_DAY } from "./voyage-time.js";
import { createShipUpgradeState } from "./upgrades.js";
import { createDiscoveryState } from "./discoveries.js";
import { createOperationsState } from "./operations.js";
import { applyStandingChange } from "./factions.js";
import { createExplorationState } from "./exploration.js";
import { createCrisisState } from "./crises.js";
import { createFactionWarState } from "./faction-wars.js";
import { createLegalState } from "./jurisdictions.js";
import { createWarehouseState } from "./warehouses.js";
import { createSpecialistState } from "./specialists.js";
import { createNavigationState } from "./navigation.js";
import { createRivalState } from "./rivals.js";
import { createMaritimeHazardState } from "./maritime-hazards.js";
import { createSeaRaidState } from "./sea-raiders.js";
import { createLegacyState } from "./legacies.js";
import { createQuestState } from "./quests.js";
import { createVoyageLedger } from "./voyage-ledger.js";
import { createShipIdentity } from "./ship-identity.js";
import { createPortProjectState } from "./port-projects.js";
import { createFortuneState } from "./fortune.js";
import { createVoyageWeather } from "./voyage-weather.js";

// A new captain's purse: enough for stores, a first cargo and one repair
// after a rough passage.
export const STARTING_COINS = 180;

export function createGameState() {
  return {
    mapSeed: null,
    day: 1,
    coins: STARTING_COINS,
    holdMax: 18,
    shipUpgrades: createShipUpgradeState(),
    cargo: { spice: 0, iron: 0, silk: 0 },
    cargoLots: [],
    windAngle: 0.12,
    windStrength: 0.14,
    weatherName: "Clear",
    weatherVisibilityKm: 24,
    cargoCost: { spice: [], iron: [], silk: [] },
    economy: {},
    productionReports: {},
    contractOffers: {},
    activeContracts: [],
    dockedPortName: null,
    completedContracts: 0,
    failedContracts: 0,
    contractSerial: 1,
    factionStanding: {},
    factionCharter: null,
    laws: { charter: false },
    scenario: null,
    milestone: {
      shortageProfit: 0,
      shortageExploited: false,
      lawChanged: false,
      complete: false,
    },
    news: [],
    // News entries added since the ledger was last opened.
    unreadNews: 0,
    intelligence: [],
    marketNotes: {},
    voyageLedger: createVoyageLedger(),
    intelOffers: {},
    intelSerial: 1,
    scheduledEvents: [],
    activeWorldEvents: [],
    worldEventSerial: 1,
    regionalCrises: createCrisisState(),
    factionWars: createFactionWarState(),
    merchantSightings: {},
    voyageDistance: 0,
    // The weather the current passage has crossed, for wear at docking.
    voyageWeather: createVoyageWeather(),
    timeOfDay: 0.5,
    // The calendar clock: watches 0–2 run dawn to dusk and 3–5 dusk to dawn.
    // A new voyage begins mid-morning.
    clock: { watch: 0, progress: 0.5, watches: WATCHES_PER_DAY },
    voyageDayProgress: 0,
    voyageDaysElapsed: 0,
    firstMeridianCrossed: false,
    // Fair weather for the passage under way: set at each cast-off while the
    // captain is still in the opening grace period.
    calmPassage: true,
    departedFromPort: null,
    discoveries: createDiscoveryState(),
    exploration: createExplorationState(),
    operations: createOperationsState(),
    regionalEconomy: {},
    legal: createLegalState(),
    warehouses: createWarehouseState(),
    // Captain-funded harbor works, keyed by port name.
    portProjects: createPortProjectState(),
    // Upkeep arrears and the fortune tier last announced.
    fortune: createFortuneState(),
    specialists: createSpecialistState(),
    navigation: createNavigationState(),
    rivals: createRivalState(),
    maritimeHazards: createMaritimeHazardState(),
    seaRaid: createSeaRaidState(),
    legacy: createLegacyState(),
    quests: createQuestState(),
    legacyProgress: { piratesRepelled: 0 },
    flagship: createShipIdentity(),
    // Set when the last ship founders; the voyage is over.
    shipwreck: null,
  };
}

function wholeNumber(value, fallback, minimum) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(minimum, Math.floor(number))
    : fallback;
}

// Repair the campaign counters of a restored save. A damaged or hand-edited
// value falls back to a new game's default instead of reaching the HUD or
// the calendar (a day before Day 1 has no season or weather).
export function normalizeCampaignCounters(game) {
  const defaults = createGameState();
  game.coins = wholeNumber(game.coins, defaults.coins, 0);
  game.day = wholeNumber(game.day, defaults.day, 1);
  game.completedContracts = wholeNumber(game.completedContracts, 0, 0);
  game.failedContracts = wholeNumber(game.failedContracts, 0, 0);
  // Older saves have no unread count; there can be no more than the news held.
  game.unreadNews = Math.min(
    wholeNumber(game.unreadNews, 0, 0),
    Array.isArray(game.news) ? game.news.length : 0,
  );
  return game;
}

export function cargoCount(game, contractCargo = 0) {
  return (
    Object.values(game.cargo).reduce((total, units) => total + units, 0) +
    contractCargo
  );
}

export function addNews(game, title, body, limit = 18) {
  game.news.unshift({ day: game.day, title, body });
  game.news = game.news.slice(0, limit);
  game.unreadNews = Math.min(
    game.news.length,
    wholeNumber(game.unreadNews, 0, 0) + 1,
  );
}

/** How the ledger button's badge reads: nothing, or a capped count. */
export function unreadNewsBadge(unread) {
  const count = wholeNumber(unread, 0, 0);
  return count ? (count > 9 ? "9+" : String(count)) : "";
}

export function changeStanding(game, faction, amount) {
  applyStandingChange(game.factionStanding, faction, amount);
  return game.factionStanding[faction];
}
