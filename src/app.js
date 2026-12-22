import { automationOptions } from "./core/automation.js";
import { liveryColors, shipHonorVisuals } from "./core/ship-identity.js";
import { AMMUNITION } from "./core/broadside.js";
import { createNoticeGates } from "./core/notices.js";
import { createGameAutomation } from "./automation.js";
import { createNotices } from "./ui/notices.js";
import { wirePanels } from "./ui/panel-wiring.js";
import { hudShortcut, steppedZoom } from "./core/gestures.js";
import { wireHelmInput } from "./input/helm-input.js";
import { wireMapPointer } from "./input/map-pointer.js";
import { createPreferences } from "./game/preferences.js";
import { createSettingsMenu } from "./ui/settings-menu.js";
import { createDebugMenu } from "./ui/debug-menu.js";
import { createDebugScenarios } from "./game/debug-scenarios.js";
import { readStoredSave, restoreGame } from "./game/save-game.js";
import { createUnderway, MAP_MARGIN } from "./game/underway.js";
import {
  bakeMerchantLanes,
  buildNavigation,
  landSightGeometry,
  transformWorldData,
} from "./game/world-setup.js";
import { beginVoyageReceipt } from "./core/voyage-ledger.js";
import { createVoyageWeather } from "./core/voyage-weather.js";
import { weatherRainfall } from "./core/weather.js";
import { harborFoamObstacles } from "./core/obstacle-foam.js";
import { createCartographicRendering } from "./cartographic-rendering.js";
import { createPaperReliefRendering } from "./paper-relief-rendering.js";
import { createSeasonalWorldRendering } from "./seasonal-world-rendering.js";
import { createChartSprayRendering } from "./chart-spray-rendering.js";
import { createSeaIceRendering } from "./sea-ice-rendering.js";
import { seasonalAppearance } from "./core/seasons.js";
import { terrainBiome } from "./core/terrain.js";
import { getHarborLayout } from "./harbor-layouts.js";
import { refreshPortWorkspaces } from "./ui/port-workspace.js";
import { createSeaRendering } from "./sea-rendering.js";
import {
  advanceEncounter,
  createEncounterState,
  encounterCamera,
  encounterFrame,
} from "./core/encounters.js";
import { inEarlyVoyageGrace } from "./core/early-voyage.js";
import { createAlphaPalette } from "./style-palette.js";
import { createSeasonSheetBaker } from "./season-sheet-baker.js";
import {
  createRenderCadence,
  createRenderQuality,
  RENDER_LANES,
  renderPixelRatio,
} from "./core/render-quality.js";
import {
  chartBakeScale,
  createAutoQualityTier,
  deviceStartupProfile,
  graphicsQualityProfile,
} from "./core/graphics-quality.js";
import { createMistRendering } from "./mist-rendering.js";
import { createDepthRendering } from "./depth-rendering.js";
import { createSiteMarkerRendering } from "./site-marker-rendering.js";
import { createExplorationSampler } from "./exploration-mask.js";
import { updateElementProperty } from "./ui/dom.js";
import { harborHasBeacon } from "./core/harbors.js";
import {
  harborWorks,
  portProjectsAt,
  projectBeacon,
} from "./core/port-projects.js";
import { GAME_NAME, PORT_NAMES, FACTION_NAMES } from "./names.js";
import { clamp } from "./core/math.js";
import {
  createWrappedPolygonLookup,
  expandPolygon,
  isLandPoint,
  pointInWrappedPolygon,
  polygonCentroid,
} from "./core/geometry.js";
import {
  MAP_TILT_COS,
  unprojectMapPoint,
  visibleWorldCopies,
} from "./core/projection.js";
import {
  openWaterHeading,
  readSailingInput,
  worldDistanceToLeagues,
} from "./core/sailing.js";
import { createGameState } from "./core/state.js";
import { createMerchantScenario } from "./core/merchant-scenario.js";
import {
  createSaveData,
  loadButtonLabel,
  manualSaveFor,
  savedMapSeed as readSavedMapSeed,
  serializeSave,
} from "./core/persistence.js";
import { frameSubsteps, MAX_FRAME_SECONDS } from "./core/voyage-time.js";
import { chartView } from "./core/sheet-window.js";
import { beginAtHomePort } from "./core/startup.js";
import { cargoCondition, cargoValueMultiplier } from "./core/cargo.js";
import { SHIP_CLASSES } from "./core/upgrades.js";
import { LIGHTHOUSE_CONDITIONS, portAftermath } from "./core/crises.js";
import { availableMarketGoods, portEvolution } from "./core/regional.js";
import { factionLore, contractConflict } from "./core/factions.js";
import { currentObjective } from "./core/guidance.js";
import { recordQuestPort, updateQuestProgress } from "./core/quests.js";
import {
  createVoyageId,
  findLeaderboardRank,
  LEADERBOARD_LIMIT,
} from "./core/leaderboard.js";
import { renderLeaderboard } from "./ui/leaderboard-panel.js";
import {
  clearCourse,
  compassDirection,
  plotCourse,
} from "./core/navigation.js";
import {
  OFFICER_AMBITIONS,
  resolveOfficerAmbition,
} from "./core/specialists.js";
import {
  activeRivalRumors,
  recordPlayerCompetition,
  RIVAL_CAPTAINS,
  RUMOR_ANSWER_COST,
  rivalArcSummary,
  rivalMergerCost,
  rivalRelationshipLabel,
} from "./core/rivals.js";
import { createSeaRaidState } from "./core/sea-raiders.js";
import {
  discoverySites,
  goods,
  HOME_PORT,
  lands,
  ports,
  productionChains,
  roughSeas,
  seaRegionLabels,
  worldCurrents,
  worldMonsters,
  worldShoals,
} from "./world-data.js";
import {
  createDistinctMapSeed,
  createMapTransform,
} from "./core/map-generation.js";
import { placeTitleCartouche } from "./core/chart-decor.js";
import { createWakeSystem } from "./core/wake-crossings.js";
import {
  createMapRendering,
  createRoughSeaParticles,
  drawMerchantShip,
  drawSceneLightWash,
  drawShip,
  drawWeatherEffects,
  lightningFlashLevel,
  portAccentColor,
  prepareWeatherArt,
  wrappedCircleIntersectsViewport,
} from "./rendering.js";
import {
  createPortMiniatureCache,
  hasPortMiniature,
} from "./port-miniatures.js";
import { planPortIllustration } from "./core/port-illustrations.js";
import { renderRivalDossier } from "./ui/rival-dossier.js";
import {
  configureUiPanels,
  openMarketGood,
  resetMarketSelection,
  openExploration,
  renderLedger,
  renderPortSystems,
  renderShipPanel,
  tradeAtPort,
  updateHud,
} from "./ui/panels.js";
import { closeExpeditionPanel } from "./ui/expedition-panel.js";
import { activateSectionTabs } from "./ui/tabs.js";
import {
  briskPassageDays,
  configurePortPanels,
  renderShipyard,
} from "./ui/port-panels.js";
import { createMapOpening, preloadMapOpeningTextures } from "./map-opening.js";
import {
  MAP_OPENING_SEEN,
  MAP_OPENING_SEEN_KEY,
  shouldPlayMapOpening,
} from "./core/map-opening.js";
import { createCloudShadowRendering } from "./sunlight-rendering.js";
import { createWebglCompositor } from "./webgl-compositor.js";
import { createTiltShiftRendering } from "./tilt-shift-rendering.js";
import { TILT_SHIFT_DEFAULTS } from "./core/tilt-shift.js";
import { createSafeStorage } from "./core/storage.js";
import { createAudioEngine } from "./audio-engine.js";
import {
  ambientMix,
  musicIntensity,
  portProximity,
  seasonalKey,
} from "./core/soundscape.js";
import { createMerchantRoutePaths } from "./data/merchant-lanes.js";
import {
  MANUAL_SAVE_KEY,
  MAP_SEED_KEY,
  SAVE_BACKUP_KEY,
  SAVE_KEY,
} from "./storage-keys.js";
import { createConditions } from "./game/conditions.js";
import { createShipCondition } from "./game/ship-condition.js";
import { createMarket } from "./game/market.js";
import { createEconomySetup } from "./game/economy-setup.js";
import { createRoutePlanning } from "./game/route-planning.js";
import { createCalendar } from "./game/calendar.js";
import { createCampaign } from "./game/campaign.js";
import { createContractsFlow } from "./game/contracts-flow.js";
import { createIntelFlow } from "./game/intel-flow.js";
import { createExplorationFlow } from "./game/exploration-flow.js";
import { createTraffic } from "./game/traffic.js";
import { createRivalActions } from "./game/rival-actions.js";
import { createShipwreckFlow } from "./game/shipwreck-flow.js";
import { createPortActions } from "./game/port-actions.js";
import { createSeaThreats } from "./game/sea-threats.js";
import { createCombatSession } from "./game/combat-session.js";
import { createBroadsideSession } from "./game/broadside-session.js";
import { createEncounterAudio } from "./encounter-audio.js";
import { createBroadsideHud } from "./ui/broadside-hud.js";
import { createBroadsideRendering } from "./broadside-rendering.js";
import { createCombatPanel } from "./ui/combat-panel.js";
import { createTradeWorldRendering } from "./trade-world-rendering.js";
import { createFogRendering, FOG_PADDING } from "./fog-rendering.js";
import { vignetteShape } from "./core/post-grade.js";
import { createHarborLightRendering } from "./harbor-light-rendering.js";
import { createChartMarkingsRendering } from "./chart-markings-rendering.js";
import { createPortArtSurfaces } from "./ui/port-art-surfaces.js";
import { createHarborScreens } from "./ui/harbor-screens.js";
import { createVesselDetails } from "./ui/vessel-details.js";
import { createReportPanels } from "./ui/report-panels.js";
import { createLedgerScreens } from "./ui/ledger-screens.js";
import { createChartScreen } from "./ui/chart-screen.js";
import { createWorldRendering } from "./world-rendering.js";
import { createSeaWarning } from "./ui/sea-warning.js";
import { createEncounterIntro } from "./ui/encounter-intro.js";
import { createImpact, impactOffset, kickImpact } from "./core/impact.js";
import { createMilestoneBanner } from "./ui/milestone-banner.js";
import { createArrival } from "./game/arrival.js";
import { createSight, createVisibilityState } from "./game/sight.js";

// Transient play state shared between app.js and the src/game modules: what
// the ship is docked at or near, which panel or encounter is open, and the
// live duel. Modules receive this object, so they can update a field that
// app.js reads (an extracted module cannot reassign an app.js binding).
const session = {};
// The canvas's current size, pixel ratio and graphics profile, and the frame
// counters the drawing passes share. Read through this object, as the values
// change as the window resizes and the settings change.
const view = {};
const automationConfig = automationOptions(window.location.search);
session.automation = null;
view.automationTime = 0;
// The clock the frame draws with; automation runs on its own simulated time.
function frameClock() {
  return automationConfig ? view.automationTime * 1000 : performance.now();
}
// A blow to the hull (a shoal, a squall) jolts the view for a moment.
session.impact = createImpact();
function jolt(strength) {
  session.impact = kickImpact(session.impact, strength, frameClock());
}

// Startup builds the whole chart before the opening scene can play, which
// takes many seconds on a phone. The work is sliced so the page keeps
// painting and answering input: the opening screen reports progress, and
// "Skip intro" pressed meanwhile is honored the moment the chart is ready.
const mapOpeningSkip = document.getElementById("skipMapOpening");
const mapOpeningStatus = document.getElementById("mapOpeningStatus");
let introSkipRequested = false;
function requestIntroSkip() {
  // A hidden Skip button means the intro will not play at all.
  if (introSkipRequested || mapOpeningSkip.hidden) return;
  introSkipRequested = true;
  mapOpeningSkip.disabled = true;
  mapOpeningStatus.textContent = "Skipping the intro once the chart is ready…";
}
function handleEarlyIntroKey(event) {
  if (["Escape", "Enter", " "].includes(event.key)) requestIntroSkip();
}
mapOpeningSkip.addEventListener("click", requestIntroSkip);
document.addEventListener("keydown", handleEarlyIntroKey);
function showChartProgress(fraction) {
  if (introSkipRequested) return;
  mapOpeningStatus.textContent = `Drawing your chart… ${Math.round(
    fraction * 100,
  )}%`;
}
// Planning the islands' terrain, the first part of the chart's progress.
const PLANNING_SHARE = 0.25;
// Resolves once the browser has painted a frame, or shortly after even when
// a background tab gets no animation frames, so startup never stalls there.
function yieldToBrowser() {
  return new Promise((resolve) => {
    const fallback = setTimeout(resolve, 100);
    requestAnimationFrame(() =>
      setTimeout(() => {
        clearTimeout(fallback);
        resolve();
      }, 0),
    );
  });
}
// The weathered-skin photograph that the opening scroll multiplies over the
// chart. The chart bake waits for it (bounded by the timeout below) so the
// sheet is painted once. It is requested before the world is set up, so on a
// slow network it downloads during that work instead of after it.
function loadParchmentTexture(url) {
  return new Promise((resolve) => {
    const image = new Image();
    const timeout = setTimeout(() => resolve(null), 2500);
    image.onload = () => {
      clearTimeout(timeout);
      resolve(image);
    };
    image.onerror = () => {
      clearTimeout(timeout);
      resolve(null);
    };
    image.src = url;
  });
}
const parchmentTextureLoading = loadParchmentTexture(
  "./assets/map-opening/parchment-weathered.jpg",
);
showChartProgress(0);
await yieldToBrowser();
// Phones bake a smaller chart and start Auto on a lighter tier before any
// frame has been timed. Automated runs keep the desktop profile so their
// results do not depend on the emulated device.
const startupProfile = deviceStartupProfile(
  automationConfig
    ? {}
    : {
        coarsePointer: matchMedia("(pointer: coarse)").matches,
        finePointer: matchMedia("(any-pointer: fine)").matches,
        screenWidth: window.screen.width,
        screenHeight: window.screen.height,
        deviceMemory: navigator.deviceMemory,
      },
);
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
// Optionally post-processes the finished 2D frame on the GPU (WebGL effects).
const compositor = createWebglCompositor(canvas);
// The vignette never changes between resizes, so it is painted once onto its
// own canvas over the chart instead of over every frame. While the WebGL
// compositor shows the frame it hides this canvas and applies the vignette
// itself, beneath its grade.
const vignetteLayer = document.createElement("canvas");
vignetteLayer.className = "vignette-overlay";
vignetteLayer.setAttribute("aria-hidden", "true");
compositor.overlay.after(vignetteLayer);
view.DPR = 1;
let renderQuality = createRenderQuality();
// The 30 Hz soft layers share out display frames (see createRenderCadence
// and RENDER_LANES): at 60 FPS the sea surface and depth wash refresh on even
// render ticks and the other layers, the fog among them, on odd ones.
// Panning only moves the fog's padded image (see renderFog), so the cadence
// ignores camera motion and a pan past the padding repaints at once.
const fogCadence = createRenderCadence(1000 / 30, Infinity, RENDER_LANES.fog);
// Graphics quality: a user setting (auto/low/medium/high) persisted next to
// the map seed, with "auto" tracking a frame-time detector. The resolved
// profile scales particles, screen-space masks, grain, and lightning.
// Preferences and saves go through a wrapper: a downloaded copy opened from
// Android's Downloads has no origin, and reading localStorage there throws.
const storage = createSafeStorage(() => globalThis.localStorage);
// Returning captains skip the opening cinematic: the opening screen still
// reports chart progress, then hands straight over to the chart.
const playMapOpening = shouldPlayMapOpening(
  storage.getItem(MAP_OPENING_SEEN_KEY),
  { automation: Boolean(automationConfig) },
);
if (!playMapOpening) mapOpeningSkip.hidden = true;
const preferences = createPreferences({
  storage,
  automated: Boolean(automationConfig),
});
let detectedTier = startupProfile.initialTier;
view.graphics = graphicsQualityProfile(preferences.graphics, detectedTier);
compositor.setEnabled(preferences.webglEffects);
// Tilt-shift focus is a Canvas 2D pass toggled from the Graphics menu; its
// scratch canvases stay at their default size until it is first turned on.
const tiltShiftRendering = createTiltShiftRendering();
const tiltShift = {
  get options() {
    return preferences.tiltShift ? TILT_SHIFT_DEFAULTS : null;
  },
  apply: tiltShiftRendering.apply,
};
const autoGraphicsTier = createAutoQualityTier({
  initialTier: startupProfile.initialTier,
});
// Opting in lets the frame-time controller lower resolution below the tier.
// Otherwise Auto adjusts effects while keeping the full-resolution target.
function resolutionQuality() {
  return preferences.adaptiveResolution
    ? Math.min(renderQuality.quality, view.graphics.resolutionScale)
    : graphicsQualityProfile(preferences.graphics).resolutionScale;
}
// Same shape for the sea renderers' continuous detail stride.
function effectDetail() {
  return preferences.adaptiveResolution
    ? Math.min(view.graphics.detail, renderQuality.quality)
    : view.graphics.detail;
}
function applyGraphicsProfile() {
  view.graphics = graphicsQualityProfile(preferences.graphics, detectedTier);
  resize();
  fogCadence.reset();
  updateGraphicsStatus();
}
let mapOpening = null;
const storedMapSeed = automationConfig ? null : storage.getItem(MAP_SEED_KEY);
// A save carries the seed of the world it was made on. It wins over the
// separately stored seed, which can be missing or newer (storage cleared on a
// running page that then saved again as it closed), so a saved ship never
// wakes on a different map from the one it sailed.
const saveMapSeed = automationConfig
  ? null
  : readSavedMapSeed(storage.getItem(SAVE_KEY));
const mapSeed =
  automationConfig?.seed ||
  saveMapSeed ||
  storedMapSeed ||
  createDistinctMapSeed("");
if (!automationConfig) storage.setItem(MAP_SEED_KEY, mapSeed);
const mapTransform = createMapTransform(mapSeed);
const WORLD = { w: mapTransform.width, h: mapTransform.height };

const mapWorldPoint = transformWorldData(mapTransform);
// Each startup phase below costs up to a second on a phone; pausing between
// them keeps the opening screen painting and "Skip intro" responsive.
await yieldToBrowser();
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 1.5;
const ZOOM_STEP = 1.12;
view.vw = 0;
view.vh = 0;
const camera = { x: 0, y: 0, zoom: 1 };
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
// Fetch the opening's photographs while the chart bakes, when it will play.
if (playMapOpening && !reducedMotion.matches) preloadMapOpeningTextures();
const wakeSystem = createWakeSystem(WORLD.w);
const seaRendering = createSeaRendering({
  WORLD,
  lands,
  currents: worldCurrents,
  creatures: worldMonsters,
  shoals: worldShoals,
});
await yieldToBrowser();
let viewportZoom = 1;
let userZoom = 1;
const keys = new Set();
let last = performance.now();
session.gameStarted = false;
session.nearPort = null;
session.nearExplorationSite = null;
session.nearDiscovery = null;
session.currentPort = null;
session.selectedTown = null;
const { hideMessage, queueNotice, showMessage, tickNotices } = createNotices({
  element: document.getElementById("message"),
  stack: document.getElementById("notices"),
  panelOverlays: () => [document.getElementById("milestoneBanner")],
  floorControls: () =>
    session.broadside ? document.querySelector(".broadside-controls") : null,
});
session.edgeRecoveryActive = false;
session.noticeGates = createNoticeGates();
session.pendingCombat = null;
session.pendingEncounterCombat = null;
// The live broadside duel is transient presentation and simulation state; a
// save taken mid-fight keeps the pursuing raider, so a reload resumes the chase.
session.broadside = null;
const encounters = createEncounterState();
const encounterOverlay = document.getElementById("encounterIntro");
const soundscape = createAudioEngine({ settings: preferences.audio });
const {
  setMenuOpen,
  setNewGameConfirm,
  updateGraphicsStatus,
  wireSettingsMenu,
} = createSettingsMenu({
  applyGraphicsProfile: (...args) => applyGraphicsProfile(...args),
  autoGraphicsTier,
  compositor,
  preferences,
  reducedMotion,
  resetRenderQuality: () => {
    renderQuality = createRenderQuality();
  },
  soundscape,
  view,
});
let soundscapeRefresh = 0;
function playCue(name, options) {
  return soundscape.play(name, options);
}
session.debugWeather = null;
session.debugTimeOfDay = null;
session.debugStormArc = null;
session.debugSeasonDay = null;
let seasonalDay;
const seasonalPortStyles = new Map();
function portSeason(port) {
  const day = session.debugSeasonDay ?? game.day;
  if (seasonalDay !== day) {
    seasonalDay = day;
    seasonalPortStyles.clear();
  }
  const biome = terrainBiome(port.land);
  if (!seasonalPortStyles.has(biome))
    seasonalPortStyles.set(biome, seasonalAppearance(day, biome));
  return seasonalPortStyles.get(biome);
}
session.debugPaused = false;
session.suppressSaving = false;
// The saved chart while it is still being decoded; null once it is painted.
let pendingExploredMap = null;
let unreadableSaveKept = false;

session.debugDamagePreset = null;

const game = createGameState();
game.mapSeed = mapSeed;
// Automated runs must stay reproducible, so they take a fixed identity.
game.voyageId = automationConfig ? "automation" : createVoyageId();
const ship = {
  x: HOME_PORT.spawnX,
  y: HOME_PORT.spawnY,
  angle: HOME_PORT.departureAngle,
  speed: 0,
  turnRate: 2.7,
  maxSpeed: 175,
  accel: 120,
  radius: 15,
  trail: [],
  anchored: true,
};

// Visibility uses the real-world geometric horizon from an observer near the
// top of the mast, then applies a lower weather limit when haze or fog closes in.
const visibility = createVisibilityState();
const {
  currentStormArc,
  currentVisibilityKm,
  currentWeather,
  getInterpolatedWeather,
  localCurrent,
  sceneTimeOfDay,
  seamanshipBonus,
  setWeatherForDay,
  stormArcPhrase,
  weatherInSeaZone,
} = createConditions({ WORLD, game, session, ship, visibility });

const {
  HULL_CRITICAL,
  PASSAGE_SETTLE_DISTANCE,
  activeShipClass,
  applyShipUpgrades,
  cargoCapacities,
  cargoCount,
  hullConditionReadout,
  operationalShipStats,
  passageWear,
  projectedPassageOperations,
  chargeSeaHunger,
  seaProvisionStatus,
  shipDamageState,
} = createShipCondition({
  contractCargoCount: (...args) => contractCargoCount(...args),
  currentWeather,
  game,
  session,
  settledVoyageWatches: () => settledVoyageWatches(),
  ship,
  visibility,
});

// A combat result is applied while the encounter dialog is still open, so the
// loss is settled once the dialog has closed.
session.pendingShipwreckCause = null;

function showShipwreck() {
  const panel = document.getElementById("shipwreckPanel");
  const wreck = game.shipwreck;
  if (!panel || !wreck) return;
  // A wreck restored from a save made before the hall of fame is entered now.
  let board = readLeaderboard();
  if (!findLeaderboardRank(board, game.voyageId)) {
    board = recordVoyageOnLeaderboard("foundered")?.board || board;
  }
  const rank = findLeaderboardRank(board, game.voyageId);
  const entry = board[rank - 1];
  document.getElementById("shipwreckRank").textContent = entry
    ? `Your voyage ranks #${rank} of ${board.length} with ${entry.renown.toLocaleString()} renown.`
    : board.length >= LEADERBOARD_LIMIT
      ? "Your voyage did not place among the best recorded."
      : "This voyage was not entered in the hall of fame.";
  renderLeaderboard(document.getElementById("shipwreckLeaderboard"), board, {
    highlightId: game.voyageId,
    emptyText: "No voyages are entered in the hall of fame yet.",
  });
  document.getElementById("seaWarning").hidden = true;
  document.getElementById("shipwreckTitle").textContent =
    `${wreck.shipName} has foundered`;
  document.getElementById("shipwreckCause").textContent = wreck.cause;
  document.getElementById("shipwreckSummary").textContent =
    `Day ${wreck.day}. With no other vessel in your fleet, your merchant venture ends here.`;
  panel.style.display = "grid";
  document.getElementById("shipwreckNewGame").focus({ preventScroll: true });
}

// The Merchant Prince shortage. Its port, good and text come from the
// seeded scenario (game.scenario); only its progress is saved here.
const worldEvents = {
  shortage: { active: false, startDay: 0 },
};
function generateScenario(seed) {
  return createMerchantScenario(seed, {
    ports: ports.map((port) => ({
      name: port.name,
      x: port.x,
      y: port.y,
      factions: port.factions,
      routes: port.routes,
      demand: port.bias,
      market: game.regionalEconomy?.[port.name]
        ? [
            ...availableMarketGoods(
              game.regionalEconomy[port.name],
              productionChains,
              Object.keys(goods),
              port.industries,
            ),
          ]
        : undefined,
    })),
    goods,
    links: merchantRoutePaths,
    homePortName: HOME_PORT.name,
    distance: (a, b) => wrappedDistance(a.x, a.y, b.x, b.y),
  });
}

// Bake land-avoidance into every lane now that the coastlines are in world
// coordinates. Rivals, the player's fleet (which reuses these same lanes), and
// the minimap overlay all consume the result.
const { seaField, passagePlanner, planCourse, planEstimateCourse } =
  buildNavigation({ lands, shoals: worldShoals, ...WORLD });
const passageDistances = new Map();
const { lanes: merchantRoutePaths, landCrossings } = bakeMerchantLanes(
  createMerchantRoutePaths(),
  mapWorldPoint,
  seaField,
);
// A count here means a detour fell back to its authored (crossing) segment.
if (landCrossings > 0 && typeof console !== "undefined") {
  console.warn(`${landCrossings} sea-lane segments still cross land`);
}

const portMiniaturePlacements = new Map(
  ports
    .filter((port) => hasPortMiniature(port.name))
    .map((port) => [port.name, planPortIllustration(port, lands, WORLD.w)]),
);
await yieldToBrowser();
seaRendering.setHarborObstacles(
  ports.flatMap((port) =>
    harborFoamObstacles(
      getHarborLayout(port.name),
      portMiniaturePlacements.get(port.name),
    ),
  ),
);
await yieldToBrowser();
const chartPortArt = createPortMiniatureCache();
const menuPortArt = createPortMiniatureCache(4);
const seasonalWorldRendering = createSeasonalWorldRendering({
  world: WORLD,
  lands,
});
const chartSpray = createChartSprayRendering();
const seaIce = createSeaIceRendering({
  world: WORLD,
  lands,
  ports,
  biomeAt: (x, y) => seasonalWorldRendering.biomeAt(x, y),
});
const cloudShadows = createCloudShadowRendering(WORLD);
view.seaIceTime = 0;
const localSeaIce = (position) =>
  seaIce.at(position, session.debugSeasonDay ?? game.day, view.seaIceTime);
const fishingGrounds = discoverySites.filter(
  (site) => site.type === "Seasonal fishing ground",
);
const offshoreFleetPlans = new Map();

// Seeded worlds can raise land under the title cartouche's preferred corner.
const titleCartouche = placeTitleCartouche(
  (x, y) => !isLandPoint(x, y, lands, WORLD.w),
  WORLD.w,
  WORLD.h,
);
// Wait for the weathered-skin photograph so the chart is baked once. Baking
// the full sheet takes seconds on a phone; re-baking it when the photograph
// arrived used to double the startup time. A missing or slow photograph
// falls back to the procedural parchment after the loader's timeout.
const parchmentTexture = await parchmentTextureLoading;
const chartScale = chartBakeScale(preferences.graphics, startupProfile);
// The rest of the sheet after startup, and every season change, repaint the
// whole chart. Where the browser can draw in a worker, the worker rebuilds
// this seeded world from the same inputs and paints them there; otherwise they
// are painted on this thread. A single-file copy of the game has no worker
// script beside it, and carries its source in the page instead.
function startSeasonWorker() {
  const packaged = document.getElementById("seasonWorkerSource");
  if (!packaged)
    return new Worker(new URL("./season-sheet-worker.js", import.meta.url), {
      type: "module",
    });
  // Opened from a file, a page may start a classic worker from a blob, but
  // not a module worker.
  const url = URL.createObjectURL(
    new Blob([packaged.textContent], { type: "text/javascript" }),
  );
  return new Worker(url);
}
function createSeasonWorker() {
  if (
    typeof Worker !== "function" ||
    typeof OffscreenCanvas !== "function" ||
    typeof OffscreenCanvas.prototype.transferToImageBitmap !== "function"
  )
    return null;
  return createSeasonSheetBaker({
    createWorker: startSeasonWorker,
    init: async () => {
      const texture = parchmentTexture
        ? await createImageBitmap(parchmentTexture)
        : null;
      return {
        message: {
          seed: mapSeed,
          merchantRoutePaths,
          portMiniaturePlacements: [...portMiniaturePlacements],
          titleCartouche,
          chartScale,
          parchmentTexture: texture,
        },
        transfer: texture ? [texture] : [],
      };
    },
    onFailure: (error) =>
      console.warn(`Painting seasons on the page: ${error.message}`),
  });
}
const {
  exploredCtx,
  exploredMask,
  FOG_MASK_SCALE,
  fogCanvas,
  fogCtx,
  mapLayer,
  chartScale: mapLayerScale,
  drawTerrainDetails,
  updateTerrainDetails,
  mountainShadows,
  riverPaths,
  riverBridges,
  minimapFog,
  minimapFogCtx,
  updateSeason,
  paintSheet,
  extendSheet,
} = await createMapRendering({
  WORLD,
  game,
  titleCartouche,
  merchantRoutePaths,
  portMiniaturePlacements,
  parchmentTexture,
  chartScale,
  yieldToBrowser,
  onProgress: (fraction) => showChartProgress(fraction * PLANNING_SHARE),
  seasonSheetBaker: createSeasonWorker(),
});
// While the chart's progress is still on screen, so the first cloudy sky
// does not paint the cloud masses mid-voyage.
prepareWeatherArt();

const mapTypography = createCartographicRendering({
  lands,
  seas: seaRegionLabels,
  worldWidth: WORLD.w,
});
document.fonts?.addEventListener("loadingdone", () =>
  mapTypography.invalidate(),
);
const paperRelief = createPaperReliefRendering({
  worldWidth: WORLD.w,
  worldHeight: WORLD.h,
  titleCartouche,
});
view.typographyZoom = camera.zoom;
view.typographyFrameTime = null;
// Counts rendered frames so staggered layers can share them out.
view.renderTick = 0;

seaRendering.setRivers(riverPaths, riverBridges);
const explorationSampler = createExplorationSampler(exploredMask, exploredCtx);

const merchantShips = [];
session.selectedMerchant = null;

function worldCopiesNear(reference = camera.x) {
  return visibleWorldCopies(reference, view.vw, camera.zoom, WORLD.w);
}

const clampNumber = clamp;
const {
  addNews,
  changeStanding,
  dominantFaction,
  getPortByName,
  guildStanding,
  nearestWrappedX,
  scenario,
  shiftFactionInfluence,
  wrapX,
  wrappedDistance,
} = createCampaign({ WORLD, game });

// The player's livery and earned honors, as the ship renderer expects them.
// A preview livery lets the register show a refit before it is paid for.
function playerShipLook(livery = game.flagship.livery) {
  return {
    livery: liveryColors(livery),
    honors: shipHonorVisuals(game.flagship),
  };
}

const {
  activeEventsAt,
  bestTradeOpportunity,
  buyPriceFor,
  dynamicEventModifiers,
  economyCondition,
  economyState,
  eventForRoute,
  goodName,
  legalStatusAt,
  marketAssessment,
  pricingOptions,
  rememberLocalMarket,
  rememberMarket,
  sellPriceFor,
  upcomingEvents,
} = createMarket({ dominantFaction, game, scenario, session, worldEvents });
const portsByName = Object.fromEntries(ports.map((port) => [port.name, port]));
function harborEvolution(port) {
  return {
    ...portEvolution(game.regionalEconomy[port.name]),
    ...harborWorks(game.portProjects, port.name),
    scar: portAftermath(game.regionalCrises, port.name).scar,
  };
}
// The beacon a harbor shows: its own lighthouse as crises left it, or one the
// captain relit or raised, which always burns renewed.
function harborBeacon(port) {
  const aftermath = portAftermath(game.regionalCrises, port.name);
  const { lit, lighthouse } = projectBeacon(
    game.portProjects,
    port.name,
    harborHasBeacon(port.name),
    aftermath,
  );
  return { lit, lighthouse, beacon: LIGHTHOUSE_CONDITIONS[lighthouse] };
}
// Lights the captain paid for; their pilots guard the shoals around them.
function fundedLighthousePositions() {
  return ports.filter((port) => {
    const works = portProjectsAt(game.portProjects, port.name);
    return works.lighthouse && !works.lapsed;
  });
}
const { initializeCargoState, initializeEconomy, regionalPortSpecifications } =
  createEconomySetup({ game, generateScenario, mapSeed });

function chooseOfficerAmbition(officerId, action) {
  const portName =
    session.currentPort &&
    (game.legal.portBans[session.currentPort.name] || 0) < game.day
      ? session.currentPort.name
      : null;
  const result = resolveOfficerAmbition(game.specialists, {
    officerId,
    action,
    day: game.day,
    portName,
    coins: game.coins,
  });
  if (!result.ok) return showMessage(result.reason, 4);
  game.specialists = result.state;
  game.coins = result.coins;
  addNews(result.event.title, result.event.body);
  showMessage(result.event.body, 6);
  renderShipPanel();
  if (session.currentPort) renderPortSystems();
  updateHud();
  saveGameState();
  // Keep focus in whichever view the choice was made from.
  const shipOpen =
    document.getElementById("shipPanel").style.display === "grid";
  (shipOpen
    ? document.querySelector(
        `#shipRegisterSpecialists [data-officer-id="${officerId}"] .officer-request-status`,
      )
    : document.querySelector("#harborOfficers .collection-detail")
  )?.focus();
}

function plotOfficerCourse(officerId) {
  const officer = game.specialists.officers.find(
    (item) => item.id === officerId,
  );
  if (officer?.ambition.status !== "accepted") return;
  const destination = OFFICER_AMBITIONS[officerId].destination;
  plotCourse(
    game.navigation,
    destination,
    ports.map((port) => port.name),
  );
  document.getElementById("shipPanel").style.display = "none";
  if (session.currentPort) renderPortSystems();
  showMessage(
    `Course plotted for ${destination} · promise due Day ${officer.ambition.deadline}.`,
    5,
  );
  updateHud();
  saveGameState();
  (session.currentPort
    ? document.querySelector("#portPanel .port-tab.active")
    : document.getElementById("shipButton")
  )?.focus();
}

// Officers' requests change with the days; redraw an open ship panel and keep
// keyboard focus on the officer the captain was reading.
function refreshOpenShipPanel() {
  if (document.getElementById("shipPanel").style.display !== "grid") return;
  const focusedOfficer =
    document.activeElement.closest("[data-officer-id]")?.dataset.officerId;
  renderShipPanel();
  if (focusedOfficer)
    document
      .querySelector(
        `[data-officer-id="${focusedOfficer}"] .officer-request-status`,
      )
      .focus();
}
function revealContractDestination(port) {
  exploredCtx.save();
  exploredCtx.fillStyle = "#fff";
  exploredCtx.shadowColor = "#fff";
  exploredCtx.shadowBlur = 5;
  exploredCtx.beginPath();
  exploredCtx.arc(
    port.x * FOG_MASK_SCALE,
    port.y * FOG_MASK_SCALE,
    54 * FOG_MASK_SCALE,
    0,
    Math.PI * 2,
  );
  exploredCtx.fill();
  exploredCtx.restore();
  explorationSampler.invalidate();
}

const {
  canPassConvoyLaw,
  courseLegHazardOn,
  nextWages,
  routeGuidanceTo,
  currentLawText,
  deliveryReserve,
  departurePortAtAnchor,
  hostileRiskBetween,
  orientRoute,
  portVoyageEstimate,
  routeDistanceBetween,
  routeRisk,
  routesFrom,
  scenarioCharterPath,
} = createRoutePlanning({
  WORLD,
  dominantFaction,
  eventForRoute,
  game,
  getPortByName,
  guildStanding,
  merchantRoutePaths,
  operationalShipStats,
  passageDistances,
  passagePlanner,
  planCourse,
  planEstimateCourse,
  scenario,
  session,
  ship,
  wrappedDistance,
});
const {
  initializeWorldSchedule,
  advanceDays,
  advanceUnderwayTime,
  applyRivalEvents,
  applyWarOccupation,
  maybeStartShortage,
  normalizeVoyageTimeState,
  processOfficerAmbitions,
  processWorldEventsForDay,
  resetVoyageTimeState,
  settleClockAtDocking,
  settledVoyageWatches,
  updateMilestoneCompletion,
} = createCalendar({
  addNews,
  changeStanding,
  dominantFaction,
  dynamicEventModifiers,
  economyState,
  game,
  getInterpolatedWeather,
  getPortByName,
  goodName,
  operationalShipStats,
  queueNotice,
  refreshOpenShipPanel,
  rememberMarket,
  revealContractDestination,
  routeDistanceBetween,
  scenario,
  session,
  shiftFactionInfluence,
  ship,
  showMessage,
  trackRivalShips: (...args) => trackRivalShips(...args),
  visibility,
  worldEvents,
  wrappedDistance,
});
const {
  announceHonors,
  applyCrewVoyageEvent,
  describeCargoRequirements,
  grantShoreLeave,
  leadingVoyageMentor,
  passConvoyLaw,
  refitFlagship,
  renameFlagship,
  resolveCrisisIntervention,
} = createPortActions({
  addNews,
  advanceDays,
  canPassConvoyLaw,
  changeStanding,
  dominantFaction,
  economyState,
  game,
  getPortByName,
  rememberLocalMarket,
  renderPortSystems,
  renderShipPanel,
  saveGameState,
  scenario,
  session,
  showMessage,
  updateHud,
  updateMilestoneCompletion,
  worldEvents,
});
const milestoneBanner = createMilestoneBanner({
  element: document.getElementById("milestoneBanner"),
  titleElement: document.getElementById("milestoneTitle"),
  detailElement: document.getElementById("milestoneDetail"),
});
const {
  acceptContract,
  completeSurveyContracts,
  contractCargoCount,
  contractRewardFor,
  ensureContractOffers,
  resolveContractsAtPort,
  surveyLeadFor,
} = createContractsFlow({
  WORLD,
  addNews,
  briskPassageDays,
  cargoCount,
  celebrate: milestoneBanner.celebrate,
  changeStanding,
  game,
  getPortByName,
  maybeStartShortage,
  playCue,
  portVoyageEstimate,
  renderPortSystems,
  revealContractDestination,
  routeDistanceBetween,
  saveGameState,
  scenario,
  session,
  ship,
  showMessage,
  updateHud,
  updateMilestoneCompletion,
  wrappedDistance,
});
initializeCargoState();
initializeEconomy();
initializeWorldSchedule();

const {
  fleetLayUpPreview,
  fleetRouteSuggestions,
  initializeMerchantShips,
  knownFleetPorts,
  layUpFleetShip,
  merchantActivityLine,
  merchantEta,
  merchantVisible,
  nearestFleetShip,
  nearestVisibleMerchant,
  noteRivalSighting,
  pointCurrentlyVisible,
  recordMerchantSighting,
  startFleetRoute,
  trackRivalShips,
  updateFleetShips,
  updateMerchantShips,
} = createTraffic({
  WORLD,
  addNews,
  applyRivalEvents,
  economyCondition,
  economyState,
  game,
  getPortByName,
  goodName,
  isWorldPointExplored,
  localSeaIce,
  merchantRoutePaths,
  merchantShips,
  nearestWrappedX,
  orientRoute,
  passagePlanner,
  pricingOptions,
  routesFrom,
  sellPriceFor,
  ship,
  showMessage,
  visibility,
  wrapX,
});

const {
  answerRumor,
  recordRivalSale,
  challengeRival,
  mergeWithRival,
  rivalDuelStrength,
  rivalsAtDocking,
} = createRivalActions({
  addNews,
  applyRivalEvents,
  changeStanding,
  checkFlagshipFoundering: (...args) => checkFlagshipFoundering(...args),
  clampNumber,
  dominantFaction,
  game,
  merchantShips,
  noteRivalSighting,
  operationalShipStats,
  saveGameState,
  session,
  showMessage,
  updateHud,
  wrappedDistance,
});

const { closeVesselDetails, openVesselDetails } = createVesselDetails({
  addNews,
  applyRivalEvents,
  buyPriceFor,
  challengeRival,
  dominantFaction,
  game,
  getPortByName,
  merchantActivityLine,
  merchantEta,
  mergeWithRival,
  noteRivalSighting,
  recordMerchantSighting,
  rivalDuelStrength,
  sellPriceFor,
  session,
  showMessage,
});
const {
  activeRumorLeads,
  buyIntel,
  buyRumorLead,
  checkRumorLeads,
  ensureIntelOffers,
} = createIntelFlow({
  WORLD,
  addNews,
  bestTradeOpportunity,
  buyPriceFor,
  claimDiscovery: (...args) => claimDiscovery(...args),
  game,
  getPortByName,
  merchantShips,
  recordMerchantSighting,
  renderPortSystems,
  revealContractDestination,
  revealExplorationSurvey,
  saveGameState,
  sellPriceFor,
  session,
  ship,
  showIntelReport: (...args) => showIntelReport(...args),
  showMessage,
  upcomingEvents,
  updateHud,
  wrappedDistance,
});

initializeMerchantShips();

const onLand = createWrappedPolygonLookup(
  lands.map(({ poly }) => poly),
  WORLD.w,
);
const {
  checkFlagshipFoundering,
  completeLegacyCapstoneAndRecord,
  readLeaderboard,
  recordVoyageOnLeaderboard,
  settlePendingShipwreck,
} = createShipwreckFlow({
  addNews,
  applyShipUpgrades,
  automationConfig,
  camera,
  combatReportOpen: (...args) => combatReportOpen(...args),
  game,
  hideMessage,
  onLand,
  saveGameState,
  session,
  ship,
  showMessage,
  showShipwreck,
  storage,
  updateHud,
  wrapX,
});
const {
  closeLedger,
  closeLeaderboard,
  openFleetLedger,
  openLeaderboard,
  openLedger,
  openShipRegister,
} = createLedgerScreens({ game, readLeaderboard, session });

const roughSeaParticles = createRoughSeaParticles(roughSeas, onLand);
for (const particles of roughSeaParticles) {
  for (const particle of particles) {
    particle.cosScale = Math.cos(particle.rotation) * particle.scale;
    particle.sinScale = Math.sin(particle.rotation) * particle.scale;
  }
}
// Coastlines do not change after map generation. Cache their geometry once
// rather than recomputing centroids for every one of the 192 sight rays.
const visibilityLandGeometry = landSightGeometry(lands);
const { buildVisibilityPolygon } = createSight({
  WORLD,
  currentVisibilityKm,
  game,
  getInterpolatedWeather,
  sceneTimeOfDay,
  ship,
  visibility,
  visibilityLandGeometry,
  weatherInSeaZone,
});
function polygonPath(c, points, scaleX = 1, scaleY = scaleX, offsetX = 0) {
  c.beginPath();
  points.forEach((p, i) =>
    i
      ? c.lineTo((p.x + offsetX) * scaleX, p.y * scaleY)
      : c.moveTo((p.x + offsetX) * scaleX, p.y * scaleY),
  );
  c.closePath();
}
view.revealedVisibilityRevision = -1;
function revealCurrentView(force = false) {
  buildVisibilityPolygon(force);
  if (!visibility.polygon.length) return;
  if (!force && view.revealedVisibilityRevision === visibility.revision) return;
  const base = Math.floor(ship.x / WORLD.w) * WORLD.w;
  exploredCtx.save();
  exploredCtx.fillStyle = "#fff";
  exploredCtx.shadowColor = "#fff";
  exploredCtx.shadowBlur = 5;
  for (const extra of [-WORLD.w, 0, WORLD.w]) {
    polygonPath(
      exploredCtx,
      visibility.polygon,
      FOG_MASK_SCALE,
      FOG_MASK_SCALE,
      -base + extra,
    );
    exploredCtx.fill();
  }
  exploredCtx.restore();
  explorationSampler.invalidate();
  view.revealedVisibilityRevision = visibility.revision;
}

function explorationLandForSite(site) {
  return (
    lands.find((land) => land.name && land.name === site.land) ||
    lands.find((land) =>
      pointInWrappedPolygon(site.x, site.y, land.poly, WORLD.w),
    ) ||
    lands.reduce((nearest, land) => {
      const center = polygonCentroid(land.poly);
      const distance = wrappedDistance(site.x, site.y, center.x, center.y);
      return !nearest || distance < nearest.distance
        ? { land, distance }
        : nearest;
    }, null)?.land
  );
}

function revealExplorationSurvey(site, surveyed) {
  const land = explorationLandForSite(site);
  exploredCtx.save();
  exploredCtx.fillStyle = "#fff";
  exploredCtx.shadowColor = "#fff";
  exploredCtx.shadowBlur = surveyed ? 9 : 5;
  const base = Math.floor(site.x / WORLD.w) * WORLD.w;
  if (land && surveyed) {
    for (const extra of [-WORLD.w, 0, WORLD.w]) {
      polygonPath(
        exploredCtx,
        expandPolygon(land.poly, 34).map(([x, y]) => ({ x, y })),
        FOG_MASK_SCALE,
        FOG_MASK_SCALE,
        -base + extra,
      );
      exploredCtx.fill();
    }
  }
  for (const extra of [-WORLD.w, 0, WORLD.w]) {
    exploredCtx.beginPath();
    exploredCtx.arc(
      (site.x - base + extra) * FOG_MASK_SCALE,
      site.y * FOG_MASK_SCALE,
      site.radius * (surveyed ? 3.2 : 1.7) * FOG_MASK_SCALE,
      0,
      Math.PI * 2,
    );
    exploredCtx.fill();
  }
  exploredCtx.restore();
  explorationSampler.invalidate();
}

// Autosave writes SAVE_KEY; the menu's Save game also writes MANUAL_SAVE_KEY.
function saveGameState({ manual = false } = {}) {
  if (!session.gameStarted || session.suppressSaving) return false;
  updateQuestProgress(game);
  rememberBroadside();
  if (automationConfig) return;
  try {
    const data = createSaveData({
      game,
      ship,
      merchants: merchantShips,
      worldEvents,
      // Until the saved chart has been decoded and painted back, the mask
      // holds only what is in view; keep saving the chart as it was loaded.
      exploredMap: pendingExploredMap ?? explorationSampler.snapshot(),
      gameStarted: session.gameStarted,
      mapSeed,
    });
    const serialized = serializeSave(data);
    const saved =
      storage.setItem(SAVE_KEY, serialized) &&
      (!manual || storage.setItem(MANUAL_SAVE_KEY, serialized));
    if (!saved)
      console.warn("Unable to save game state: storage is full or refused.");
    return Boolean(saved);
  } catch (error) {
    console.warn("Unable to save game state.", error);
    return false;
  }
}

function readManualSave() {
  if (automationConfig) return null;
  try {
    return manualSaveFor(storage.getItem(MANUAL_SAVE_KEY), mapSeed);
  } catch {
    return null;
  }
}

function restoreExploredMap(dataUrl) {
  if (!dataUrl) return;
  pendingExploredMap = dataUrl;
  const image = new Image();
  image.addEventListener("load", () => {
    if (pendingExploredMap !== dataUrl) return;
    // Keep what was revealed while the image decoded, beneath the saved chart.
    exploredCtx.drawImage(image, 0, 0, exploredMask.width, exploredMask.height);
    pendingExploredMap = null;
    explorationSampler.invalidate();
    view.revealedVisibilityRevision = -1;
    // Ports charted in the restored mask can now be offered as passages.
    if (session.currentPort) renderPortSystems();
    updateHud();
  });
  image.addEventListener("error", () => {
    if (pendingExploredMap === dataUrl) pendingExploredMap = null;
  });
  image.src = dataUrl;
}

// Restores the autosave, or the given save (the menu's manual save).
function loadGameState(manualSave = null) {
  if (automationConfig) return false;
  let saved = manualSave;
  if (!saved) {
    const stored = readStoredSave(storage, {
      saveKey: SAVE_KEY,
      backupKey: SAVE_BACKUP_KEY,
    });
    if (stored.keptUnreadable) unreadableSaveKept = true;
    saved = stored.saved;
  }
  if (!saved) return false;

  wakeSystem.clear();
  const restored = restoreGame(game, saved, {
    mapSeed,
    mapTransform,
    generateScenario,
    applyWarOccupation,
    regionalPortSpecifications,
    cargoCapacities,
    normalizeVoyageTimeState,
    onLand,
    wrapX,
  });
  Object.assign(ship, restored.ship);
  applyShipUpgrades();
  merchantShips.length = 0;
  merchantShips.push(...restored.merchants);
  worldEvents.shortage = restored.shortage;
  session.gameStarted = restored.gameStarted;
  if (restored.savedMapSeed) restoreExploredMap(saved.exploredMap);
  visibility.lastRadius = -1;
  camera.x = ship.x;
  camera.y = ship.y;
  return true;
}

function isWorldCircleInViewport(x, y, radius, z = camera.zoom) {
  return wrappedCircleIntersectsViewport(
    x,
    y,
    radius,
    camera.x,
    camera.y,
    view.vw,
    view.vh,
    z * MAP_TILT_COS,
    WORLD.w,
  );
}

const roughSeaCrestStyle = createAlphaPalette("249,232,184", 0.1, 0.3);
const roughSeaShadowStyle = createAlphaPalette("57,61,47", 0.12, 0.23);
const {
  drawAnimatedRoughSeas,
  drawNavigationalHazards,
  drawPortLabels,
  drawTradingPostFlag,
  placedPortLabels,
} = createChartMarkingsRendering({
  camera,
  game,
  isWorldCircleInViewport,
  isWorldPointExplored,
  nearestWrappedX,
  pointCurrentlyVisible,
  portAccentColor,
  portLabelWidth,
  roughSeaCrestStyle,
  roughSeaParticles,
  roughSeaShadowStyle,
  session,
  ship,
  view,
  wrappedDistance,
});
const cachedShoals = worldShoals.map(([sx, sy, rx, ry, name]) => {
  const shelf = new Path2D();
  for (let point = 0; point <= 32; point++) {
    const angle = (point / 32) * Math.PI * 2;
    const ragged =
      0.82 + Math.sin(angle * 5 + sx) * 0.1 + Math.sin(angle * 9 + sy) * 0.07;
    const px = Math.cos(angle) * rx * ragged;
    const py = Math.sin(angle) * ry * ragged;
    if (point === 0) shelf.moveTo(px, py);
    else shelf.lineTo(px, py);
  }
  shelf.closePath();

  return { sx, sy, rx, ry, name, shelf };
});

const mapButton = document.getElementById("mapButton");
const minimapWrap = document.getElementById("minimapWrap");
const minimap = document.getElementById("minimap");
const minimapCtx = minimap.getContext("2d");
const chartedCities = document.getElementById("chartedCities");

function resize() {
  view.vw = innerWidth;
  view.vh = innerHeight;
  view.DPR = renderPixelRatio(
    view.vw,
    view.vh,
    window.devicePixelRatio,
    resolutionQuality(),
  );
  canvas.width = Math.floor(view.vw * view.DPR);
  canvas.height = Math.floor(view.vh * view.DPR);
  canvas.style.width = view.vw + "px";
  canvas.style.height = view.vh + "px";
  ctx.setTransform(view.DPR, 0, 0, view.DPR, 0, 0);
  // The exploration haze contains only soft washes and masks. Keep every
  // compositing pass at a fraction of CSS resolution, bounded by the tier.
  fogCanvas.width = Math.ceil(
    (view.vw + FOG_PADDING * 2) * view.graphics.maskScale,
  );
  fogCanvas.height = Math.ceil(
    (view.vh + FOG_PADDING * 2) * view.graphics.maskScale,
  );
  fogCadence.reset();
  viewportZoom = Math.max(
    0.72,
    Math.min(1.05, Math.min(view.vw / 720, view.vh / 650)),
  );
  camera.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, viewportZoom * userZoom));
  paintVignette();
}
function paintVignette() {
  vignetteLayer.width = canvas.width;
  vignetteLayer.height = canvas.height;
  vignetteLayer.style.width = canvas.style.width;
  vignetteLayer.style.height = canvas.style.height;
  const v = vignetteLayer.getContext("2d");
  const shape = vignetteShape(view.vw, view.vh);
  v.setTransform(view.DPR, 0, 0, view.DPR, 0, 0);
  const gradient = v.createRadialGradient(
    shape.x,
    shape.y,
    shape.inner,
    shape.x,
    shape.y,
    shape.outer,
  );
  gradient.addColorStop(0, "rgba(0,0,0,0)");
  gradient.addColorStop(1, `rgba(${shape.color.join(",")},${shape.alpha})`);
  v.clearRect(0, 0, view.vw, view.vh);
  v.fillStyle = gradient;
  v.fillRect(0, 0, view.vw, view.vh);
}
addEventListener("resize", resize);
resize();

const ui = {
  speed: document.getElementById("speedText"),
  wind: document.getElementById("windText"),
  visibility: document.getElementById("visibilityText"),
  hull: document.getElementById("hullText"),
  coins: document.getElementById("coinText"),
  day: document.getElementById("dayText"),
  hold: document.getElementById("holdText"),
  dock: document.getElementById("dockButton"),
  explore: document.getElementById("exploreButton"),
  message: document.getElementById("message"),
  course: document.getElementById("courseCard"),
  courseTitle: document.getElementById("courseTitle"),
  courseDetail: document.getElementById("courseDetail"),
  courseAction: document.getElementById("courseAction"),
  plottedCourse: document.getElementById("plottedCourse"),
  plottedCourseTitle: document.getElementById("plottedCourseTitle"),
  plottedCourseDetail: document.getElementById("plottedCourseDetail"),
  plottedCourseOpen: document.getElementById("plottedCourseOpen"),
  plottedCourseKicker: document.getElementById("plottedCourseKicker"),
  plottedCourseClear: document.getElementById("plottedCourseClear"),
};
const panelContext = {
  openHarborService: (...args) => openHarborService(...args),
  playerShipLook,
  renameFlagship,
  refitFlagship,
  recordRivalSale,
  renderRivalDossier() {
    renderRivalDossier(document.getElementById("rivalLedger"), {
      captains: RIVAL_CAPTAINS,
      state: game.rivals,
      day: game.day,
      currentPortName: session.currentPort?.name || null,
      arcSummary: rivalArcSummary,
      relationshipLabel: rivalRelationshipLabel,
      activeRumors: activeRivalRumors,
      mergerCost: rivalMergerCost,
      coins: game.coins,
      rumorCost: RUMOR_ANSWER_COST,
      onMerge(rivalId) {
        mergeWithRival(rivalId);
        renderLedger();
      },
      onAnswerRumor(rivalId) {
        answerRumor(rivalId);
        renderLedger();
      },
    });
  },
  chooseOfficerAmbition,
  playCue,
  plotOfficerCourse,
  refreshPortWorkspace() {
    refreshPortWorkspaces({
      game,
      port: session.currentPort,
      factionLore,
      openFleetLedger,
    });
  },
  surveyLeadFor,
  nextWages,
  deliveryReserve,
  sceneTimeOfDay,
  routeGuidanceTo,
  courseLegHazardOn,
  worldDistanceToLeagues,
  updateMilestoneCompletion,
  contractCargoCount,
  recordPlayerCompetition,
  undertakeExpedition: (...args) => undertakeExpedition(...args),
  handleDiscoveryDisposition: (...args) => handleDiscoveryDisposition(...args),
  acceptContract,
  addNews,
  buyPriceFor,
  pricingOptions,
  renderHarborPresentation: (...args) => renderHarborPresentation(...args),
  openHarborService: (...args) => openHarborService(...args),
  openMarketGood,
  grantShoreLeave,
  rememberLocalMarket,
  cargoCapacities,
  cargoCondition,
  cargoCount,
  cargoValueMultiplier,
  closeDiscoveryDetails: (...args) => closeDiscoveryDetails(...args),
  completeLegacyCapstone: completeLegacyCapstoneAndRecord,
  currentObjective: objectiveFor,
  currentVisibilityKm,
  stormArcPhrase,
  document,
  economyCondition,
  economyState,
  ensureContractOffers,
  FACTION_NAMES,
  game,
  get currentPort() {
    return session.currentPort;
  },
  get nearExplorationSite() {
    return session.nearExplorationSite;
  },
  get nearPort() {
    return session.nearPort;
  },
  getPortByName,
  guildStanding,
  inventory: { ship },
  legalStatusAt,
  localCurrent,
  hullConditionReadout,
  operationalShipStats,
  portVoyageEstimate,
  projectedPassageOperations,
  PORT_NAMES,
  saveGameState,
  sellPriceFor,
  showMessage,
  contractRewardFor,
  ui,
  worldEvents,
  WORLD,
  wrapX,
  activeEventsAt,
  activeShipClass,
  advanceDays,
  applyShipUpgrades,
  bestTradeOpportunity,
  buyIntel,
  buyRumorLead,
  canPassConvoyLaw,
  currentLawText,
  describeCargoRequirements,
  ensureIntelOffers,
  orientRoute,
  passConvoyLaw,
  renderPortSystems,
  resolveCrisisIntervention,
  routesFrom,
  showIntelReport: (...args) => showIntelReport(...args),
  updateHud,
  ports,
  startFleetRoute,
  fleetRouteSuggestions,
  fleetLayUpPreview,
  layUpFleetShip,
  knownFleetPorts,
  harborBeacon,
};
configureUiPanels(panelContext);
configurePortPanels(panelContext);

function applyNarrativeNames() {
  document.title = GAME_NAME;
  document.getElementById("homePortLabel").textContent = PORT_NAMES.orvessaQuay;
}
applyNarrativeNames();

function revealStartedGame({ message = null, save = false } = {}) {
  processOfficerAmbitions();
  ui.dock.style.display = session.nearPort ? "block" : "none";
  revealCurrentView(true);
  if (message) showMessage(message, 4.5);
  if (save) saveGameState();
}

function beginGame() {
  session.nearPort = beginAtHomePort({
    camera,
    homePort: HOME_PORT,
    ports,
    ship,
  });
  session.gameStarted = true;
  addNews(
    "The first contract",
    `The ${FACTION_NAMES.syrrelwakeOarwrightPact} has posted three introductory contracts at ${PORT_NAMES.orvessaQuay}. Fulfill them to build influence.`,
  );
  addNews(
    "A captain’s prospects",
    "Open Quests & goals to follow commerce, exploration, and command quests. Track a goal on your course and collect crowns as you complete each step.",
  );
  addNews(
    "Sails on the horizon",
    "Independent merchants now carry real cargo between the archipelago’s ports. Their arrivals will change local stock and prices.",
  );
  revealStartedGame({
    message: unreadableSaveKept
      ? "Your saved voyage could not be read, so a new one has begun. A copy of the old save was kept in this browser."
      : !storage.persistent
        ? "This browser cannot save a game opened from a downloaded file, so this voyage ends when you close the page."
        : `Welcome home. Dock at ${PORT_NAMES.orvessaQuay} for contracts and intelligence, or watch the sea for merchant traffic.`,
    save: true,
  });
}

function resumeSavedVoyage() {
  session.nearPort =
    ports.find(
      (port) => wrappedDistance(ship.x, ship.y, port.x, port.y) < 95,
    ) || null;
  revealStartedGame({
    message: "Voyage restored from this browser.",
  });
  if (game.shipwreck) {
    showShipwreck();
    return;
  }
  if (game.seaRaid.duel && resumeSavedBroadside()) return;
  // A voyage saved while tied up resumes in that harbor rather than at sea.
  if (game.dockedPortName && session.nearPort?.name === game.dockedPortName) {
    ship.anchored = true;
    openPort();
  }
}

// Guidance that weighs today's customs laws, crises and factions included.
function objectiveFor(options) {
  return currentObjective({
    ...options,
    legalStatusAt: (portName, good) => {
      const port = portsByName[portName];
      return port ? legalStatusAt(port, good) : "legal";
    },
  });
}

// The port the tracked goal sends the captain to, if it names one.
function objectivePort() {
  const objective = objectiveFor({
    game,
    currentPortName: session.currentPort?.name || null,
    nearPortName: session.nearPort?.name || null,
    homePortName: HOME_PORT.name,
  });
  return getPortByName(objective?.destination) ?? null;
}

function followCurrentObjective() {
  const objective = objectiveFor({
    game,
    currentPortName: session.currentPort?.name || null,
    nearPortName: session.nearPort?.name || null,
    homePortName: HOME_PORT.name,
  });
  if (objective.action === "dock") {
    openPort();
    // The first commissions are taken on the contract board, so land the
    // captain there rather than on the dock view the objective never named.
    if (objective.id === "dock-home" && session.currentPort) {
      openHarborService("trade", "contractBoard");
      document.getElementById("portPanel").style.display = "grid";
    }
    return;
  }
  if (
    ["trade", "vessel", "politics"].includes(objective.action) &&
    session.currentPort
  ) {
    openHarborService(
      objective.action === "vessel" ? "harbor" : objective.action,
      objective.action === "vessel"
        ? "voyageReadiness"
        : objective.action === "trade"
          ? "contractBoard"
          : "localLaw",
    );
    document.getElementById("portPanel").style.display = "grid";
    return;
  }
  if (["ledger", "quests", "contracts"].includes(objective.action)) {
    openLedger(objective.action === "contracts" ? "contracts" : "goals");
    return;
  }
  openChart();
}

ui.course.addEventListener("click", followCurrentObjective);
ui.plottedCourseOpen.addEventListener("click", () => {
  openChart();
});
// The course card and the chart's line vanish with the course: no notice.
ui.plottedCourseClear.addEventListener("click", () => {
  clearCourse(game.navigation);
  updateHud();
  saveGameState();
});

function isWorldPointExplored(x, y) {
  const wx = wrapX(x);
  if (wrappedDistance(wx, y, ship.x, ship.y) <= visibility.radius + 18)
    return true;
  const px = Math.max(
    0,
    Math.min(exploredMask.width - 1, Math.floor(wx * FOG_MASK_SCALE)),
  );
  const py = Math.max(
    0,
    Math.min(exploredMask.height - 1, Math.floor(y * FOG_MASK_SCALE)),
  );
  return explorationSampler.isExplored(px, py);
}
function nearestKnownPort(x, y, radius) {
  let hit = null,
    best = radius;
  for (const port of ports) {
    const d = Math.hypot(x - nearestWrappedX(port.x, x), y - port.y);
    if (d < best && isWorldPointExplored(port.x, port.y)) {
      best = d;
      hit = port;
    }
  }
  return hit;
}
// Only discoveries the captain has already recorded appear on the chart, so the
// hit test restricts itself to found sites — undiscovered ones stay hidden.
function discoveryAtPoint(x, y, radius) {
  let hit = null,
    best = radius;
  for (const site of discoverySites) {
    if (!game.discoveries.found[site.id]) continue;
    const d = Math.hypot(x - nearestWrappedX(site.x, x), y - site.y);
    if (d < best) {
      best = d;
      hit = site;
    }
  }
  return hit;
}

document.getElementById("crewReadiness").onclick = () => {
  if (!session.currentPort && session.nearPort) openPort();
  if (session.currentPort) openHarborService("harbor", "voyageReadiness");
  else {
    renderShipPanel();
    activateSectionTabs(document.getElementById("shipPanel"), "crew");
    document.getElementById("shipPanel").style.display = "grid";
    showMessage("Grant shore leave at the next harbor’s Dock → Passage.", 4);
  }
};

// Menu artwork shares the chart's architecture and reflects actual regional
// development. Unillustrated ports use a matching architectural archetype.
const portScenePointers = new WeakMap();
for (const id of ["portCityIllustration", "townIllustration"]) {
  const surface = document.getElementById(id);
  const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
  portScenePointers.set(surface, pointer);
  surface.parentElement.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch" || reducedMotion.matches) return;
    const rect = surface.getBoundingClientRect();
    pointer.targetX = clamp(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -1,
      1,
    );
    pointer.targetY = clamp(
      ((event.clientY - rect.top) / rect.height) * 2 - 1,
      -1,
      1,
    );
  });
  surface.parentElement.addEventListener("pointerleave", () => {
    pointer.targetX = pointer.targetY = 0;
  });
}

// The dock's city tab is a bird's-eye town plan rather than the chart's
// harbor miniature; its destination callouts follow the drawn landmarks.
const cityPlans = new Map();
const cityPlanLabels = new WeakMap();
const cityCallouts = new WeakMap();
const cityPlateResize = new WeakMap();
const {
  wireCityPlanHighlights,
  animatePortPanels,
  drawMenuPort,
  drawPortCityPlan,
} = createPortArtSurfaces({
  cityCallouts,
  cityPlanFor: (...args) => cityPlanFor(...args),
  cityPlanLabels,
  cityPlateResize,
  currentWeather,
  drawShip,
  game,
  harborEvolution,
  menuPortArt,
  playerShipLook,
  portScenePointers,
  portSeason,
  reducedMotion,
  sceneTimeOfDay,
  session,
});
const {
  cityPlanFor,
  closeTownDetails,
  openHarborService,
  openTownDetails,
  renderHarborPresentation,
} = createHarborScreens({
  HULL_CRITICAL,
  activeEventsAt,
  buyPriceFor,
  cityPlans,
  currentLawText,
  dominantFaction,
  drawMenuPort,
  drawPortCityPlan,
  economyCondition,
  economyState,
  game,
  getPortByName,
  harborBeacon,
  isWorldPointExplored,
  legalStatusAt,
  mapButton,
  marketAssessment,
  minimapWrap,
  objectivePort,
  openChart: (...args) => openChart(...args),
  openLedger: (...args) => openLedger(...args),
  portVoyageEstimate,
  rememberLocalMarket,
  renderChart: (...args) => renderChart(...args),
  routeRisk,
  routesFrom,
  saveGameState,
  sellPriceFor,
  session,
  ship,
  ui,
  worldEvents,
  wrappedDistance,
});
const {
  closeDiscoveryDetails,
  closeIntelReport,
  openDiscoveryDetails,
  showIntelReport,
  wireReportPanel,
} = createReportPanels({
  getPortByName,
  merchantShips,
  openLedger: (...args) => openLedger(...args),
  openTownDetails: (...args) => openTownDetails(...args),
  openVesselDetails,
  session,
});
wireReportPanel();
wireCityPlanHighlights();

// A port atlas opened from the chart returns to the chart when it closes, so
// several ports can be compared without reopening the chart each time.
session.townReturnsToChart = false;
function screenToWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return unprojectMapPoint(
    clientX - rect.left,
    clientY - rect.top,
    camera.x,
    camera.y,
    camera.zoom,
    rect.width,
    rect.height,
  );
}

// A small screen-space mask gives the ink wash a soft edge without repeatedly
// blurring a full-resolution world canvas. Exploration/save masks are unchanged.
const horizonMask = document.createElement("canvas");
const horizonCtx = horizonMask.getContext("2d");
const blurredHorizonMask = document.createElement("canvas");
const blurredHorizonCtx = blurredHorizonMask.getContext("2d");
const clarityMask = document.createElement("canvas");
const clarityCtx = clarityMask.getContext("2d");
const mistStamp = document.createElement("canvas");
mistStamp.width = mistStamp.height = 192;
const mistCtx = mistStamp.getContext("2d");
const mistGradient = mistCtx.createRadialGradient(96, 96, 6, 96, 96, 96);
mistGradient.addColorStop(0, "rgba(229,228,201,.34)");
mistGradient.addColorStop(0.45, "rgba(204,215,194,.16)");
mistGradient.addColorStop(1, "rgba(189,206,188,0)");
mistCtx.fillStyle = mistGradient;
mistCtx.fillRect(0, 0, 192, 192);
// One cached stipple tile gives unexplored water the same engraved paper grain
// as the chart without drawing thousands of marks every frame.
const fogGrainTile = document.createElement("canvas");
fogGrainTile.width = fogGrainTile.height = 128;
const grainCtx = fogGrainTile.getContext("2d");
for (let index = 0; index < 480; index++) {
  const x = (index * 73.31 + Math.sin(index * 17.7) * 31 + 128) % 128;
  const y = (index * 47.83 + Math.sin(index * 9.3) * 23 + 128) % 128;
  grainCtx.fillStyle = index % 6 === 0 ? "#f8e8bb" : "#4d4739";
  grainCtx.globalAlpha = index % 6 === 0 ? 0.4 : 0.22;
  grainCtx.fillRect(x, y, index % 7 === 0 ? 2.2 : 1, 0.7);
}
grainCtx.globalAlpha = 1;
const fogGrain = fogCtx.createPattern(fogGrainTile, "repeat");
const mistRendering = createMistRendering(WORLD.w, mistStamp);
const { punchCurrentVisibility, renderFog } = createFogRendering({
  WORLD,
  blurredHorizonCtx,
  blurredHorizonMask,
  buildVisibilityPolygon,
  clarityCtx,
  clarityMask,
  camera,
  ctx,
  exploredMask,
  fogCadence,
  fogCanvas,
  fogCtx,
  fogGrain,
  fogGrainTile,
  game,
  horizonCtx,
  horizonMask,
  mistRendering,
  polygonPath,
  reducedMotion,
  seasonalWorldRendering,
  session,
  ship,
  view,
  visibility,
  visibilityLandGeometry,
  worldCopiesNear,
});

const { drawHarborLights } = createHarborLightRendering({
  camera,
  chartPortArt,
  isWorldCircleInViewport,
  isWorldPointExplored,
  nearestWrappedX,
  pointCurrentlyVisible,
  portMiniaturePlacements,
  reducedMotion,
  seaRendering,
  view,
});

const portLabelWidths = new Map();
// A font becoming available can change metrics even though port names do not.
document.fonts?.addEventListener("loadingdone", () => portLabelWidths.clear());
function portLabelWidth(c, name) {
  if (!portLabelWidths.has(name))
    portLabelWidths.set(name, Math.ceil(c.measureText(name).width) + 29);
  return portLabelWidths.get(name);
}
const shipScreen = { x: 0, y: 0, angle: 0 };
const depthRendering = createDepthRendering();
const activeLighthouses = [];
const siteMarkerRendering = createSiteMarkerRendering();
const { drawDynamicTradeWorld } = createTradeWorldRendering({
  WORLD,
  placedPortLabels,
  camera,
  chartPortArt,
  currentWeather,
  drawMerchantShip,
  drawTradingPostFlag,
  fishingGrounds,
  game,
  getInterpolatedWeather,
  getPortByName,
  harborEvolution,
  isWorldCircleInViewport,
  isWorldPointExplored,
  merchantShips,
  merchantVisible,
  nearestWrappedX,
  offshoreFleetPlans,
  planCourse,
  pointCurrentlyVisible,
  portMiniaturePlacements,
  portSeason,
  reducedMotion,
  scenario,
  scenarioCharterPath,
  seaField,
  seasonalWorldRendering,
  session,
  ship,
  siteMarkerRendering,
  view,
  wrappedDistance,
});

const input = { x: 0, y: 0, power: 0 };

function readInput() {
  const result = readSailingInput(keys, input, ship.angle);
  return result;
}

const encounterAudio = createEncounterAudio({ soundscape, automationConfig });
addEventListener("pointerdown", encounterAudio.unlock, { capture: true });
addEventListener("keydown", encounterAudio.unlock, { capture: true });
const { encounterReturnFocus, finishEncounterIntro, startEncounterIntro } =
  createEncounterIntro({
    camera,
    cancelTap: () => cancelTap(),
    encounterAudio,
    encounterOverlay,
    encounters,
    keys,
    openCombatEncounter: (...args) => openCombatEncounter(...args),
    reducedMotion,
    releaseHelm: () => releaseHelm(),
    restingZoom,
    session,
    ship,
  });

document
  .getElementById("skipEncounter")
  .addEventListener("click", () => finishEncounterIntro());
encounterOverlay.addEventListener("keydown", (event) => {
  if (event.key === "Tab") {
    event.preventDefault();
    const sound = document.getElementById("encounterSound");
    const skip = document.getElementById("skipEncounter");
    (document.activeElement === sound ? skip : sound).focus();
  }
});
document.getElementById("encounterSound").addEventListener("click", (event) => {
  const enabled = encounterAudio.setEnabled(!encounterAudio.enabled());
  event.currentTarget.setAttribute("aria-pressed", String(enabled));
  event.currentTarget.textContent = enabled ? "Drums on" : "Drums off";
});

const {
  hazardSpeedAdvice,
  raiderEncounter,
  raiderOpenWater,
  raiderRouteToward,
  raiderSpawnWater,
  resolveUnderwayDanger,
  updateSeaRaid,
} = createSeaThreats({
  MAP_MARGIN,
  WORLD,
  addNews,
  announceHonors,
  checkFlagshipFoundering,
  combatCargoValue: (...args) => combatCargoValue(...args),
  currentVisibilityKm,
  encounterRollLike: (...args) => encounterRollLike(...args),
  encounters,
  game,
  hostileRiskBetween,
  onLand,
  openCombatEncounter: (...args) => openCombatEncounter(...args),
  operationalShipStats,
  playCue,
  jolt,
  seaField,
  seamanshipBonus,
  session,
  ship,
  showMessage,
  startEncounterIntro: (...args) => startEncounterIntro(...args),
  updateHud,
});
const { updateSeaWarning } = createSeaWarning({
  HULL_CRITICAL,
  WORLD,
  currentStormArc,
  currentWeather,
  encounterOverlay,
  game,
  hazardSpeedAdvice,
  hullConditionReadout,
  localSeaIce,
  playCue,
  seaProvisionStatus,
  session,
  ship,
  wrappedDistance,
});

// The ledger, ship register, game menu, chart and a find's details cover the
// whole sea. Their visibility is set inline, so reading it needs no layout
// pass each frame.
const SEA_COVERING_PANELS = [
  "ledgerPanel",
  "shipPanel",
  "menuPanel",
  "minimapWrap",
  "discoveryPanel",
].map((id) => document.getElementById(id));
function panelCoversSea() {
  return SEA_COVERING_PANELS.some(
    (panel) => panel && panel.style.display && panel.style.display !== "none",
  );
}

const underway = createUnderway({
  WORLD,
  advanceUnderwayTime,
  announceHonors,
  camera,
  chargeSeaHunger,
  checkRumorLeads,
  combatReportOpen: (...args) => combatReportOpen(...args),
  currentWeather,
  departurePortAtAnchor,
  encounterTitleShowing: () => !encounterOverlay.hidden,
  panelCoversSea,
  encounters,
  fundedLighthousePositions,
  game,
  localCurrent,
  localSeaIce,
  now: frameClock,
  jolt,
  onLand,
  playCue,
  readInput,
  reducedMotion,
  resetVoyageTimeState,
  resolveUnderwayDanger,
  revealCurrentView,
  saveGameState,
  session,
  ship,
  showMessage,
  updateBroadside,
  updateFleetShips,
  updateMerchantShips,
  updateSeaRaid,
  visibility,
  wrappedDistance,
});
function updateExploreButton() {
  const target = session.nearExplorationSite
    ? "site"
    : session.nearDiscovery
      ? "sighting"
      : "";
  ui.explore.style.display = target ? "block" : "none";
  // A find beside a quay shares the corner with the harbor's Dock button.
  ui.explore.classList.toggle(
    "beside-dock",
    Boolean(target && session.nearPort),
  );
  if (!target || ui.explore.dataset.target === target) return;
  ui.explore.dataset.target = target;
  const label =
    target === "site" ? "Explore this site" : "Investigate this sighting";
  ui.explore.setAttribute("aria-label", label);
  ui.explore.dataset.tooltip = label;
}
function update(dt) {
  if (session.debugPaused || encounters.active?.preview || game.shipwreck)
    return;
  tickNotices(dt);
  chartSpray.update(dt, currentStormArc());
  if (!reducedMotion.matches) view.seaIceTime += dt * 1000;
  const outcome = underway.advance(dt);
  // Keep the speed, wind and hull readouts live through the duel.
  if (outcome === "duel") updateHud();
  // Fleet vessels trade on while she lies in harbor: keep the purse shown on
  // the port screen in step with their sales and purchases.
  if (session.currentPort && game.coins !== session.dockedPurse) {
    session.dockedPurse = game.coins;
    updateHud();
  }
  if (outcome !== "sailing") return;
  ui.dock.style.display = session.nearPort ? "block" : "none";
  updateExploreButton();
  updateSeaWarning();
  updateHud();
}
// Notices expire on every screen, including while docked or in a duel.
const fpsCounter = document.getElementById("fpsCounter");
let fpsSampleStart = 0;
let fpsFrameCount = 0;
function advanceGameFrame(dt, encounterDt) {
  const hadEncounter = !encounterOverlay.hidden;
  const activeEncounter = encounters.active;
  const frame = advanceEncounter(
    encounters,
    encounterDt,
    reducedMotion.matches,
  );
  if (hadEncounter && !encounters.active) finishEncounterIntro(activeEncounter);
  for (const step of frameSubsteps(dt)) update(step * frame.timeScale);
  if (encounters.active) {
    if (
      encounters.active.kind === "raider" &&
      !encounters.active.preview &&
      game.seaRaid.raider
    ) {
      encounters.active.x = game.seaRaid.raider.x;
      encounters.active.y = game.seaRaid.raider.y;
    }
    const presentation = encounterFrame(
      encounters.active.elapsed,
      reducedMotion.matches,
    );
    if (!reducedMotion.matches)
      Object.assign(
        camera,
        encounterCamera(
          encounters.active,
          presentation,
          {
            x: ship.x,
            y: ship.y,
            zoom: restingZoom(),
          },
          WORLD.w,
        ),
      );
    encounterOverlay.style.setProperty("--encounter-bars", presentation.bars);
    encounterOverlay.style.setProperty(
      "--encounter-banner",
      presentation.banner,
    );
  }
  // Observations belong to simulation time, independent of rendering cadence.
  for (const merchant of merchantShips) {
    if (
      pointCurrentlyVisible(merchant.x, merchant.y) &&
      isWorldCircleInViewport(merchant.x, merchant.y, 60, camera.zoom)
    )
      recordMerchantSighting(merchant);
  }
}
// Feed the synthesized soundscape the current sea state a few times a
// second; the engine itself schedules notes and effects every frame.
function updateSoundscape(dt) {
  if (!soundscape.running) return;
  soundscapeRefresh -= dt;
  if (soundscapeRefresh <= 0) {
    soundscapeRefresh = 0.25;
    const weather = currentWeather();
    const arc = currentStormArc();
    let harborDistance = Infinity;
    for (const port of ports)
      harborDistance = Math.min(
        harborDistance,
        wrappedDistance(ship.x, ship.y, port.x, port.y),
      );
    soundscape.update({
      ambience: ambientMix({
        roughness: weather.roughness,
        windStrength: game.windStrength,
        stormBuild: arc.build,
        rain: weatherRainfall(weather),
        birds: arc.birds,
        speed: ship.anchored ? 0 : ship.speed,
        maxSpeed: ship.maxSpeed,
        portProximity: portProximity(harborDistance),
        docked: Boolean(session.currentPort),
      }),
      season: seasonalKey(session.debugSeasonDay ?? game.day),
      storm: musicIntensity({ stormBuild: arc.build, stage: arc.stage }),
    });
  }
  soundscape.tick();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) soundscape.suspend();
  else soundscape.resume();
});
// The harbor screen is a fixed, full-window panel with an opaque background:
// while it is shown no pixel of the world can be seen, so frames skip
// drawing it (see advanceHidden).
const portPanel = document.getElementById("portPanel");
let worldWasCovered = false;
function worldCovered() {
  const covered = portPanel.style.display === "grid";
  // Frame times while nothing is drawn describe an idle page, and the first
  // frame drawn after them may repaint caches: neither may move the
  // resolution or graphics tier, so both controllers start over.
  if (covered !== worldWasCovered) {
    worldWasCovered = covered;
    renderQuality.reset();
    autoGraphicsTier.reset();
  }
  return covered;
}
// The first world drawn in a session allocates and paints its caches, a
// frame of several hundred milliseconds. A session that opens in port draws
// that frame once behind the screen, where it cannot be seen, instead of on
// the first frame at sea.
let worldDrawn = false;
function renderWorld() {
  if (worldCovered() && worldDrawn) advanceHidden();
  else {
    render();
    worldDrawn = true;
  }
}

function loop(now) {
  if (!fpsSampleStart || now - fpsSampleStart > 2000) {
    fpsSampleStart = now;
    fpsFrameCount = 0;
  }
  fpsFrameCount++;
  const fpsElapsed = now - fpsSampleStart;
  if (fpsElapsed >= 750) {
    if (!fpsCounter.hidden)
      fpsCounter.textContent = `${Math.round((fpsFrameCount * 1000) / fpsElapsed)} FPS`;
    fpsSampleStart = now;
    fpsFrameCount = 0;
  }
  const frameMs = now - last;
  // Simulation time for this frame; advanceGameFrame splits it into stable
  // substeps so low frame rates do not slow the voyage down.
  const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, frameMs / 1000));
  last = now;
  if (session.automation) {
    try {
      session.automation.frame(frameMs / 1000);
    } catch (error) {
      console.error("Automation stopped:", error);
    }
    renderWorld();
    animatePortPanels(now, view.automationTime * 1000);
    requestAnimationFrame(loop);
    return;
  }
  // Until startup has captured the first view and built the opening, the
  // chart is hidden beneath the opening screen. Drawing it there only slowed
  // startup down (seconds on a phone), and sailing on unseen let the voyage
  // begin from a state that depended on how fast the device started.
  if (!mapOpening) {
    requestAnimationFrame(loop);
    return;
  }
  if (mapOpening.active) mapOpening.render(now);
  else {
    const covered = worldCovered();
    if (
      !covered &&
      preferences.adaptiveResolution &&
      renderQuality.sample(frameMs)
    ) {
      const ratio = renderPixelRatio(
        view.vw,
        view.vh,
        window.devicePixelRatio,
        resolutionQuality(),
      );
      if (Math.abs(ratio - view.DPR) > 0.01) resize();
    }
    if (
      !covered &&
      preferences.graphics === "auto" &&
      autoGraphicsTier.sample(
        frameMs,
        preferences.adaptiveResolution ? renderQuality.quality : 1,
      )
    ) {
      detectedTier = autoGraphicsTier.tier;
      applyGraphicsProfile();
    }
    advanceGameFrame(dt, Math.max(0, frameMs / 1000));
    updateSoundscape(dt);
    renderWorld();
    animatePortPanels(now);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

const ZOOM_LIMITS = { min: MIN_ZOOM, max: MAX_ZOOM };

// Sets the zoom the captain has chosen; encounters keep their own framing.
function setZoom(zoom) {
  if (encounters.active) return;
  const targetZoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  userZoom = targetZoom / viewportZoom;
  camera.zoom = targetZoom;
}

function changeZoom(direction) {
  setZoom(
    steppedZoom(camera.zoom, direction, { ...ZOOM_LIMITS, step: ZOOM_STEP }),
  );
}

const { releaseHelm } = wireHelmInput({
  canvas,
  changeZoom,
  encounters,
  input,
  joystick: document.getElementById("joystick"),
  keys,
  stick: document.getElementById("stick"),
});

const { settleArrival } = createArrival({
  PASSAGE_SETTLE_DISTANCE,
  activeShipClass,
  addNews,
  announceHonors,
  applyCrewVoyageEvent,
  changeStanding,
  dominantFaction,
  game,
  leadingVoyageMentor,
  legalStatusAt,
  passageWear,
  rememberLocalMarket,
  resetVoyageTimeState,
  resolveContractsAtPort,
  rivalsAtDocking,
  session,
  settleClockAtDocking,
  settledVoyageWatches,
  ship,
  showMessage,
});

function openPort() {
  if (!session.nearPort || session.currentPort) return;
  document.getElementById("townPanel").style.display = "none";
  session.selectedTown = null;
  minimapWrap.style.display = "none";
  session.currentPort = session.nearPort;
  game.dockedPortName = session.currentPort.name;
  // Each visit opens the exchange on all goods, not a filter left from an
  // earlier call at this harbor.
  resetMarketSelection();
  recordQuestPort(game, session.currentPort.name);
  document.body.classList.add("port-open");
  game.seaRaid.raider = null;
  document.getElementById("seaWarning").hidden = true;
  // Sea notices ("Welcome home", "At anchor…") belong to the chart; clear
  // them so they do not sit over the harbor. Arrival notices raised below
  // still show.
  hideMessage();
  settleArrival();
  // Harbor talk marks the port the tracked goal names on the chart, as a
  // commission marks its destination: also a goal the arrival's own news set.
  const goalPort = objectivePort();
  if (
    goalPort &&
    goalPort !== session.currentPort &&
    !isWorldPointExplored(goalPort.x, goalPort.y)
  )
    revealContractDestination(goalPort);
  document.getElementById("portName").textContent = session.currentPort.name;
  document.getElementById("portFlavor").textContent =
    session.currentPort.flavor;
  renderPortSystems();
  // Docking opens on the Harbor tab so arrival context — harbor state,
  // current events, and customs standing — is seen before trading. While
  // the guidance card is sending a new captain to take a commission, open
  // the Guildhall it names instead.
  const arrivalObjective = objectiveFor({
    game,
    currentPortName: session.currentPort.name,
    nearPortName: session.currentPort.name,
    homePortName: HOME_PORT.name,
  });
  activateSectionTabs(
    document.getElementById("portPanel"),
    arrivalObjective.id === "accept-contract" ? "trade" : "harbor",
  );
  document.getElementById("portPanel").style.display = "grid";
  document.querySelector("#portPanel .port-tab.active").focus();
  updateHud();
  saveGameState();
}

const {
  applyCombatResult,
  beginCombat,
  broadsidePreviewGuns,
  combatCargoValue,
  describeCombatPreview,
  encounterRollLike,
  endCombat,
  previewCombatAction,
  resolveChosenAction,
} = createCombatSession({
  addNews,
  announceHonors,
  currentWeather,
  game,
  session,
  ship,
});
const {
  announceCombatAftermath,
  wireCombatPanel,
  closeCombatEncounter,
  closeCombatReport,
  combatReportOpen,
  hideCombatTooltip,
  openCombatEncounter,
  openCombatReport,
  releaseCombatPanel,
} = createCombatPanel({
  beginCombat,
  broadsidePreviewGuns,
  camera,
  canvas,
  chooseCombatAction,
  describeCombatPreview,
  drawMerchantShip,
  drawShip,
  encounterReturnFocus: (...args) => encounterReturnFocus(...args),
  endCombat,
  game,
  hideMessage,
  keys,
  openShipRegister: (...args) => openShipRegister(...args),
  playerShipLook,
  previewCombatAction,
  renderPortSystems,
  restingZoom,
  saveGameState,
  session,
  settlePendingShipwreck,
  ship,
  shipDamageState,
  showMessage,
  updateHud,
});
wireCombatPanel();

// The zoom the captain has chosen, as the camera rests at it.
function restingZoom() {
  return clamp(viewportZoom * userZoom, MIN_ZOOM, MAX_ZOOM);
}

function chooseCombatAction(action) {
  if (!session.pendingCombat || session.broadside) return;
  if (action === "fight" && !session.automation) {
    startBroadside();
    return;
  }
  if (action === "fight") playCue("cannon");
  const result = resolveChosenAction(action);
  const aftermath = applyCombatResult(action, result);
  closeCombatEncounter();
  announceCombatAftermath("HOSTILE ENCOUNTER", aftermath);
  settlePendingShipwreck();
}

const broadsideHud = document.getElementById("broadsideHud");
const duel = createBroadsideSession({
  WORLD,
  announceBroadside: (text) => announceBroadside(text),
  applyCombatResult,
  camera,
  combatCargoValue,
  currentWeather,
  duelView: () => ({
    zoom: restingZoom(),
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    width: view.vw,
    height: view.vh,
  }),
  encounterTitleShowing: () => !encounterOverlay.hidden,
  game,
  playCue,
  raiderOpenWater,
  raiderRouteToward,
  reducedMotion,
  revealCurrentView,
  seaField,
  session,
  ship,
  showMessage,
  visibility,
});
const {
  beginBroadside,
  broadsideEffects,
  broadsideShakeOffset,
  queueBroadsideFire,
  rememberBroadside,
  restoreSavedBroadside,
  settleBroadside,
  stepDuel,
  strikeColors,
} = duel;
const { drawBroadsideLayer } = createBroadsideRendering({
  broadsideEffects,
  camera,
  nearestWrappedX,
  session,
});

function startBroadside() {
  hideCombatTooltip();
  enterBroadside(beginBroadside());
}

function resumeSavedBroadside() {
  const profile = restoreSavedBroadside();
  if (!profile) return false;
  enterBroadside(profile);
  camera.x = ship.x;
  camera.y = ship.y;
  return true;
}

function enterBroadside(profile) {
  duel.enterBroadside();
  releaseCombatPanel();
  document.body.classList.add("broadside-active");
  const playerClass = SHIP_CLASSES[game.shipUpgrades.activeClass];
  document.getElementById("broadsidePlayerName").textContent =
    game.flagship?.name || playerClass.vesselName;
  document.getElementById("broadsideEnemyName").textContent = profile.label;
  broadsideHud.hidden = false;
  keys.clear();
  updateBroadsideHud();
  broadsideHud.focus({ preventScroll: true });
  announceBroadside(
    `Broadside duel with ${profile.label}. Steer to bring a battery to bear. Q fires port, E fires starboard.`,
  );
  showMessage(
    "CLEAR FOR ACTION · bring a battery to bear and fire on the roll",
    3.5,
  );
}

function announceBroadside(text) {
  const live = document.getElementById("broadsideLive");
  if (live.textContent !== text) live.textContent = text;
}

function selectBroadsideAmmo(ammo) {
  if (!duel.selectBroadsideAmmo(ammo)) return;
  announceBroadside(
    `${AMMUNITION[ammo].label} loaded. ${AMMUNITION[ammo].description}`,
  );
  updateBroadsideHud();
}

function broadsidePausedByPanel() {
  return [
    ...document.querySelectorAll(
      "[aria-modal='true'], #menuPanel, #minimapWrap",
    ),
  ].some((panel) => panel.getClientRects().length > 0);
}

function updateBroadside(dt) {
  if (broadsidePausedByPanel()) return;
  const readout = stepDuel(dt, readInput());
  updateBroadsideHud(readout);
  if (session.broadside.outcome) finishBroadside();
}

const { updateBroadsideHud } = createBroadsideHud({
  broadsideHud,
  session,
  updateElementProperty,
});

function finishBroadside() {
  const { aftermath, tally } = settleBroadside();
  broadsideHud.hidden = true;
  document.body.classList.remove("broadside-active");
  closeCombatEncounter();
  announceCombatAftermath("BROADSIDE", aftermath, tally);
  settlePendingShipwreck();
}

broadsideHud.addEventListener("click", (event) => {
  const fire = event.target.closest("[data-broadside-fire]");
  if (fire) queueBroadsideFire(fire.dataset.broadsideFire);
  const ammo = event.target.closest("[data-broadside-ammo]");
  if (ammo) selectBroadsideAmmo(ammo.dataset.broadsideAmmo);
  if (event.target.closest("#broadsideStrike")) strikeColors();
  // Return focus to the region so helm keys keep steering after a tap.
  if (fire || ammo) broadsideHud.focus({ preventScroll: true });
});

// Captured ahead of the helm's own handler, which claims Space (to stop the
// page scrolling) and would otherwise leave the duel's main fire key dead.
addEventListener(
  "keydown",
  (event) => {
    if (!session.broadside || event.defaultPrevented || event.repeat) return;
    if (event.target.closest?.("input, textarea, select")) return;
    const key = event.key.toLowerCase();
    const onButton = event.target.closest?.("button");
    if (key === "q") queueBroadsideFire("port");
    else if (key === "e") queueBroadsideFire("starboard");
    else if (key === " " && !onButton) queueBroadsideFire("bearing");
    else if (key === "1") selectBroadsideAmmo("round");
    else if (key === "2") selectBroadsideAmmo("chain");
    else if (key === "3") selectBroadsideAmmo("grape");
    else return;
    event.preventDefault();
  },
  { capture: true },
);

const { claimDiscovery, handleDiscoveryDisposition, undertakeExpedition } =
  createExplorationFlow({
    addNews,
    advanceDays,
    announceHonors,
    cargoCapacities,
    changeStanding,
    checkFlagshipFoundering,
    closeExpeditionPanel,
    completeSurveyContracts,
    currentVisibilityKm,
    currentWeather,
    game,
    openCombatReport,
    openDiscoveryDetails,
    operationalShipStats,
    renderLedger,
    revealExplorationSurvey,
    saveGameState,
    session,
    showMessage,
    updateHud,
  });

ui.dock.addEventListener("click", openPort);
// One button serves an expedition site and a sighting close aboard, so a
// find can be investigated without a pointer on the chart.
ui.explore.addEventListener("click", () => {
  if (session.nearExplorationSite) openExploration();
  else if (session.nearDiscovery) claimDiscovery(session.nearDiscovery);
});
document
  .getElementById("closeTown")
  .addEventListener("click", closeTownDetails);
document
  .getElementById("closeVessel")
  .addEventListener("click", closeVesselDetails);
document.getElementById("vesselPanel").addEventListener("click", (e) => {
  if (e.target === document.getElementById("vesselPanel")) closeVesselDetails();
});
document
  .getElementById("closeDiscovery")
  .addEventListener("click", closeDiscoveryDetails);
document.getElementById("discoveryPanel").addEventListener("click", (e) => {
  if (e.target === document.getElementById("discoveryPanel"))
    closeDiscoveryDetails();
});
addEventListener("resize", hideCombatTooltip);
document.getElementById("combatPanel").addEventListener("keydown", (event) => {
  if (event.key !== "Tab") return;
  const controls = [...event.currentTarget.querySelectorAll("button")];
  const first = controls[0];
  const last = controls.at(-1);
  if (!controls.includes(document.activeElement)) {
    // From the heading, Tab enters the choices at either end.
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
document.getElementById("townDockButton").addEventListener("click", () => {
  const port = session.selectedTown;
  document.getElementById("townPanel").style.display = "none";
  session.selectedTown = null;
  minimapWrap.style.display = "none";
  if (port && session.nearPort === port) {
    openPort();
    activateSectionTabs(document.getElementById("portPanel"), "city");
    document.querySelector("#portPanel .port-tab.active").focus();
  }
});
document.getElementById("townCourseButton").addEventListener("click", () => {
  if (!session.selectedTown) return;
  const destination = session.selectedTown.name;
  // The course card and the chart's line show the change: no notice.
  if (game.navigation.destination === destination) clearCourse(game.navigation);
  else
    plotCourse(
      game.navigation,
      destination,
      ports.map((port) => port.name),
    );
  // A plotted course sends the captain back to the helm, not to the chart.
  session.townReturnsToChart = false;
  closeTownDetails();
  minimapWrap.style.display = "none";
  updateHud();
  saveGameState();
});
function departPort() {
  const leaving = session.currentPort;
  if (leaving) beginVoyageReceipt(game.voyageLedger, leaving.name, game.day);
  document.body.classList.remove("port-open");
  document.getElementById("portPanel").style.display = "none";
  session.currentPort = null;
  game.dockedPortName = null;
  ship.anchored = true;
  game.departedFromPort = leaving ? leaving.name : null;
  game.calmPassage = inEarlyVoyageGrace(game);
  game.seaRaid = createSeaRaidState();
  encounters.seen.clear();
  game.voyageDistance = 0;
  game.voyageWeather = createVoyageWeather();
  resetVoyageTimeState();
  revealCurrentView(true);
  const coarse = matchMedia("(pointer: coarse)").matches;
  const course = getPortByName(game.navigation.destination);
  // With no course, say which way open water lies, and lie with her bow
  // that way, so a new captain does not sail straight onto the coast.
  const open = course
    ? null
    : openWaterHeading({
        x: ship.x,
        y: ship.y,
        isOpen: (x, y) => !onLand(x, y),
      });
  if (open) ship.angle = open.heading;
  const helm = coarse
    ? "drag the wheel"
    : "use WASD / arrow keys or drag the wheel";
  // The captain sails her out herself: nothing takes the helm for her.
  showMessage(
    course
      ? `Cast off for ${course.name}. Steer along the red course line — ${helm}.`
      : open
        ? `At anchor. Open water lies to the ${compassDirection(open.heading)} — ${helm} that way to cast off.`
        : `At anchor. Steer toward open water — ${helm} — to cast off.`,
    course ? 4 : open ? 4.5 : 3,
  );
  saveGameState();
}
document.getElementById("closePort").addEventListener("click", departPort);

wirePanels({ canvas, closeLedger, openLedger, openShipRegister, session });

wireSettingsMenu();
function beginNewVoyage() {
  // Abandoning a voyage still enters it; a wreck was entered when she sank.
  if (session.gameStarted && !game.shipwreck)
    recordVoyageOnLeaderboard(
      game.legacy?.capstoneComplete ? "legacy" : "retired",
    );
  session.suppressSaving = true;
  session.gameStarted = false;
  storage.removeItem(SAVE_KEY);
  storage.removeItem(MANUAL_SAVE_KEY);
  storage.setItem(MAP_SEED_KEY, createDistinctMapSeed(mapSeed));
  location.reload();
}
document
  .getElementById("confirmNewGame")
  .addEventListener("click", beginNewVoyage);
document
  .getElementById("shipwreckNewGame")
  .addEventListener("click", beginNewVoyage);
document
  .getElementById("leaderboardButton")
  .addEventListener("click", openLeaderboard);
document
  .getElementById("closeLeaderboard")
  .addEventListener("click", closeLeaderboard);
document.getElementById("leaderboardPanel").addEventListener("click", (e) => {
  if (e.target.id === "leaderboardPanel") closeLeaderboard();
});
// The game autosaves every few seconds; Save game keeps a separate copy that
// Load game returns to, however far the voyage has sailed on since.
function refreshLoadButton() {
  const button = document.getElementById("loadGameButton");
  const save = readManualSave();
  button.textContent = loadButtonLabel(save);
  // With no saved voyage there is nothing to return to.
  button.disabled = !save;
  button.title = save
    ? "Return to the voyage as you last saved it"
    : "Save a voyage first to load it later";
}
document
  .getElementById("menuButton")
  .addEventListener("click", refreshLoadButton);
refreshLoadButton();
document.getElementById("saveGameButton").addEventListener("click", () => {
  if (saveGameState({ manual: true }))
    showMessage(`Voyage saved · Day ${game.day}.`);
  else showMessage("The voyage could not be saved: storage is full or off.");
  setMenuOpen(false);
});
document.getElementById("loadGameButton").addEventListener("click", () => {
  const save = readManualSave();
  if (save && loadGameState(save)) {
    updateHud();
    if (session.gameStarted) resumeSavedVoyage();
    // Keep the autosave in step, so a reload wakes where the load left off.
    saveGameState();
    setMenuOpen(false);
    showMessage(`Voyage restored · Day ${game.day}.`);
  } else showMessage("No saved voyage to load. Use Save game first.");
});
function refreshDebugScene() {
  visibility.lastRadius = -1;
  revealCurrentView(true);
  fogCadence.reset();
  updateHud();
  if (session.currentPort) renderHarborPresentation();
  if (session.selectedTown)
    drawMenuPort(
      document.getElementById("townIllustration"),
      session.selectedTown,
      0,
    );
  render();
}
const { applyDebugSettings, resetDebugScene, runDebugEncounter } =
  createDebugScenarios({
    encounters,
    game,
    operationalShipStats,
    raiderEncounter,
    raiderOpenWater,
    raiderSpawnWater,
    seaField,
    session,
    ship,
    startEncounterIntro: (...args) => startEncounterIntro(...args),
  });
const { closeDebugMenu, wireDebugMenu } = createDebugMenu({
  afterShipClassChange: () => {
    applyShipUpgrades();
    ship.speed = Math.min(ship.speed, ship.maxSpeed);
    if (session.currentPort) renderShipyard();
    if (document.getElementById("shipPanel").style.display === "grid")
      renderShipPanel();
  },
  applyDebugSettings,
  automationConfig,
  cargoCount,
  game,
  refreshDebugScene,
  releaseHelm: () => {
    keys.clear();
    input.x = input.y = input.power = 0;
  },
  resetDebugScene,
  runDebugEncounter,
  saveGameState,
  session,
  showMessage,
  storage,
});
wireDebugMenu();

const { closeChart, openChart, renderChart } = createChartScreen({
  WORLD,
  activeRumorLeads,
  buildVisibilityPolygon,
  chartedCities,
  exploredMask,
  game,
  getPortByName,
  isWorldPointExplored,
  mapLayer,
  mapTypography,
  merchantShips,
  merchantVisible,
  minimap,
  minimapCtx,
  minimapFog,
  minimapFogCtx,
  minimapWrap,
  objectiveFor,
  openTownDetails,
  planCourse,
  portsByName,
  punchCurrentVisibility,
  scenarioCharterPath,
  session,
  ship,
  wrapX,
});
// The waters startup paints: the widest view around the ship, and enough beyond
// it to sail for a while before more are needed.
const STARTUP_SHEET_MARGIN = 300;
function startupChartView(center = camera) {
  return chartView({
    camera: center,
    vw: view.vw,
    vh: view.vh,
    zoom: Math.min(MIN_ZOOM, camera.zoom),
    margin: STARTUP_SHEET_MARGIN,
  });
}
const { render, advanceHidden } = createWorldRendering({
  WORLD,
  activeLighthouses,
  automationConfig,
  // A broadside's recoil and a blow to the hull shake the view together.
  broadsideShakeOffset: (time) => {
    const broadside = broadsideShakeOffset(time);
    const blow = impactOffset(session.impact, time, reducedMotion.matches);
    return { x: broadside.x + blow.x, y: broadside.y + blow.y };
  },
  cachedShoals,
  camera,
  chartSpray,
  cloudShadows,
  compositor,
  ctx,
  currentStormArc,
  currentWeather,
  depthRendering,
  drawAnimatedRoughSeas,
  drawBroadsideLayer,
  drawDynamicTradeWorld,
  drawHarborLights,
  drawMerchantShip,
  drawNavigationalHazards,
  drawPortLabels,
  drawSceneLightWash,
  drawShip,
  drawTerrainDetails,
  updateTerrainDetails,
  drawWeatherEffects,
  effectDetail,
  encounters,
  game,
  harborBeacon,
  lightningFlashLevel,
  mapLayer,
  mapLayerScale,
  mapTypography,
  merchantShips,
  merchantVisible,
  minimap,
  minimapCtx,
  minimapWrap,
  mountainShadows,
  nearestWrappedX,
  paperRelief,
  playerShipLook,
  pointCurrentlyVisible,
  polygonPath,
  reducedMotion,
  renderChart,
  renderFog,
  sceneTimeOfDay,
  seaIce,
  seaRendering,
  seasonalWorldRendering,
  session,
  ship,
  shipDamageState,
  tiltShift,
  shipScreen,
  updateSeason,
  extendSheet,
  startupChartView,
  view,
  visibility,
  wakeSystem,
  worldCopiesNear,
});
mapButton.addEventListener("click", openChart);
new ResizeObserver(() => {
  if (minimapWrap.style.display === "grid") renderChart();
}).observe(minimap);
const { cancelTap } = wireMapPointer({
  WORLD,
  camera,
  canvas,
  claimDiscovery,
  discoveryAtPoint,
  minimap,
  minimapWrap,
  nearestFleetShip,
  // The goal's port is named on the chart even in uncharted water, so it
  // can be chosen there too, as in the harbor's destination list.
  nearestKnownPort: (x, y, radius) => {
    const known = nearestKnownPort(x, y, radius);
    if (known) return known;
    const goal = objectivePort();
    return goal &&
      Math.hypot(x - nearestWrappedX(goal.x, x), y - goal.y) < radius
      ? goal
      : null;
  },
  nearestVisibleMerchant,
  nearestWrappedX,
  openDiscoveryDetails,
  openFleetLedger,
  openTownDetails,
  openVesselDetails,
  renderChart,
  screenToWorld,
  session,
  setZoom,
  zoomLimits: ZOOM_LIMITS,
});
document.getElementById("closeMap").addEventListener("click", closeChart);
minimapWrap.addEventListener("click", (e) => {
  if (e.target === minimapWrap) closeChart();
});

const panelDismissActions = {
  portPanel: () => {
    departPort();
    canvas.focus({ preventScroll: true });
  },
  explorationPanel: closeExpeditionPanel,
  townPanel: closeTownDetails,
  ledgerPanel: () => document.getElementById("closeLedger").click(),
  shipPanel: () => document.getElementById("closeShip").click(),
  menuPanel: () =>
    document.getElementById("newGameConfirm").hidden
      ? document.getElementById("closeMenu").click()
      : setNewGameConfirm(false),
  vesselPanel: closeVesselDetails,
  reportPanel: closeIntelReport,
  combatReport: closeCombatReport,
  // A raider alongside must be answered: Escape closes an open outcome
  // tooltip but never waves the encounter away.
  combatPanel: () => {
    hideCombatTooltip();
    showMessage("The raiders are alongside · choose how to answer them.", 2.5);
  },
  // The voyage is over; only a new one leaves this screen.
  shipwreckPanel: () => {},
  leaderboardPanel: closeLeaderboard,
  discoveryPanel: closeDiscoveryDetails,
  minimapWrap: () => document.getElementById("closeMap").click(),
  debugMenu: closeDebugMenu,
  encounterIntro: finishEncounterIntro,
};
addEventListener(
  "keydown",
  (event) => {
    // The opening animation owns its Escape shortcut until it finishes.
    if (event.key !== "Escape" || event.defaultPrevented || mapOpening?.active)
      return;
    const panels = [
      ...document.querySelectorAll(
        Object.keys(panelDismissActions)
          .map((id) => `#${id}`)
          .join(","),
      ),
    ].filter((panel) => !panel.inert && panel.getClientRects().length > 0);
    // Higher stacking levels paint last; ties follow document order.
    panels.sort(
      (a, b) =>
        (Number(getComputedStyle(a).zIndex) || 0) -
        (Number(getComputedStyle(b).zIndex) || 0),
    );
    const panel = panels.at(-1);
    if (!panel) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    panelDismissActions[panel.id]();
  },
  { capture: true },
);

// M and L open (or close) the chart and the ledger from the keyboard, as
// their HUD buttons do. A key does nothing while a text field has focus or
// another panel holds the HUD inert.
const hudShortcutTargets = {
  chart: { panel: "minimapWrap", open: "mapButton", close: "closeMap" },
  ledger: { panel: "ledgerPanel", open: "ledgerButton", close: "closeLedger" },
};
addEventListener("keydown", (event) => {
  const target = hudShortcutTargets[hudShortcut(event)];
  if (!target || event.defaultPrevented || mapOpening?.active) return;
  if (encounters.active || session.broadside) return;
  if (event.target.closest?.("input, textarea, select, [contenteditable]"))
    return;
  const panel = document.getElementById(target.panel);
  const shown = !panel.hidden && panel.getClientRects().length > 0;
  const button = document.getElementById(shown ? target.close : target.open);
  if (
    !button ||
    button.disabled ||
    button.closest("[inert]") ||
    !button.getClientRects().length
  )
    return;
  event.preventDefault();
  button.click();
});

const restoredSavedGame = loadGameState();
if (!restoredSavedGame) {
  applyShipUpgrades();
  setWeatherForDay();
  processWorldEventsForDay();
}
buildVisibilityPolygon(true);
camera.x = ship.x;
camera.y = ship.y;
updateHud();
if (restoredSavedGame && session.gameStarted) {
  resumeSavedVoyage();
} else {
  beginGame();
}

// Capture the actual starting view so the cinematic lands on the same ship,
// chart, camera, and weather for both new games and restored voyages.
await yieldToBrowser();
// Paint the chart now that the ship's position and the day are known. Only
// the waters around the ship are needed to set sail; the rest of the sheet is
// painted during play and swapped in whole, as a new season's is. Automated
// runs paint all of it here, so their frames never depend on that timing.
await paintSheet(automationConfig ? null : startupChartView(), (fraction) =>
  showChartProgress(PLANNING_SHARE + fraction * (1 - PLANNING_SHARE)),
);
await yieldToBrowser();
// An opening that will not play draws the first view itself as it finishes;
// drawing it here as well would only delay that.
if (playMapOpening && !introSkipRequested && !reducedMotion.matches) {
  render();
  await yieldToBrowser();
}
mapOpeningSkip.removeEventListener("click", requestIntroSkip);
document.removeEventListener("keydown", handleEarlyIntroKey);
mapOpeningSkip.disabled = false;
mapOpeningStatus.hidden = true;
mapOpening = createMapOpening({
  source: canvas,
  overlay: document.getElementById("mapOpening"),
  scene: document.getElementById("mapOpeningScene"),
  skip: document.getElementById("skipMapOpening"),
  hud: document.getElementById("hud"),
  reducedMotion,
  onComplete() {
    if (!automationConfig)
      storage.setItem(MAP_OPENING_SEEN_KEY, MAP_OPENING_SEEN);
    keys.clear();
    last = performance.now();
    renderQuality.reset();
    render();
  },
});
addEventListener("resize", () => {
  if (!mapOpening.active) return;
  render();
  mapOpening.resize();
});

if ((introSkipRequested || !playMapOpening) && mapOpening.active)
  mapOpening.finish();

if (automationConfig) {
  mapOpening.finish();
  encounterAudio.setEnabled(false);
  for (const id of ["newGameButton", "saveGameButton", "loadGameButton"]) {
    document.getElementById(id).disabled = true;
  }
  session.automation = createGameAutomation(automationConfig, {
    game,
    ship,
    ports,
    world: WORLD,
    seaField,
    currentPort: () => session.currentPort,
    nearPort: () => session.nearPort,
    inCombat: () => Boolean(session.pendingCombat),
    inEncounter: () => Boolean(encounters.active),
    dock: openPort,
    depart: departPort,
    trade: tradeAtPort,
    accept: acceptContract,
    combat: chooseCombatAction,
    rest: grantShoreLeave,
    knownPort: (port) => port.home || isWorldPointExplored(port.x, port.y),
    estimateDays: (origin, name) =>
      portVoyageEstimate(origin, getPortByName(name)).days,
    offers: (port) =>
      game.activeContracts.length >= 3
        ? []
        : ensureContractOffers(port).filter(
            (offer) =>
              offer.destination &&
              !contractConflict(
                offer,
                game.activeContracts,
                game.factionCharter,
              ) &&
              cargoCount() + offer.cargoUnits <= game.holdMax,
          ),
    pricing: pricingOptions,
    legalStatus: legalStatusAt,
    sellPrice: sellPriceFor,
    marketGoods: (port) =>
      availableMarketGoods(
        game.regionalEconomy[port.name],
        productionChains,
        Object.keys(goods),
        port.industries,
      ),
    cargoCount,
    distance: (a, b) => wrappedDistance(a.x, a.y, b.x, b.y),
    course: (name) =>
      plotCourse(
        game.navigation,
        name,
        ports.map((port) => port.name),
      ),
    steer(angle, power) {
      keys.clear();
      input.x = Math.cos(angle);
      input.y = Math.sin(angle);
      input.power = power;
    },
    advance(dt, seconds) {
      view.automationTime = seconds + dt;
      advanceGameFrame(dt, dt);
    },
    refresh() {
      applyShipUpgrades();
      renderPortSystems();
      updateHud();
    },
    render() {
      render();
      animatePortPanels(performance.now(), view.automationTime * 1000);
    },
  });
  window.parchmentAutomation = session.automation;
}

if (!automationConfig) window.setInterval(saveGameState, 5000);
window.addEventListener("pagehide", saveGameState);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveGameState();
});
