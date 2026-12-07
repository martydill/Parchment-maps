import { automationOptions } from "./core/automation.js";
import {
  applyLivery,
  liveryColors,
  normalizeShipIdentity,
  recordBattle,
  recordDiscoveryLog,
  recordMilestone,
  recordPortCall,
  recordRaiderEvaded,
  recordStormWeathered,
  renameShip,
  shipHonorVisuals,
} from "./core/ship-identity.js";
import {
  isFoundering,
  normalizeShipwreckState,
  resolveShipwreck,
} from "./core/shipwreck.js";
import {
  AMMUNITION,
  broadsideGunCount,
  broadsideReadout,
  broadsideResult,
  createBroadsideState,
  nearestOpenWater,
  enemyBroadsideGuns,
  restoreBroadsideState,
  openingEnemyStation,
  sideAngle,
  stepBroadside,
} from "./core/broadside.js";
import { createGameAutomation } from "./automation.js";
import { NOTICE_PRIORITY, noticeKind } from "./core/notices.js";
import { createPassagePlanner } from "./core/passages.js";
import { crewReadiness, previewShoreLeave } from "./core/crew-readiness.js";
import { normalizeMarketNotes } from "./core/market-memory.js";
import {
  arriveVoyageReceipt,
  beginVoyageReceipt,
  normalizeVoyageLedger,
  recordVoyageEntry,
  voyageProfit,
} from "./core/voyage-ledger.js";
import {
  averageVoyageRoughness,
  createVoyageWeather,
  normalizeVoyageWeather,
  recordVoyageWeather,
} from "./core/voyage-weather.js";
import { harborSuggestion } from "./core/harbor-suggestion.js";
import { harborFoamObstacles } from "./core/obstacle-foam.js";
import { createCartographicRendering } from "./cartographic-rendering.js";
import { createPaperReliefRendering } from "./paper-relief-rendering.js";
import { inkRelief, paperLight } from "./core/paper-relief.js";
import { labelZoomOpacity } from "./core/cartography.js";
import { createSeasonalWorldRendering } from "./seasonal-world-rendering.js";
import { createChartSprayRendering } from "./chart-spray-rendering.js";
import { createSeaIceRendering } from "./sea-ice-rendering.js";
import { seaIceSpeed } from "./core/sea-ice.js";
import {
  seasonalAppearance,
  seasonalFishingBoats,
  seasonAtDay,
} from "./core/seasons.js";
import { terrainBiome } from "./core/terrain.js";
import { drawHarborPlate } from "./harbor-plate.js?v=5";
import { generateCityPlan, layoutCityLabels } from "./core/city-plan.js";
import {
  cityAnchorPoints,
  cityScreenBounds,
  drawCityPlate,
} from "./city-plan-rendering.js";
import { getHarborLayout } from "./harbor-layouts.js";
import {
  openPortWorkspace,
  refreshPortWorkspaces,
  readingPages,
  selectCollectionEntry,
} from "./ui/port-workspace.js?v=8";
import { createSeaRendering } from "./sea-rendering.js?v=11";
import {
  advanceEncounter,
  beginEncounter,
  createEncounterState,
  creatureEncounter,
  encounterCamera,
  encounterFrame,
} from "./core/encounters.js";
import { sampleCreatureAppearance } from "./core/seascape.js";
import { createAlphaPalette } from "./style-palette.js";
import {
  createRenderCadence,
  createRenderQuality,
  renderPixelRatio,
} from "./core/render-quality.js?v=1";
import {
  chartBakeScale,
  createAutoQualityTier,
  deviceStartupProfile,
  graphicsQualityProfile,
  normalizeAdaptiveResolution,
  normalizeWebglEffects,
  normalizeGraphicsSetting,
} from "./core/graphics-quality.js";
import {
  DEBUG_TOOLS_KEY,
  parseDebugSettings,
  resolveDebugToolsAccess,
  setDebugShipClass,
} from "./core/debug-settings.js";
import { createMistRendering } from "./mist-rendering.js";
import { createDepthRendering } from "./depth-rendering.js";
import { createSiteMarkerRendering } from "./site-marker-rendering.js";
import { createExplorationSampler } from "./exploration-mask.js";
import { updateElementProperty } from "./ui/dom.js";
import {
  drawNightAtmosphere,
  drawShipLanterns,
} from "./atmosphere-rendering.js?v=3";
import { MAX_LIGHTHOUSE_REACH } from "./core/seascape.js";
import { harborHasBeacon } from "./core/harbors.js";
import {
  collectTradingPostIncome,
  guardedShoalExposure,
  harborWorks,
  lighterageFee,
  normalizePortProjectState,
  portProjectsAt,
  projectBeacon,
  shipyardDemand,
  tradingPostPorts,
} from "./core/port-projects.js";
import {
  fortuneStanding,
  normalizeFortuneState,
  recordFortuneTier,
  resolveWarRaids,
  settleHarborUpkeep,
} from "./core/fortune.js";
import {
  GAME_NAME,
  PORT_NAMES,
  LAND_NAMES,
  FACTION_NAMES,
  merchantShipName,
  restoredMerchantShipName,
} from "./names.js";
import {
  clamp,
  nearestWrapped,
  normalizeAngle,
  wrap,
  wrappedDelta,
  wrappedDistance as calculateWrappedDistance,
} from "./core/math.js";
import {
  createWrappedPolygonLookup,
  expandPolygon,
  pointInWrappedPolygon,
  polygonCentroid,
  rayIntersectsBounds,
  raySegmentDistance,
} from "./core/geometry.js?v=3";
import {
  MAP_TILT_COS,
  unprojectMapPoint,
  visibleWorldCopies,
} from "./core/projection.js";
import { createRadialStamp } from "./radial-stamp.js";
import { anchorMapLabels } from "./core/label-layout.js?v=2";
import {
  edgeInwardVector,
  limitOutwardWind,
  isHelmKey,
  readSailingInput,
  recoverFromShallows,
  shipSpeedKnots,
  worldDistanceToLeagues,
  leaguesText,
} from "./core/sailing.js";
import {
  advanceEconomyState,
  buyPrice,
  createEconomyState,
  economyCondition as classifyEconomy,
  formatCrowns,
  sellPrice,
} from "./core/economy.js";
import {
  orientRoute as buildOrientedRoute,
  pathLength,
  pointAlongPath,
  routesFrom as findRoutesFrom,
  unwrapPath,
} from "./core/routes.js";
import {
  addNews as recordNews,
  cargoCount as countCargo,
  changeStanding as adjustStanding,
  createGameState,
  normalizeCampaignCounters,
} from "./core/state.js?v=3";
import {
  createMerchantScenario,
  legacyScenarioInProgress,
  LEGACY_SCENARIO,
  normalizeMerchantScenario,
  replaceRestrictedScenario,
  SCENARIO_LAW_COST,
  scenarioDailyTransfer,
  scenarioLawPriceMultiplier,
  scenarioShortagePriceMultiplier,
} from "./core/merchant-scenario.js";
import {
  createSaveData,
  parseSave,
  savedMapSeed as readSavedMapSeed,
  serializeSave,
} from "./core/persistence.js";
import {
  advanceClock,
  clockTimeOfDay,
  estimateVoyageDays,
  frameSubsteps,
  MAX_FRAME_SECONDS,
  dayCount,
  normalizeClock,
  watchesToDays,
  WATCH_SECONDS,
  WATCHES_PER_DAY,
} from "./core/voyage-time.js";
import { beginAtHomePort, recoverNavigablePosition } from "./core/startup.js";
import {
  ageCargo,
  bestCargoCompartment,
  cargoCompartmentCapacities,
  CARGO_COMPARTMENTS,
  cargoCondition,
  cargoLotDescription,
  cargoValueMultiplier,
  createCargoLot,
  grantCargo,
  normalizeCargoLot,
  normalizeCargoLots,
  resolveVoyageCargo,
  syncCargoCounts,
} from "./core/cargo.js";
import {
  ageWarehouseCargo,
  normalizeWarehouseState,
} from "./core/warehouses.js";
import {
  calculateShipIdentity,
  calculateShipStats,
  normalizeShipUpgradeState,
  SHIP_CLASSES,
  SHIP_UPGRADES,
  UPGRADE_SLOTS,
} from "./core/upgrades.js";
import {
  activeDiscoveryTrade,
  advanceDiscoveryConsequences,
  DISCOVERY_DISPOSITIONS,
  discoverySample,
  normalizeDiscoveryState,
  recordDiscovery,
  resolveDiscovery,
  seasonalSiteActive,
} from "./core/discoveries.js";
import {
  RUMOR_COST,
  createRumorLead,
  expireRumorLeads,
  normalizeRumorLeads,
  targetMatchesFaction,
} from "./core/rumors.js";
import {
  EXPLORATION_APPROACHES,
  expeditionConcluded,
  normalizeExplorationState,
  resolveExpedition,
} from "./core/exploration.js";
import {
  advanceCrises,
  applyCrisisAftermath,
  CRISIS_TEMPLATES,
  crisisAtPort,
  crisisEconomyModifiers,
  normalizeCrisisState,
  LIGHTHOUSE_CONDITIONS,
  portAftermath,
} from "./core/crises.js";
import {
  advanceFactionWars,
  buildTerritoryGrid,
  FACTION_WARS,
  normalizeFactionWarState,
  warClaims,
  warEconomyModifiers,
  warFronts,
  warsAtPort,
  warSettlementInfluence,
} from "./core/faction-wars.js";
import {
  applyComponentDamage,
  adjustedIntelCost,
  estimateVoyageReadiness,
  combatActionOdds,
  combatEnemyProfile,
  promisedContractReward,
  componentEfficiency,
  contractOutcome,
  factionPrivilege,
  fulfillObligationsAtPort,
  intelligenceFreshness,
  maybeCreateObligation,
  normalizeOperationsState,
  processObligations,
  processWages,
  resolveCombatAction,
  resolveVoyageOperations,
  routePlanEffects,
  SHIP_COMPONENTS,
  voyageProvisionStatus,
  weatherRoughness,
} from "./core/operations.js";
import { combatAftermath } from "./core/combat-aftermath.js";
import { shipDamageVisuals } from "./core/ship-damage.js";
import {
  advanceRegionalResources,
  availableMarketGoods,
  createRegionalState,
  dockingFee,
  normalizeRegionalState,
  portEvolution,
  regionalSummary,
  runRegionalIndustries,
} from "./core/regional.js";
import {
  chooseFactionCharter,
  factionLore,
  contractConflict,
  factionRivals,
} from "./core/factions.js";
import {
  buyPermit,
  canTrade,
  jurisdictionLaw,
  lawDetails,
  normalizeLegalState,
  resolveCustoms,
  tradeQuote,
} from "./core/jurisdictions.js";
import {
  contractCargoCount as countContractCargo,
  contractDeadline,
  contractOffersForPort,
  createContractOffer,
  deliveryScheduleConflict,
  isContractLapsed,
  nextContractDestination,
  createSurveyContractOffer,
  surveyContractProgress,
  surveyMatchingSites,
} from "./core/contracts.js";
import {
  bestTradeOpportunity as findBestTradeOpportunity,
  intelActionLabel,
  intelEffectText,
  upcomingEvents as findUpcomingEvents,
} from "./core/intelligence.js";
import { currentObjective } from "./core/guidance.js";
import {
  normalizeQuestState,
  recordQuestPort,
  updateQuestProgress,
} from "./core/quests.js";
import {
  addLeaderboardEntry,
  createLeaderboardEntry,
  createVoyageId,
  findLeaderboardRank,
  parseLeaderboard,
  serializeLeaderboard,
  voyageWorthRecording,
} from "./core/leaderboard.js";
import { renderLeaderboard } from "./ui/leaderboard-panel.js";
import {
  completeLegacyCapstone,
  continueLegacySandbox,
  legacyChecklist,
  legacyReadyForCapstone,
  LEGACY_PATHS,
  normalizeLegacyState,
} from "./core/legacies.js";
import {
  clearCourse,
  compassDirection,
  courseBearing,
  createCoursePlanner,
  normalizeNavigationState,
  plotCourse,
  routeGuidance,
  selectNearPort,
  shouldMoorOffPort,
} from "./core/navigation.js";
import { drawCourseLine } from "./course-rendering.js";
import {
  adjustSpecialistLoyalty,
  advanceOfficerAmbitions,
  normalizeSpecialistState,
  OFFICER_AMBITIONS,
  resolveOfficerAmbition,
  resolveSpecialistEvent,
  SPECIALIST_ROSTER,
  specialistCombatBonus,
  specialistCustomsRelief,
  specialistExplorationBonus,
  specialistPower,
  specialistRewardMultiplier,
  specialistVoyageModifiers,
  officerRequestNeedingAction,
} from "./core/specialists.js";
import {
  CREW_ROLES,
  crewVoyageModifiers,
  crewWeeklyWage,
  resolveCrewVoyageEvent,
  normalizeCrewState,
  resolveCrewIncident,
  woundCrewInBattle,
} from "./core/crew.js";
import {
  acceptRivalMerger,
  activeRivalRumors,
  advanceRivalDay,
  aidRival,
  answerRivalRumor,
  collectRivalDividends,
  describeRivalActivity,
  normalizeRivalState,
  recordPlayerCompetition,
  recordPlayerTrade,
  recordPlayerVoyage,
  recordRivalDelivery,
  recordRivalSighting,
  resolveRivalDuel,
  RIVAL_CAPTAINS,
  RUMOR_ANSWER_COST,
  rivalArcSummary,
  rivalDuelOdds,
  rivalForMerchant,
  rivalMergerCost,
  rivalPriceMultiplier,
  rivalRelationshipLabel,
  rivalShadowTarget,
  rivalSightings,
  tradeRivalIntelligence,
} from "./core/rivals.js";
import {
  assignRoute,
  clearFleetRoute,
  fleetLayUpSale,
  fleetRenderObject,
  loadDepartureCargo,
  normalizeFleetState,
  resolveFleetArrival,
  resumeFleetShip,
  runFleetDay,
  suggestRouteTemplates,
  updateFleetShip,
} from "./core/fleet.js";
import {
  currentAtPosition,
  hazardAhead,
  courseLegHazard,
  markHazardEncounter,
  normalizeMaritimeHazardState,
  resolveUnderwayHazard,
  roughSeaAtPosition,
  shoalAtPosition,
  shouldTriggerStorm,
  stormCycle,
} from "./core/maritime-hazards.js?v=2";
import {
  advanceRaider,
  createSeaRaidState,
  earlyRaidShelter,
  normalizeSeaRaidState,
  raidChance,
  rollRaiderStrength,
  spawnRaider,
} from "./core/sea-raiders.js";
import {
  directionalVisibilityRadius,
  localWeatherAtBearing,
  sampleWeatherFront,
} from "./core/weather.js";
import { stormArc, stormArcForStage } from "./core/storm-arc.js";
import {
  bioluminescentSeas,
  discoverySites,
  explorationSites,
  forests,
  goods,
  HOME_PORT,
  lands,
  mountains,
  ports,
  productionChains,
  roughSeas,
  seaRegionLabels,
  weatherPatterns,
  worldCurrents,
  worldMonsters,
  worldShoals,
} from "./world-data.js";
import { vesselBioluminescence } from "./core/bioluminescence.js";
import {
  createDistinctMapSeed,
  createMapTransform,
  moveUnreachablePointsToOpenWater,
  separateWrappedPoints,
} from "./core/map-generation.js";
import { generateWorldMap } from "./core/world-generation.js";
import { placeTitleCartouche } from "./core/chart-decor.js";
import {
  deferPastEarlyGrace,
  EARLY_GRACE_DAYS,
  gracefulCustomsClearance,
  inEarlyVoyageGrace,
  storylineOpen,
} from "./core/early-voyage.js";
import { createWakeSystem } from "./core/wake-crossings.js";
import {
  blockSeaEllipses,
  buildSeaField,
  findSeaPath,
  routeLaneAroundLand,
  segmentClear,
  smoothSeaPath,
} from "./core/navfield.js";
import {
  createMapRendering,
  createRoughSeaParticles,
  drawMerchantShip,
  drawSceneLightWash,
  drawShip,
  drawWeatherEffects,
  lightningFlashLevel,
  portAccentColor,
  wrappedCircleIntersectsViewport,
} from "./rendering.js?v=11";
import {
  nightSightLimit,
  normalizeTimeOfDay,
  sceneLighting,
} from "./core/lighting.js";
import {
  drawHarborBoats,
  drawSeasonalFishingBoat,
  createPortMiniatureCache,
  drawPortActivity,
  hasPortMiniature,
} from "./port-miniatures.js?v=6";
import { portArrivalFrame, PORT_ARRIVAL_DURATION } from "./core/port-scene.js";
import { planPortIllustration } from "./core/port-illustrations.js";
import {
  chartIsPannable,
  chartWorldPoint,
  panChart,
  recenterChart,
  renderChartPanel,
} from "./ui/chart-panel.js?v=10";
import { renderRivalDossier } from "./ui/rival-dossier.js";
import {
  configureUiPanels,
  openMarketGood,
  resetMarketSelection,
  openExploration,
  renderDiscoveryPanel,
  renderLedger,
  renderPortSystems,
  renderShipPanel,
  tradeAtPort,
  updateHud,
} from "./ui/panels.js?v=30";
import { closeExpeditionPanel } from "./ui/expedition-panel.js?v=2";
import { activateLedgerReport, activateSectionTabs } from "./ui/tabs.js?v=2";
import {
  briskPassageDays,
  configurePortPanels,
  passageDestinations,
  renderShipyard,
} from "./ui/port-panels.js?v=15";
import { createMapOpening } from "./map-opening.js";
import {
  MAP_OPENING_SEEN,
  MAP_OPENING_SEEN_KEY,
  shouldPlayMapOpening,
} from "./core/map-opening.js";
import { createCloudShadowRendering } from "./sunlight-rendering.js";
import { createWebglCompositor } from "./webgl-compositor.js";
import { createSafeStorage } from "./core/storage.js";
import { compositorGrade } from "./core/post-grade.js";
import { createAudioEngine } from "./audio-engine.js";
import {
  ambientMix,
  landSighting,
  musicIntensity,
  normalizeAudioSettings,
  portProximity,
  seasonalKey,
  stormWarningCue,
} from "./core/soundscape.js";

const automationConfig = automationOptions(window.location.search);
let automation = null;
let automationTime = 0;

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
let DPR = 1;
let renderQuality = createRenderQuality();
// At 60 FPS the 30 Hz soft layers share out display frames (see
// createRenderCadence): the sea surface and depth wash refresh on even render
// ticks; shallow caustics, sea glitter, and the fog on odd ones.
const fogCadence = createRenderCadence(1000 / 30, 2, 1);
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
const GRAPHICS_KEY = "parchment-maps-graphics";
const ADAPTIVE_RESOLUTION_KEY = "parchment-maps-adaptive-resolution";
const WEBGL_EFFECTS_KEY = "parchment-maps-webgl-effects";
let graphicsSetting = normalizeGraphicsSetting(storage.getItem(GRAPHICS_KEY));
let adaptiveResolution = normalizeAdaptiveResolution(
  storage.getItem(ADAPTIVE_RESOLUTION_KEY),
);
let detectedTier = startupProfile.initialTier;
let graphics = graphicsQualityProfile(graphicsSetting, detectedTier);
// GPU post-processing is its own toggle, independent of the quality tier.
let webglEffects = normalizeWebglEffects(storage.getItem(WEBGL_EFFECTS_KEY));
compositor.setEnabled(webglEffects);
const autoGraphicsTier = createAutoQualityTier({
  initialTier: startupProfile.initialTier,
});
// Opting in lets the frame-time controller lower resolution below the tier.
// Otherwise Auto adjusts effects while keeping the full-resolution target.
function resolutionQuality() {
  return adaptiveResolution
    ? Math.min(renderQuality.quality, graphics.resolutionScale)
    : graphicsQualityProfile(graphicsSetting).resolutionScale;
}
// Same shape for the sea renderers' continuous detail stride.
function effectDetail() {
  return adaptiveResolution
    ? Math.min(graphics.detail, renderQuality.quality)
    : graphics.detail;
}
function applyGraphicsProfile() {
  graphics = graphicsQualityProfile(graphicsSetting, detectedTier);
  resize();
  fogCadence.reset();
  updateGraphicsStatus();
}
function setGraphicsSetting(next) {
  graphicsSetting = normalizeGraphicsSetting(next);
  if (!automationConfig) storage.setItem(GRAPHICS_KEY, graphicsSetting);
  autoGraphicsTier.reset();
  applyGraphicsProfile();
}
let mapOpening = null;
const MAP_SEED_KEY = "parchment-maps-map-seed";
const SAVE_KEY = "parchment-maps-save";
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

function transformWorldData() {
  const generated = generateWorldMap(lands, mapTransform, {
    anchorages: [
      {
        land: LAND_NAMES.orravelle,
        x: HOME_PORT.spawnX,
        y: HOME_PORT.spawnY,
        radius: 45,
      },
    ],
  });
  const mapPoint = generated.point;
  const mapRecord = (record, regionName) => {
    const mapped = mapPoint(record.x, record.y, regionName);
    record.x = mapped.x;
    record.y = mapped.y;
  };
  const mapTuple = (tuple, scaleSize = true) => {
    const mapped = mapPoint(tuple[0], tuple[1]);
    tuple[0] = mapped.x;
    tuple[1] = mapped.y;
    if (scaleSize && typeof tuple[2] === "number")
      tuple[2] = mapTransform.averageLength(tuple[2]);
  };

  lands.forEach((land, index) => {
    land.poly = generated.lands[index].poly;
  });
  const openWaterAt = (x, y) =>
    !lands.some((land) => pointInWrappedPolygon(x, y, land.poly, WORLD.w));
  for (const port of ports) mapRecord(port, port.land);
  separateWrappedPoints(ports, {
    width: WORLD.w,
    height: WORLD.h,
    minDistance: 150,
    margin: 90,
    locked: (port) => port.home,
  });
  moveUnreachablePointsToOpenWater(ports, {
    isOpen: openWaterAt,
    width: WORLD.w,
    maxReach: 70,
    searchRadius: 460,
    locked: (port) => port.home,
  });
  for (const site of discoverySites) mapRecord(site);
  for (const site of explorationSites) mapRecord(site, site.land);
  for (const tuple of forests) mapTuple(tuple);
  for (const tuple of mountains) mapTuple(tuple);
  for (const tuple of worldShoals) {
    mapTuple(tuple, false);
    tuple[2] = mapTransform.horizontalLength(tuple[2]);
    tuple[3] = mapTransform.verticalLength(tuple[3]);
  }
  for (const tuple of worldCurrents) mapTuple(tuple, false);
  for (const tuple of worldMonsters) mapTuple(tuple, false);
  for (const tuple of seaRegionLabels) {
    const mapped = mapPoint(tuple[1], tuple[2]);
    tuple[1] = mapped.x;
    tuple[2] = mapped.y;
  }
  for (const sea of roughSeas) {
    mapRecord(sea);
    sea.rx = mapTransform.horizontalLength(sea.rx);
    sea.ry = mapTransform.verticalLength(sea.ry);
  }
  for (const sea of bioluminescentSeas) {
    mapRecord(sea);
    sea.rx = mapTransform.horizontalLength(sea.rx);
    sea.ry = mapTransform.verticalLength(sea.ry);
  }
  const spawn = mapPoint(
    HOME_PORT.spawnX,
    HOME_PORT.spawnY,
    LAND_NAMES.orravelle,
  );
  mapRecord(HOME_PORT, LAND_NAMES.orravelle);
  HOME_PORT.spawnX = spawn.x;
  HOME_PORT.spawnY = spawn.y;

  return mapPoint;
}

const mapWorldPoint = transformWorldData();
// Each startup phase below costs up to a second on a phone; pausing between
// them keeps the opening screen painting and "Skip intro" responsive.
await yieldToBrowser();
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 1.5;
const ZOOM_STEP = 1.12;
let vw = 0,
  vh = 0,
  vignetteGradient = null;
const camera = { x: 0, y: 0, zoom: 1 };
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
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
let gameStarted = false;
let nearPort = null;
// How far ahead of the hull's centre (in world units) the bow is checked for
// land; about half of the drawn bow, so narrow channels stay navigable.
const SHIP_BOW_CLEARANCE = 14;
let nearExplorationSite = null;
let nearDiscovery = null;
let currentPort = null;
// A ship within this many world units of a harbor can dock; once in range it
// stays in range until it passes the wider release radius.
const DOCK_RADIUS = 78;
const DOCK_RELEASE_RADIUS = 104;
let selectedTown = null;
let messageTimer = 0;
// A notice that must not be lost under the message raised by the same action
// (shore leave, docking, a dawn at sea). It shows once the current one ends.
// Notices waiting for the one on screen to finish (see showMessage).
const queuedNotices = [];
const MAX_QUEUED_NOTICES = 3;
const NOTICE_HOLD_MS = 1500;
let messageShownAt = -Infinity;
let edgeRecoveryActive = false;
let edgeMessageCooldown = 0;
let pendingCombat = null;
let combatFocus = null;
let combatInertElements = [];
let combatTooltipOption = null;
let combatTooltipPinned = false;
let pendingEncounterCombat = null;
// The live broadside duel is transient presentation and simulation state; a
// save taken mid-fight keeps the pursuing raider, so a reload resumes the chase.
let broadside = null;
let broadsideFx = [];
let broadsideShake = 0;
const broadsideQueue = { fire: null, ammo: null, strike: false };
const encounters = createEncounterState();
const encounterOverlay = document.getElementById("encounterIntro");
let encounterFocus = null;
let encounterInertElements = [];
let encounterAudio = null;
let encounterAudioGain = null;
let encounterDrums = [];
let encounterSoundEnabled = true;
// Synthesized soundscape: ambience, seasonal score, and one-shot cues.
const AUDIO_KEY = "parchment-maps-audio";
let audioSettings = normalizeAudioSettings(
  automationConfig ? { enabled: false } : storage.getItem(AUDIO_KEY),
);
const soundscape = createAudioEngine({ settings: audioSettings });
let soundscapeRefresh = 0;
let landSightingState = {};
let lastStormStage = null;
let lastSquallAhead = false;
function playCue(name, options) {
  return soundscape.play(name, options);
}
let debugWeather = null;
let debugTimeOfDay = null;
let debugStormArc = null;
let debugSeasonDay = null;
let seasonalDay;
const seasonalPortStyles = new Map();
function portSeason(port) {
  const day = debugSeasonDay ?? game.day;
  if (seasonalDay !== day) {
    seasonalDay = day;
    seasonalPortStyles.clear();
  }
  const biome = terrainBiome(port.land);
  if (!seasonalPortStyles.has(biome))
    seasonalPortStyles.set(biome, seasonalAppearance(day, biome));
  return seasonalPortStyles.get(biome);
}
let debugPaused = false;
let debugPreviewPanels = [];
let suppressSaving = false;
// The saved chart while it is still being decoded; null once it is painted.
let pendingExploredMap = null;
// A save this version cannot read (damaged, or written by a newer version)
// is copied here before the new game's autosave replaces it.
const SAVE_BACKUP_KEY = "parchment-maps-save-unreadable";
let unreadableSaveKept = false;

// Visual-only ship damage presets for the debug menu. They never touch the
// persisted operations state. Debug preferences are stored separately from
// the game save.
const DEBUG_DAMAGE_PRESETS = {
  sound: {
    label: "Sound · 100%",
    components: {
      hull: 100,
      rigging: 100,
      rudder: 100,
      fittings: 100,
      weapons: 100,
    },
  },
  frayed: {
    label: "Fraying sails · rigging 45%",
    components: {
      hull: 100,
      rigging: 45,
      rudder: 95,
      fittings: 100,
      weapons: 95,
    },
  },
  worn: {
    label: "Worn hull · 55%",
    components: {
      hull: 55,
      rigging: 70,
      rudder: 80,
      fittings: 85,
      weapons: 80,
    },
  },
  holed: {
    label: "Holed & listing · hull 25%",
    components: {
      hull: 25,
      rigging: 40,
      rudder: 60,
      fittings: 70,
      weapons: 55,
    },
  },
  critical: {
    label: "Critical · holed & smoking · 6%",
    components: { hull: 6, rigging: 14, rudder: 45, fittings: 60, weapons: 40 },
  },
  patched: {
    label: "Freshly patched · new canvas on sound planking",
    components: {
      hull: 100,
      rigging: 100,
      rudder: 100,
      fittings: 100,
      weapons: 100,
    },
    patchedToday: true,
  },
};
let debugDamagePreset = null;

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
const visibility = {
  eyeHeightM: 12,
  worldUnitsPerKm: 20,
  horizonKm: 3.57 * Math.sqrt(12),
  radius: 0,
  polygon: [],
  visualPolygon: [],
  visualTime: 0,
  terrainPolygon: [],
  nearShoreLandIndices: [],
  rays: 192,
  lastX: Infinity,
  lastY: Infinity,
  lastRadius: -1,
  revealCooldown: 0,
};
let weatherFrontProgress = -1;
let weatherFront;
function sceneTimeOfDay() {
  return debugTimeOfDay ?? game.timeOfDay;
}
function getInterpolatedWeather() {
  if (debugWeather) return debugWeather;
  const weatherInterval = 1050;
  const progress =
    ((game.day - 1) * 620 + game.voyageDistance) / weatherInterval;
  if (progress !== weatherFrontProgress) {
    weatherFront = sampleWeatherFront(weatherPatterns, progress);
    weatherFrontProgress = progress;
  }
  const idx1 = Math.floor(progress) % weatherPatterns.length;
  const idx2 = (idx1 + 1) % weatherPatterns.length;
  const t = progress % 1;
  const smoothT = (1 - Math.cos(t * Math.PI)) / 2;

  const w1 = weatherPatterns[idx1];
  const w2 = weatherPatterns[idx2];

  return {
    name: t < 0.5 ? w1.name : w2.name,
    visibilityKm:
      w1.visibilityKm + (w2.visibilityKm - w1.visibilityKm) * smoothT,
    roughness: w1.roughness + (w2.roughness - w1.roughness) * smoothT,
    front: weatherFront,
  };
}
function setWeatherForDay() {
  const weather = getInterpolatedWeather();
  game.weatherName = weather.name;
  game.weatherVisibilityKm = weather.visibilityKm;
  visibility.lastRadius = -1;
}
function weatherInSeaZone(baseWeather, position = ship) {
  if (debugWeather) return baseWeather;
  const sea = roughSeaAtPosition(position, roughSeas, WORLD.w);
  if (!sea) return baseWeather;
  return {
    ...baseWeather,
    name: sea.exposure > 0.4 ? "Squall waters" : baseWeather.name,
    roughness: clamp(
      baseWeather.roughness + sea.exposure * sea.strength * 0.55,
      0,
      1,
    ),
    visibilityKm: Math.max(
      2,
      baseWeather.visibilityKm * (1 - sea.exposure * 0.55),
    ),
  };
}
function currentVisibilityKm(angle = ship.angle) {
  const weather = currentWeather(angle);
  return nightSightLimit(
    sceneLighting(sceneTimeOfDay(), weather.roughness, game.day),
    weather.visibilityKm,
  );
}
function currentWeather(angle = ship.angle) {
  if (debugWeather) return debugWeather;
  return localWeatherAtBearing({
    baseWeather: weatherInSeaZone(getInterpolatedWeather()),
    position: ship,
    angle,
    day: game.day,
    voyageDistance: game.voyageDistance,
    horizonKm: visibility.horizonKm,
  });
}

// The storm narrative arc: sky grades, swell, birds, crew, lightning cadence,
// and the golden break with its rainbow. Derived purely from the weather
// front, so it needs no state of its own.
function currentStormArc() {
  if (debugStormArc) return debugStormArc;
  const weather = getInterpolatedWeather();
  return stormArc({ front: weather.front, roughness: weather.roughness });
}

const ARC_STAGE_PHRASES = {
  gathering: " · sky darkening",
  brewing: " · swell building · gulls gone quiet",
  tempest: " · all hands scrambling",
  breaking: " · breaking gold",
  afterglow: " · rainbow over the wake",
};
function stormArcPhrase() {
  return ARC_STAGE_PHRASES[currentStormArc().stage] || "";
}

function seamanshipBonus() {
  return specialistExplorationBonus(game.specialists) / 4;
}

function localCurrent(position = ship) {
  return currentAtPosition(position, worldCurrents, WORLD.w);
}
// Below this hull condition the sea warning tells the captain she may sink.
const HULL_CRITICAL = 20;

// A combat result is applied while the encounter dialog is still open, so the
// loss is settled once the dialog has closed.
let pendingShipwreckCause = null;
function settlePendingShipwreck() {
  // A sinking ship's after-action report is read first; closing it settles
  // the loss.
  if (combatReportOpen()) return;
  const cause = pendingShipwreckCause;
  pendingShipwreckCause = null;
  if (cause) checkFlagshipFoundering(cause);
}

// A flagship whose hull is gone founders. The captain takes command of the
// soundest fleet vessel, or, with none left, the voyage ends.
function checkFlagshipFoundering(cause) {
  if (game.shipwreck || !isFoundering(game.operations)) return false;
  const result = resolveShipwreck(game, { day: game.day, cause });
  syncCargoCounts(game, goods);
  ship.speed = 0;
  ship.trail = [];
  if (result.ended) {
    addNews(`${result.lost} foundered`, cause);
    recordVoyageOnLeaderboard("foundered");
    hideMessage();
    showShipwreck();
    saveGameState();
    return true;
  }
  const port = result.replacement.port
    ? ports.find((entry) => entry.name === result.replacement.port)
    : null;
  const target = port
    ? { x: port.spawnX, y: port.spawnY }
    : { x: result.replacement.x, y: result.replacement.y };
  const position = recoverNavigablePosition({
    position: target,
    fallback: { x: HOME_PORT.spawnX, y: HOME_PORT.spawnY },
    isBlocked: onLand,
    wrapX,
  });
  ship.x = position.x;
  ship.y = position.y;
  camera.x = ship.x;
  camera.y = ship.y;
  applyShipUpgrades();
  addNews(
    `${result.lost} foundered`,
    `${cause} Her cargo went down with her. The crew took to the boats and you hoisted your flag aboard the ${result.replacement.name}.`,
  );
  showMessage(
    `SHIP LOST · ${result.lost} foundered. You now command the ${result.replacement.name}.`,
    7,
  );
  updateHud();
  saveGameState();
  return true;
}

// The hall of fame outlives every voyage, so it keeps its own storage key.
const LEADERBOARD_KEY = "parchment-maps-leaderboard";
function readLeaderboard() {
  return parseLeaderboard(storage.getItem(LEADERBOARD_KEY));
}

// Enter (or update) the current voyage on the hall of fame. Automated runs
// never touch the player's board.
function recordVoyageOnLeaderboard(outcome) {
  if (automationConfig || !voyageWorthRecording(game)) return null;
  const entry = createLeaderboardEntry(game, {
    outcome,
    endedAt: new Date().toISOString().slice(0, 10),
  });
  const result = addLeaderboardEntry(readLeaderboard(), entry);
  if (!storage.setItem(LEADERBOARD_KEY, serializeLeaderboard(result.board)))
    console.warn("Unable to save the hall of fame.");
  return result;
}

function openLeaderboard() {
  renderLeaderboard(
    document.getElementById("leaderboardList"),
    readLeaderboard(),
    {
      highlightId: game.voyageId,
    },
  );
  document.getElementById("leaderboardPanel").style.display = "grid";
  document.getElementById("closeLeaderboard").focus({ preventScroll: true });
}
function closeLeaderboard() {
  document.getElementById("leaderboardPanel").style.display = "none";
  document.getElementById("leaderboardButton")?.focus({ preventScroll: true });
}

// A legacy fulfilled ends the campaign proper, so it earns its entry.
function completeLegacyCapstoneAndRecord(target) {
  const result = completeLegacyCapstone(target);
  if (result.ok) {
    const placed = recordVoyageOnLeaderboard("legacy");
    if (placed?.rank)
      addNews(
        "Entered in the Hall of Fame",
        `Your voyage ranks #${placed.rank} with ${placed.entry.renown.toLocaleString()} renown.`,
      );
  }
  return result;
}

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
    : "Your voyage did not place among the best recorded.";
  renderLeaderboard(document.getElementById("shipwreckLeaderboard"), board, {
    highlightId: game.voyageId,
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

function applyShipUpgrades() {
  game.shipUpgrades = normalizeShipUpgradeState(game.shipUpgrades);
  const stats = operationalShipStats();
  game.holdMax = stats.holdMax;
  ship.maxSpeed = stats.maxSpeed;
  ship.accel = stats.accel;
  ship.turnRate = stats.turnRate;
  visibility.eyeHeightM = stats.visibilityHeightM;
  visibility.horizonKm = 3.57 * Math.sqrt(visibility.eyeHeightM);
  visibility.lastRadius = -1;
  return stats;
}

function operationalShipStats() {
  const stats = calculateShipStats(game.shipUpgrades);
  const components = game.operations.components;
  const rigging = componentEfficiency(components.rigging);
  const rudder = componentEfficiency(components.rudder);
  const hull = componentEfficiency(components.hull);
  stats.maxSpeed *= rigging;
  stats.accel *= Math.min(rigging, hull);
  stats.turnRate *= rudder;
  stats.stormResistance *= hull;
  stats.defense *= componentEfficiency(components.weapons);
  return stats;
}

// The player vessel's damage state at sea: torn sails, list, splinters,
// smoke, and fresh repair patches all read from the modeled components. A
// debug-menu preset overrides the read without touching the saved state.
function shipDamageState() {
  if (debugDamagePreset) {
    return shipDamageVisuals(
      {
        components: debugDamagePreset.components,
        patchedDay: debugDamagePreset.patchedToday ? game.day : 0,
      },
      { seed: 0, day: game.day },
    );
  }
  return shipDamageVisuals(game.operations, { seed: 0, day: game.day });
}

// The wear, stores and crew strain of the passage so far, priced as docking
// will settle them. Pure: the HUD previews it at sea without changing state.
function passageWear(distance, watches) {
  const routePlan = routePlanEffects(game.operations.routePlan);
  const stats = operationalShipStats();
  const crewModifiers = crewVoyageModifiers(game.operations.crew);
  stats.stormResistance *= crewModifiers.stormResistance;
  stats.defense += crewModifiers.defense;
  // Wear reflects the whole passage, not the weather over the harbor.
  const roughness = weatherRoughness(
    {
      roughness: averageVoyageRoughness(
        game.voyageWeather,
        currentWeather().roughness,
      ),
    },
    stats.stormResistance,
  );
  const specialistModifiers = specialistVoyageModifiers(game.specialists);
  const operations = resolveVoyageOperations(game.operations, {
    distance: distance * specialistModifiers.distanceMultiplier,
    watches,
    roughness,
    routePlan: routePlan.id,
    stats: {
      ...stats,
      provisionMultiplier: specialistModifiers.provisionMultiplier,
      crewProvisionMultiplier: crewModifiers.provisionMultiplier,
      damageMultiplier: specialistModifiers.damageMultiplier,
      moraleLossMultiplier: specialistModifiers.moraleLossMultiplier,
    },
  });
  return { operations, roughness };
}

// Docking settles a passage only past this distance, so a ship that weighs
// anchor and returns pays no voyage costs.
const PASSAGE_SETTLE_DISTANCE = 35;

// Hull as it will stand on arrival, once the passage's wear is settled, so the
// sea HUD does not read healthier than the ship will be at the quay. Sampled a
// few times a second: the projection changes only with distance and weather.
const PASSAGE_HULL_SAMPLE_MS = 400;
let passageHullSample = { at: -Infinity, hull: null };
function projectedPassageHull() {
  if (
    currentPort ||
    game.departedFromPort === null ||
    game.voyageDistance <= PASSAGE_SETTLE_DISTANCE
  )
    return null;
  const now = performance.now();
  if (now - passageHullSample.at < PASSAGE_HULL_SAMPLE_MS)
    return passageHullSample.hull;
  const { operations } = passageWear(
    game.voyageDistance,
    settledVoyageWatches(),
  );
  passageHullSample = { at: now, hull: operations.operations.components.hull };
  return passageHullSample.hull;
}

// Hull percentage for the sea HUD, honoring any debug damage override.
function hullConditionReadout() {
  if (debugDamagePreset) return debugDamagePreset.components.hull;
  // During a duel, show the hull as it will stand once the damage taken so
  // far is applied (broadsideResult subtracts the points lost).
  const duelLoss = broadside
    ? Math.max(0, Math.round(broadside.player.maxHull - broadside.player.hull))
    : 0;
  // At sea, include the wear the passage will settle on arrival.
  const hull =
    projectedPassageHull() ?? (Number(game.operations.components?.hull) || 0);
  return Math.round(Math.max(0, Math.min(100, hull - duelLoss)));
}

function activeShipClass() {
  return SHIP_CLASSES[game.shipUpgrades.activeClass];
}

function cargoCapacities() {
  return cargoCompartmentCapacities(game.holdMax, {
    concealedLocker: game.shipUpgrades.equipped.cargo === "smugglers-lockers",
  });
}

const contractRoutes = {
  [PORT_NAMES.orvessaQuay]: [
    PORT_NAMES.narthkel,
    PORT_NAMES.mirelune,
    PORT_NAMES.drazhOvek,
  ],
  [PORT_NAMES.narthkel]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.velquorin,
    PORT_NAMES.mirelune,
  ],
  [PORT_NAMES.velquorin]: [
    PORT_NAMES.narthkel,
    PORT_NAMES.mirravel,
    PORT_NAMES.orvessaQuay,
  ],
  [PORT_NAMES.mirravel]: [
    PORT_NAMES.velquorin,
    PORT_NAMES.kavrenQuay,
    PORT_NAMES.drazhOvek,
  ],
  [PORT_NAMES.drazhOvek]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.kavrenQuay,
    PORT_NAMES.thrymmor,
  ],
  [PORT_NAMES.thrymmor]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.mirelune,
    PORT_NAMES.drazhOvek,
  ],
  [PORT_NAMES.mirelune]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.thrymmor,
    PORT_NAMES.narthkel,
  ],
  [PORT_NAMES.kavrenQuay]: [
    PORT_NAMES.mirravel,
    PORT_NAMES.drazhOvek,
    PORT_NAMES.orvessaQuay,
  ],
};

Object.assign(contractRoutes, {
  [PORT_NAMES.veyrgloam]: [
    PORT_NAMES.orvessaQuay,
    PORT_NAMES.cindervaleStrand,
    PORT_NAMES.orrasanctAnchorage,
  ],
  [PORT_NAMES.cindervaleStrand]: [
    PORT_NAMES.veyrgloam,
    PORT_NAMES.heliovar,
    PORT_NAMES.orrasanctAnchorage,
  ],
  [PORT_NAMES.heliovar]: [
    PORT_NAMES.cindervaleStrand,
    PORT_NAMES.pearlveinBay,
    PORT_NAMES.orrasanctAnchorage,
  ],
  [PORT_NAMES.pearlveinBay]: [
    PORT_NAMES.heliovar,
    PORT_NAMES.starrynFall,
    PORT_NAMES.kavrelHaven,
  ],
  [PORT_NAMES.starrynFall]: [
    PORT_NAMES.pearlveinBay,
    PORT_NAMES.meridQasryn,
    PORT_NAMES.kavrelHaven,
  ],
  [PORT_NAMES.meridQasryn]: [
    PORT_NAMES.starrynFall,
    PORT_NAMES.aetherreach,
    PORT_NAMES.stormholden,
  ],
  [PORT_NAMES.aetherreach]: [
    PORT_NAMES.meridQasryn,
    PORT_NAMES.vesperport,
    PORT_NAMES.veyrgloam,
  ],
  [PORT_NAMES.vesperport]: [
    PORT_NAMES.aetherreach,
    PORT_NAMES.eoswatch,
    PORT_NAMES.ossuwhale,
  ],
  [PORT_NAMES.eoswatch]: [
    PORT_NAMES.vesperport,
    PORT_NAMES.mirelune,
    PORT_NAMES.crimsonharrow,
  ],
  [PORT_NAMES.crimsonharrow]: [
    PORT_NAMES.orrasanctAnchorage,
    PORT_NAMES.pearlspirel,
    PORT_NAMES.eoswatch,
  ],
  [PORT_NAMES.pearlspirel]: [
    PORT_NAMES.crimsonharrow,
    PORT_NAMES.verdigate,
    PORT_NAMES.kavrenQuay,
  ],
  [PORT_NAMES.verdigate]: [
    PORT_NAMES.pearlspirel,
    PORT_NAMES.cloudhollow,
    PORT_NAMES.kavrelHaven,
  ],
  [PORT_NAMES.cloudhollow]: [
    PORT_NAMES.verdigate,
    PORT_NAMES.stormholden,
    PORT_NAMES.kavrelHaven,
  ],
  [PORT_NAMES.stormholden]: [
    PORT_NAMES.cloudhollow,
    PORT_NAMES.ossuwhale,
    PORT_NAMES.meridQasryn,
  ],
  [PORT_NAMES.ossuwhale]: [
    PORT_NAMES.stormholden,
    PORT_NAMES.vesperport,
    PORT_NAMES.cloudhollow,
  ],
  [PORT_NAMES.orrasanctAnchorage]: [
    PORT_NAMES.cindervaleStrand,
    PORT_NAMES.heliovar,
    PORT_NAMES.crimsonharrow,
  ],
  [PORT_NAMES.kavrelHaven]: [
    PORT_NAMES.pearlveinBay,
    PORT_NAMES.starrynFall,
    PORT_NAMES.verdigate,
  ],
});
const contractCargoNames = [
  "sealed guild ledgers",
  "naval fittings",
  "healing tinctures",
  "court dispatches",
  "survey instruments",
  "temple reliquaries",
  "minted trade bars",
  "weatherproof sailcloth",
];
// The Merchant Prince shortage. Its port, good and text come from the
// seeded scenario (game.scenario); only its progress is saved here.
const worldEvents = {
  shortage: { active: false, startDay: 0 },
};
function scenario() {
  return game.scenario || LEGACY_SCENARIO;
}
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

const eventTemplates = {
  loomStrike: {
    title: "Silver Loom Strike",
    port: PORT_NAMES.velquorin,
    good: "silk",
    duration: 5,
    priceMultiplier: 1.48,
    productionDelta: -1.7,
    consumptionDelta: 0,
    stockDelta: -7,
    faction: FACTION_NAMES.silverLoomConsortium,
    factionShift: 6,
    routeName: "The Moonroad",
    routeRisk: "Severe delays",
    forecast:
      "Loom masters are quietly stockpiling silver thread. A coordinated stoppage is likely.",
    description:
      "The Silver Loom Consortium has halted the starweave houses. Silk production has collapsed and Moonroad cargo is delayed.",
  },
  spiceAuction: {
    title: "Great Pearl Senate Spice Auction",
    port: PORT_NAMES.mirravel,
    good: "spice",
    duration: 4,
    priceMultiplier: 0.72,
    productionDelta: 1.4,
    consumptionDelta: 0,
    stockDelta: 15,
    faction: FACTION_NAMES.pearlSenate,
    factionShift: 5,
    routeName: "The Whispering Cut",
    routeRisk: "Crowded but safe",
    forecast:
      "Warehouse clerks report that three spice fleets will arrive together under Senate protection.",
    description: `Three moonspice fleets have reached ${PORT_NAMES.mirravel} at once. Warehouses are overflowing and export prices have fallen.`,
  },
  marchMobilization: {
    title: `${PORT_NAMES.narthkel} Mobilization`,
    port: PORT_NAMES.narthkel,
    good: "iron",
    duration: 6,
    priceMultiplier: 1.36,
    productionDelta: 0,
    consumptionDelta: 1.5,
    stockDelta: -8,
    faction: FACTION_NAMES.blackHammerCompact,
    factionShift: 7,
    routeName: "The Northern Packet",
    routeRisk: "Naval inspections",
    forecast:
      "The Seven Captains are buying weapons through intermediaries and calling veteran crews back to service.",
    description: `${PORT_NAMES.narthkel} has begun a naval mobilization. Armorers consume iron rapidly and every Northern Packet faces inspection.`,
  },
  tunnelCollapse: {
    title: `${PORT_NAMES.drazhOvek} Deep-Tunnel Collapse`,
    port: PORT_NAMES.drazhOvek,
    good: "iron",
    duration: 6,
    priceMultiplier: 1.55,
    productionDelta: -1.9,
    consumptionDelta: 0,
    stockDelta: -11,
    faction: FACTION_NAMES.deepDelversUnion,
    factionShift: 8,
    routeName: "The Amber Run",
    routeRisk: "Unreliable supply",
    forecast:
      "Delvers whisper of groaning supports beneath the western galleries. Mine output may soon be interrupted.",
    description: `A deep gallery has collapsed beneath ${PORT_NAMES.drazhOvek}. Iron output is sharply reduced while the Delvers demand safety concessions.`,
  },
  courtSeason: {
    title: "Kingfisher Court Season",
    port: PORT_NAMES.kavrenQuay,
    good: "silk",
    duration: 5,
    priceMultiplier: 1.38,
    productionDelta: 0,
    consumptionDelta: 1.35,
    stockDelta: -6,
    faction: "Velvet Circle",
    factionShift: 6,
    routeName: "Court Packet",
    routeRisk: "Low · Heavy traffic",
    forecast:
      "Court tailors are reserving berths and extending unusual amounts of credit for starweave silk.",
    description:
      "The ducal court season has opened. Fashion houses are consuming silk at extravagant rates and luxury berths are crowded.",
  },
  fenEmbargo: {
    title: `${PORT_NAMES.mirelune} Customs Embargo`,
    port: PORT_NAMES.mirelune,
    good: "spice",
    duration: 5,
    priceMultiplier: 1.42,
    productionDelta: 0,
    consumptionDelta: 1.1,
    stockDelta: -5,
    faction: "Reedboat Families",
    factionShift: 6,
    routeName: "Fenwater Run",
    routeRisk: "Customs seizures",
    forecast:
      "Reedboat elders are meeting behind closed doors over foreign warehouse leases and untaxed spice cargo.",
    description: `${PORT_NAMES.mirelune} has imposed emergency customs restrictions. Moonspice is scarce and captains risk cargo seizures.`,
  },
};

const merchantRoutePaths = [
  {
    a: PORT_NAMES.orvessaQuay,
    b: PORT_NAMES.narthkel,
    points: [
      [650, 485],
      [760, 430],
      [880, 385],
      [1000, 360],
    ],
  },
  {
    a: PORT_NAMES.narthkel,
    b: PORT_NAMES.velquorin,
    points: [
      [1000, 360],
      [1180, 405],
      [1360, 455],
      [1545, 470],
    ],
  },
  {
    a: PORT_NAMES.velquorin,
    b: PORT_NAMES.mirravel,
    points: [
      [1545, 470],
      [1710, 535],
      [1870, 650],
      [2000, 765],
    ],
  },
  {
    a: PORT_NAMES.mirravel,
    b: PORT_NAMES.kavrenQuay,
    points: [
      [2000, 765],
      [2070, 875],
      [2035, 1000],
      [1950, 1105],
    ],
  },
  {
    a: PORT_NAMES.kavrenQuay,
    b: PORT_NAMES.drazhOvek,
    points: [
      [1950, 1105],
      [1800, 1175],
      [1615, 1225],
      [1450, 1185],
    ],
  },
  {
    a: PORT_NAMES.drazhOvek,
    b: PORT_NAMES.orvessaQuay,
    points: [
      [1450, 1185],
      [1230, 1060],
      [1060, 825],
      [835, 620],
      [650, 485],
    ],
  },
  {
    a: PORT_NAMES.orvessaQuay,
    b: PORT_NAMES.mirelune,
    points: [
      [650, 485],
      [545, 650],
      [430, 865],
      [360, 1140],
    ],
  },
  {
    a: PORT_NAMES.mirelune,
    b: PORT_NAMES.thrymmor,
    points: [
      [360, 1140],
      [505, 1220],
      [685, 1210],
      [830, 1135],
    ],
  },
  {
    a: PORT_NAMES.thrymmor,
    b: PORT_NAMES.drazhOvek,
    points: [
      [830, 1135],
      [1015, 1225],
      [1240, 1245],
      [1450, 1185],
    ],
  },
];

merchantRoutePaths.push(
  {
    a: PORT_NAMES.orvessaQuay,
    b: PORT_NAMES.veyrgloam,
    points: [
      [650, 485],
      [1200, 530],
      [1800, 600],
      [2380, 650],
    ],
  },
  {
    a: PORT_NAMES.veyrgloam,
    b: PORT_NAMES.cindervaleStrand,
    points: [
      [2380, 650],
      [2620, 720],
      [2900, 750],
      [3130, 700],
    ],
  },
  {
    a: PORT_NAMES.cindervaleStrand,
    b: PORT_NAMES.orrasanctAnchorage,
    points: [
      [3130, 700],
      [3220, 900],
      [3180, 1080],
      [3050, 1210],
    ],
  },
  {
    a: PORT_NAMES.orrasanctAnchorage,
    b: PORT_NAMES.crimsonharrow,
    points: [
      [3050, 1210],
      [2840, 1380],
      [2630, 1560],
      [2470, 1760],
    ],
  },
  {
    a: PORT_NAMES.orrasanctAnchorage,
    b: PORT_NAMES.heliovar,
    points: [
      [3050, 1210],
      [3260, 1120],
      [3470, 1010],
      [3660, 930],
    ],
  },
  {
    a: PORT_NAMES.heliovar,
    b: PORT_NAMES.pearlveinBay,
    points: [
      [3660, 930],
      [3890, 850],
      [4160, 760],
      [4380, 720],
    ],
  },
  {
    a: PORT_NAMES.pearlveinBay,
    b: PORT_NAMES.starrynFall,
    points: [
      [4380, 720],
      [4500, 690],
      [4660, 690],
      [4800, 700],
    ],
  },
  {
    a: PORT_NAMES.pearlveinBay,
    b: PORT_NAMES.kavrelHaven,
    points: [
      [4380, 720],
      [4480, 900],
      [4590, 1080],
      [4700, 1220],
    ],
  },
  {
    a: PORT_NAMES.kavrelHaven,
    b: PORT_NAMES.starrynFall,
    points: [
      [4700, 1220],
      [4800, 1040],
      [4850, 850],
      [4800, 700],
    ],
  },
  {
    a: PORT_NAMES.kavrelHaven,
    b: PORT_NAMES.verdigate,
    points: [
      [4700, 1220],
      [4470, 1390],
      [4100, 1580],
      [3760, 1780],
    ],
  },
  {
    a: PORT_NAMES.starrynFall,
    b: PORT_NAMES.meridQasryn,
    points: [
      [4800, 700],
      [5050, 650],
      [5300, 650],
      [5530, 700],
    ],
  },
  {
    a: PORT_NAMES.meridQasryn,
    b: PORT_NAMES.aetherreach,
    points: [
      [5530, 700],
      [5790, 650],
      [6040, 680],
      [6240, 760],
    ],
  },
  {
    a: PORT_NAMES.aetherreach,
    b: PORT_NAMES.vesperport,
    points: [
      [6240, 760],
      [6320, 1000],
      [6310, 1320],
      [6280, 1600],
    ],
  },
  {
    a: PORT_NAMES.vesperport,
    b: PORT_NAMES.eoswatch,
    points: [
      [6280, 1600],
      [6360, 1650],
      [40, 1690],
      [80, 1730],
    ],
  },
  {
    a: PORT_NAMES.eoswatch,
    b: PORT_NAMES.mirelune,
    points: [
      [80, 1730],
      [150, 1510],
      [250, 1300],
      [360, 1140],
    ],
  },
  {
    a: PORT_NAMES.crimsonharrow,
    b: PORT_NAMES.pearlspirel,
    points: [
      [2470, 1760],
      [2750, 1680],
      [3090, 1630],
      [3410, 1660],
    ],
  },
  {
    a: PORT_NAMES.pearlspirel,
    b: PORT_NAMES.verdigate,
    points: [
      [3410, 1660],
      [3520, 1700],
      [3650, 1750],
      [3760, 1780],
    ],
  },
  {
    a: PORT_NAMES.verdigate,
    b: PORT_NAMES.cloudhollow,
    points: [
      [3760, 1780],
      [4020, 1680],
      [4360, 1560],
      [4640, 1510],
    ],
  },
  {
    a: PORT_NAMES.cloudhollow,
    b: PORT_NAMES.stormholden,
    points: [
      [4640, 1510],
      [4780, 1530],
      [4910, 1590],
      [5020, 1640],
    ],
  },
  {
    a: PORT_NAMES.stormholden,
    b: PORT_NAMES.ossuwhale,
    points: [
      [5020, 1640],
      [5300, 1740],
      [5610, 1870],
      [5920, 1940],
    ],
  },
  {
    a: PORT_NAMES.ossuwhale,
    b: PORT_NAMES.vesperport,
    points: [
      [5920, 1940],
      [6060, 1850],
      [6180, 1710],
      [6280, 1600],
    ],
  },
  {
    a: PORT_NAMES.meridQasryn,
    b: PORT_NAMES.stormholden,
    points: [
      [5530, 700],
      [5460, 980],
      [5300, 1300],
      [5020, 1640],
    ],
  },
  {
    a: PORT_NAMES.mirravel,
    b: PORT_NAMES.orrasanctAnchorage,
    points: [
      [2000, 765],
      [2350, 900],
      [2720, 1080],
      [3050, 1210],
    ],
  },
  {
    a: PORT_NAMES.kavrenQuay,
    b: PORT_NAMES.pearlspirel,
    points: [
      [1950, 1105],
      [2300, 1300],
      [2850, 1510],
      [3410, 1660],
    ],
  },
  {
    a: PORT_NAMES.kavrelHaven,
    b: PORT_NAMES.cloudhollow,
    points: [
      [4700, 1220],
      [4680, 1330],
      [4660, 1430],
      [4640, 1510],
    ],
  },
);

for (const route of merchantRoutePaths) {
  for (const point of route.points) {
    const mapped = mapWorldPoint(point[0], point[1]);
    point[0] = mapped.x;
    point[1] = mapped.y;
  }
}

// Bake land-avoidance into every lane now that its waypoints are in world
// coordinates: rasterize the (already transformed) coastlines once, then re-route
// any lane segment that crosses land around it. Rivals, the player's fleet (which
// reuses these same lanes), and the minimap overlay all consume the result.
const seaField = buildSeaField(lands, { width: WORLD.w, height: WORLD.h });
const passagePlanner = createPassagePlanner(seaField);
const passageDistances = new Map();
// Player courses steer around charted shoals as well as land; where shallows
// close the only passage, the land-only field still yields a course.
const courseField = () =>
  buildSeaField(lands, {
    width: WORLD.w,
    height: WORLD.h,
    conservative: true,
  });
const courseSeaField = blockSeaEllipses(courseField(), worldShoals);
const courseLandField = courseField();
const planCourse = createCoursePlanner(courseSeaField, courseLandField);
// Port-to-port estimates (the atlas, commissions, departure readiness) plot
// the same course the chart steers, with a planner of their own so they never
// evict the course the ship is following from its cache.
const planEstimateCourse = createCoursePlanner(courseSeaField, courseLandField);
for (const route of merchantRoutePaths) {
  route.points = routeLaneAroundLand(seaField, route.points);
}

// Invariant check: every baked lane should now stay off land. A count here
// means a detour fell back to its authored (crossing) segment — worth knowing.
let landCrossings = 0;
for (const route of merchantRoutePaths) {
  for (let i = 0; i + 1 < route.points.length; i += 1) {
    if (
      !segmentClear(
        seaField,
        route.points[i][0],
        route.points[i][1],
        route.points[i + 1][0],
        route.points[i + 1][1],
      )
    )
      landCrossings += 1;
  }
}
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
let seaIceTime = 0;
const localSeaIce = (position) =>
  seaIce.at(position, debugSeasonDay ?? game.day, seaIceTime);
const fishingGrounds = discoverySites.filter(
  (site) => site.type === "Seasonal fishing ground",
);
const offshoreFleetPlans = new Map();
let offshoreFleetDay;

// The weathered-skin photograph that the opening scroll multiplies over the
// chart. The chart bake waits for it (bounded by the timeout below) so the
// sheet is painted once.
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

// Seeded worlds can raise land under the title cartouche's preferred corner.
const titleCartouche = placeTitleCartouche(
  (x, y) =>
    !lands.some((land) => pointInWrappedPolygon(x, y, land.poly, WORLD.w)),
  WORLD.w,
  WORLD.h,
);
const {
  exploredCtx,
  exploredMask,
  FOG_MASK_SCALE,
  fogCanvas,
  fogCtx,
  mapLayer,
  chartScale: mapLayerScale,
  drawTerrainDetails,
  mountainShadows,
  riverPaths,
  riverBridges,
  minimapFog,
  minimapFogCtx,
  updateSeason,
} = await createMapRendering({
  WORLD,
  game,
  titleCartouche,
  merchantRoutePaths,
  portMiniaturePlacements,
  // Wait for the weathered-skin photograph so the chart is baked once. Baking
  // the full sheet takes seconds on a phone; re-baking it when the photograph
  // arrived used to double the startup time. A missing or slow photograph
  // falls back to the procedural parchment after the loader's timeout.
  parchmentTexture: await loadParchmentTexture(
    "./assets/map-opening/parchment-weathered.jpg",
  ),
  chartScale: chartBakeScale(graphicsSetting, startupProfile),
  yieldToBrowser,
  onProgress: showChartProgress,
});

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
let typographyZoom = camera.zoom;
let typographyFrameTime = null;
// Counts rendered frames so staggered layers can share them out.
let renderTick = 0;

seaRendering.setRivers(riverPaths, riverBridges);
const explorationSampler = createExplorationSampler(exploredMask, exploredCtx);

const merchantColors = [
  "#b24d34",
  "#496a72",
  "#7f5a8d",
  "#49714f",
  "#8b6a32",
  "#9b4e69",
  "#4f7894",
  "#6a5d52",
  "#8b8542",
];
const merchantVesselClasses = [
  "cutter",
  "sloop",
  "carrack",
  "barque",
  "brig",
  "dhow",
];
const merchantShips = [];
let selectedMerchant = null;

function getPortByName(name) {
  return ports.find((p) => p.name === name);
}
function wrapX(x) {
  return wrap(x, WORLD.w);
}
function nearestWrappedX(x, reference) {
  return nearestWrapped(x, reference, WORLD.w);
}
function wrappedDistance(x1, y1, x2, y2) {
  return calculateWrappedDistance(x1, y1, x2, y2, WORLD.w);
}
function worldCopiesNear(reference = camera.x) {
  return visibleWorldCopies(reference, vw, camera.zoom, WORLD.w);
}

const clampNumber = clamp;
function addNews(title, body) {
  recordNews(game, title, body);
}

// The player's livery and earned honors, as the ship renderer expects them.
// A preview livery lets the register show a refit before it is paid for.
function playerShipLook(livery = game.flagship.livery) {
  return {
    livery: liveryColors(livery),
    honors: shipHonorVisuals(game.flagship),
  };
}

function announceHonors(honors) {
  for (const honor of honors) {
    addNews(`Battle honor: ${honor.name}`, honor.description);
    showMessage(`HONOR AWARDED · ${honor.name}`, 4.5);
  }
}

function renameFlagship(name) {
  const result = renameShip(game.flagship, name, game.day);
  // A name that already ends in a stop needs no second one.
  showMessage(
    result.ok
      ? `She sails now as ${result.name}${/[.!?…]$/.test(result.name) ? "" : "."}`
      : result.reason,
  );
  if (!result.ok) return false;
  renderShipPanel();
  saveGameState();
  return true;
}

function refitFlagship(changes) {
  if (!currentPort) {
    showMessage("Dock at a port to have a shipwright paint and carve her.");
    return false;
  }
  const result = applyLivery(game.flagship, changes, {
    day: game.day,
    coins: game.coins,
  });
  if (!result.ok) {
    showMessage(result.reason);
    return false;
  }
  game.coins -= result.cost;
  recordVoyageEntry(
    game.voyageLedger,
    "repairs",
    result.cost,
    currentPort.name,
  );
  showMessage(`REFIT COMPLETE · ${game.flagship.name} wears her new colors.`);
  renderShipPanel();
  updateHud();
  saveGameState();
  return true;
}
function changeStanding(faction, amount) {
  return adjustStanding(game, faction, amount);
}
function guildStanding() {
  return game.factionStanding[scenario().faction] || 0;
}
function dominantFaction(port) {
  return port.factions.slice().sort((a, b) => b.influence - a.influence)[0];
}
function shiftFactionInfluence(port, factionName, amount) {
  const target = port.factions.find((f) => f.name === factionName);
  if (!target) return;
  const others = port.factions.filter((f) => f !== target);
  target.influence = clampNumber(target.influence + amount, 5, 70);
  const each = amount / Math.max(1, others.length);
  others.forEach((f) => (f.influence = clampNumber(f.influence - each, 5, 70)));
  const total = port.factions.reduce((s, f) => s + f.influence, 0);
  port.factions.forEach(
    (f) => (f.influence = Math.round((f.influence / total) * 100)),
  );
}
function initializeWorldSchedule() {
  // Event timings are written in one-watch days; watchesToDays keeps their
  // spacing and length in play time on the two-watch calendar.
  const plan = [
    ["spiceAuction", 4],
    ["marchMobilization", 7],
    ["loomStrike", 10],
    ["courtSeason", 14],
    ["tunnelCollapse", 18],
    ["fenEmbargo", 22],
  ];
  // A new captain's first days stay quiet; the schedule starts after them.
  const firstStartDay = watchesToDays(plan[0][1]);
  game.scheduledEvents = plan.map(([templateId, watchDay]) => {
    const startDay = deferPastEarlyGrace(
      watchesToDays(watchDay),
      firstStartDay,
    );
    return {
      id: "E" + game.worldEventSerial++,
      templateId,
      startDay,
      endDay: startDay + watchesToDays(eventTemplates[templateId].duration) - 1,
      known: false,
      started: false,
      ended: false,
    };
  });
}
function ensureFutureEvents() {
  const future = game.scheduledEvents.filter(
    (e) => !e.ended && e.startDay > game.day,
  );
  if (future.length >= 2) return;
  const keys = Object.keys(eventTemplates);
  const last = Math.max(
    game.day,
    ...game.scheduledEvents.map((e) => e.startDay),
  );
  for (let i = future.length; i < 3; i++) {
    const templateId = keys[(game.worldEventSerial + i) % keys.length];
    const spacing = watchesToDays(4);
    const startDay = last + spacing + i * spacing;
    game.scheduledEvents.push({
      id: "E" + game.worldEventSerial++,
      templateId,
      startDay,
      endDay: startDay + watchesToDays(eventTemplates[templateId].duration) - 1,
      known: false,
      started: false,
      ended: false,
    });
  }
}
function activeEventsAt(portName) {
  return game.activeWorldEvents.filter(
    (e) => !e.ended && eventTemplates[e.templateId].port === portName,
  );
}
function eventForRoute(routeName) {
  return game.activeWorldEvents.find(
    (e) => !e.ended && eventTemplates[e.templateId].routeName === routeName,
  );
}
function processWorldEventsForDay() {
  for (const event of game.activeWorldEvents) {
    if (!event.ended && game.day > event.endDay) {
      event.ended = true;
      const t = eventTemplates[event.templateId];
      addNews(
        t.title + " ends",
        t.port +
          " markets are beginning to normalize, though the political consequences remain.",
      );
    }
  }
  game.activeWorldEvents = game.activeWorldEvents.filter((e) => !e.ended);
  for (const event of game.scheduledEvents) {
    if (event.started || event.startDay !== game.day) continue;
    event.started = true;
    const t = eventTemplates[event.templateId];
    const port = getPortByName(t.port);
    const state = economyState(port, t.good);
    state.stock = clampNumber(state.stock + t.stockDelta, 0, 70);
    shiftFactionInfluence(port, t.faction, t.factionShift);
    game.activeWorldEvents.push(event);
    addNews(
      t.title,
      t.description +
        " " +
        t.faction +
        " has gained influence in " +
        t.port +
        ".",
    );
    showMessage("BREAKING PORT NEWS · " + t.title + " in " + t.port, 4.5);
  }
  ensureFutureEvents();
}
function dynamicEventModifiers(port, key) {
  let price = 1,
    production = 0,
    consumption = 0;
  for (const e of activeEventsAt(port.name)) {
    const t = eventTemplates[e.templateId];
    if (t.good === key) {
      price *= t.priceMultiplier;
      production += t.productionDelta;
      consumption += t.consumptionDelta;
    }
  }
  const crisis = crisisEconomyModifiers(game.regionalCrises, port.name, key);
  price *= crisis.price;
  price *= warEconomyModifiers(game.factionWars, port.name, key).price;
  production += crisis.production;
  consumption += crisis.consumption;
  return { price, production, consumption };
}
function processRegionalCrisesForDay() {
  const result = advanceCrises(game.regionalCrises, game.day);
  game.regionalCrises = result.state;
  for (const transition of result.transitions) {
    const arc = game.regionalCrises.arcs[transition.id];
    const template = CRISIS_TEMPLATES[transition.id];
    if (transition.phase === "warning") {
      addNews(template.title + ": warning signs", template.warning);
      continue;
    }
    if (transition.phase === "active") {
      const stock = game.economy[template.port]?.[template.good];
      if (stock) stock.stock = clampNumber(stock.stock - 8, 0, 70);
      addNews(template.title, template.active);
      showMessage(`REGIONAL CRISIS · ${template.title} in ${template.port}`, 5);
      continue;
    }
    applyCrisisAftermath(
      game.regionalEconomy[template.port],
      template,
      transition.outcome,
    );
    addNews(template.title + ": lasting aftermath", template.ignored);
    arc.outcome = transition.outcome;
  }
}
const portsByName = Object.fromEntries(ports.map((port) => [port.name, port]));
// A victorious faction installs a garrison council in the defeated harbor.
// Port politics are rebuilt from world data on load, so this is idempotent and
// re-applied from the saved war outcome.
function applyWarOccupation(template, victor) {
  const occupation = warSettlementInfluence(template, victor);
  const port = occupation && getPortByName(occupation.port);
  if (!port || port.factions.some((f) => f.name === occupation.faction))
    return null;
  port.factions.push({
    name: occupation.faction,
    influence: 5,
    note: `Garrison council installed after ${template.title}.`,
  });
  shiftFactionInfluence(port, occupation.faction, occupation.amount);
  return occupation;
}
function processFactionWarsForDay() {
  const result = advanceFactionWars(game.factionWars, game.day, {
    standings: game.factionStanding,
    seed: game.mapSeed ?? "",
  });
  game.factionWars = result.state;
  for (const transition of result.transitions) {
    const template = FACTION_WARS[transition.id];
    const [left, right] = template.ports;
    if (transition.phase === "brewing") {
      addNews(`${template.title}: war clouds`, template.cause);
    } else if (transition.phase === "active") {
      addNews(
        template.title,
        `Fighting has begun between ${left} and ${right}. The border on your chart will move as the war turns. Iron, timber, provisions and medicine are dear in both harbors.`,
      );
      showMessage(`WAR · ${template.title} · ${left} against ${right}`, 5);
    } else if (transition.phase === "front") {
      const loser = transition.leader === left ? right : left;
      addNews(
        `${template.title}: the front moves`,
        `${transition.leader} has pushed its border deeper into the hinterland of ${loser}.`,
      );
    } else if (transition.phase === "settled") {
      if (!transition.victor) {
        addNews(
          `${template.title}: an armed truce`,
          `Neither ${left} nor ${right} could break the other. The new border is fixed where the armies halted.`,
        );
        continue;
      }
      const loser = transition.victor === left ? right : left;
      const occupation = applyWarOccupation(template, transition.victor);
      addNews(
        `${template.title}: ${transition.victor} triumphant`,
        `${loser} has ceded its borderlands. ${occupation ? `${occupation.faction} now sits on the harbor council of ${loser}, and its imports carry a war indemnity.` : ""}`.trim(),
      );
      showMessage(`WAR ENDS · ${transition.victor} redraws the border`, 5);
    }
  }
}
// Keepers, dredgers, factors, and shipwrights are paid daily. What the purse
// cannot cover becomes arrears, and funded lights and slipways stand idle.
function settleHarborWorksUpkeep() {
  const result = settleHarborUpkeep(
    game.fortune,
    game.portProjects,
    game.coins,
    game.factionWars,
  );
  game.coins = result.coins;
  if (result.paid)
    recordVoyageEntry(
      game.voyageLedger,
      "upkeep",
      result.paid,
      currentPort?.name,
    );
  if (result.lapsedNow) {
    addNews(
      "Harbor works unpaid",
      `Your purse could not cover ${result.upkeep} crowns of harbor upkeep. Your lighthouses go dark and your slipways stand idle until ${result.arrears} crowns of arrears are paid.`,
    );
    showMessage(
      `UPKEEP UNPAID · ${result.arrears} crowns in arrears. Funded lights and shipyards are idle.`,
      5,
    );
  } else if (result.restoredNow) {
    addNews(
      "Harbor works paid up",
      "Your arrears are settled. Keepers relight your beacons and the shipwrights return to the slipways.",
    );
  }
}
// War bands raid trading posts in harbors under attack. A garrison holds a
// post; without one it may be sacked and its warehouse plundered.
function processWarRaidsForDay() {
  const events = resolveWarRaids({
    projectState: game.portProjects,
    warState: game.factionWars,
    warehouses: game.warehouses,
    day: game.day,
    seed: game.mapSeed ?? "",
    pressure: fortuneStanding(game).pressure,
  });
  for (const event of events) {
    if (event.type !== "sacked") continue;
    addNews(
      `Trading post sacked at ${event.portName}`,
      `War bands broke into your factor's house at ${event.portName}${event.cargoLost ? ` and carried off ${event.cargoLost} lot${event.cargoLost === 1 ? "" : "s"} of stored cargo` : ""}. The post pays nothing until you rebuild it from Harbor works.`,
    );
    showMessage(`WAR · Your trading post at ${event.portName} was sacked`, 5);
  }
}
// A fortune that climbs into a new tier draws fresh attention.
function announceFortuneTier() {
  const { tier } = fortuneStanding(game);
  const risen = recordFortuneTier(game.fortune, tier);
  if (!risen) return;
  addNews(`Your fortune is ${risen.name.toLowerCase()}`, risen.effect);
  showMessage(`FORTUNE · ${risen.name} · ${risen.effect}`, 5);
}
function harborEvolution(port) {
  return {
    ...portEvolution(game.regionalEconomy[port.name]),
    ...harborWorks(game.portProjects, port.name),
    scar: portAftermath(game.regionalCrises, port.name).scar,
  };
}
// The captain's house flag over a trading post they founded.
function drawTradingPostFlag(c, time) {
  const flutter = Math.sin(time * 3.1) * 1.4;
  c.save();
  c.translate(18, -8);
  c.strokeStyle = "#3a2618";
  c.lineWidth = 1.4;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0, -26);
  c.stroke();
  c.fillStyle = "#8a2f24";
  c.strokeStyle = "#e0bd6e";
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(0, -26);
  c.quadraticCurveTo(7, -24 + flutter, 14, -21 + flutter);
  c.lineTo(0, -16);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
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
function initializeEconomy() {
  configurePortIndustries();
  game.economy = createEconomyState(ports, goods);
  game.regionalEconomy = createRegionalState(
    regionalPortSpecifications(),
    productionChains,
  );
  // Deliberately strong regional identities make trade intelligence useful.
  game.economy[PORT_NAMES.narthkel].iron.stock = 48;
  game.economy[PORT_NAMES.drazhOvek].iron.stock = 52;
  game.economy[PORT_NAMES.velquorin].silk.stock = 49;
  game.economy[PORT_NAMES.mirravel].spice.stock = 47;
  game.economy[PORT_NAMES.orvessaQuay].iron.stock = 15;
  game.economy[PORT_NAMES.kavrenQuay].silk.stock = 9;
  game.scenario = generateScenario(mapSeed);
}
function prosperityInfrastructure(port) {
  if (port.prosperity.includes("Very high") || port.prosperity === "Booming")
    return 2;
  if (port.prosperity === "High") return 1;
  if (port.prosperity.includes("Poor")) return 0;
  return 1;
}
function regionalPortSpecifications() {
  return ports.map((port) => {
    const resourceText = port.resources.join(" ").toLowerCase();
    return {
      name: port.name,
      infrastructure: prosperityInfrastructure(port),
      labor: clampNumber(0.65 + port.population / 120000, 0.7, 1.35),
      population: port.population,
      extractiveGoods: Object.entries(goods)
        .filter(([, good]) =>
          good.terms.some((term) => resourceText.includes(term)),
        )
        .map(([key]) => key)
        .filter((key) => !goods[key].processed),
    };
  });
}
function portTradeText(port) {
  return [...port.resources, ...port.exports, ...port.imports]
    .join(" ")
    .toLowerCase();
}
function configurePortIndustries() {
  for (const port of ports) {
    const text = portTradeText(port);
    for (const [key, good] of Object.entries(goods)) {
      if (port.bias[key]) continue;
      const locallyNamed = good.terms.some((term) => text.includes(term));
      const imported = port.imports.some((item) =>
        good.terms.some((term) => item.toLowerCase().includes(term)),
      );
      port.bias[key] = imported ? 1.28 : locallyNamed ? 0.78 : 1.04;
    }
    port.industries = Object.fromEntries(
      productionChains.map((chain) => {
        const outputTerms = Object.keys(chain.outputs).flatMap(
          (key) => goods[key].terms,
        );
        const inputTerms = Object.keys(chain.inputs).flatMap(
          (key) => goods[key].terms,
        );
        const outputMatch = outputTerms.some((term) => text.includes(term));
        const inputMatch = inputTerms.some((term) => text.includes(term));
        return [chain.id, outputMatch ? 1.25 : inputMatch ? 0.7 : 0.18];
      }),
    );
  }
}
function initializeCargoState() {
  for (const key of Object.keys(goods)) {
    game.cargo[key] = 0;
    game.cargoCost[key] = [];
  }
  game.cargoLots = [];
}
initializeCargoState();
initializeEconomy();
initializeWorldSchedule();
function economyState(port, key) {
  return game.economy[port.name][key];
}
function economyCondition(port, key) {
  return classifyEconomy(economyState(port, key));
}
function eventPriceMultiplier(port, key) {
  let multiplier = scenarioShortagePriceMultiplier(
    scenario(),
    worldEvents.shortage.active,
    port.name,
    key,
  );
  multiplier *= dynamicEventModifiers(port, key).price;
  multiplier *= rivalPriceMultiplier(game.rivals, port.name, key, game.day);
  return multiplier;
}
function lawPriceMultiplier(port, key) {
  return scenarioLawPriceMultiplier(
    scenario(),
    game.laws.charter,
    port.name,
    key,
  );
}
function runEconomyDay() {
  for (const port of ports) {
    const regional = game.regionalEconomy[port.name];
    const resourceModifiers = advanceRegionalResources(
      regional,
      game.economy[port.name],
      productionChains,
    );
    const yardDemand = shipyardDemand(game.portProjects, port.name);
    for (const key of Object.keys(goods)) {
      const state = economyState(port, key),
        mods = dynamicEventModifiers(port, key);
      advanceEconomyState(state, {
        production: mods.production + (resourceModifiers[key]?.production || 0),
        consumption: mods.consumption + (yardDemand?.[key] || 0),
      });
    }
    game.productionReports[port.name] = runRegionalIndustries(
      game.economy[port.name],
      productionChains,
      port.industries,
      regional,
    );
  }
  if (game.laws.charter) {
    const plan = scenario();
    const source = economyState(getPortByName(plan.supplier), plan.good);
    const dest = economyState(getPortByName(plan.port), plan.good);
    const moved = scenarioDailyTransfer(plan, source.stock);
    source.stock -= moved;
    dest.stock = clampNumber(dest.stock + moved, 0, 70);
  }
  for (const trade of activeDiscoveryTrade(game.discoveries)) {
    const site = discoverySites.find((entry) => entry.id === trade.discoveryId);
    if (site?.season && !seasonalSiteActive(site, game.day)) continue;
    const origin = getPortByName(trade.origin);
    const destination = getPortByName(trade.destination);
    if (
      !origin ||
      !destination ||
      !game.economy[destination.name]?.[trade.good]
    )
      continue;
    const source = game.economy[origin.name]?.[trade.good];
    const moved = source
      ? Math.min(trade.units, Math.max(0, source.stock - 5))
      : trade.units;
    if (source) source.stock -= moved;
    game.economy[destination.name][trade.good].stock = clampNumber(
      game.economy[destination.name][trade.good].stock + moved,
      0,
      70,
    );
  }
}
function maybeStartShortage() {
  const e = worldEvents.shortage;
  const plan = scenario();
  if (
    !e.active &&
    !game.laws.charter &&
    game.completedContracts >= 2 &&
    !inEarlyVoyageGrace(game)
  ) {
    e.active = true;
    e.startDay = game.day;
    const stock = economyState(getPortByName(plan.port), plan.good);
    stock.stock = Math.min(stock.stock, 3);
    addNews(
      plan.title,
      plan.description +
        ` The ${plan.faction} is seeking captains who can bring ${plan.goodName} from ${plan.suppliers.join(" or ")}.`,
    );
    showMessage(
      `PORT NEWS: ${plan.port} is suffering a shortage of ${plan.goodName}. Its buyers are paying a premium.`,
      4.5,
    );
  }
}
function updateMilestoneCompletion() {
  if (
    !game.milestone.complete &&
    game.completedContracts >= 3 &&
    game.milestone.shortageExploited &&
    game.milestone.lawChanged
  ) {
    game.milestone.complete = true;
    game.coins += 250;
    addNews(
      "A Merchant Prince Rises",
      "Your contracts, market coup, and political victory have earned you a chartered seat among the great trading houses. Bonus: 250 crowns.",
    );
    showMessage(
      "MILESTONE COMPLETE · You are recognized as a Merchant Prince! +250 crowns",
      6,
    );
  }
}
function processOfficerAmbitions() {
  // Officers wait until the captain has found their feet before asking favors.
  if (!storylineOpen("officerFavors", game)) return;
  const result = advanceOfficerAmbitions(
    game.specialists,
    game.day,
    (destination) => {
      const port = getPortByName(destination);
      const distance = currentPort
        ? (routeDistanceBetween(currentPort.name, destination) ??
          wrappedDistance(currentPort.x, currentPort.y, port.x, port.y))
        : wrappedDistance(ship.x, ship.y, port.x, port.y);
      return estimateVoyageDays(distance, {
        maxSpeed: operationalShipStats().maxSpeed,
      });
    },
  );
  game.specialists = result.state;
  for (const event of result.events) {
    addNews(event.title, event.body);
    revealContractDestination(
      getPortByName(OFFICER_AMBITIONS[event.officerId].destination),
    );
    showMessage(`${event.title} · Ship → Officers`, 6);
  }
}

function chooseOfficerAmbition(officerId, action) {
  const portName =
    currentPort && (game.legal.portBans[currentPort.name] || 0) < game.day
      ? currentPort.name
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
  if (currentPort) renderPortSystems();
  updateHud();
  saveGameState();
  // Keep focus in whichever view the choice was made from.
  const shipOpen =
    document.getElementById("shipPanel").style.display === "grid";
  document
    .querySelector(
      `${shipOpen ? "#shipRegisterSpecialists" : "#harborOfficers"} [data-officer-id="${officerId}"] .officer-request-status`,
    )
    ?.focus();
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
  if (currentPort) renderPortSystems();
  showMessage(
    `Course plotted for ${destination} · promise due Day ${officer.ambition.deadline}.`,
    5,
  );
  updateHud();
  saveGameState();
  (currentPort
    ? document.querySelector("#portPanel .port-tab.active")
    : document.getElementById("shipButton")
  )?.focus();
}

// Rate processes (spoilage, markets, industry) run once per watch, at the
// pace they were tuned for; a calendar day holds two watches.
function runWatchProcesses() {
  ageCargo(game.cargoLots, 1);
  ageWarehouseCargo(game.warehouses, 1);
  runEconomyDay();
}
// Pass whole calendar days (rest, expeditions, waiting in port). The time of
// day is unchanged, so the sun stays where the calendar left it.
function advanceDays(days) {
  days = Math.max(0, Math.floor(days));
  for (let i = 0; i < days; i++) {
    runWatchProcesses();
    runCalendarDay();
  }
  settleElapsedTime(days, days * WATCHES_PER_DAY);
}
// Apply the dusk and dawn boundaries the clock crossed while underway.
function passClockBoundaries(boundaries) {
  let days = 0;
  for (const boundary of boundaries) {
    if (boundary === "dawn") {
      runCalendarDay();
      days++;
    } else runWatchProcesses();
  }
  settleElapsedTime(days, boundaries.length);
}
// A new calendar day at dawn: the daily simulation, with this watch's rate
// processes.
function runCalendarDay() {
  {
    game.day++;
    ageCargo(game.cargoLots, 1);
    ageWarehouseCargo(game.warehouses, 1);
    const wages = processWages(game.operations, game.day, game.coins);
    game.operations = wages.operations;
    game.coins = wages.coins;
    if (wages.paid)
      recordVoyageEntry(
        game.voyageLedger,
        "wages",
        wages.paid,
        currentPort?.name,
      );
    if (wages.paid)
      addNews("Crew paid", `${formatCrowns(wages.paid)} paid in weekly wages.`);
    if (wages.missed)
      addNews(
        "Wages missed",
        `${formatCrowns(wages.missed)} entered arrears. Crew morale has fallen.`,
      );
    const crewEvent = resolveCrewIncident(game.operations.crew, {
      day: game.day,
      arrears: game.operations.wageArrears,
      coins: game.coins,
    });
    game.operations.crew = crewEvent.crew;
    if (crewEvent.incident) {
      game.coins -= crewEvent.incident.coinsLost;
      game.operations.morale = clampNumber(
        game.operations.morale + crewEvent.incident.morale,
        0,
        100,
      );
      addNews(crewEvent.incident.title, crewEvent.incident.body);
    }
    const postIncome = collectTradingPostIncome(
      game.portProjects,
      game.regionalEconomy,
    );
    game.coins += postIncome.total;
    for (const portName of tradingPostPorts(game.portProjects)) {
      const port = getPortByName(portName);
      if (port) rememberMarket(port);
    }
    settleHarborWorksUpkeep();
    const specialistEvent = resolveSpecialistEvent(game.specialists, game.day);
    game.specialists = specialistEvent.state;
    if (specialistEvent.event) {
      game.coins = Math.max(0, game.coins + specialistEvent.event.coins);
      game.operations.morale = clampNumber(
        game.operations.morale + specialistEvent.event.morale,
        0,
        100,
      );
      addNews(specialistEvent.event.title, specialistEvent.event.body);
    }
    processOfficerAmbitions();
    processWorldEventsForDay();
    processRegionalCrisesForDay();
    processFactionWarsForDay();
    processWarRaidsForDay();
    runEconomyDay();
    runFleetDay(game);
    runRivalDay();
    announceFortuneTier();
    for (const route of advanceDiscoveryConsequences(
      game.discoveries,
      game.day,
    )) {
      const site = discoverySites.find(
        (entry) => entry.id === route.discoveryId,
      );
      addNews(
        site.name + " enters common use",
        "Merchants now work the route between " +
          route.origin +
          " and " +
          route.destination +
          ", changing the supply of " +
          goods[route.good].name +
          ".",
      );
    }
  }
}
function settleElapsedTime(days, watches) {
  const obligations = processObligations(game.operations, game.day);
  game.operations = obligations.operations;
  for (const obligation of obligations.failed) {
    changeStanding(obligation.faction, -8);
    addNews(
      "Faction obligation broken",
      `You failed to call on ${obligation.faction} before Day ${obligation.dueDay}.`,
    );
  }
  if (watches) {
    // The wind veers gradually each watch rather than swinging round.
    game.windAngle += 0.45 * watches;
    game.windStrength =
      0.1 + (((game.day * WATCHES_PER_DAY + game.clock.watch) * 41) % 10) / 100;
    const weather = getInterpolatedWeather();
    game.weatherName = weather.name;
    game.weatherVisibilityKm = weather.visibilityKm;
    visibility.lastRadius = -1;
  }
  const retained = [];
  const lapsed = [];
  for (const contract of game.activeContracts) {
    if (isContractLapsed(contract, game.day, currentPort?.name)) {
      lapsed.push(contract);
      game.failedContracts++;
      changeStanding(contract.faction, -3);
      addNews(
        "Contract failed",
        contract.kind === "survey"
          ? `${contract.title} expired before the survey was completed.`
          : contract.perishable
            ? `${contract.title} spoiled before reaching ${contract.destination}.`
            : `${contract.title} expired before reaching ${contract.destination}.`,
      );
    } else retained.push(contract);
  }
  game.activeContracts = retained;
  // A lapse otherwise only reaches the ledger's news, so the cargo simply
  // vanishes from the hold; say so where the captain is looking.
  if (lapsed.length)
    queuedNotices.push({
      text:
        lapsed.length === 1
          ? `COMMISSION LAPSED · ${lapsed[0].title} was cancelled · −3 standing with ${lapsed[0].faction}.`
          : `COMMISSIONS LAPSED · ${lapsed.length} commissions were cancelled. See Ledger → Reports → News.`,
      seconds: 6,
    });
  maybeStartShortage();
  updateMilestoneCompletion();
  if (days && document.getElementById("shipPanel").style.display === "grid") {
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
}
function normalizeVoyageTimeState() {
  if (game.departedFromPort === null) return resetVoyageTimeState();
  const totalProgress = Math.max(0, Number(game.voyageDayProgress) || 0);
  const wholeProgressDays = Math.floor(totalProgress);
  game.voyageDayProgress = totalProgress - wholeProgressDays;
  game.voyageDaysElapsed =
    wholeProgressDays +
    Math.max(0, Math.floor(Number(game.voyageDaysElapsed) || 0));
}
function resetVoyageTimeState() {
  game.voyageDayProgress = 0;
  game.voyageDaysElapsed = 0;
}
// Watches charged for the passage just completed.
function settledVoyageWatches() {
  return Math.max(
    1,
    game.voyageDaysElapsed + (game.voyageDayProgress > 0.0001 ? 1 : 0),
  );
}
// Time passes while the ship is underway. The voyage tally (in watches)
// prices the passage; the calendar clock moves the sun and the day.
function advanceUnderwayTime(dt) {
  if (game.departedFromPort === null || ship.anchored) return;
  game.voyageDayProgress += Math.max(0, dt) / WATCH_SECONDS;
  const fullWatches = Math.floor(game.voyageDayProgress);
  game.voyageDayProgress -= fullWatches;
  game.voyageDaysElapsed += fullWatches;
  const clock = advanceClock(game.clock, dt);
  game.clock = { watch: clock.watch, progress: clock.progress };
  if (clock.boundaries.length) passClockBoundaries(clock.boundaries);
}
// Docking finishes the watch in progress, as a passage is reckoned in whole
// watches; the sun moves on to the following dusk or dawn.
function settleClockAtDocking() {
  if (game.clock.progress <= 0) return;
  const clock = advanceClock(
    game.clock,
    (1 - game.clock.progress) * WATCH_SECONDS,
  );
  game.clock = { watch: clock.watch, progress: 0 };
  if (clock.boundaries.length) passClockBoundaries(clock.boundaries);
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
function makeContractOffer(origin, index) {
  const result = createContractOffer({
    origin,
    index,
    day: game.day,
    serial: game.contractSerial,
    destinations: contractRoutes[origin.name],
    cargoNames: contractCargoNames,
    getPort: getPortByName,
    distanceBetween: (destination, source) =>
      routeDistanceBetween(source.name, destination.name) ??
      wrappedDistance(destination.x, destination.y, source.x, source.y),
    estimateDays: (_distance, { origin: source, destination }) =>
      portVoyageEstimate(source, destination).days,
    estimateWatches: (_distance, { origin: source, destination }) =>
      portVoyageEstimate(source, destination).watches,
  });
  game.contractSerial = result.nextSerial;
  return result.offer;
}
function makeSurveyContractOffer(origin, index) {
  const result = createSurveyContractOffer({
    origin,
    index,
    day: game.day,
    serial: game.contractSerial,
  });
  game.contractSerial = result.nextSerial;
  return result.offer;
}
function ensureContractOffers(port) {
  const cache = contractOffersForPort({
    cache: game.contractOffers[port.name],
    day: game.day,
    createOffer: (index) =>
      index === 2
        ? makeSurveyContractOffer(port, index)
        : makeContractOffer(port, index),
  });
  game.contractOffers[port.name] = cache;
  // Refresh unaccepted legacy offers and quotes after ship or route-plan changes.
  // Existing commissions retain their agreed deadlines.
  for (const offer of cache.offers) {
    if (!offer.destination) continue;
    const estimate = portVoyageEstimate(port, getPortByName(offer.destination));
    offer.estimatedDays = estimate.days;
    offer.estimatedWatches = estimate.watches;
  }
  return cache.offers;
}
function contractCargoCount() {
  return countContractCargo(game.activeContracts);
}
function acceptContract(id) {
  if (!currentPort) return;
  const offers = ensureContractOffers(currentPort),
    index = offers.findIndex((c) => c.id === id);
  if (index < 0) return;
  const contract = offers[index];
  const conflict = contractConflict(
    contract,
    game.activeContracts,
    game.factionCharter,
  );
  if (conflict) return showMessage(conflict);
  if (game.activeContracts.length >= 3)
    return showMessage("You can manage at most three active commissions.");
  if (cargoCount() + contract.cargoUnits > game.holdMax)
    return showMessage("Not enough hold space for the sealed contract cargo.");
  contract.acceptedDay = game.day;
  contract.deadline = contractDeadline(contract, game.day, {
    newCaptain: inEarlyVoyageGrace(game),
  });
  game.activeContracts.push(contract);
  offers.splice(index, 1);
  let coursePlotted = false;
  if (contract.destination) {
    revealContractDestination(getPortByName(contract.destination));
    if (!game.navigation.destination)
      coursePlotted = plotCourse(
        game.navigation,
        contract.destination,
        ports.map((port) => port.name),
      );
  }
  addNews(
    "Contract accepted",
    contract.title +
      " for " +
      contractRewardFor(contract) +
      " crowns. Due by Day " +
      contract.deadline +
      ".",
  );
  // Warn when no order of passages delivers every commission on time.
  const schedule = deliveryScheduleConflict({
    origin: currentPort.name,
    day: game.day,
    contracts: game.activeContracts,
    travelDays: (from, to) =>
      briskPassageDays(
        portVoyageEstimate(getPortByName(from), getPortByName(to)),
      ),
  });
  const deadlineWarning = schedule
    ? `⚠ Deadlines clash: ${schedule.late.map((late) => `${late.title} (Day ${late.deadline})`).join(", ")} cannot be met alongside your other commissions.`
    : "";
  if (deadlineWarning) addNews("Deadline warning", deadlineWarning.slice(2));
  showMessage(
    (contract.kind === "survey"
      ? `${contract.title} accepted. Review its requirements in Ledger → Contracts.`
      : `${contract.title} accepted. ${coursePlotted ? "Course plotted" : "Destination added to your chart"}.`) +
      (deadlineWarning ? ` ${deadlineWarning}` : ""),
    deadlineWarning ? 6 : 3,
  );
  renderPortSystems();
  updateHud();
  saveGameState();
}
function completeSurveyContracts(event) {
  const remaining = [];
  for (const contract of game.activeContracts) {
    const progress = surveyContractProgress(contract, event);
    if (!progress?.complete) {
      remaining.push(contract);
      if (progress)
        addNews(
          "Survey progress",
          `${contract.title}: ${progress.completed}/${progress.required} logged.`,
        );
      continue;
    }
    const rewards = contract.survey.rewards;
    game.coins += rewards.coins;
    recordVoyageEntry(
      game.voyageLedger,
      "commissions",
      rewards.coins,
      currentPort?.name,
    );
    changeStanding(contract.faction, rewards.standing);
    game.completedContracts++;
    playCue("contract");
    addNews(
      "Survey commission fulfilled",
      `${contract.title} earned ${formatCrowns(rewards.coins)}, +${rewards.standing} standing with ${contract.faction}${rewards.charter ? `, and ${rewards.charter}` : ""}${rewards.upgradeDiscount ? `, plus ${rewards.upgradeDiscount}` : ""}${rewards.recruit ? `, plus access to ${rewards.recruit}` : ""}.`,
    );
  }
  game.activeContracts = remaining;
}
// A pointer to the nearest site that would count toward a survey commission:
// its distance and direction from the ship and the harbor it lies nearest.
function surveyLeadFor(contract) {
  const sites = surveyMatchingSites(contract, {
    discovery: discoverySites,
    exploration: explorationSites,
  });
  let nearest = null;
  let best = Infinity;
  for (const site of sites) {
    const distance = wrappedDistance(ship.x, ship.y, site.x, site.y);
    if (distance < best) {
      best = distance;
      nearest = site;
    }
  }
  if (!nearest) return null;
  let harbor = null;
  let harborDistance = Infinity;
  for (const port of ports) {
    const distance = wrappedDistance(port.x, port.y, nearest.x, nearest.y);
    if (distance < harborDistance) {
      harborDistance = distance;
      harbor = port;
    }
  }
  const bearing = courseBearing(ship, nearest, WORLD.w);
  return `Nearest matching site: ~${leaguesText(bearing.distance)} ${compassDirection(bearing.angle)} of your ship${harbor ? `, nearest ${harbor.name}` : ""}.`;
}
function contractRewardFor(contract) {
  return promisedContractReward(
    contract,
    game.factionStanding[contract.faction] || 0,
    specialistRewardMultiplier(game.specialists),
  );
}

function resolveContractsAtPort(port, arrivalDay = game.day) {
  const remaining = [];
  const resolved = [];
  for (const contract of game.activeContracts) {
    if (contract.kind === "survey" || contract.destination !== port.name) {
      remaining.push(contract);
    } else {
      resolved.push(contract);
    }
  }

  if (resolved.length === 0) return;

  let rewardTotal = 0;
  const influenceGains = {};

  for (const contract of resolved) {
    const standing = game.factionStanding[contract.faction] || 0;
    const outcome = contractOutcome(contract, arrivalDay, standing);
    outcome.reward = Math.round(
      outcome.reward * specialistRewardMultiplier(game.specialists),
    );
    game.coins += outcome.reward;
    recordVoyageEntry(
      game.voyageLedger,
      "commissions",
      outcome.reward,
      port.name,
    );
    rewardTotal += outcome.reward;
    changeStanding(contract.faction, outcome.standing);
    if (outcome.standing !== 0) {
      influenceGains[contract.faction] =
        (influenceGains[contract.faction] || 0) + outcome.standing;
    }

    if (outcome.completed) {
      game.completedContracts++;
      playCue("contract");
      const patron = scenario().faction;
      if (
        (contract.origin === scenario().port ||
          contract.origin === PORT_NAMES.orvessaQuay) &&
        contract.faction !== patron
      ) {
        changeStanding(patron, 4);
        influenceGains[patron] = (influenceGains[patron] || 0) + 4;
      }
      addNews(
        "Contract fulfilled",
        contract.title +
          " earned " +
          outcome.reward +
          " crowns and +" +
          contract.influence +
          " influence with " +
          contract.faction +
          ".",
      );
      const obligation = maybeCreateObligation(
        game.operations,
        contract.faction,
        game.factionStanding[contract.faction] || 0,
        game.day,
      );
      game.operations = obligation.operations;
      if (obligation.obligation)
        addNews(
          "Favor carries an obligation",
          `${contract.faction} now expects you to call at one of its ports by Day ${obligation.obligation.dueDay}.`,
        );
    } else {
      game.failedContracts++;
      addNews(
        outcome.grade + " delivery",
        contract.title +
          (outcome.reward
            ? " arrived late. You received " + outcome.reward + " crowns."
            : contract.perishable
              ? " spoiled in the hold and was refused without payment."
              : " was refused without payment."),
      );
    }
  }

  game.activeContracts = remaining;

  const influenceEntries = Object.entries(influenceGains);
  let influenceText = "";
  if (influenceEntries.length > 0) {
    influenceText =
      " Reputation: " +
      influenceEntries
        .map(([f, amt]) => (amt > 0 ? "+" + amt : amt) + " " + f)
        .join(", ");
  }

  if (resolved.length === 1) {
    showMessage(
      `${resolved[0].title} delivered. Earned ${rewardTotal} crowns.${influenceText}`,
      4.5,
    );
  } else {
    showMessage(
      `${resolved.length} contracts delivered. Earned ${rewardTotal} crowns.${influenceText}`,
      5,
    );
  }

  maybeStartShortage();
  updateMilestoneCompletion();
}
function routeRisk(route) {
  const event = eventForRoute(route.name);
  if (event) {
    const t = eventTemplates[event.templateId];
    return t.routeRisk + " · " + t.title;
  }
  const plan = scenario();
  return game.laws.charter &&
    plan.law.protectsRoute &&
    plan.routeName &&
    route.name.replace(/^the\s+/i, "") ===
      plan.routeName.replace(/^the\s+/i, "")
    ? "Low · Charter convoy"
    : route.risk;
}
function hostileRiskBetween(originName, destinationName) {
  const route = merchantRoutePaths.find(
    (candidate) =>
      (candidate.a === originName && candidate.b === destinationName) ||
      (candidate.a === destinationName && candidate.b === originName),
  );
  const description = route
    ? routeRisk(
        getPortByName(originName).routes.find(
          (candidate) =>
            candidate.to.includes(destinationName) ||
            destinationName.includes(candidate.to),
        ) || { name: "", risk: "Moderate" },
      )
    : "Moderate";
  const normalized = description.toLowerCase();
  if (normalized.includes("low") || normalized.includes("safe")) return 0.1;
  if (
    normalized.includes("high") ||
    normalized.includes("severe") ||
    normalized.includes("pirate") ||
    normalized.includes("beast")
  )
    return 0.34;
  return 0.2;
}
function currentLawText(port) {
  const plan = scenario();
  if (port.name === plan.port)
    return game.laws.charter
      ? `${plan.law.title} — ${plan.law.effect}`
      : `${plan.law.previousTitle} — ${plan.law.previousText}`;
  const ruler = dominantFaction(port);
  return (
    ruler.name +
    " currently holds the strongest bloc at " +
    ruler.influence +
    "% influence. Active crises can permanently shift this balance."
  );
}
function canPassConvoyLaw() {
  return (
    currentPort &&
    currentPort.name === scenario().port &&
    game.completedContracts >= 3 &&
    game.milestone.shortageExploited &&
    guildStanding() >= SCENARIO_LAW_COST &&
    !game.laws.charter
  );
}
function passConvoyLaw() {
  if (!canPassConvoyLaw())
    return showMessage(
      `You have not yet secured enough contracts, proof of trade, and influence with the ${scenario().faction}.`,
    );
  const plan = scenario();
  changeStanding(plan.faction, -SCENARIO_LAW_COST);
  game.laws.charter = true;
  game.milestone.lawChanged = true;
  worldEvents.shortage.active = false;
  const relief = economyState(getPortByName(plan.port), plan.good);
  relief.stock = clampNumber(relief.stock + plan.law.stockRelief, 0, 70);
  addNews(
    `${plan.law.title} Passed`,
    `Your petition passed with the backing of the ${plan.faction}. ${plan.law.effect}`,
  );
  showMessage(
    `LAW CHANGED · The ${plan.law.title} is now in force. Regional ${plan.goodName} trade has shifted.`,
    5,
  );
  updateMilestoneCompletion();
  renderPortSystems();
  updateHud();
}

function orientRoute(route, origin, destination) {
  const originPort = getPortByName(origin);
  return buildOrientedRoute(route, origin, destination, originPort?.x, WORLD.w);
}
function routesFrom(portName) {
  return findRoutesFrom(merchantRoutePaths, portName);
}
function routeBetween(origin, destination) {
  return merchantRoutePaths.find(
    (route) =>
      (route.a === origin && route.b === destination) ||
      (route.a === destination && route.b === origin),
  );
}
// The lane the passed Merchant Prince law protects, from supplier to port.
function scenarioCharterPath() {
  const plan = scenario();
  const route = routeBetween(plan.supplier, plan.port);
  return route ? orientRoute(route, plan.supplier, plan.port) : null;
}
function routeDistanceBetween(origin, destination) {
  const route = routeBetween(origin, destination);
  if (!route) return null;
  return pathLength(orientRoute(route, origin, destination));
}
function departurePortAtAnchor() {
  if (nearPort) return nearPort;
  let bestPort = null;
  let bestDistance = 180;
  for (const port of ports) {
    const distance = wrappedDistance(ship.x, ship.y, port.x, port.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestPort = port;
    }
  }
  return bestPort;
}
function chooseMerchantCargo(origin, destination) {
  let best = "spice",
    score = -Infinity;
  for (const key of Object.keys(goods)) {
    const source = economyState(origin, key),
      dest = economyState(destination, key);
    const s = source.stock / source.target - dest.stock / dest.target;
    if (s > score) {
      score = s;
      best = key;
    }
  }
  return best;
}
function chooseNextMerchantLeg(merchant) {
  const origin = getPortByName(merchant.destination);
  const choices = routesFrom(origin.name);
  const shadowTarget = rivalShadowTarget(
    game.rivals,
    merchant.rivalId,
    origin.name,
    game.day,
  );
  const route =
    choices.find(
      (entry) => shadowTarget && [entry.a, entry.b].includes(shadowTarget),
    ) || choices[(merchant.legCount + merchant.idNum) % choices.length];
  const destination = route.a === origin.name ? route.b : route.a;
  const dest = getPortByName(destination),
    cargoKey = chooseMerchantCargo(origin, dest),
    state = economyState(origin, cargoKey);
  const units = Math.max(2, Math.min(8, Math.floor(state.stock - 5)));
  state.stock = clampNumber(state.stock - units, 0, 70);
  merchant.origin = origin.name;
  merchant.destination = destination;
  merchant.cargoKey = cargoKey;
  merchant.cargoUnits = units;
  merchant.points = orientRoute(route, merchant.origin, merchant.destination);
  merchant.routeLength = pathLength(merchant.points);
  merchant.distance = 0;
  merchant.legCount++;
}
function deliverMerchantCargo(merchant) {
  const destination = getPortByName(merchant.destination),
    state = economyState(destination, merchant.cargoKey);
  state.stock = clampNumber(state.stock + merchant.cargoUnits, 0, 70);
  const rival = rivalForMerchant(merchant);
  if (rival)
    game.rivals = recordRivalDelivery(game.rivals, rival.id, {
      port: destination.name,
      goodKey: merchant.cargoKey,
      units: merchant.cargoUnits,
      day: game.day,
      unitValue: sellPriceFor(destination, merchant.cargoKey),
    });
  if (economyCondition(destination, merchant.cargoKey) === "Shortage")
    addNews(
      "Merchant relief arrives",
      merchant.name +
        " delivered " +
        merchant.cargoUnits +
        " units of " +
        goods[merchant.cargoKey].name +
        " to " +
        destination.name +
        ".",
    );
  chooseNextMerchantLeg(merchant);
}
function initializeMerchantShips() {
  merchantRoutePaths.forEach((route, i) => {
    const forward = i % 2 === 0,
      origin = forward ? route.a : route.b,
      destination = forward ? route.b : route.a,
      points = orientRoute(route, origin, destination),
      cargoKey = chooseMerchantCargo(
        getPortByName(origin),
        getPortByName(destination),
      );
    const state = economyState(getPortByName(origin), cargoKey),
      units = Math.max(3, Math.min(7, Math.floor(state.stock - 6)));
    state.stock = clampNumber(state.stock - units, 0, 70);
    merchantShips.push({
      id: "M" + (i + 1),
      idNum: i + 1,
      name: merchantShipName(i),
      rivalId: RIVAL_CAPTAINS[i % RIVAL_CAPTAINS.length].id,
      color: merchantColors[i % merchantColors.length],
      vesselClass: merchantVesselClasses[i % merchantVesselClasses.length],
      origin,
      destination,
      points,
      routeLength: pathLength(points),
      distance: pathLength(points) * ((i * 0.137) % 0.82),
      speed: 20 + (i % 4) * 3,
      cargoKey,
      cargoUnits: units,
      legCount: i,
      trackedUntil: 0,
      x: points[0][0],
      y: points[0][1],
      angle: 0,
    });
  });
}
function updateMerchantShips(dt) {
  for (const merchant of merchantShips) {
    merchant.distance +=
      merchant.speed * localSeaIce(merchant).speedMultiplier * dt;
    if (merchant.distance >= merchant.routeLength) {
      deliverMerchantCargo(merchant);
    }
    const p = pointAlongPath(merchant.points, merchant.distance);
    merchant.x = p.x;
    merchant.y = p.y;
    merchant.angle = p.angle;
  }
  updateRivalSightings(dt);
}

function goodName(key) {
  return goods[key]?.name || key;
}
function merchantActivityLine(merchant) {
  return describeRivalActivity(game.rivals, merchant.rivalId, {
    origin: merchant.origin,
    destination: merchant.destination,
    cargoName: `${merchant.cargoUnits} ${goodName(merchant.cargoKey)}`,
    day: game.day,
    goodName,
  });
}
function noteRivalSighting(merchant, place = "") {
  if (!merchant?.rivalId) return;
  recordRivalSighting(game.rivals, merchant.rivalId, {
    x: wrapX(merchant.x),
    y: merchant.y,
    day: game.day,
    line: merchantActivityLine(merchant),
    place,
  });
}
// Throttled so the visibility polygon test runs a few times a second rather
// than once per merchant per frame.
let rivalSightingClock = 0;
function updateRivalSightings(dt) {
  rivalSightingClock -= dt;
  if (rivalSightingClock > 0) return;
  rivalSightingClock = 0.75;
  for (const merchant of merchantShips)
    if (merchant.rivalId && pointCurrentlyVisible(merchant.x, merchant.y))
      noteRivalSighting(merchant);
}
function trackRivalShips(rivalId, untilDay) {
  for (const merchant of merchantShips)
    if (merchant.rivalId === rivalId)
      merchant.trackedUntil = Math.max(merchant.trackedUntil, untilDay);
}
// Applies the world-side consequences of rival schemes and story beats.
function applyRivalEvents(events = []) {
  for (const event of events) {
    if (event.type === "scheme" && event.kind === "undercut") {
      const port = getPortByName(event.port);
      const state = port && game.economy[port.name]?.[event.goodKey];
      if (state) state.stock = clampNumber(state.stock + event.stock, 0, 70);
    } else if (event.type === "scheme" && event.kind === "rumor") {
      const port = getPortByName(event.port);
      if (port)
        changeStanding(dominantFaction(port).name, -event.standingPenalty);
    } else if (event.type === "scheme" && event.kind === "shadow") {
      trackRivalShips(event.rivalId, game.day + watchesToDays(3));
    } else if (event.type === "betrayal") {
      const port = event.port && getPortByName(event.port);
      const state = port && game.economy[port.name]?.[event.goodKey];
      if (state) state.stock = clampNumber(state.stock + 8, 0, 70);
      const rumorPort = event.rumorPort && getPortByName(event.rumorPort);
      if (rumorPort)
        changeStanding(dominantFaction(rumorPort).name, -event.standingPenalty);
      showMessage(`BETRAYAL · ${event.title}`, 5);
    } else if (event.type === "arc" && event.path === "duel") {
      trackRivalShips(event.rivalId, game.day + watchesToDays(10));
      showMessage(
        `CHALLENGE · ${event.title}. Their ship is marked on your chart.`,
        5,
      );
    } else if (event.type === "arc" && event.path === "merger") {
      showMessage(`PROPOSAL · ${event.title}. See Ledger → Relations.`, 5);
    }
    addNews(event.title, event.body);
  }
}
function runRivalDay() {
  // Rival houses notice a new captain only once the opening days are past.
  if (!storylineOpen("rivalSchemes", game)) return;
  const result = advanceRivalDay(game.rivals, {
    day: game.day,
    goodName,
    pressure: fortuneStanding(game).pressure,
  });
  game.rivals = result.state;
  applyRivalEvents(result.events);
}
// On docking: log the passage for rivals to study, collect merger dividends,
// and note which rival ships are lying in the same roads.
function rivalsAtDocking(port, fromPort) {
  if (fromPort)
    game.rivals = recordPlayerVoyage(game.rivals, {
      from: fromPort,
      to: port.name,
      day: game.day,
    });
  const dividends = collectRivalDividends(game.rivals);
  game.rivals = dividends.state;
  if (dividends.coins > 0) {
    game.coins += dividends.coins;
    addNews(
      "Partnership dividends",
      `Your merged houses paid ${formatCrowns(dividends.coins)} into your account at ${port.name}.`,
    );
  }
  for (const merchant of merchantShips)
    if (
      merchant.rivalId &&
      wrappedDistance(merchant.x, merchant.y, port.x, port.y) < 110
    )
      noteRivalSighting(merchant, `In the roads off ${port.name}`);
  const rumors = activeRivalRumors(game.rivals, port.name, game.day);
  if (rumors.length) {
    const rival = RIVAL_CAPTAINS.find(
      (entry) => entry.id === rumors[0].rivalId,
    );
    showMessage(
      `WHISPERS · ${rival.captain} has been talking about you here. Answer it in Ledger → Relations.`,
      5,
    );
  }
}
function rivalDuelStrength() {
  const stats = operationalShipStats();
  return (
    2 +
    stats.defense +
    crewVoyageModifiers(game.operations.crew).defense +
    specialistCombatBonus(game.specialists)
  );
}
function challengeRival(rivalId) {
  const result = resolveRivalDuel(game.rivals, rivalId, {
    day: game.day,
    strength: rivalDuelStrength(),
    coins: game.coins,
  });
  if (!result.ok) return showMessage(result.reason);
  game.rivals = result.state;
  game.coins = result.coins;
  game.operations.components.hull = clampNumber(
    game.operations.components.hull - result.hullDamage,
    0,
    100,
  );
  addNews(result.title, result.body);
  showMessage(`${result.won ? "DUEL WON" : "DUEL LOST"} · ${result.title}`, 5);
  if (
    !currentPort &&
    checkFlagshipFoundering("A rival's broadsides sent her to the bottom.")
  )
    return;
  updateHud();
  saveGameState();
}
function mergeWithRival(rivalId) {
  const result = acceptRivalMerger(game.rivals, rivalId, {
    day: game.day,
    coins: game.coins,
  });
  if (!result.ok) return showMessage(result.reason);
  game.rivals = result.state;
  game.coins = result.coins;
  addNews(result.title, result.body);
  showMessage(`MERGER · ${result.title}`, 5);
  updateHud();
  saveGameState();
}
function answerRumor(rivalId) {
  if (!currentPort)
    return showMessage("Dock at the port to answer the whispers.");
  const result = answerRivalRumor(game.rivals, rivalId, {
    port: currentPort.name,
    day: game.day,
    coins: game.coins,
  });
  if (!result.ok) return showMessage(result.reason);
  game.rivals = result.state;
  game.coins = result.coins;
  changeStanding(dominantFaction(currentPort).name, result.standingRestored);
  const rival = RIVAL_CAPTAINS.find((entry) => entry.id === rivalId);
  addNews(
    "Whispers answered",
    `You stood a round in ${currentPort.name} and put ${rival.captain}'s tales to rest.`,
  );
  applyRivalEvents(result.events);
  updateHud();
  saveGameState();
}

function fleetContext() {
  return {
    routes: merchantRoutePaths,
    worldWidth: WORLD.w,
    hazardsEnabled: true,
    fortunePressure: fortuneStanding(game).pressure,
    portX: (name) => getPortByName(name)?.x ?? 0,
    isKnownPort: (name) => {
      const port = getPortByName(name);
      return Boolean(port && isWorldPointExplored(port.x, port.y));
    },
    planPassage: (originName, destinationName) => {
      const origin = getPortByName(originName);
      const destination = getPortByName(destinationName);
      if (!origin || !destination) return null;
      const passage = passagePlanner.plan(origin, destination);
      if (!passage) return null;
      return unwrapPath(
        [
          [origin.x, origin.y],
          ...passage.points,
          [destination.x, destination.y],
        ],
        origin.x,
        WORLD.w,
      );
    },
    economyState: (name, key) => {
      const port = getPortByName(name);
      return port ? economyState(port, key) : null;
    },
    pricingOptions: (name, key) => {
      const port = getPortByName(name);
      return port ? pricingOptions(port, key) : null;
    },
    good: (key) => ({ ...(goods[key] || {}), key }),
    goodsKeys: () => Object.keys(goods),
    day: game.day,
    specialistState: game.specialists,
    recordCompetition: (portName, key, day) => {
      const port = getPortByName(portName);
      if (!port) return;
      const competition = recordPlayerCompetition(game.rivals, {
        port: port.name,
        goodKey: key,
        day,
      });
      game.rivals = competition.state;
      applyRivalEvents(competition.events);
    },
  };
}

function updateFleetShips(dt) {
  const fleet = game.fleet;
  if (!fleet || !Array.isArray(fleet.ships) || fleet.ships.length === 0) return;
  const ctx = fleetContext();
  for (const ship of fleet.ships) {
    if (ship.status === "awaitingStores") {
      reportFleetEvents(ship, resumeFleetShip(game, ship, ctx));
      continue;
    }
    const ice = localSeaIce(ship);
    const { arrived } = updateFleetShip(ship, dt * ice.speedMultiplier, ctx);
    ship.speed *= ice.speedMultiplier;
    if (!arrived) continue;
    reportFleetEvents(ship, resolveFleetArrival(game, ship, ctx));
  }
}

function reportFleetEvents(ship, events) {
  for (const event of events) {
    if (event.type === "delivery") {
      const goodName = goods[event.key]?.name || event.key;
      const line = `${ship.name} delivered ${event.units} ${goodName} to ${event.port}.`;
      if (event.significant) addNews("Fleet delivery", line);
      else showMessage(line, 2.4);
    } else if (event.type === "load") {
      const goodName = goods[event.key]?.name || event.key;
      showMessage(
        `${ship.name} loaded ${event.units} ${goodName} at ${event.port} for ${event.cost} crowns.`,
        2.4,
      );
    } else if (event.type === "stores") {
      addNews(
        "Fleet vessel waiting",
        `${ship.name} waits in ${event.port}: her stores cost ${event.cost} crowns and the purse cannot pay.`,
      );
    } else if (event.type === "storm") {
      const line = `${ship.name} rode out a storm${event.damage ? ` · ${event.damage} damage` : ""}.`;
      if (event.significant) addNews("Fleet vessel storms", line);
      else showMessage(line, 2.4);
    } else if (event.type === "pirate") {
      const line = event.repelled
        ? `${ship.name} repelled a pirate attack.`
        : `${ship.name} was raided · ${event.coinsLost} crowns and ${event.cargoLost} cargo lost.`;
      addNews(
        event.repelled ? "Pirates repelled" : "Fleet vessel raided",
        line,
      );
    }
  }
}

function startFleetRoute(shipId, ports) {
  const ctx = fleetContext();
  const result = assignRoute(game, shipId, ports, ctx);
  if (!result.ok) return result;
  const ship = game.fleet?.ships?.find((entry) => entry.id === shipId);
  const loaded = ship ? loadDepartureCargo(game, ship, ctx) : null;
  // Say what the first cargo cost, so the purse never shrinks unexplained.
  return { ...result, loaded: loaded?.ok ? loaded : null };
}

function fleetRouteSuggestions() {
  return suggestRouteTemplates(fleetContext());
}

function fleetShipById(shipId) {
  return game.fleet?.ships?.find((entry) => entry.id === shipId) ?? null;
}

function fleetLayUpPreview(shipId) {
  const vessel = fleetShipById(shipId);
  return vessel ? fleetLayUpSale(vessel, fleetContext()) : null;
}

function layUpFleetShip(shipId) {
  return clearFleetRoute(game, shipId, fleetContext());
}

// Harbors the captain has charted, which alone can be fleet stops.
function knownFleetPorts() {
  return ports
    .filter((port) => isWorldPointExplored(port.x, port.y))
    .map((port) => port.name);
}

function pointCurrentlyVisible(x, y) {
  const wx = nearestWrappedX(x, ship.x);
  if (Math.hypot(wx - ship.x, y - ship.y) > visibility.radius + 8) return false;
  let inside = false;
  const poly = visibility.polygon;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (
      a.y > y !== b.y > y &&
      wx < ((b.x - a.x) * (y - a.y)) / (b.y - a.y + 0.00001) + a.x
    )
      inside = !inside;
  }
  return inside;
}
function merchantVisible(merchant) {
  return (
    pointCurrentlyVisible(merchant.x, merchant.y) ||
    merchant.trackedUntil >= game.day
  );
}
function recordMerchantSighting(merchant) {
  const rival = rivalForMerchant(merchant);
  game.merchantSightings[merchant.id] = {
    name: merchant.name,
    rivalId: rival?.id,
    captain: rival?.captain,
    house: rival?.house,
    day: game.day,
    origin: merchant.origin,
    destination: merchant.destination,
    cargoKey: merchant.cargoKey,
    cargoUnits: merchant.cargoUnits,
  };
}
function nearestVisibleMerchant(x, y, radius) {
  let best = null,
    dBest = radius;
  for (const merchant of merchantShips) {
    if (!merchantVisible(merchant)) continue;
    const d = Math.hypot(x - nearestWrappedX(merchant.x, x), y - merchant.y);
    if (d < dBest) {
      dBest = d;
      best = merchant;
    }
  }
  return best;
}
function nearestFleetShip(x, y, radius) {
  let best = null,
    dBest = radius;
  for (const ship of game.fleet?.ships || []) {
    if (ship.status === "laidUp") continue;
    const d = Math.hypot(x - nearestWrappedX(ship.x, x), y - ship.y);
    if (d < dBest) {
      dBest = d;
      best = ship;
    }
  }
  return best;
}
function merchantEta(merchant) {
  return Math.max(
    1,
    Math.ceil(
      (merchant.routeLength - merchant.distance) /
        Math.max(1, merchant.speed) /
        12,
    ),
  );
}

function openVesselDetails(merchant) {
  if (!merchant) return;
  selectedMerchant = merchant;
  recordMerchantSighting(merchant);
  noteRivalSighting(merchant);
  const rival = rivalForMerchant(merchant);
  const rivalState = rival ? game.rivals.captains[rival.id] : null;
  document.getElementById("vesselFlag").textContent = rival
    ? `${rival.house} · ${rival.faction}`
    : "Registered merchant · " +
      dominantFaction(getPortByName(merchant.origin)).name;
  document.getElementById("vesselName").textContent = merchant.name;
  document.getElementById("vesselDescription").textContent = rival
    ? `${rival.captain} commands this vessel for ${rival.house}. ${rival.description}`
    : "A working trader sailing the regional economy in real time. Its arrival will alter market stock at " +
      merchant.destination +
      ".";
  document.getElementById("vesselRoute").textContent =
    merchant.origin + " → " + merchant.destination;
  document.getElementById("vesselEta").textContent =
    "About " +
    merchantEta(merchant) +
    " watch" +
    (merchantEta(merchant) === 1 ? "" : "es");
  document.getElementById("vesselCargo").textContent =
    merchant.cargoUnits + " units of " + goods[merchant.cargoKey].name;
  document.getElementById("vesselEffect").textContent =
    "Adds stock in " + merchant.destination + ", usually easing prices there.";
  document.getElementById("vesselRival").textContent = rivalState
    ? `${rivalRelationshipLabel(rivalState.relationship)} · ${rivalState.relationship >= 0 ? "+" : ""}${rivalState.relationship}`
    : "Independent trader";
  document.getElementById("vesselHouse").textContent = rivalState
    ? `${rival.style} · reputation ${rivalState.reputation} · ${rivalState.deliveries} deliveries`
    : "No major house affiliation";
  const arcSummary = rival ? rivalArcSummary(game.rivals, rival.id) : null;
  document.getElementById("vesselArc").textContent = arcSummary
    ? `${arcSummary.stageLabel} · ${merchantActivityLine(merchant)} ${arcSummary.line}`
    : "No personal stake in your affairs.";
  const src = buyPriceFor(getPortByName(merchant.origin), merchant.cargoKey),
    dst = sellPriceFor(getPortByName(merchant.destination), merchant.cargoKey),
    margin = dst - src;
  document.getElementById("vesselAssessment").innerHTML =
    "<p><b>Observed executable spread:</b> buy for " +
    src +
    " crowns in " +
    merchant.origin +
    " and sell for " +
    dst +
    " in " +
    merchant.destination +
    " (" +
    (margin >= 0 ? "+" : "") +
    margin +
    ' per unit).</p><p class="small">Quotes include broker spreads and port duties. Merchant traffic is not decorative: cargo is removed when a vessel departs and added when it arrives.</p>';
  const actions = document.getElementById("vesselRivalActions");
  actions.innerHTML = "";
  if (rival) {
    const intelligence = document.createElement("button");
    intelligence.className = "parchment";
    intelligence.textContent = "Exchange sailing intelligence · 8 crowns";
    intelligence.disabled = game.coins < 8;
    intelligence.onclick = () => {
      const result = tradeRivalIntelligence(
        game.rivals,
        rival.id,
        game.day,
        game.coins,
      );
      if (!result.ok) return showMessage(result.reason);
      game.rivals = result.state;
      game.coins = result.coins;
      merchant.trackedUntil = Math.max(
        merchant.trackedUntil,
        game.day + watchesToDays(5),
      );
      applyRivalEvents(result.events);
      addNews(
        `Terms exchanged with ${rival.captain}`,
        `${rival.house} shared its current route and will remain marked on your chart through Day ${game.day + watchesToDays(5)}.`,
      );
      showMessage("RIVAL INTELLIGENCE · Route tracking extended.", 4);
      openVesselDetails(merchant);
      updateHud();
    };
    const aid = document.createElement("button");
    aid.className = "parchment";
    aid.textContent = "Send spare provisions · 9 crowns";
    aid.disabled =
      game.coins < 9 ||
      (rivalState.lastAidDay > 0 &&
        game.day - rivalState.lastAidDay < watchesToDays(7));
    aid.onclick = () => {
      const result = aidRival(game.rivals, rival.id, game.day, game.coins);
      if (!result.ok) return showMessage(result.reason);
      game.rivals = result.state;
      game.coins = result.coins;
      addNews(
        `${rival.house} accepts your aid`,
        `${rival.captain} received provisions at sea and now regards you more warmly.`,
      );
      applyRivalEvents(result.events);
      showMessage("RIVAL AID · Relationship improved.", 4);
      openVesselDetails(merchant);
      updateHud();
    };
    actions.append(intelligence, aid);
    const arc = rivalArcSummary(game.rivals, rival.id);
    if (arc.path === "duel" && !arc.outcome) {
      const odds = Math.round(
        rivalDuelOdds(game.rivals, rival.id, rivalDuelStrength()) * 100,
      );
      const duel = document.createElement("button");
      duel.className = "parchment";
      duel.textContent = `Answer the challenge · ~${odds}% odds`;
      duel.onclick = () => {
        challengeRival(rival.id);
        openVesselDetails(merchant);
      };
      actions.append(duel);
    }
    if (arc.path === "merger" && !arc.outcome) {
      const cost = rivalMergerCost(game.rivals, rival.id);
      const merge = document.createElement("button");
      merge.className = "parchment";
      merge.textContent = `Accept the merger · ${formatCrowns(cost)}`;
      merge.disabled = game.coins < cost;
      merge.onclick = () => {
        mergeWithRival(rival.id);
        openVesselDetails(merchant);
      };
      actions.append(merge);
    }
  }
  document.getElementById("vesselPanel").style.display = "grid";
}
function closeVesselDetails() {
  document.getElementById("vesselPanel").style.display = "none";
  selectedMerchant = null;
}
function upcomingEvents(days = 9) {
  return findUpcomingEvents(game.scheduledEvents, game.day, days);
}
function bestTradeOpportunity() {
  return findBestTradeOpportunity(
    Object.keys(goods),
    ports,
    buyPriceFor,
    sellPriceFor,
  );
}
function makeIntelOffers(port) {
  const event =
    upcomingEvents(12).find(
      (e) => eventTemplates[e.templateId].port === port.name,
    ) || upcomingEvents(12)[0];
  const opportunity = bestTradeOpportunity();
  const connected = merchantShips.filter(
    (m) => m.origin === port.name || m.destination === port.name,
  );
  const merchant =
    connected[(game.day + port.name.length) % Math.max(1, connected.length)] ||
    merchantShips[(game.day + port.name.length) % merchantShips.length];
  const offers = [];
  if (event) {
    const t = eventTemplates[event.templateId];
    offers.push({
      id: "I" + game.intelSerial++,
      type: "forecast",
      title: "Political and market forecast",
      cost: 16,
      confidence: 88,
      eventId: event.id,
      affectedPort: t.port,
      startDay: event.startDay,
      expiresDay: event.endDay,
      body:
        t.forecast +
        " Expected near Day " +
        event.startDay +
        " in " +
        t.port +
        ".",
    });
  }
  const buyPort = getPortByName(opportunity.buy),
    sellPort = getPortByName(opportunity.sell),
    buyQuote = buyPriceFor(buyPort, opportunity.key),
    sellQuote = sellPriceFor(sellPort, opportunity.key);
  offers.push({
    id: "I" + game.intelSerial++,
    type: "market",
    title: "Factor’s price circular",
    cost: 10,
    confidence: 94,
    goodKey: opportunity.key,
    buyPort: opportunity.buy,
    sellPort: opportunity.sell,
    buyQuote,
    sellQuote,
    margin: sellQuote - buyQuote,
    expiresDay: game.day + watchesToDays(3),
    body:
      "Buy " +
      goods[opportunity.key].name +
      " in " +
      opportunity.buy +
      " for about " +
      buyQuote +
      " crowns and sell in " +
      opportunity.sell +
      " for about " +
      sellQuote +
      ". Estimated executable margin: " +
      (sellQuote - buyQuote) +
      " crowns per unit before prices move.",
  });
  offers.push({
    id: "I" + game.intelSerial++,
    type: "shipping",
    title: "Harbormaster’s sailing list",
    cost: 8,
    confidence: 96,
    merchantId: merchant.id,
    expiresDay: game.day + watchesToDays(5),
    body:
      merchant.name +
      " is carrying " +
      merchant.cargoUnits +
      " units of " +
      goods[merchant.cargoKey].name +
      " from " +
      merchant.origin +
      " to " +
      merchant.destination +
      ". The vessel will be tracked on your chart through Day " +
      (game.day + watchesToDays(5)) +
      ".",
  });
  return offers;
}
function ensureIntelOffers(port) {
  let cache = game.intelOffers[port.name];
  if (!cache || game.day - cache.refreshedDay >= watchesToDays(3)) {
    cache = { refreshedDay: game.day, offers: makeIntelOffers(port) };
    game.intelOffers[port.name] = cache;
  }
  return cache.offers;
}
function performIntelAction(report) {
  document.getElementById("reportPanel").style.display = "none";
  if (report.type === "forecast") {
    openTownDetails(getPortByName(report.affectedPort));
    return;
  }
  if (report.type === "market") {
    openTownDetails(getPortByName(report.sellPort));
    return;
  }
  if (report.type === "shipping") {
    const merchant = merchantShips.find((m) => m.id === report.merchantId);
    if (merchant) {
      openVesselDetails(merchant);
      return;
    }
  }
  openLedger("reports", "intel");
}
function showIntelReport(report) {
  document.getElementById("reportTitle").textContent = report.title;
  document.getElementById("reportValidity").textContent =
    "Purchased Day " +
    report.boughtDay +
    " in " +
    report.origin +
    " · " +
    report.confidence +
    "% confidence · valid through Day " +
    report.expiresDay;
  readingPages(document.getElementById("reportBody"), [
    report.body,
    `Immediate effect: ${intelEffectText(report)}`,
  ]);
  const action = document.getElementById("reportAction");
  action.textContent = intelActionLabel(report);
  action.onclick = () => performIntelAction(report);
  document.getElementById("reportPanel").style.display = "grid";
  document.getElementById("closeReport").focus();
}
function buyIntel(id) {
  if (!currentPort) return;
  const offers = ensureIntelOffers(currentPort),
    offer = offers.find((o) => o.id === id);
  if (!offer) return;
  const localStanding = Math.max(
    0,
    ...currentPort.factions.map(
      (faction) => game.factionStanding[faction.name] || 0,
    ),
  );
  const cost = adjustedIntelCost(offer.cost, localStanding);
  if (game.coins < cost)
    return showMessage("You cannot afford that intelligence report.");
  game.coins -= cost;
  offer.boughtDay = game.day;
  offer.origin = currentPort.name;
  const purchased = { ...offer };
  game.intelligence.unshift(purchased);
  offers.splice(offers.indexOf(offer), 1);
  if (offer.eventId) {
    const event = game.scheduledEvents.find((e) => e.id === offer.eventId);
    if (event) {
      event.known = true;
      const t = eventTemplates[event.templateId];
      revealContractDestination(getPortByName(t.port));
    }
  }
  if (offer.type === "market") {
    revealContractDestination(getPortByName(offer.buyPort));
    revealContractDestination(getPortByName(offer.sellPort));
  }
  if (offer.merchantId) {
    const merchant = merchantShips.find((m) => m.id === offer.merchantId);
    if (merchant) {
      merchant.trackedUntil = Math.max(
        merchant.trackedUntil,
        game.day + watchesToDays(5),
      );
      recordMerchantSighting(merchant);
    }
  }
  addNews(
    "Intelligence purchased",
    offer.title +
      " acquired in " +
      currentPort.name +
      " for " +
      cost +
      " crowns.",
  );
  renderPortSystems();
  updateHud();
  showIntelReport(purchased);
}

initializeMerchantShips();

const onLand = createWrappedPolygonLookup(
  lands.map(({ poly }) => poly),
  WORLD.w,
);

const roughSeaParticles = createRoughSeaParticles(roughSeas, onLand);
for (const particles of roughSeaParticles) {
  for (const particle of particles) {
    particle.cosScale = Math.cos(particle.rotation) * particle.scale;
    particle.sinScale = Math.sin(particle.rotation) * particle.scale;
  }
}
// Coastlines do not change after map generation. Cache their geometry once
// rather than recomputing centroids for every one of the 192 sight rays.
const visibilityLandGeometry = lands.map(({ poly }) => {
  const xs = poly.map(([x]) => x);
  const ys = poly.map(([, y]) => y);
  return {
    poly,
    center: polygonCentroid(poly),
    // A small conservative margin keeps floating-point boundary hits in the
    // exact edge tests; these bounds only reject impossible intersections.
    bounds: {
      left: Math.min(...xs) - 1,
      right: Math.max(...xs) + 1,
      top: Math.min(...ys) - 1,
      bottom: Math.max(...ys) + 1,
    },
  };
});
function buildVisibilityPolygon(force = false) {
  const baseWeather = weatherInSeaZone(getInterpolatedWeather());
  const lighting = sceneLighting(
    sceneTimeOfDay(),
    baseWeather.roughness,
    game.day,
  );
  const radius = currentVisibilityKm() * visibility.worldUnitsPerKm;
  const moved = Math.hypot(
    ship.x - visibility.lastX,
    ship.y - visibility.lastY,
  );
  if (
    !force &&
    moved < 5 &&
    Math.abs(radius - visibility.lastRadius) < 0.5 &&
    visibility.polygon.length
  )
    return;
  visibility.radius = radius;
  visibility.polygon.length = 0;
  visibility.terrainPolygon.length = 0;
  const nearShoreLandIndices = new Set();
  let landInSight = false;
  for (let i = 0; i < visibility.rays; i++) {
    const a = (i / visibility.rays) * Math.PI * 2;
    const dx = Math.cos(a),
      dy = Math.sin(a);
    const weatherRadius = directionalVisibilityRadius({
      baseWeather,
      position: ship,
      angle: a,
      day: game.day,
      voyageDistance: game.voyageDistance,
      horizonKm: visibility.horizonKm,
      worldUnitsPerKm: visibility.worldUnitsPerKm,
    });
    const localRadius =
      nightSightLimit(lighting, weatherRadius / visibility.worldUnitsPerKm) *
      visibility.worldUnitsPerKm;
    let hit = localRadius;
    let hitLandIndex = -1;
    for (const [landIndex, land] of visibilityLandGeometry.entries()) {
      const nearestOffset =
        Math.round((ship.x - land.center.x) / WORLD.w) * WORLD.w;
      for (const offset of [
        nearestOffset - WORLD.w,
        nearestOffset,
        nearestOffset + WORLD.w,
      ]) {
        if (
          !rayIntersectsBounds(
            ship.x - offset,
            ship.y,
            dx,
            dy,
            land.bounds,
            hit,
          )
        )
          continue;
        const poly = land.poly;
        for (let j = 0; j < poly.length; j++) {
          const a0 = poly[j],
            b0 = poly[(j + 1) % poly.length];
          const d = raySegmentDistance(
            ship.x,
            ship.y,
            dx,
            dy,
            a0[0] + offset,
            a0[1],
            b0[0] + offset,
            b0[1],
            hit,
          );
          if (d !== null && d < hit) {
            hit = d;
            hitLandIndex = landIndex;
          }
        }
      }
    }
    if (hitLandIndex >= 0) landInSight = true;
    const nearShore = hitLandIndex >= 0 && hit < 200;
    if (nearShore) nearShoreLandIndices.add(hitLandIndex);
    const visibleHit = Math.min(localRadius, hit + 5);
    const terrainHit = Math.min(localRadius, hit + (nearShore ? 170 : 5));
    visibility.polygon.push({
      x: ship.x + dx * visibleHit,
      y: ship.y + dy * visibleHit,
    });
    visibility.terrainPolygon.push({
      x: ship.x + dx * terrainHit,
      y: ship.y + dy * terrainHit,
    });
  }
  visibility.nearShoreLandIndices = [...nearShoreLandIndices];
  visibility.landInSight = landInSight;
  visibility.lastX = ship.x;
  visibility.lastY = ship.y;
  visibility.lastRadius = radius;
  visibility.revision = (visibility.revision || 0) + 1;
}
function polygonPath(c, points, scaleX = 1, scaleY = scaleX, offsetX = 0) {
  c.beginPath();
  points.forEach((p, i) =>
    i
      ? c.lineTo((p.x + offsetX) * scaleX, p.y * scaleY)
      : c.moveTo((p.x + offsetX) * scaleX, p.y * scaleY),
  );
  c.closePath();
}
let revealedVisibilityRevision = -1;
function revealCurrentView(force = false) {
  buildVisibilityPolygon(force);
  if (!visibility.polygon.length) return;
  if (!force && revealedVisibilityRevision === visibility.revision) return;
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
  revealedVisibilityRevision = visibility.revision;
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

function saveGameState() {
  if (!gameStarted || suppressSaving) return;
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
      gameStarted,
      mapSeed,
    });
    if (!storage.setItem(SAVE_KEY, serializeSave(data)))
      console.warn("Unable to save game state: storage is full or refused.");
  } catch (error) {
    console.warn("Unable to save game state.", error);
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
    revealedVisibilityRevision = -1;
    // Ports charted in the restored mask can now be offered as passages.
    if (currentPort) renderPortSystems();
    updateHud();
  });
  image.addEventListener("error", () => {
    if (pendingExploredMap === dataUrl) pendingExploredMap = null;
  });
  image.src = dataUrl;
}

function loadGameState() {
  if (automationConfig) return false;
  let saved;
  try {
    const serialized = storage.getItem(SAVE_KEY);
    saved = parseSave(serialized);
    if (!saved && serialized) {
      storage.setItem(SAVE_BACKUP_KEY, serialized);
      unreadableSaveKept = true;
    }
  } catch (error) {
    console.warn("Unable to load game state.", error);
    return false;
  }
  if (!saved) return false;

  wakeSystem.clear();
  Object.assign(game, saved.game);
  normalizeCampaignCounters(game);
  game.voyageLedger = normalizeVoyageLedger(saved.game.voyageLedger);
  game.marketNotes = normalizeMarketNotes(
    saved.game.marketNotes,
    ports.map((port) => port.name),
    Object.keys(goods),
  );
  game.mapSeed = mapSeed;
  // Saves from before seeded scenarios keep the iron emergency they began.
  game.scenario = replaceRestrictedScenario(
    normalizeMerchantScenario(saved.game.scenario, {
      portNames: ports.map((port) => port.name),
      goodKeys: Object.keys(goods),
      fallback: legacyScenarioInProgress(saved.game, saved.worldEvents)
        ? LEGACY_SCENARIO
        : generateScenario(mapSeed),
    }),
    {
      savedGame: saved.game,
      savedEvents: saved.worldEvents,
      replacement: () => generateScenario(mapSeed),
    },
  );
  game.laws = {
    charter: Boolean(saved.game.laws?.charter ?? saved.game.laws?.amberConvoy),
  };
  game.clock = normalizeClock({
    ...game.clock,
    timeOfDay: normalizeTimeOfDay(game.timeOfDay),
  });
  game.timeOfDay = clockTimeOfDay(game.clock.watch, game.clock.progress);
  game.firstMeridianCrossed = Boolean(game.firstMeridianCrossed);
  normalizeVoyageTimeState();
  game.windStrength = clamp(
    Number.isFinite(game.windStrength) ? game.windStrength : 0.14,
    0.08,
    0.22,
  );
  game.discoveries = normalizeDiscoveryState(game.discoveries);
  game.discoveries.rumorLeads = normalizeRumorLeads(
    game.discoveries.rumorLeads,
  );
  game.exploration = normalizeExplorationState(game.exploration);
  game.regionalCrises = normalizeCrisisState(game.regionalCrises);
  game.factionWars = normalizeFactionWarState(game.factionWars);
  // Saves from before border wars catch up silently to the campaign day.
  if (!saved.game.factionWars)
    game.factionWars = advanceFactionWars(game.factionWars, game.day, {
      standings: game.factionStanding,
      seed: game.mapSeed ?? "",
    }).state;
  for (const arc of Object.values(game.factionWars.wars))
    if (arc.phase === "settled" && arc.victor)
      applyWarOccupation(FACTION_WARS[arc.id], arc.victor);
  game.operations = normalizeOperationsState(game.operations);
  game.operations.crew = normalizeCrewState(game.operations.crew);
  game.specialists = normalizeSpecialistState(game.specialists);
  game.rivals = normalizeRivalState(game.rivals);
  game.maritimeHazards = normalizeMaritimeHazardState(game.maritimeHazards);
  game.seaRaid = normalizeSeaRaidState(game.seaRaid);
  game.voyageWeather = normalizeVoyageWeather(game.voyageWeather);
  game.legacy = normalizeLegacyState(game.legacy);
  game.quests = normalizeQuestState(saved.game.quests);
  game.legacyProgress ||= { piratesRepelled: 0 };
  game.legacyProgress.piratesRepelled = Math.max(
    0,
    Math.floor(Number(game.legacyProgress.piratesRepelled) || 0),
  );
  game.legacyProgress.fleetRevenue = Math.max(
    0,
    Math.floor(Number(game.legacyProgress.fleetRevenue) || 0),
  );
  game.legacyProgress.fleetDeliveries = Math.max(
    0,
    Math.floor(Number(game.legacyProgress.fleetDeliveries) || 0),
  );
  game.fleet = normalizeFleetState(game.fleet);
  game.shipwreck = normalizeShipwreckState(game.shipwreck);
  // Saves from before the hall of fame receive their voyage's identity now.
  if (typeof game.voyageId !== "string" || !game.voyageId)
    game.voyageId = createVoyageId();
  game.flagship = normalizeShipIdentity(saved.game.flagship, {
    day: game.day,
    piratesRepelled: game.legacyProgress.piratesRepelled,
    name: SHIP_CLASSES[game.shipUpgrades?.activeClass]?.vesselName,
  });
  game.navigation = normalizeNavigationState(
    game.navigation,
    ports.map((port) => port.name),
  );
  game.legal = normalizeLegalState(game.legal);
  game.warehouses = normalizeWarehouseState(game.warehouses);
  game.portProjects = normalizePortProjectState(game.portProjects);
  game.fortune = normalizeFortuneState(game.fortune);
  game.regionalEconomy = normalizeRegionalState(
    game.regionalEconomy,
    regionalPortSpecifications(),
    productionChains,
  );
  for (const key of Object.keys(goods)) {
    game.cargo[key] ??= 0;
    game.cargoCost[key] = Array.isArray(game.cargoCost[key])
      ? game.cargoCost[key]
      : [];
  }
  normalizeCargoLots(game, goods, "Legacy manifest", cargoCapacities());
  for (const [portName, warehouse] of Object.entries(game.warehouses))
    warehouse.lots = warehouse.lots
      .filter((lot) => goods[lot?.key])
      .map((lot, index) =>
        normalizeCargoLot(
          lot,
          lot.key,
          goods[lot.key],
          portName,
          game.day,
          index,
        ),
      );
  game.productionReports ||= {};
  const freshEconomy = createEconomyState(ports, goods);
  for (const port of ports) {
    game.economy[port.name] ||= {};
    for (const key of Object.keys(goods))
      game.economy[port.name][key] ||= freshEconomy[port.name][key];
  }
  const savedMapSeed = saved.mapSeed ?? saved.game.mapSeed;
  const savedShip = { ...saved.ship };
  if (!savedMapSeed) {
    const mapped = mapTransform.point(savedShip.x, savedShip.y);
    savedShip.x = mapped.x;
    savedShip.y = mapped.y;
    savedShip.trail = [];
  }
  Object.assign(ship, savedShip);
  ship.trail = Array.isArray(savedShip.trail) ? savedShip.trail : [];
  const restoredPosition = recoverNavigablePosition({
    position: ship,
    fallback: { x: HOME_PORT.spawnX, y: HOME_PORT.spawnY },
    isBlocked: onLand,
    wrapX,
  });
  const recoveredFromLand =
    restoredPosition.x !== ship.x || restoredPosition.y !== ship.y;
  ship.x = restoredPosition.x;
  ship.y = restoredPosition.y;
  if (!Number.isFinite(ship.angle)) ship.angle = 0;
  if (!Number.isFinite(ship.speed)) ship.speed = 0;
  if (recoveredFromLand) {
    ship.speed = 0;
    ship.anchored = true;
    ship.trail.length = 0;
  }
  applyShipUpgrades();
  merchantShips.length = 0;
  merchantShips.push(
    ...saved.merchants.map((merchant) => {
      const merchantIndex = Math.max(
        0,
        (Number(merchant.id?.slice(1)) || 1) - 1,
      );
      const rival =
        rivalForMerchant(merchant) ||
        RIVAL_CAPTAINS[merchantIndex % RIVAL_CAPTAINS.length];
      const restored = {
        ...merchant,
        name: restoredMerchantShipName(merchant.name, merchantIndex),
        rivalId: rival?.id,
        vesselClass:
          merchant.vesselClass ||
          merchantVesselClasses[merchantIndex % merchantVesselClasses.length],
      };
      if (savedMapSeed) return restored;
      const mapped = mapTransform.point(merchant.x, merchant.y);
      return { ...restored, x: mapped.x, y: mapped.y };
    }),
  );
  // Sightings remember the name a vessel sailed under; carry renamed hulls over.
  for (const merchant of merchantShips) {
    const sighting = game.merchantSightings?.[merchant.id];
    if (sighting && sighting.name !== merchant.name)
      sighting.name = restoredMerchantShipName(
        sighting.name,
        Math.max(0, (Number(merchant.id?.slice(1)) || 1) - 1),
      );
  }
  const savedShortage =
    saved.worldEvents?.shortage ?? saved.worldEvents?.ironShortage ?? {};
  worldEvents.shortage = {
    active: Boolean(savedShortage.active),
    startDay: Number(savedShortage.startDay) || 0,
  };
  gameStarted = saved.gameStarted;
  if (savedMapSeed) restoreExploredMap(saved.exploredMap);
  visibility.lastRadius = -1;
  camera.x = ship.x;
  camera.y = ship.y;
  return true;
}

function punchCurrentVisibility(
  c,
  worldToTargetX,
  worldToTargetY,
  canonical = false,
  visual = false,
) {
  const points = visual ? visibility.visualPolygon : visibility.polygon;
  if (!points.length) return;
  const base = canonical ? Math.floor(ship.x / WORLD.w) * WORLD.w : 0;
  const offsets = canonical ? [-base - WORLD.w, -base, -base + WORLD.w] : [0];
  for (const offsetX of offsets) {
    c.save();
    polygonPath(c, points, worldToTargetX, worldToTargetY, offsetX);
    c.clip();
    const sx = (ship.x + offsetX) * worldToTargetX,
      sy = ship.y * worldToTargetY;
    const radius = visibility.radius * Math.min(worldToTargetX, worldToTargetY);
    const g = c.createRadialGradient(sx, sy, radius * 0.5, sx, sy, radius);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(0.72, "rgba(0,0,0,.98)");
    g.addColorStop(0.89, "rgba(0,0,0,.66)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g;
    c.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
    c.restore();
  }
}

function updateVisualVisibility(time) {
  const points = visibility.polygon;
  if (!points.length) return;
  const previous = visibility.visualPolygon;
  const elapsed = Math.max(0, Math.min(100, time - visibility.visualTime));
  const mix = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / 140);
  const reset = previous.length !== points.length || elapsed > 100;
  visibility.visualPolygon = points.map((point, index) => {
    const dx = point.x - ship.x;
    const dy = point.y - ship.y;
    // Pull the painted edge slightly inward so it never reveals unseen water.
    const ripple =
      0.965 -
      0.017 * Math.sin(index * 0.23 + time * 0.00018) -
      0.012 * Math.sin(index * 0.61 - time * 0.00011);
    const distance = Math.hypot(dx, dy) || 1;
    const target = { x: ship.x + dx * ripple, y: ship.y + dy * ripple };
    if (
      reset ||
      Math.hypot(target.x - previous[index].x, target.y - previous[index].y) >
        180
    )
      return target;
    const previousRadius =
      ((previous[index].x - ship.x) * dx + (previous[index].y - ship.y) * dy) /
      distance;
    const radius = Math.min(
      distance * 0.995,
      Math.max(0, previousRadius + (distance * ripple - previousRadius) * mix),
    );
    return {
      x: ship.x + (dx / distance) * radius,
      y: ship.y + (dy / distance) * radius,
    };
  });
  visibility.visualTime = time;
}

function punchNearShoreTerrain(c) {
  if (!visibility.nearShoreLandIndices.length) return;
  c.save();
  c.globalAlpha = 0.38;
  c.fillStyle = "#000";
  for (const landIndex of visibility.nearShoreLandIndices) {
    const land = lands[landIndex];
    const center = visibilityLandGeometry[landIndex].center;
    const nearestOffset = Math.round((ship.x - center.x) / WORLD.w) * WORLD.w;
    for (const offset of [
      nearestOffset - WORLD.w,
      nearestOffset,
      nearestOffset + WORLD.w,
    ]) {
      c.save();
      c.beginPath();
      land.poly.forEach(([x, y], index) => {
        if (index) c.lineTo(x + offset, y);
        else c.moveTo(x + offset, y);
      });
      c.closePath();
      c.clip();
      polygonPath(c, visibility.terrainPolygon, 1, 1, offset);
      c.fill();
      c.restore();
    }
  }
  c.restore();
}

function isWorldCircleInViewport(x, y, radius, z = camera.zoom) {
  return wrappedCircleIntersectsViewport(
    x,
    y,
    radius,
    camera.x,
    camera.y,
    vw,
    vh,
    z * MAP_TILT_COS,
    WORLD.w,
  );
}

const roughSeaCrestStyle = createAlphaPalette("249,232,184", 0.1, 0.3);
const roughSeaShadowStyle = createAlphaPalette("57,61,47", 0.12, 0.23);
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

function drawAnimatedRoughSeas(c, time, z, particleScale = 1) {
  c.save();
  c.lineCap = "round";
  for (let seaIndex = 0; seaIndex < roughSeas.length; seaIndex++) {
    const sea = roughSeas[seaIndex];
    if (!isWorldCircleInViewport(sea.x, sea.y, Math.max(sea.rx, sea.ry), z))
      continue;
    const nearestX = nearestWrappedX(sea.x, camera.x);
    const particles = roughSeaParticles[seaIndex];
    if (!particles || particles.length === 0) continue;

    // Particle arrays are seeded shuffles, so a deterministic prefix subsample
    // keeps the same look at reduced counts.
    const count = Math.round(particles.length * particleScale);
    for (let i = 0; i < count; i++) {
      const particle = particles[i];
      const phase = time * particle.speed + particle.phaseOffset;
      const x = nearestX + particle.baseX + Math.cos(phase) * particle.swell;
      const y =
        sea.y + particle.baseY + Math.sin(phase * 1.35) * particle.swell * 0.45;
      const crest = (Math.sin(phase) + 1) * 0.5;
      const cos = particle.cosScale;
      const sin = particle.sinScale;

      // First stroke
      c.strokeStyle = roughSeaCrestStyle(0.1 + crest * 0.2);
      c.lineWidth = (1.2 + crest) / z;
      const c1y = -7 - crest * 3;
      const c2y = -2 - crest * 2;
      c.beginPath();
      c.moveTo(x - 15 * cos - 3 * sin, y - 15 * sin + 3 * cos);
      c.quadraticCurveTo(
        x - 8 * cos - c1y * sin,
        y - 8 * sin + c1y * cos,
        x - 1 * cos - 1 * sin,
        y - 1 * sin + 1 * cos,
      );
      c.quadraticCurveTo(
        x + 6 * cos - 9 * sin,
        y + 6 * sin + 9 * cos,
        x + 14 * cos - c2y * sin,
        y + 14 * sin + c2y * cos,
      );
      c.stroke();

      // Second stroke
      c.strokeStyle = roughSeaShadowStyle(0.12 + crest * 0.11);
      c.lineWidth = 1 / z;
      c.beginPath();
      c.moveTo(x - 10 * cos - 8 * sin, y - 10 * sin + 8 * cos);
      c.quadraticCurveTo(
        x - 3 * cos - 4 * sin,
        y - 3 * sin + 4 * cos,
        x + 4 * cos - 8 * sin,
        y + 4 * sin + 8 * cos,
      );
      c.quadraticCurveTo(
        x + 10 * cos - 12 * sin,
        y + 10 * sin + 12 * cos,
        x + 16 * cos - 7 * sin,
        y + 16 * sin + 7 * cos,
      );
      c.stroke();
    }
  }
  c.restore();
}

const mapButton = document.getElementById("mapButton");
const minimapWrap = document.getElementById("minimapWrap");
const minimap = document.getElementById("minimap");
const minimapCtx = minimap.getContext("2d");
const chartedCities = document.getElementById("chartedCities");
minimapCtx.drawImage(mapLayer, 0, 0, minimap.width, minimap.height);

function resize() {
  vw = innerWidth;
  vh = innerHeight;
  DPR = renderPixelRatio(vw, vh, window.devicePixelRatio, resolutionQuality());
  canvas.width = Math.floor(vw * DPR);
  canvas.height = Math.floor(vh * DPR);
  canvas.style.width = vw + "px";
  canvas.style.height = vh + "px";
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  // The exploration haze contains only soft washes and masks. Keep every
  // compositing pass at a fraction of CSS resolution, bounded by the tier.
  fogCanvas.width = Math.ceil(vw * graphics.maskScale);
  fogCanvas.height = Math.ceil(vh * graphics.maskScale);
  fogCadence.reset();
  viewportZoom = Math.max(0.72, Math.min(1.05, Math.min(vw / 720, vh / 650)));
  camera.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, viewportZoom * userZoom));
  vignetteGradient = ctx.createRadialGradient(
    vw / 2,
    vh / 2,
    Math.min(vw, vh) * 0.25,
    vw / 2,
    vh / 2,
    Math.max(vw, vh) * 0.72,
  );
  vignetteGradient.addColorStop(0, "rgba(0,0,0,0)");
  vignetteGradient.addColorStop(1, "rgba(32,20,10,.32)");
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
  openHarborService,
  playerShipLook,
  renameFlagship,
  refitFlagship,
  recordRivalSale(port, key, units) {
    game.rivals = recordPlayerTrade(game.rivals, {
      port: port.name,
      goodKey: key,
      units,
      day: game.day,
    });
    const competition = recordPlayerCompetition(game.rivals, {
      port: port.name,
      goodKey: key,
      day: game.day,
    });
    game.rivals = competition.state;
    if (competition.rivalId) {
      const rival = RIVAL_CAPTAINS.find(
        (entry) => entry.id === competition.rivalId,
      );
      addNews(
        `Market contested with ${rival.house}`,
        `Your ${goods[key].name} sale in ${port.name} undercut a recent delivery by ${rival.captain}.`,
      );
    }
    applyRivalEvents(competition.events);
  },
  renderRivalDossier() {
    renderRivalDossier(document.getElementById("rivalLedger"), {
      captains: RIVAL_CAPTAINS,
      state: game.rivals,
      day: game.day,
      currentPortName: currentPort?.name || null,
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
      port: currentPort,
      factionLore,
      openFleetLedger,
    });
  },
  clearCourse,
  courseBearing,
  surveyLeadFor,
  // The crew's next pay: what it costs and the day it falls due.
  nextWages: () => ({
    amount: crewWeeklyWage(game.operations.crew),
    day: game.operations.wagesDueDay,
  }),
  deliveryReserve,
  sceneTimeOfDay,
  routeGuidanceTo: (destination) =>
    routeGuidance(planCourse(ship, destination), WORLD.w),
  // The first charted shoal or squall on the leg the course card steers.
  courseLegHazardOn: (bearing) =>
    courseLegHazard({
      position: ship,
      heading: bearing.angle,
      distance: bearing.distance,
      shoals: worldShoals,
      roughSeas,
      worldWidth: WORLD.w,
    }),
  worldDistanceToLeagues,
  bestCargoCompartment,
  syncCargoCounts,
  RIVAL_CAPTAINS,
  updateMilestoneCompletion,
  rivalRelationshipLabel,
  crewVoyageModifiers,
  UPGRADE_SLOTS,
  CREW_ROLES,
  contractCargoCount,
  CARGO_COMPARTMENTS,
  createCargoLot,
  EXPLORATION_APPROACHES,
  chooseFactionCharter,
  factionRivals,
  SPECIALIST_ROSTER,
  recordPlayerCompetition,
  undertakeExpedition,
  handleDiscoveryDisposition,
  acceptContract,
  addNews,
  availableMarketGoods,
  buyPermit,
  buyPriceFor,
  pricingOptions,
  renderHarborPresentation,
  openHarborService,
  openMarketGood,
  grantShoreLeave,
  rememberLocalMarket,
  calculateShipIdentity,
  canTrade,
  cargoCapacities,
  cargoCondition,
  cargoCount,
  cargoLotDescription,
  cargoValueMultiplier,
  closeDiscoveryDetails,
  compassDirection,
  completeLegacyCapstone: completeLegacyCapstoneAndRecord,
  contractConflict,
  continueLegacySandbox,
  currentObjective: objectiveFor,
  currentVisibilityKm,
  stormArcPhrase,
  DISCOVERY_DISPOSITIONS,
  discoverySites,
  document,
  economyCondition,
  economyState,
  ensureContractOffers,
  FACTION_NAMES,
  factionPrivilege,
  game,
  get currentPort() {
    return currentPort;
  },
  get nearExplorationSite() {
    return nearExplorationSite;
  },
  get nearPort() {
    return nearPort;
  },
  getPortByName,
  goods,
  guildStanding,
  HOME_PORT,
  intelligenceFreshness,
  inventory: { ship },
  lawDetails,
  LEGACY_PATHS,
  legacyChecklist,
  legacyReadyForCapstone,
  legalStatusAt,
  localCurrent,
  hullConditionReadout,
  operationalShipStats,
  portVoyageEstimate,
  PORT_NAMES,
  portEvolution,
  productionChains,
  regionalSummary,
  saveGameState,
  sellPriceFor,
  seasonalSiteActive,
  SHIP_CLASSES,
  SHIP_COMPONENTS,
  SHIP_UPGRADES,
  shipSpeedKnots,
  showMessage,
  contractRewardFor,
  tradeQuote,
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
  eventTemplates,
  orientRoute,
  passConvoyLaw,
  renderPortSystems,
  resolveCrisisIntervention,
  routesFrom,
  showIntelReport,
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
  ui.dock.style.display = nearPort ? "block" : "none";
  revealCurrentView(true);
  if (message) showMessage(message, 4.5);
  if (save) saveGameState();
}

function beginGame() {
  nearPort = beginAtHomePort({
    camera,
    homePort: HOME_PORT,
    ports,
    ship,
  });
  gameStarted = true;
  addNews(
    "The first commission",
    `The ${FACTION_NAMES.syrrelwakeOarwrightPact} has posted three introductory commissions at ${PORT_NAMES.orvessaQuay}. Fulfill them to build influence.`,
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
  nearPort =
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
  if (game.dockedPortName && nearPort?.name === game.dockedPortName) {
    ship.anchored = true;
    openPort();
  }
}

function cargoCount() {
  return countCargo(game, contractCargoCount());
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
    currentPortName: currentPort?.name || null,
    nearPortName: nearPort?.name || null,
    homePortName: HOME_PORT.name,
  });
  return getPortByName(objective?.destination) ?? null;
}

function followCurrentObjective() {
  const objective = objectiveFor({
    game,
    currentPortName: currentPort?.name || null,
    nearPortName: nearPort?.name || null,
    homePortName: HOME_PORT.name,
  });
  if (objective.action === "dock") {
    openPort();
    // The first commissions are taken on the contract board, so land the
    // captain there rather than on the dock view the objective never named.
    if (objective.id === "dock-home" && currentPort) {
      openHarborService("trade", "contractBoard");
      document.getElementById("portPanel").style.display = "grid";
    }
    return;
  }
  if (
    ["trade", "vessel", "politics"].includes(objective.action) &&
    currentPort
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
ui.plottedCourseClear.addEventListener("click", () => {
  const destination = game.navigation.destination;
  clearCourse(game.navigation);
  updateHud();
  saveGameState();
  showMessage(`Course for ${destination} cleared.`);
});

function showMessage(text, seconds = 2.2) {
  const kind = noticeKind(text);
  // A confirmation the captain needs (a delivery paid, a danger) is not cut
  // short by a lesser notice raised in the same moment (the port news that
  // arrival triggers): that one waits its turn. Later feedback, such as the
  // result of a button the captain presses, still shows at once.
  if (
    messageTimer > 0.4 &&
    performance.now() - messageShownAt < NOTICE_HOLD_MS &&
    ui.message.classList.contains("show") &&
    NOTICE_PRIORITY[kind] < NOTICE_PRIORITY[ui.message.dataset.kind || "normal"]
  ) {
    if (
      queuedNotices.length < MAX_QUEUED_NOTICES &&
      !queuedNotices.some((notice) => notice.text === text)
    )
      queuedNotices.push({ text, seconds });
    return;
  }
  ui.message.classList.remove("show");
  ui.message.classList.toggle("event", kind !== "normal");
  ui.message.dataset.kind = kind;
  ui.message.textContent = text;
  if (kind !== "normal") void ui.message.offsetWidth;
  ui.message.classList.add("show");
  messageTimer = seconds;
  messageShownAt = performance.now();
  messagePlacementTimer = 0;
  placeMessage();
}

// Panels a notice must never cover. The notice is fixed above them all, so
// while one is open it is moved into space the panel leaves free.
const MESSAGE_CLEAR_PANELS = [
  "portPanel",
  "townPanel",
  "explorationPanel",
  "ledgerPanel",
  "shipPanel",
  "menuPanel",
  "leaderboardPanel",
  "shipwreckPanel",
  "reportPanel",
  "combatReport",
];
const MESSAGE_MARGIN = 6;
const MESSAGE_MIN_WIDTH = 220;
let messagePlacementTimer = 0;

function openNoticePanel() {
  for (const id of MESSAGE_CLEAR_PANELS) {
    const panel = document.getElementById(id);
    if (
      panel &&
      !panel.hidden &&
      getComputedStyle(panel).display !== "none" &&
      panel.getClientRects().length
    )
      return panel;
  }
  return null;
}

// Width of a block's text, not of the box it stretches to fill.
function textRight(element) {
  const range = document.createRange();
  range.selectNodeContents(element);
  return range.getBoundingClientRect().right;
}

function placeMessage() {
  const style = ui.message.style;
  style.left = style.top = style.bottom = style.maxWidth = "";
  if (!ui.message.classList.contains("show")) return;
  const panel = openNoticePanel();
  if (!panel) return;
  const height = ui.message.offsetHeight;
  // In harbor the header has a gap between the port's name and the purse
  // readouts: the notice sits there, clear of the tabs and the purse.
  const header = panel.querySelector(".port-header");
  const identity = header?.querySelector(".port-identity");
  const stats = header?.querySelector(".port-grid");
  if (identity && stats) {
    const statsBox = stats.getBoundingClientRect();
    const headerBox = header.getBoundingClientRect();
    const start = textRight(identity) + MESSAGE_MARGIN * 2;
    const end = statsBox.left - MESSAGE_MARGIN * 2;
    const sameRow = statsBox.top < identity.getBoundingClientRect().bottom;
    if (sameRow && end - start >= MESSAGE_MIN_WIDTH) {
      style.left = `${(start + end) / 2}px`;
      style.maxWidth = `${Math.min(540, end - start)}px`;
      style.top = `${Math.max(
        MESSAGE_MARGIN,
        headerBox.top + (headerBox.height - ui.message.offsetHeight) / 2,
      )}px`;
      style.bottom = "auto";
      return;
    }
  }
  // A centred dialog usually leaves a band above or below its paper.
  const paper = panel.firstElementChild?.getBoundingClientRect();
  if (!paper) return;
  style.bottom = "auto";
  if (paper.top >= height + MESSAGE_MARGIN * 2)
    style.top = `${Math.max(MESSAGE_MARGIN, (paper.top - height) / 2)}px`;
  else if (innerHeight - paper.bottom >= height + MESSAGE_MARGIN * 2)
    style.top = `${paper.bottom + (innerHeight - paper.bottom - height) / 2}px`;
  // A dialog that fills the screen (a harbor on a phone): the top edge holds
  // its title, never its controls.
  else style.top = `${MESSAGE_MARGIN}px`;
}

function hideMessage() {
  ui.message.classList.remove("show");
  messageTimer = 0;
}

function formatPopulation(value) {
  return new Intl.NumberFormat("en").format(value);
}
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
function fillChips(elementId, items) {
  const root = document.getElementById(elementId);
  root.innerHTML = "";
  items.forEach((item) => {
    const chip = document.createElement("span");
    chip.className = "resource-chip";
    chip.textContent = item;
    root.append(chip);
  });
}
function marketAssessment(port, key) {
  const buy = buyPriceFor(port, key),
    sell = sellPriceFor(port, key),
    mid = (buy + sell) / 2,
    ratio = mid / goods[key].base;
  const label = ratio < 0.84 ? "Bargain" : ratio > 1.22 ? "Expensive" : "Fair";
  return { buy, sell, label };
}

// Stores and days for a passage of `distance` with this ship and crew.
function voyageEstimateFor(distance) {
  const stats = operationalShipStats();
  const crew = crewVoyageModifiers(game.operations.crew);
  return estimateVoyageReadiness(
    distance,
    {
      ...stats,
      stormResistance: stats.stormResistance * crew.stormResistance,
      crewProvisionMultiplier: crew.provisionMultiplier,
    },
    game.operations.routePlan,
  );
}

// The passage from the ship's position to the next delivery due, so a shore
// party can be sized to leave it stocked and on time.
function deliveryReserve() {
  const name = nextContractDestination(game.activeContracts, null);
  const destination = name ? getPortByName(name) : null;
  if (!destination) return null;
  const contract = game.activeContracts
    .filter((entry) => entry.destination === name)
    .sort((a, b) => (a.deadline ?? Infinity) - (b.deadline ?? Infinity))[0];
  const distance =
    routeGuidance(
      planEstimateCourse({ x: ship.x, y: ship.y }, destination),
      WORLD.w,
    )?.distance ??
    wrappedDistance(ship.x, ship.y, destination.x, destination.y);
  const estimate = voyageEstimateFor(distance);
  return {
    destination: name,
    provisions: estimate.provisionsNeeded,
    days: estimate.days,
    deadline: Number.isFinite(contract?.deadline) ? contract.deadline : null,
    day: game.day,
  };
}

function portVoyageEstimate(origin, destination) {
  const key = `${origin.x},${origin.y}:${destination.x},${destination.y}`;
  // Measured along the course the chart would plot, so the atlas, the
  // commission board and the plotted-course card agree on a passage.
  let courseDistance = passageDistances.get(key);
  if (courseDistance === undefined) {
    courseDistance =
      routeGuidance(planEstimateCourse(origin, destination), WORLD.w)
        ?.distance ??
      passagePlanner.plan(origin, destination)?.distance ??
      null;
    passageDistances.set(key, courseDistance);
  }
  const laneDistance =
    courseDistance === null
      ? routeDistanceBetween(origin.name, destination.name)
      : null;
  const direct = courseDistance === null && laneDistance === null;
  const distance = direct
    ? wrappedDistance(origin.x, origin.y, destination.x, destination.y)
    : (courseDistance ?? laneDistance);
  return {
    ...voyageEstimateFor(distance),
    distance: Math.round(distance),
    direct,
  };
}

function openHarborService(tab, target) {
  const panel = document.getElementById("portPanel");
  activateSectionTabs(panel, tab);
  openPortWorkspace(tab, target);
  if (target === "voyageReadiness")
    document
      .getElementById("grantShoreLeave")
      ?.scrollIntoView({ block: "nearest" });
}

function renderHarborPresentation() {
  if (!currentPort) return;
  rememberLocalMarket();
  document.querySelectorAll("[data-service]").forEach((button) => {
    button.onclick = () =>
      openHarborService(button.dataset.service, button.dataset.target);
  });
  document.getElementById("portStores").textContent =
    `${game.operations.provisions}/30`;
  // The same hull figure the sea HUD shows, so the two never disagree.
  document.getElementById("portCondition").textContent =
    `${Math.round(Math.max(0, Math.min(100, Number(game.operations.components?.hull) || 0)))}%`;
  renderPortCity();
  renderDepartureReadiness();
  renderHarborBrief();
}

function openVoyageLedger() {
  openLedger("voyages");
  document.querySelector('#ledgerPanel .port-tab[data-tab="voyages"]').focus();
}

function renderHarborBrief() {
  const root = document.getElementById("harborBrief");
  root.replaceChildren();
  const suggestion = harborSuggestion(
    game,
    currentPort.name,
    worldEvents.shortage.active,
  );
  if (suggestion) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "harbor-suggestion";
    const title = document.createElement("b");
    title.textContent = suggestion.title + " →";
    const detail = document.createElement("span");
    detail.textContent = suggestion.detail;
    button.append(title, detail);
    button.onclick = () => {
      if (suggestion.good) openMarketGood(suggestion.good);
      else if (suggestion.tab === "chart") {
        plotCourse(
          game.navigation,
          suggestion.port,
          ports.map((p) => p.name),
        );
        renderPortSystems();
        updateHud();
        openChart();
        saveGameState();
      } else {
        openHarborService(
          suggestion.tab,
          suggestion.tab === "vessel" ? "shipyard" : "localLaw",
        );
        if (suggestion.vessel)
          selectCollectionEntry(
            document.getElementById("vesselCatalog"),
            SHIP_CLASSES[suggestion.vessel].name,
          );
      }
    };
    root.append(button);
  }
  const receipt = game.voyageLedger.history[0];
  if (receipt?.destination === currentPort.name) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = "arrivalReceipt";
    const profit = Math.round(voyageProfit(receipt));
    button.textContent = `Voyage result: ${profit >= 0 ? "+" : ""}${profit} crowns · View receipt →`;
    button.onclick = openVoyageLedger;
    root.append(button);
  }
  root.hidden = !root.children.length;
}

function grantShoreLeave() {
  if (!currentPort)
    return { ok: false, reason: "Dock before granting shore leave." };
  const preview = previewShoreLeave(
    game.operations,
    game.coins,
    game.day,
    game.activeContracts,
  );
  if (!preview.ok)
    return { ok: false, reason: "Not enough crowns for shore leave." };
  game.operations = preview.operations;
  game.coins -= preview.cost;
  recordVoyageEntry(game.voyageLedger, "leave", preview.cost, currentPort.name);
  const coinsBeforeDay = game.coins;
  advanceDays(preview.days);
  rememberLocalMarket();
  // Wages and other charges that fell due while the crew was ashore.
  const dueAshore = Math.max(0, coinsBeforeDay - game.coins);
  showMessage(
    `Shore leave restored the crew · ${preview.cost} crowns · 1 day${dueAshore ? ` · ${dueAshore} crowns in wages and dues paid while ashore` : ""}.`,
    5,
  );
  renderPortSystems();
  updateHud();
  saveGameState();
  return { ok: true, cost: preview.cost, days: preview.days };
}

document.getElementById("crewReadiness").onclick = () => {
  if (!currentPort && nearPort) openPort();
  if (currentPort) openHarborService("harbor", "voyageReadiness");
  else {
    renderShipPanel();
    activateSectionTabs(document.getElementById("shipPanel"), "crew");
    document.getElementById("shipPanel").style.display = "grid";
    showMessage("Grant shore leave at the next harbor’s Dock → Passage.", 4);
  }
};

function renderPortCity() {
  const port = currentPort;
  document.getElementById("portCityName").textContent = port.name;
  const surface = document.getElementById("portCityIllustration");
  surface.setAttribute(
    "aria-label",
    `Town plan of ${port.name}, with numbered destinations`,
  );
  drawPortCityPlan(surface, port, 0);
  const root = document.getElementById("portCityDetails");
  root.innerHTML = `<article class="detail-card"><div class="town-kicker">The local exchange</div><h3>Goods & industry</h3><p><b>Exports:</b> ${port.exports.join(", ")}</p><p><b>Imports:</b> ${port.imports.join(", ")}</p><div class="resource-list"></div><button type="button" class="parchment" data-service="market" data-target="productionChains">Visit the workshops →</button></article><article class="detail-card"><div class="town-kicker">The civic register</div><h3>People & power</h3><p>${formatPopulation(port.population)} people · ${port.government}</p><div class="city-factions"></div><button type="button" class="parchment" data-service="politics" data-target="localLaw">Visit council chambers →</button></article><article class="detail-card"><div class="town-kicker">Beyond this harbor</div><h3>Connected ports</h3><div class="city-connections"></div></article>`;
  for (const resource of port.resources) {
    const chip = document.createElement("span");
    chip.className = "resource-chip";
    chip.textContent = resource;
    root.querySelector(".resource-list").append(chip);
  }
  for (const faction of port.factions) {
    const row = document.createElement("div");
    row.className = "city-faction";
    row.innerHTML = `<div><b>${faction.name}</b><span>${faction.influence}% influence · standing ${game.factionStanding[faction.name] || 0}</span></div><div class="faction-bar"><span style="width:${faction.influence}%"></span></div>`;
    const lore = factionLore(faction, port);
    const details = document.createElement("details");
    details.className = "faction-lore";
    const summary = document.createElement("summary");
    summary.textContent = "History & motivations";
    details.append(summary);
    for (const text of [
      faction.note,
      lore.backstory,
      lore.history,
      lore.motivations,
    ]) {
      const paragraph = document.createElement("p");
      paragraph.textContent = text;
      details.append(paragraph);
    }
    row.append(details);
    root.querySelector(".city-factions").append(row);
  }
  const connections = root.querySelector(".city-connections");
  for (const route of routesFrom(port.name)) {
    const destination = getPortByName(
      route.a === port.name ? route.b : route.a,
    );
    if (!destination || !isWorldPointExplored(destination.x, destination.y))
      continue;
    const estimate = portVoyageEstimate(port, destination);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "atlas-route";
    button.innerHTML = `<span><b>${destination.name}</b><small>~${dayCount(estimate.days)} · ${estimate.provisionsNeeded} stores</small></span><span aria-hidden="true">→</span>`;
    button.onclick = () => openTownDetails(destination);
    connections.append(button);
  }
  if (!connections.children.length)
    connections.innerHTML =
      '<p class="small">Sail farther to reveal connected ports on your chart.</p>';
  root.querySelectorAll("[data-service]").forEach((button) => {
    button.onclick = () =>
      openHarborService(button.dataset.service, button.dataset.target);
  });
}

function renderDepartureReadiness() {
  const root = document.getElementById("departureReadiness");
  const destination = getPortByName(game.navigation.destination);
  const estimate =
    destination && destination !== currentPort
      ? portVoyageEstimate(currentPort, destination)
      : null;
  const ops = game.operations;
  const shortage = estimate
    ? Math.max(0, estimate.provisionsNeeded - ops.provisions)
    : 0;
  root.innerHTML = `<label class="town-kicker" for="departureDestination">Next passage</label><select id="departureDestination" aria-label="Next destination"><option value="">Choose a destination</option></select><div class="departure-metrics"><span>${estimate ? `~${dayCount(estimate.days)} · ${estimate.provisionsNeeded} stores${estimate.direct ? " · direct estimate" : ""}` : ""}</span></div><span class="departure-status ${shortage || ops.condition < 40 || ops.components.hull <= HULL_CRITICAL ? "needs-attention" : ""}">${shortage ? `Need ${shortage} more provisions before this passage` : ops.components.hull <= HULL_CRITICAL ? "Hull critical · she may founder at sea; repair her under Dock → Systems" : ops.condition < 40 ? "Critical vessel damage · repair her under Dock → Systems" : estimate ? "Stores cover the passage · weather may change" : ""}</span>`;
  const crew = crewReadiness(ops);
  const crewButton = document.createElement("button");
  crewButton.type = "button";
  crewButton.dataset.readiness = "crew";
  crewButton.classList.toggle("needs-attention", crew.needsRest);
  crewButton.textContent = `Crew ${Math.round(crew.morale)} morale · ${Math.round(crew.fatigue)} fatigue${crew.needsRest ? " · Rest advised" : ""}`;
  root.querySelector(".departure-metrics").append(crewButton);
  const select = root.querySelector("select");
  // Every port the Passage panel lists is offered here too, alongside the
  // ports already charted.
  const listed = new Set(passageDestinations());
  // A port the tracked goal names can be sailed for even before it is charted.
  const goalPort = objectivePort();
  if (goalPort) listed.add(goalPort.name);
  for (const port of ports
    .filter(
      (port) =>
        port !== currentPort &&
        (port.home ||
          port === destination ||
          listed.has(port.name) ||
          isWorldPointExplored(port.x, port.y)),
    )
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const option = document.createElement("option");
    option.value = port.name;
    option.textContent = port.name;
    option.selected = destination === port;
    select.append(option);
  }
  select.onchange = () => {
    if (select.value)
      plotCourse(
        game.navigation,
        select.value,
        ports.map((port) => port.name),
      );
    else clearCourse(game.navigation);
    updateHud();
    renderPortSystems();
    saveGameState();
    document.getElementById("departureDestination").focus();
  };
  root.querySelectorAll("[data-readiness]").forEach((button) => {
    button.onclick = () =>
      openHarborService(
        "harbor",
        button.dataset.readiness === "condition"
          ? "vesselInspection"
          : "voyageReadiness",
      );
  });
}

function renderTownOverview(port) {
  const root = document.getElementById("townOverview");
  const knownPorts = ports.filter(
    (candidate) =>
      candidate === port || isWorldPointExplored(candidate.x, candidate.y),
  );
  const accessible = (candidate, key) =>
    canTrade({
      state: game.legal,
      portName: candidate.name,
      good: key,
      status: legalStatusAt(candidate, key),
      day: game.day,
      units: 0,
    }).ok;
  const candidate = findBestTradeOpportunity(
    Object.keys(goods),
    knownPorts,
    (source, key) =>
      accessible(source, key) &&
      economyState(source, key).stock >= 1 &&
      availableMarketGoods(
        game.regionalEconomy[source.name],
        productionChains,
        Object.keys(goods),
        source.industries,
      ).has(key)
        ? tradeQuote(
            buyPriceFor(source, key),
            legalStatusAt(source, key),
            "buy",
          )
        : Infinity,
    (destination, key) =>
      accessible(destination, key)
        ? tradeQuote(
            sellPriceFor(destination, key),
            legalStatusAt(destination, key),
            "sell",
          )
        : -Infinity,
  );
  const opportunity = candidate?.margin > 0 ? candidate : null;
  const selling = game.cargoLots
    .filter(
      (lot) =>
        canTrade({
          state: game.legal,
          portName: port.name,
          good: lot.key,
          status: legalStatusAt(port, lot.key),
          day: game.day,
          units: game.cargo[lot.key],
          direction: "sell",
        }).ok,
    )
    .map((lot) => ({
      key: lot.key,
      value: Math.max(
        1,
        Math.round(
          tradeQuote(
            sellPriceFor(port, lot.key),
            legalStatusAt(port, lot.key),
            "sell",
          ) * cargoValueMultiplier(lot, port.name, goods[lot.key]),
        ),
      ),
    }))
    .sort((a, b) => b.value - a.value)[0];
  const reason = selling
    ? `Sell ${goods[selling.key].name}`
    : opportunity?.buy === port.name
      ? `Source ${goods[opportunity.key].name}`
      : opportunity?.sell === port.name
        ? `Bring ${goods[opportunity.key].name}`
        : "Explore the local exchange";
  const detail = selling
    ? `Your next lot could fetch ${selling.value} crowns here. Prices respond to each delivery.`
    : opportunity?.buy === port.name
      ? `${opportunity.sell} offers an indicative ${opportunity.margin}-crown spread per unit, after duties, before cargo quality and voyage costs.`
      : opportunity?.sell === port.name
        ? `Compare this market with ${opportunity.buy} before loading your hold.`
        : `Known exports: ${port.exports.slice(0, 3).join(", ")}.`;
  const origin = currentPort || nearPort;
  const atPort = origin === port;
  const estimate = origin && !atPort ? portVoyageEstimate(origin, port) : null;
  const standing = Math.max(
    ...port.factions.map((f) => game.factionStanding[f.name] || 0),
  );
  const privilege = factionPrivilege(standing);
  root.innerHTML = `<div class="atlas-overview-grid"><article class="atlas-opportunity"><div class="town-kicker">A reason to call here</div><h3>${reason}</h3><p>${detail}</p><button class="parchment" type="button" data-town-section="market">Inspect prices →</button></article><article class="atlas-passage"><div class="town-kicker">Captain’s passage</div><h3>${atPort ? "You are in this harbor" : estimate ? `~${dayCount(estimate.days)} at sea` : "Chart your approach"}</h3><p>${estimate ? `From ${origin.name} · ${leaguesText(estimate.distance)} · ${estimate.provisionsNeeded} provisions${estimate.direct ? ". Direct estimate; actual sailing may take longer." : ". Estimated along a navigable sea route; weather and steering may change arrival."}` : atPort ? "Dock to trade, commission a vessel, or prepare the next voyage." : `${leaguesText(wrappedDistance(ship.x, ship.y, port.x, port.y))} from your ship. Inspect the chart before departing.`}</p><span class="atlas-note">${estimate ? `${game.operations.provisions >= estimate.provisionsNeeded ? "Stores cover this passage" : `Load ${estimate.provisionsNeeded - game.operations.provisions} more provisions`}` : "Your course is shown on the world chart"}</span></article></div><div class="atlas-section-heading"><div><div class="town-kicker">Local exchange</div><h3>Demand & supply</h3></div><span class="small">Live estimates · Day ${game.day}</span></div><div id="townDemand" class="town-demand"></div><div class="atlas-overview-grid"><article class="atlas-conditions"><div class="town-kicker">Before you arrive</div><h3>Law & local standing</h3><p>${currentLawText(port)}</p><span class="atlas-note">${privilege.label} · ${standing} standing · ${privilege.privilege}</span><button class="parchment" type="button" data-town-section="politics">Inspect factions →</button></article><article class="atlas-connections"><div class="town-kicker">Charted connections</div><h3>Where next?</h3><div id="townConnections"></div></article></div>`;
  const available = availableMarketGoods(
    game.regionalEconomy[port.name],
    productionChains,
    Object.keys(goods),
    port.industries,
  );
  const demand = Object.keys(goods)
    .filter((key) => available.has(key))
    .sort(
      (a, b) =>
        Math.abs(
          1 - economyState(port, b).stock / economyState(port, b).target,
        ) -
        Math.abs(
          1 - economyState(port, a).stock / economyState(port, a).target,
        ),
    )
    .slice(0, 3);
  const demandRoot = document.getElementById("townDemand");
  for (const key of demand) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "demand-card";
    const status = legalStatusAt(port, key);
    const condition = economyCondition(port, key);
    button.innerHTML = `<span class="resource-icon-frame"><svg class="resource-icon" aria-hidden="true"><use href="#resource-${key}"/></svg></span><b>${goods[key].name}</b><span class="market-condition ${["Shortage", "Tight"].includes(condition) ? "condition-shortage" : ["Surplus", "Glut"].includes(condition) ? "condition-surplus" : ""}">${condition}</span><small>Buy ${tradeQuote(buyPriceFor(port, key), status, "buy")} · Sell ${tradeQuote(sellPriceFor(port, key), status, "sell")}</small><small>${lawDetails(status).label}</small>`;
    button.onclick = () =>
      activateSectionTabs(document.getElementById("townPanel"), "market");
    demandRoot.append(button);
  }
  root.querySelectorAll("[data-town-section]").forEach((button) => {
    button.onclick = () =>
      activateSectionTabs(
        document.getElementById("townPanel"),
        button.dataset.townSection,
      );
  });
  const connections = document.getElementById("townConnections");
  for (const route of routesFrom(port.name)) {
    const destination = getPortByName(
      route.a === port.name ? route.b : route.a,
    );
    if (!isWorldPointExplored(destination.x, destination.y)) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "atlas-route";
    const passage = portVoyageEstimate(port, destination);
    button.innerHTML = `<svg viewBox="0 0 52 24" aria-hidden="true"><circle cx="4" cy="18" r="3"/><path d="M7 18Q22 18 25 9T45 5"/><circle cx="48" cy="5" r="3"/></svg><span><b>${destination.name}</b><small>~${dayCount(passage.days)} · ${passage.provisionsNeeded} stores</small></span><span aria-hidden="true">→</span>`;
    button.onclick = () => openTownDetails(destination);
    connections.append(button);
  }
  if (!connections.children.length)
    connections.innerHTML =
      '<p class="small">Sail farther to reveal connected ports on your chart.</p>';
  document.getElementById("townSeal").textContent = port.name
    .split(/\s+/)
    .map((word) => word[0])
    .slice(0, 2)
    .join("");
  document.getElementById("townSceneStatus").textContent =
    `${seasonAtDay(game.day).label} · ${port.prosperity} prosperity · ${port.security}`;
  document
    .getElementById("townIllustration")
    .setAttribute(
      "aria-label",
      `${seasonAtDay(game.day).label} illustration of ${port.name}`,
    );
  drawMenuPort(document.getElementById("townIllustration"), port, 0);
}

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

function drawMenuPort(surface, port, time) {
  const pointer = portScenePointers.get(surface);
  const lighting = sceneLighting(
    sceneTimeOfDay(),
    currentWeather().roughness,
    game.day,
  );
  const resources = port.resources.join(" ").toLowerCase();
  const name = hasPortMiniature(port.name)
    ? port.name
    : /iron|coal|ore|mine/.test(resources)
      ? PORT_NAMES.drazhOvek
      : /timber|grain|field/.test(resources)
        ? PORT_NAMES.vesperport
        : /pearl|fish|glass/.test(resources)
          ? PORT_NAMES.mirravel
          : PORT_NAMES.heliovar;
  const options = {
    width: surface.width,
    height: surface.height,
    name,
    time,
    lighting,
    season: portSeason(port),
    evolution: harborEvolution(port),
    windAngle: game.windAngle,
    pointer,
    reducedMotion: reducedMotion.matches,
    architecture: menuPortArt,
    ship:
      currentPort === port
        ? portArrivalFrame(PORT_ARRIVAL_DURATION).ship
        : undefined,
    drawPlayerShip(c, pose, light, clock) {
      c.save();
      c.translate(pose.x, pose.y);
      c.scale(pose.scale, pose.scale);
      drawShip(
        c,
        0,
        0,
        pose.angle,
        game.windAngle,
        game.windStrength,
        game.shipUpgrades.activeClass,
        2,
        {
          sailKey: surface,
          time: clock / 1000,
          roughness: currentWeather().roughness * 0.2,
          speed: pose.speed,
          anchored: pose.speed === 0,
          reducedMotion: reducedMotion.matches,
          lighting: light,
          ...playerShipLook(),
        },
      );
      c.restore();
    },
  };
  drawHarborPlate(surface, port, { ...options, art: menuPortArt });
}

// The dock's city tab is a bird's-eye town plan rather than the chart's
// harbor miniature; its destination callouts follow the drawn landmarks.
const cityPlans = new Map();
let cityPlanHighlight = null;
const cityPlanLabels = new WeakMap();
const cityCallouts = new WeakMap();
const cityPlateResize = new WeakMap();
function cityPlanFor(port) {
  const evolution = portEvolution(game.regionalEconomy[port.name]);
  const key = `${port.population}|${port.prosperity}|${JSON.stringify(evolution)}`;
  const cached = cityPlans.get(port.name);
  if (cached?.key === key) return cached.plan;
  const plan = generateCityPlan(port, { evolution });
  cityPlans.set(port.name, { key, plan });
  return plan;
}

function drawPortCityPlan(surface, port, time) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.round(surface.clientWidth * ratio);
  const height = Math.round(surface.clientHeight * ratio);
  if (!width || !height) return;
  if (surface.width !== width || surface.height !== height) {
    // Re-engraving the plate takes a few hundred milliseconds, so wait for
    // a resize to settle; CSS stretches the old plate meanwhile.
    const pending = cityPlateResize.get(surface);
    const size = `${width}x${height}`;
    if (pending?.size !== size) {
      cityPlateResize.set(surface, { size, since: performance.now() });
      if (surface.width > 1) return;
    } else if (performance.now() - pending.since < 180 && surface.width > 1)
      return;
    surface.width = width;
    surface.height = height;
  }
  const plan = cityPlanFor(port);
  drawCityPlate(surface, plan, {
    time,
    reducedMotion: reducedMotion.matches,
    highlight: cityPlanHighlight,
    callouts: cityCallouts.get(surface) ?? [],
  });
  placeCityLabels(surface, plan, ratio);
}

function placeCityLabels(surface, plan, ratio) {
  const key = `${plan.name}|${plan.seed}|${surface.width}x${surface.height}`;
  if (cityPlanLabels.get(surface) === key) return;
  const scene = surface.parentElement;
  const buttons = [...scene.querySelectorAll(".city-location[data-landmark]")];
  const sizes = {};
  for (const button of buttons)
    sizes[button.dataset.landmark] = {
      width: button.offsetWidth,
      height: button.offsetHeight,
    };
  if (buttons.some((button) => !button.offsetWidth)) return;
  const width = surface.clientWidth;
  const height = surface.clientHeight;
  const anchors = cityAnchorPoints(plan, surface.width, surface.height).map(
    (anchor) => ({ ...anchor, x: anchor.x / ratio, y: anchor.y / ratio }),
  );
  const heading = scene.querySelector(".city-scene-heading");
  const note = scene.querySelector(".city-map-note");
  const reserved = [heading, note].filter(Boolean).map((element) => ({
    left: element.offsetLeft - 6,
    top: element.offsetTop - 6,
    width: element.offsetWidth + 12,
    height: element.offsetHeight + 12,
  }));
  reserved.push(
    { left: width - 125, top: 0, width: 125, height: 130 },
    { left: width - 235, top: height - 70, width: 235, height: 70 },
  );
  const city = cityScreenBounds(plan, surface.width, surface.height);
  const avoid = [
    {
      left: city.left / ratio,
      top: city.top / ratio,
      width: city.width / ratio,
      height: city.height / ratio,
    },
  ];
  const layout = layoutCityLabels(anchors, {
    width,
    height,
    sizes,
    reserved,
    avoid,
  });
  const callouts = [];
  for (const button of buttons) {
    const spot = layout[button.dataset.landmark];
    if (!spot) continue;
    button.style.left = `${spot.left}px`;
    button.style.top = `${spot.top}px`;
    callouts.push({
      id: button.dataset.landmark,
      anchor: { x: spot.anchor.x * ratio, y: spot.anchor.y * ratio },
      end: { x: spot.end.x * ratio, y: spot.end.y * ratio },
    });
  }
  cityCallouts.set(surface, callouts);
  cityPlanLabels.set(surface, key);
}

{
  const surface = document.getElementById("portCityIllustration");
  const scene = surface.parentElement;
  for (const button of scene.querySelectorAll(".city-location")) {
    const show = () => (cityPlanHighlight = button.dataset.landmark);
    const hide = () => {
      if (cityPlanHighlight === button.dataset.landmark)
        cityPlanHighlight = null;
    };
    button.addEventListener("pointerenter", show);
    button.addEventListener("focus", show);
    button.addEventListener("pointerleave", hide);
    button.addEventListener("blur", hide);
  }
  const nearestLandmark = (event) => {
    if (!currentPort) return null;
    const rect = surface.getBoundingClientRect();
    const ratio = surface.width / rect.width;
    const x = (event.clientX - rect.left) * ratio;
    const y = (event.clientY - rect.top) * ratio;
    let best = null;
    for (const anchor of cityAnchorPoints(
      cityPlanFor(currentPort),
      surface.width,
      surface.height,
    )) {
      const distance = Math.hypot(anchor.x - x, anchor.y - y) / ratio;
      if (distance < 28 && (!best || distance < best.distance))
        best = { id: anchor.id, distance };
    }
    return best?.id ?? null;
  };
  surface.addEventListener("pointermove", (event) => {
    const id = nearestLandmark(event);
    surface.style.cursor = id ? "pointer" : "";
    cityPlanHighlight = id;
  });
  surface.addEventListener("pointerleave", () => {
    cityPlanHighlight = null;
  });
  surface.addEventListener("click", (event) => {
    const id = nearestLandmark(event);
    if (id)
      scene.querySelector(`.city-location[data-landmark="${id}"]`).click();
  });
}

let lastPortPanelFrame = 0;
function animatePortPanels(now) {
  if (now - lastPortPanelFrame < (reducedMotion.matches ? 250 : 33)) return;
  const elapsed = Math.min(100, now - lastPortPanelFrame);
  lastPortPanelFrame = now;
  for (const [id, port] of [
    ["portCityIllustration", currentPort],
    ["townIllustration", selectedTown],
  ]) {
    const surface = document.getElementById(id);
    if (
      !port ||
      !surface.closest(".port-panel").classList.contains("active") ||
      !surface.getClientRects().length
    )
      continue;
    if (id === "portCityIllustration") {
      drawPortCityPlan(surface, port, now);
      continue;
    }
    const pointer = portScenePointers.get(surface);
    const mix = 1 - Math.exp(-elapsed / 110);
    pointer.x += (pointer.targetX - pointer.x) * mix;
    pointer.y += (pointer.targetY - pointer.y) * mix;
    drawMenuPort(surface, port, now);
  }
}

// A port atlas opened from the chart returns to the chart when it closes, so
// several ports can be compared without reopening the chart each time.
let townReturnsToChart = false;
function openTownDetails(port) {
  if (!port) return;
  const fromChart =
    minimapWrap.style.display === "grid" ||
    (townReturnsToChart &&
      document.getElementById("townPanel").style.display === "grid");
  if (currentPort === port) {
    townReturnsToChart = false;
    closeTownDetails();
    if (fromChart) minimapWrap.style.display = "none";
    renderPortSystems();
    const panel = document.getElementById("portPanel");
    activateSectionTabs(panel, "city");
    panel.style.display = "grid";
    panel.querySelector(".port-tab.active").focus();
    return;
  }
  townReturnsToChart = fromChart;
  if (fromChart) minimapWrap.style.display = "none";
  selectedTown = port;
  document.getElementById("townRealm").textContent =
    port.realm + " · " + port.land;
  document.getElementById("townName").textContent =
    port.name + (port.home ? " · Home Port" : "");
  document.getElementById("townFlavor").textContent = port.flavor;
  document.getElementById("townPopulation").textContent = formatPopulation(
    port.population,
  );
  document.getElementById("townGovernment").textContent = port.government;
  document.getElementById("townProsperity").textContent = port.prosperity;
  document.getElementById("townSecurity").textContent = port.security;
  document.getElementById("townDominantFaction").textContent =
    dominantFaction(port).name + " (" + dominantFaction(port).influence + "%)";
  const aftermath = portAftermath(game.regionalCrises, port.name);
  const harborLight = harborBeacon(port);
  document.getElementById("townBeacon").textContent = portProjectsAt(
    game.portProjects,
    port.name,
  ).lighthouse
    ? `${harborLight.beacon.label} · your endowment`
    : harborLight.lit
      ? harborLight.beacon.label
      : "No lighthouse";
  const consequences = [
    ...aftermath.scars.map(
      (scar) =>
        `${scar.label}: ${scar.description} Harbor prices +${Math.round((scar.portPrice - 1) * 100)}%.`,
    ),
    ...warsAtPort(game.factionWars, port.name).map((arc) => {
      const [left, right] = arc.template.ports;
      const enemy = port.name === left ? right : left;
      if (arc.phase === "brewing")
        return `${arc.template.title}: war with ${enemy} is imminent.`;
      if (arc.phase === "active")
        return `${arc.template.title}: at war with ${enemy}; materials of war are dear.`;
      if (!arc.victor)
        return `${arc.template.title}: an armed truce holds with ${enemy}.`;
      return arc.victor === port.name
        ? `${arc.template.title}: won borderlands from ${enemy}.`
        : `${arc.template.title}: ceded borderlands to ${enemy}; imports carry a war indemnity.`;
    }),
  ];
  const consequenceText = document.getElementById("townConsequences");
  consequenceText.textContent = consequences.join(" ");
  consequenceText.hidden = consequences.length === 0;
  const factions = document.getElementById("townFactions");
  factions.innerHTML = "";
  port.factions.forEach((faction) => {
    const row = document.createElement("div");
    row.className = "faction-row";
    const head = document.createElement("div");
    head.className = "faction-head";
    const name = document.createElement("span");
    name.textContent = faction.name;
    const share = document.createElement("span");
    share.textContent =
      faction.influence +
      "% local · your standing " +
      (game.factionStanding[faction.name] || 0);
    head.append(name, share);
    const bar = document.createElement("div");
    bar.className = "faction-bar";
    const fill = document.createElement("span");
    fill.style.width = faction.influence + "%";
    bar.append(fill);
    const note = document.createElement("div");
    note.className = "faction-note";
    note.textContent = faction.note;
    const lore = factionLore(faction, port);
    const details = document.createElement("details");
    details.className = "faction-lore";
    const summary = document.createElement("summary");
    summary.textContent = "Backstory, history & motivations";
    for (const [heading, text] of [
      ["Backstory", lore.backstory],
      ["History", lore.history],
      ["Motivations", lore.motivations],
    ]) {
      const section = document.createElement("p");
      const label = document.createElement("b");
      label.textContent = `${heading}: `;
      section.append(label, document.createTextNode(text));
      details.append(section);
    }
    details.prepend(summary);
    row.append(head, bar, note, details);
    factions.append(row);
  });
  fillChips("townResources", port.resources);
  const commerce = document.getElementById("townCommerce");
  commerce.innerHTML = "";
  const exportsLine = document.createElement("p");
  exportsLine.innerHTML = "<b>Exports:</b> ";
  exportsLine.append(document.createTextNode(port.exports.join(", ") + "."));
  const importsLine = document.createElement("p");
  importsLine.innerHTML = "<b>Imports:</b> ";
  importsLine.append(document.createTextNode(port.imports.join(", ") + "."));
  commerce.append(exportsLine, importsLine);
  const routes = document.getElementById("townRoutes");
  routes.innerHTML = "";
  port.routes.forEach((route) => {
    const row = document.createElement("div");
    row.className = "route-row";
    const title = document.createElement("div");
    title.className = "route-title";
    const name = document.createElement("span");
    name.textContent = route.name + " → " + route.to;
    const risk = document.createElement("span");
    risk.className = "route-risk";
    risk.textContent = routeRisk(route);
    title.append(name, risk);
    const meta = document.createElement("div");
    meta.className = "route-meta";
    meta.textContent = route.days + " · Main cargo: " + route.cargo + ".";
    row.append(title, meta);
    routes.append(row);
  });
  const intel = document.getElementById("townMarketIntel");
  intel.innerHTML = "";
  Object.keys(goods).forEach((key) => {
    const assessment = marketAssessment(port, key);
    const cell = document.createElement("div");
    cell.className = "market-good";
    const good = document.createElement("b");
    good.textContent = goods[key].name;
    const price = document.createElement("span");
    price.textContent =
      "Buy " +
      assessment.buy +
      " · Sell " +
      assessment.sell +
      " · " +
      assessment.label +
      " · " +
      economyCondition(port, key);
    cell.append(good, price);
    intel.append(cell);
  });
  document.getElementById("townPlayerStanding").innerHTML =
    '<p class="small"><b>Your strongest local connection:</b> ' +
    port.factions
      .map((f) => ({ name: f.name, value: game.factionStanding[f.name] || 0 }))
      .sort((a, b) => b.value - a.value)[0].name +
    " (" +
    port.factions
      .map((f) => ({ name: f.name, value: game.factionStanding[f.name] || 0 }))
      .sort((a, b) => b.value - a.value)[0].value +
    ")</p>";
  document.getElementById("townLaw").textContent = currentLawText(port);
  const activeRoot = document.getElementById("townActiveEvents");
  activeRoot.innerHTML = "";
  const visibleEvents = activeEventsAt(port.name);
  const knownFuture = game.scheduledEvents.filter(
    (e) =>
      e.known && !e.started && eventTemplates[e.templateId].port === port.name,
  );
  visibleEvents.forEach((e) => {
    const t = eventTemplates[e.templateId],
      box = document.createElement("div");
    box.className = "event-banner event-live";
    box.innerHTML =
      "<b>" +
      t.title +
      " · Day " +
      e.startDay +
      "–" +
      e.endDay +
      "</b>" +
      t.description;
    activeRoot.append(box);
  });
  knownFuture.forEach((e) => {
    const t = eventTemplates[e.templateId],
      box = document.createElement("div");
    box.className = "intel-card event-forecast";
    box.innerHTML =
      "<b>CONFIDENTIAL FORECAST · Day " +
      e.startDay +
      '</b><p class="small">' +
      t.forecast +
      "</p>";
    activeRoot.append(box);
  });
  if (!visibleEvents.length && !knownFuture.length)
    activeRoot.innerHTML =
      '<p class="empty-note">No active crisis or verified forecast is recorded here.</p>';
  const dockButton = document.getElementById("townDockButton");
  dockButton.style.display = nearPort === port ? "block" : "none";
  const courseButton = document.getElementById("townCourseButton");
  const isCurrentCourse = game.navigation.destination === port.name;
  courseButton.textContent = isCurrentCourse
    ? "Clear Plotted Course"
    : `Set Course for ${port.name}`;
  courseButton.dataset.action = isCurrentCourse ? "clear" : "plot";
  // No point plotting a course to the port you're already docked at.
  courseButton.style.display = nearPort === port ? "none" : "block";
  renderTownOverview(port);
  activateSectionTabs(document.getElementById("townPanel"), "overview");
  document.getElementById("townPanel").style.display = "grid";
  document.querySelector("#townPanel .port-tab.active").focus();
}
function closeTownDetails() {
  document.getElementById("townPanel").style.display = "none";
  selectedTown = null;
  if (townReturnsToChart) {
    townReturnsToChart = false;
    minimapWrap.style.display = "grid";
    renderChart();
    document.getElementById("closeMap").focus({ preventScroll: true });
    return;
  }
  if (
    currentPort &&
    document.getElementById("portPanel").style.display === "grid"
  )
    document.querySelector("#portPanel .port-tab.active").focus();
  else (nearPort ? ui.dock : mapButton).focus();
}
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

function renderFog(time, lighting) {
  if (!gameStarted) return;
  const season = seasonalAppearance(
    debugSeasonDay ?? game.day,
    seasonalWorldRendering.biomeAt(camera.x, camera.y),
  );
  buildVisibilityPolygon();
  updateVisualVisibility(time);
  if (
    !fogCadence.shouldRender(time, {
      x: camera.x * camera.zoom,
      y: camera.y * camera.zoom * MAP_TILT_COS,
      width: vw,
      height: vh,
      key: `${camera.zoom}:${visibility.revision}:${revealedVisibilityRevision}:${season.key}`,
      drift: Math.round(lighting.daylight * 100),
      tick: renderTick,
    })
  ) {
    ctx.drawImage(fogCanvas, 0, 0, vw, vh);
    return;
  }
  const f = fogCtx;
  const scale = graphics.maskScale;
  const width = Math.ceil(vw * scale),
    height = Math.ceil(vh * scale);
  if (horizonMask.width !== width || horizonMask.height !== height) {
    horizonMask.width = width;
    horizonMask.height = height;
  }
  const h = horizonCtx;
  h.setTransform(1, 0, 0, 1, 0, 0);
  h.clearRect(0, 0, width, height);
  h.save();
  h.translate(width / 2, height / 2);
  h.scale(camera.zoom * scale, camera.zoom * MAP_TILT_COS * scale);
  h.translate(-camera.x, -camera.y);
  // Previously surveyed water reads as a faded chart beneath the haze.
  h.globalAlpha = 0.78;
  for (const offset of worldCopiesNear(camera.x))
    h.drawImage(exploredMask, offset, 0, WORLD.w, WORLD.h);
  h.globalAlpha = 1;
  punchCurrentVisibility(h, 1, 1, false, true);
  punchNearShoreTerrain(h);
  h.restore();

  f.setTransform(fogCanvas.width / vw, 0, 0, fogCanvas.height / vh, 0, 0);
  f.clearRect(0, 0, vw, vh);
  const wash = f.createLinearGradient(0, 0, 0, vh);
  const sun = lighting.daylight;
  wash.addColorStop(
    0,
    `rgba(${104 + sun * 99 + season.autumn * 8 - season.snow * 8},${111 + sun * 87 + season.snow * 9},${99 + sun * 61 + season.snow * 43 - season.autumn * 12},${0.86 - sun * 0.07})`,
  );
  wash.addColorStop(
    0.55,
    `rgba(${118 + sun * 95 + season.autumn * 8 - season.snow * 8},${119 + sun * 81 + season.snow * 9},${99 + sun * 62 + season.snow * 43 - season.autumn * 12},${0.85 - sun * 0.07})`,
  );
  wash.addColorStop(
    1,
    `rgba(${95 + sun * 98 + season.autumn * 8 - season.snow * 8},${103 + sun * 81 + season.snow * 9},${88 + sun * 58 + season.snow * 43 - season.autumn * 12},${0.86 - sun * 0.07})`,
  );
  f.fillStyle = wash;
  f.fillRect(0, 0, vw, vh);
  // Engraved paper grain over the unexplored water; lower tiers lighten or
  // skip the pass entirely.
  if (graphics.grainAlpha > 0) {
    f.globalAlpha = graphics.grainAlpha;
    f.fillStyle = fogGrain;
    f.fillRect(0, 0, vw, vh);
    f.globalAlpha = 1;
  }

  const z = camera.zoom;
  mistRendering.draw(f, {
    camera,
    vw,
    vh,
    time: reducedMotion.matches ? 0 : time,
    scale: fogCanvas.width / vw,
  });
  if (
    blurredHorizonMask.width !== width ||
    blurredHorizonMask.height !== height
  ) {
    blurredHorizonMask.width = width;
    blurredHorizonMask.height = height;
  }
  blurredHorizonCtx.setTransform(1, 0, 0, 1, 0, 0);
  blurredHorizonCtx.clearRect(0, 0, width, height);
  // Feather the reveal at half scale; an outlined polygon would recreate the
  // bright halo. Blurring the 0.5x mask is ~8x cheaper than full-viewport blur.
  blurredHorizonCtx.filter = "blur(14px)";
  blurredHorizonCtx.drawImage(horizonMask, 0, 0);

  f.save();
  f.globalCompositeOperation = "destination-out";
  f.drawImage(blurredHorizonMask, 0, 0, vw, vh);
  // Recover crisp relief near the vessel without revealing unsurveyed water:
  // the unblurred visibility mask bounds this extra removal of nearby haze.
  blurredHorizonCtx.filter = "none";
  blurredHorizonCtx.clearRect(0, 0, width, height);
  blurredHorizonCtx.drawImage(horizonMask, 0, 0);
  blurredHorizonCtx.globalCompositeOperation = "destination-in";
  const shipX = (vw / 2 + (ship.x - camera.x) * z) * scale;
  const shipY = (vh / 2 + (ship.y - camera.y) * z * MAP_TILT_COS) * scale;
  const clarityRadius = 210 * z * scale;
  const clarity = blurredHorizonCtx.createRadialGradient(
    shipX,
    shipY,
    0,
    shipX,
    shipY,
    clarityRadius,
  );
  clarity.addColorStop(0, "rgba(0,0,0,.85)");
  clarity.addColorStop(0.38, "rgba(0,0,0,.65)");
  clarity.addColorStop(1, "rgba(0,0,0,0)");
  blurredHorizonCtx.fillStyle = clarity;
  blurredHorizonCtx.fillRect(0, 0, width, height);
  blurredHorizonCtx.globalCompositeOperation = "source-over";
  f.drawImage(blurredHorizonMask, 0, 0, vw, vh);
  f.restore();

  ctx.drawImage(fogCanvas, 0, 0, vw, vh);
}

function drawDynamicTradeWorld(c, z, time, lighting) {
  chartPortArt.beginFrame(1);
  c.save();
  const seasonDay = debugSeasonDay ?? game.day;
  if (offshoreFleetDay !== seasonDay) {
    offshoreFleetDay = seasonDay;
    offshoreFleetPlans.clear();
  }
  for (const site of fishingGrounds) {
    if (!isWorldCircleInViewport(site.x, site.y, site.radius + 25, z)) continue;
    if (!pointCurrentlyVisible(site.x, site.y)) continue;
    if (!offshoreFleetPlans.has(site.id))
      offshoreFleetPlans.set(
        site.id,
        seasonalFishingBoats(
          site,
          seasonDay,
          WORLD.w,
          seasonalWorldRendering.biomeAt(site.x, site.y),
        ).filter(
          (boat) =>
            segmentClear(seaField, boat.x - 10, boat.y, boat.x + 10, boat.y) &&
            segmentClear(seaField, boat.x, boat.y - 10, boat.x, boat.y + 10),
        ),
      );
    for (const boat of offshoreFleetPlans.get(site.id)) {
      if (!pointCurrentlyVisible(boat.x, boat.y)) continue;
      c.save();
      c.translate(nearestWrappedX(boat.x, camera.x), boat.y);
      drawSeasonalFishingBoat(
        c,
        reducedMotion.matches ? 0 : time,
        game.windAngle,
        boat.heading,
        seasonalAppearance(
          seasonDay,
          seasonalWorldRendering.biomeAt(site.x, site.y),
        ),
        lighting,
      );
      c.restore();
    }
  }
  for (const port of ports) {
    const placement = portMiniaturePlacements.get(port.name);
    if (!placement) continue;
    const evolution = harborEvolution(port);
    if (
      isWorldCircleInViewport(placement.x, placement.y, 52, z) &&
      isWorldPointExplored(placement.x, placement.y)
    ) {
      c.save();
      c.translate(nearestWrappedX(placement.x, camera.x), placement.y);
      c.scale(placement.scale, placement.scale);
      chartPortArt.draw(
        c,
        port.name,
        evolution,
        placement.heading,
        lighting,
        portSeason(port),
        reducedMotion.matches ? 0 : time,
      );
      drawPortActivity(
        c,
        port.name,
        reducedMotion.matches ? 0 : time,
        z,
        game.windAngle,
        placement.heading,
        evolution,
        lighting,
        portSeason(port),
      );
      if (evolution.tradingPost)
        drawTradingPostFlag(c, reducedMotion.matches ? 0 : time);
      c.restore();
    }
    if (!isWorldCircleInViewport(port.x, port.y, 100, z)) continue;
    if (!pointCurrentlyVisible(port.x, port.y)) continue;
    const seaX = port.x - placement.x;
    const seaY = port.y - placement.y;
    const seaDistance = Math.hypot(seaX, seaY) || 1;
    c.save();
    c.translate(nearestWrappedX(port.x, camera.x), port.y);
    drawHarborBoats(
      c,
      port.name,
      reducedMotion.matches ? 0 : time,
      z,
      game.windAngle,
      seaX / seaDistance,
      seaY / seaDistance,
      placement.heading,
      evolution,
      lighting,
      portSeason(port),
    );
    c.restore();
  }
  const courseDestination = getPortByName(game.navigation.destination);
  if (courseDestination) {
    const points = planCourse(ship, courseDestination);
    const offset = nearestWrappedX(ship.x, camera.x) - ship.x;
    drawCourseLine(c, points, {
      zoom: z,
      offsets: [offset - WORLD.w, offset, offset + WORLD.w],
    });
  }
  // Batch text rendering setup - set common properties once
  c.textAlign = "center";
  c.textBaseline = "middle";

  for (const site of explorationSites) {
    if (!isWorldCircleInViewport(site.x, site.y, site.radius * 3.2, z))
      continue;
    const progress = game.exploration.sites[site.id];
    const visible = pointCurrentlyVisible(site.x, site.y);
    if (!progress && !visible && !isWorldPointExplored(site.x, site.y))
      continue;
    const x = nearestWrappedX(site.x, camera.x);
    const active = visible && site === nearExplorationSite;
    c.save();
    c.translate(x, site.y);
    c.scale(1 / z, 1 / z);
    siteMarkerRendering.draw(c, site, {
      size: active ? 54 : 48,
      surveyed: progress?.status === "surveyed",
      active,
      pixelRatio: DPR,
    });
    if ((visible || progress) && progress?.status !== "surveyed") {
      c.fillStyle = "rgba(47,29,15,.82)";
      c.font = `${progress ? "700 " : ""}12px Georgia`;
      c.fillText("shore survey", 0, -30);
    }
    c.restore();
  }
  if (nearDiscovery) {
    const x = nearestWrappedX(nearDiscovery.x, camera.x);
    c.save();
    c.translate(x, nearDiscovery.y);
    c.scale(1 / z, 1 / z);
    siteMarkerRendering.draw(c, nearDiscovery, {
      kind: "discovery",
      size: 54,
      active: true,
      pixelRatio: DPR,
    });
    c.restore();
  }
  for (const site of discoverySites) {
    const record = game.discoveries.found[site.id];
    if (!record) continue;
    if (!isWorldCircleInViewport(site.x, site.y, 27 / z, z)) continue;
    const x = nearestWrappedX(site.x, camera.x);
    c.save();
    c.translate(x, site.y);
    c.scale(1 / z, 1 / z);
    siteMarkerRendering.draw(c, site, {
      kind: "discovery",
      size: 43,
      secret: record.disposition === "secret",
      pixelRatio: DPR,
    });
    c.restore();
  }
  const charterPath = game.laws.charter ? scenarioCharterPath() : null;
  if (charterPath) {
    const mid = charterPath[Math.floor(charterPath.length / 2)];
    const off = Math.round((camera.x - mid[0]) / WORLD.w) * WORLD.w;
    c.save();
    c.translate(off, 0);
    c.strokeStyle = "rgba(190,132,45,.92)";
    c.lineWidth = 5 / z;
    c.setLineDash([18 / z, 10 / z]);
    c.lineDashOffset = -(time * 0.025) % (28 / z);
    c.beginPath();
    charterPath.forEach(([x, y], index) =>
      index ? c.lineTo(x, y) : c.moveTo(x, y),
    );
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = "rgba(61,38,18,.9)";
    c.font = "700 16px Georgia";
    c.fillText(scenario().law.title.toUpperCase(), mid[0] + 12, mid[1] - 12);
    c.restore();
  }
  for (const contract of game.activeContracts) {
    const p = getPortByName(contract.destination);
    if (!p) continue;
    const x = nearestWrappedX(p.x, camera.x);
    if (!isWorldCircleInViewport(p.x, p.y, 34, z)) continue;
    const pulse = 25 + Math.sin(time / 220) * 5;
    c.strokeStyle = "rgba(215,159,55,.95)";
    c.lineWidth = 4 / z;
    c.beginPath();
    c.arc(x, p.y, pulse, 0, Math.PI * 2);
    c.stroke();
  }
  for (const event of game.scheduledEvents) {
    if (!event.known || event.started) continue;
    const t = eventTemplates[event.templateId],
      p = getPortByName(t.port);
    if (!isWorldCircleInViewport(p.x, p.y, 37, z)) continue;
    const x = nearestWrappedX(p.x, camera.x);
    c.strokeStyle = "rgba(139,78,45,.9)";
    c.lineWidth = 3 / z;
    c.setLineDash([7 / z, 7 / z]);
    c.beginPath();
    c.arc(x, p.y, 34 + Math.sin(time / 300) * 3, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
  }
  let labeledMerchant = null;
  let closestMerchant = 155;
  for (const merchant of merchantShips) {
    if (
      !merchantVisible(merchant) ||
      !pointCurrentlyVisible(merchant.x, merchant.y)
    )
      continue;
    const distance = wrappedDistance(ship.x, ship.y, merchant.x, merchant.y);
    if (distance < closestMerchant) {
      closestMerchant = distance;
      labeledMerchant = merchant;
    }
  }
  for (const merchant of merchantShips) {
    if (!merchantVisible(merchant)) continue;
    const x = nearestWrappedX(merchant.x, camera.x);
    if (!isWorldCircleInViewport(merchant.x, merchant.y, 60, z)) continue;
    drawMerchantShip(c, merchant, z, x, {
      time: reducedMotion.matches ? 0 : time / 1000,
      roughness: getInterpolatedWeather().roughness,
      windAngle: game.windAngle,
      windStrength: game.windStrength,
      reducedMotion: reducedMotion.matches,
      lighting,
      bioluminescence: vesselBioluminescence(
        merchant,
        bioluminescentSeas,
        WORLD.w,
        lighting,
      ),
    });
    if (pointCurrentlyVisible(merchant.x, merchant.y)) {
      if (merchant === labeledMerchant || selectedMerchant === merchant) {
        c.fillStyle = "rgba(47,29,15,.9)";
        c.font = `700 ${11 / z}px Georgia`;
        c.strokeStyle = "rgba(241,225,185,.94)";
        c.lineWidth = 3 / z;
        c.strokeText(merchant.name, x, merchant.y - 22 / z);
        c.fillText(merchant.name, x, merchant.y - 22 / z);
      }
    }
  }
  const raider = game.seaRaid.raider;
  if (
    raider &&
    !broadside &&
    pointCurrentlyVisible(raider.x, raider.y) &&
    isWorldCircleInViewport(raider.x, raider.y, 60, z)
  ) {
    const x = nearestWrappedX(raider.x, camera.x);
    c.beginPath();
    c.arc(x, raider.y, 19 / z, 0, Math.PI * 2);
    c.fillStyle = "rgba(133, 39, 29, .24)";
    c.fill();
    c.strokeStyle = "rgba(166, 51, 34, .95)";
    c.lineWidth = 2 / z;
    c.stroke();
    drawMerchantShip(
      c,
      { ...raider, vesselClass: raider.attackStrength > 1 ? "brig" : "cutter" },
      z,
      x,
      {
        time: reducedMotion.matches ? 0 : time / 1000,
        sailKey: raider,
        roughness: currentWeather().roughness,
        windAngle: game.windAngle,
        windStrength: game.windStrength,
        reducedMotion: reducedMotion.matches,
        lighting,
        bioluminescence: vesselBioluminescence(
          raider,
          bioluminescentSeas,
          WORLD.w,
          lighting,
        ),
      },
    );
    c.fillStyle = "#8c261b";
    c.font = `bold ${12 / z}px Georgia`;
    c.fillText("RAIDER", x, raider.y - 24 / z);
  }
  // Player fleet: assigned trade routes, then the vessels sailing them.
  for (const ship of game.fleet?.ships || []) {
    if (ship.status === "laidUp" || !ship.route) continue;
    c.strokeStyle = "rgba(106,140,138,.5)";
    c.lineWidth = 1.4 / z;
    c.setLineDash([4 / z, 6 / z]);
    for (const leg of ship.route.legs) {
      c.beginPath();
      leg.points.forEach((point, index) => {
        const wx = nearestWrappedX(point[0], camera.x);
        if (index === 0) c.moveTo(wx, point[1]);
        else c.lineTo(wx, point[1]);
      });
      c.stroke();
    }
    c.setLineDash([]);
  }
  for (const ship of game.fleet?.ships || []) {
    if (ship.status === "laidUp") continue;
    const render = fleetRenderObject(ship, game.day);
    const x = nearestWrappedX(render.x, camera.x);
    if (!isWorldCircleInViewport(render.x, render.y, 60, z)) continue;
    // A green halo marks player vessels apart from rival traffic, and the name
    // reads in the same green so the fleet is identifiable at a glance.
    c.beginPath();
    c.arc(x, render.y, 12 / z, 0, Math.PI * 2);
    c.fillStyle = "rgba(58,170,99,.22)";
    c.fill();
    c.lineWidth = 1.8 / z;
    c.strokeStyle = "rgba(46,158,90,.9)";
    c.stroke();
    drawMerchantShip(c, render, z, x, {
      time: reducedMotion.matches ? 0 : time / 1000,
      roughness: getInterpolatedWeather().roughness,
      windAngle: game.windAngle,
      windStrength: game.windStrength,
      reducedMotion: reducedMotion.matches,
      lighting,
      worldWidth: WORLD.w,
      bioluminescence: vesselBioluminescence(
        render,
        bioluminescentSeas,
        WORLD.w,
        lighting,
      ),
    });
    c.fillStyle = "#ddf1d9";
    c.font = "bold " + 11 / z + "px Georgia";
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    c.strokeStyle = "rgba(30,67,47,.95)";
    c.lineWidth = 3 / z;
    c.strokeText(ship.name, x, render.y - 19 / z);
    c.fillText(ship.name, x, render.y - 19 / z);
  }
  c.restore();
}
let harborGlowStamp = null;
function getHarborGlowStamp() {
  if (!harborGlowStamp) {
    harborGlowStamp = createRadialStamp({
      stops: [
        [0, "rgba(255,219,139,1)"],
        [1, "rgba(255,186,86,0)"],
      ],
      size: 64,
    });
  }
  return harborGlowStamp;
}

function drawNavigationalHazards(c, z) {
  c.save();
  for (const sea of roughSeas) {
    if (!isWorldCircleInViewport(sea.x, sea.y, Math.max(sea.rx, sea.ry), z))
      continue;
    const x = nearestWrappedX(sea.x, camera.x);
    c.beginPath();
    c.ellipse(x, sea.y, sea.rx, sea.ry, 0, 0, Math.PI * 2);
    c.fillStyle = "rgba(40, 64, 70, .16)";
    c.fill();
    c.strokeStyle = "rgba(218, 233, 218, .6)";
    c.lineWidth = 2 / z;
    c.setLineDash([12 / z, 11 / z]);
    c.stroke();
  }
  c.setLineDash([]);
  c.restore();
}

function drawHarborLights(c, lighting, z, time, roughness) {
  if (lighting.night < 0.12) return;
  const strength = lighting.night * (1 - lighting.storm * 0.2);
  const stamp = getHarborGlowStamp();
  const glowRadius = 11 / z;
  const harborLampStyle = `rgba(255,229,160,${strength * 0.88})`;
  const lamps = [];
  const baseAlpha = c.globalAlpha;
  c.save();
  for (const port of ports) {
    if (!isWorldCircleInViewport(port.x, port.y, 60, z)) continue;
    if (!pointCurrentlyVisible(port.x, port.y)) continue;
    const placement = portMiniaturePlacements.get(port.name);
    if (placement && isWorldPointExplored(placement.x, placement.y)) {
      c.save();
      c.translate(nearestWrappedX(placement.x, camera.x), placement.y);
      c.scale(placement.scale, placement.scale);
      // A known harbor's practical lights remain visible through the coastal
      // haze, while its architecture keeps the softer underlying pigments.
      c.globalAlpha = baseAlpha * 0.62;
      chartPortArt.drawLights(c, port.name, lighting);
      c.restore();
    }
    c.save();
    c.translate(nearestWrappedX(port.x, camera.x), port.y);
    c.globalAlpha = baseAlpha * strength * 0.42;
    for (const [x, y] of [
      [-22, -14],
      [-10, -21],
      [15, -15],
    ]) {
      c.drawImage(
        stamp,
        x - glowRadius,
        y - glowRadius,
        glowRadius * 2,
        glowRadius * 2,
      );
    }
    c.globalAlpha = baseAlpha;
    c.fillStyle = harborLampStyle;
    for (const [x, y] of [
      [-22, -14],
      [-10, -21],
      [15, -15],
    ]) {
      c.beginPath();
      c.arc(x, y, 1.35 / z, 0, Math.PI * 2);
      c.fill();
    }
    for (const [index, [x, y]] of [
      [-22, -14],
      [-10, -21],
      [15, -15],
    ].entries())
      lamps.push({
        x: port.x + x,
        y: port.y + y,
        index: index + port.x * 0.01,
      });
    c.restore();
  }
  c.restore();
  seaRendering.drawReflections(c, {
    camera,
    vw,
    vh,
    time,
    roughness,
    lighting,
    reducedMotion: reducedMotion.matches,
    lamps,
  });
}

const portLabelWidths = new Map();
// A font becoming available can change metrics even though port names do not.
document.fonts?.addEventListener("loadingdone", () => portLabelWidths.clear());
function drawPortLabels(c, z, labelZoom) {
  c.save();
  c.font = "700 14px Georgia";
  const labels = ports
    .filter(
      (port) =>
        isWorldCircleInViewport(port.x, port.y, 90, z) &&
        isWorldPointExplored(port.x, port.y),
    )
    .map((port) => ({
      id: port.name,
      x: vw / 2 + (nearestWrappedX(port.x, camera.x) - camera.x) * z,
      y: vh / 2 + (port.y - camera.y) * z * MAP_TILT_COS,
      width: portLabelWidth(c, port.name),
      height: 26,
      priority:
        (port.name === game.navigation.destination ? 100 : 0) +
        (port === nearPort ? 30 : 0) +
        (port.home ? 20 : 0) +
        (pointCurrentlyVisible(port.x, port.y) ? 10 : 0),
      port,
    }));
  // Keep a port's name off the player's hull when she lies at its quay.
  const shipHalf = Math.max(14, 24 * z);
  const shipBox = {
    x: vw / 2 + (nearestWrappedX(ship.x, camera.x) - camera.x) * z - shipHalf,
    y: vh / 2 + (ship.y - camera.y) * z * MAP_TILT_COS - shipHalf * 0.75,
    width: shipHalf * 2,
    height: shipHalf * 1.5,
  };
  const placed = anchorMapLabels(labels, vw, vh, [shipBox]);
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const label of placed) {
    const distance = wrappedDistance(
      ship.x,
      ship.y,
      label.port.x,
      label.port.y,
    );
    const dim = z >= 1.08 && distance > 200 && label.priority < 20;
    const reveal =
      label.priority >= 20 ? 1 : labelZoomOpacity(labelZoom, "port");
    c.globalAlpha = reveal * (dim ? 0.53 : label.priority >= 10 ? 0.98 : 0.82);
    c.fillStyle =
      label.port.name === game.navigation.destination
        ? "rgba(255,234,185,.98)"
        : "rgba(239,220,175,.94)";
    c.strokeStyle = portAccentColor(label.port);
    c.lineWidth = label.priority >= 30 ? 1.6 : 1;
    c.beginPath();
    c.roundRect(label.x, label.y, label.width, label.height, 5);
    c.fill();
    c.stroke();
    c.fillStyle = portAccentColor(label.port);
    c.fillRect(label.x + 5, label.y + 5, 3, label.height - 10);
    c.fillStyle = "#302318";
    c.fillText(
      label.id,
      label.x + label.width / 2 + 3,
      label.y + label.height / 2 + 1,
    );
  }
  c.restore();
}
function portLabelWidth(c, name) {
  if (!portLabelWidths.has(name))
    portLabelWidths.set(name, Math.ceil(c.measureText(name).width) + 29);
  return portLabelWidths.get(name);
}
const shipScreen = { x: 0, y: 0, angle: 0 };
const depthRendering = createDepthRendering();
const activeLighthouses = [];
const siteMarkerRendering = createSiteMarkerRendering();

function render() {
  renderTick++;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, vw, vh);
  if (updateSeason(debugSeasonDay ?? game.day)) {
    if (minimapWrap.style.display === "grid") renderChart();
    else minimapCtx.drawImage(mapLayer, 0, 0, minimap.width, minimap.height);
  }
  const z = camera.zoom;
  const time = automationConfig ? automationTime * 1000 : performance.now();
  const labelElapsed =
    typographyFrameTime === null
      ? 0
      : Math.min(100, time - typographyFrameTime);
  typographyFrameTime = time;
  typographyZoom = reducedMotion.matches
    ? z
    : typographyZoom +
      (z - typographyZoom) * (1 - Math.exp(-labelElapsed / 140));
  const visualTime = reducedMotion.matches ? 0 : time;
  const weather = currentWeather();
  const lighting = sceneLighting(sceneTimeOfDay(), weather.roughness, game.day);
  const arc = currentStormArc();
  const moving =
    !ship.anchored &&
    !currentPort &&
    !selectedTown &&
    (!pendingCombat || Boolean(broadside));
  const shake = broadsideShakeOffset(time);
  const worldTransform = () => {
    ctx.save();
    ctx.translate(vw / 2 + shake.x, vh / 2 + shake.y);
    ctx.scale(z, z * MAP_TILT_COS);
    ctx.translate(-camera.x, -camera.y);
  };

  // World layer rendering: blit only visible slice of each world copy
  worldTransform();
  const halfW = vw / (2 * z);
  const halfH = vh / (2 * z * MAP_TILT_COS);
  for (const offset of worldCopiesNear(camera.x)) {
    const margin = 2;
    const sx = Math.max(0, Math.floor(camera.x - halfW - offset - margin));
    const sy = Math.max(0, Math.floor(camera.y - halfH - margin));
    const right = Math.min(
      WORLD.w,
      Math.ceil(camera.x + halfW - offset + margin),
    );
    const bottom = Math.min(WORLD.h, Math.ceil(camera.y + halfH + margin));
    const sw = right - sx;
    const sh = bottom - sy;
    if (sw > 0 && sh > 0) {
      // A phone's sheet is baked below world resolution; read the same
      // world rectangle out of it and let drawImage scale it back up.
      ctx.drawImage(
        mapLayer,
        sx * mapLayerScale,
        sy * mapLayerScale,
        sw * mapLayerScale,
        sh * mapLayerScale,
        offset + sx,
        sy,
        sw,
        sh,
      );
    }
  }
  drawTerrainDetails(ctx, {
    camera,
    vw,
    vh,
    detail: effectDetail(),
    time,
    reducedMotion: reducedMotion.matches,
  });
  if (graphics.ambientEffects)
    seaRendering.drawUnderwater(ctx, {
      camera,
      vw,
      vh,
      time: visualTime,
      roughness: weather.roughness,
      lighting,
      reducedMotion: reducedMotion.matches,
      detail: effectDetail(),
    });
  seaRendering.drawSurface(ctx, {
    tick: renderTick,
    bufferSurface: !encounters.active,
    surfaceScale: graphics.surfaceScale,
    deferLighting: true,
    cacheLightBands: true,
    detail: effectDetail(),
    focus: { x: ship.x, y: ship.y, radius: 480 * effectDetail() },
    camera,
    vw,
    vh,
    time: visualTime,
    day: debugSeasonDay ?? game.day,
    roughness: weather.roughness,
    windAngle: game.windAngle,
    reducedMotion: reducedMotion.matches,
    lighting,
    front: weather.front,
    arc,
    encounterCreature: encounters.active?.preview
      ? undefined
      : encounters.active?.index,
  });
  drawAnimatedRoughSeas(ctx, visualTime, z, graphics.particleScale);
  drawNavigationalHazards(ctx, z);
  if (graphics.ambientEffects)
    seaRendering.drawCaustics(ctx, {
      tick: renderTick,
      focus: { x: ship.x, y: ship.y, radius: 480 },
      camera,
      vw,
      vh,
      time: visualTime,
      lighting,
      shoals: cachedShoals,
      reducedMotion: reducedMotion.matches,
      detail: effectDetail(),
    });
  if (graphics.ambientEffects)
    mountainShadows.draw(ctx, { camera, vw, vh, lighting });
  seaIce.draw(ctx, {
    camera,
    vw,
    vh,
    day: debugSeasonDay ?? game.day,
    time: seaIceTime,
  });
  const reflectedVessels = merchantShips.filter(
    (vessel) =>
      merchantVisible(vessel) && pointCurrentlyVisible(vessel.x, vessel.y),
  );
  for (const vessel of game.fleet?.ships || []) {
    if (vessel.status !== "laidUp")
      reflectedVessels.push(fleetRenderObject(vessel));
  }
  const raider = game.seaRaid.raider;
  if (raider && pointCurrentlyVisible(raider.x, raider.y))
    reflectedVessels.push({
      ...raider,
      vesselClass: raider.attackStrength > 1 ? "brig" : "cutter",
    });
  wakeSystem.update(
    [
      {
        ...ship,
        id: "player",
        stern: 24,
        active:
          moving &&
          ship.speed > 3 &&
          !debugPaused &&
          !encounters.active?.preview,
      },
      ...reflectedVessels.map((vessel) => ({
        ...vessel,
        id: vessel.damageKey ?? vessel.id ?? "raider",
        active:
          !debugPaused &&
          !encounters.active?.preview &&
          (!vessel.damageKey || vessel.damageKey.status === "sailing"),
      })),
    ],
    time,
  );
  const wakeEnvironment = {
    lighting,
    bioluminescentSeas,
    reducedMotion: reducedMotion.matches,
    roughness: weather.roughness,
    detail: effectDetail(),
    crossings: wakeSystem.crossings,
  };
  for (const trail of wakeSystem.trails.values())
    seaRendering.drawWake(
      ctx,
      trail.points,
      time,
      camera,
      vw,
      vh,
      wakeEnvironment,
    );
  seaRendering.drawWakeCrossings(
    ctx,
    wakeSystem.crossings,
    time,
    camera,
    vw,
    vh,
    wakeEnvironment,
  );
  seaRendering.drawReflections(ctx, {
    camera,
    vw,
    vh,
    time: visualTime,
    roughness: weather.roughness,
    lighting,
    reducedMotion: reducedMotion.matches,
    vessels: reflectedVessels,
  });
  drawDynamicTradeWorld(ctx, z, time, lighting);
  seasonalWorldRendering.draw(ctx, {
    camera,
    vw,
    vh,
    day: debugSeasonDay ?? game.day,
    time: visualTime,
    reducedMotion: reducedMotion.matches,
    windAngle: game.windAngle,
  });
  cloudShadows.draw(ctx, {
    camera,
    vw,
    vh,
    time: visualTime,
    lighting,
    cloud: weather.front?.cloud ?? 0,
    detail: effectDetail(),
    reducedMotion: reducedMotion.matches,
  });

  // Batch trail and wind rendering
  ctx.save();
  // wind streaks
  ctx.strokeStyle = "rgba(244,231,190,.28)";
  ctx.lineWidth = 1.5 / z;
  const windLeft = camera.x - vw / (2 * z) - 60,
    windSpan = vw / z + 120;
  const windCos = Math.cos(game.windAngle) * 30;
  const windSin = Math.sin(game.windAngle) * 30;

  const windStreaks = Math.round(14 * graphics.particleScale);
  for (let i = 0; i < windStreaks; i++) {
    const x = windLeft + ((i * 173 + visualTime * 0.025) % windSpan),
      y = (i * 197 + Math.floor(camera.y)) % WORLD.h;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + windCos, y + windSin);
    ctx.stroke();
  }
  ctx.restore();
  // The sheet itself answers the scene light: raised lettering, then fiber
  // relief, fold creases, and gold-leaf glints over the finished chart.
  const sheetLight = graphics.paperRelief > 0 ? paperLight(lighting) : null;
  const viewBounds = {
    left: camera.x - halfW,
    right: camera.x + halfW,
    top: camera.y - halfH,
    bottom: camera.y + halfH,
  };
  mapTypography.draw(ctx, {
    zoom: typographyZoom,
    copies: worldCopiesNear(camera.x),
    bounds: viewBounds,
    relief: sheetLight ? inkRelief(sheetLight, z) : null,
  });
  if (sheetLight)
    paperRelief.draw(ctx, {
      light: sheetLight,
      bounds: viewBounds,
      copies: worldCopiesNear(camera.x),
      zoom: z,
      relief: graphics.paperRelief,
      eye: { x: camera.x, y: camera.y, z: (vh * 1.2) / z },
    });
  ctx.restore(); // Restore world transform

  shipScreen.x = vw / 2 + (nearestWrappedX(ship.x, camera.x) - camera.x) * z;
  shipScreen.y = vh / 2 + (ship.y - camera.y) * z * MAP_TILT_COS;
  shipScreen.angle = ship.angle;
  if (graphics.ambientEffects)
    depthRendering.draw(ctx, {
      tick: renderTick,
      time,
      camera,
      width: vw,
      height: vh,
      ship: shipScreen,
      zoom: z,
      lighting,
      maskScale: graphics.maskScale,
    });
  renderFog(visualTime, lighting);
  drawSceneLightWash(ctx, lighting, vw, vh);
  activeLighthouses.length = 0;
  if (lighting.night >= 0.015) {
    const beaconCopies = visibleWorldCopies(
      camera.x,
      vw + MAX_LIGHTHOUSE_REACH * 2,
      z,
      WORLD.w,
    );
    for (let index = 0; index < ports.length; index++) {
      const port = ports[index];
      const y = vh / 2 + (port.y - camera.y) * z * MAP_TILT_COS;
      if (y < -MAX_LIGHTHOUSE_REACH || y > vh + MAX_LIGHTHOUSE_REACH) continue;
      // An unresolved crisis leaves the beacon guttering or dark, unless the
      // captain paid to relight it.
      const { lit, beacon } = harborBeacon(port);
      if (!lit || beacon.strength <= 0) continue;
      for (const copy of beaconCopies) {
        const x = vw / 2 + (port.x + copy - camera.x) * z;
        if (x > -MAX_LIGHTHOUSE_REACH && x < vw + MAX_LIGHTHOUSE_REACH)
          activeLighthouses.push({
            x,
            y,
            index,
            strength: beacon.strength,
            beams: beacon.beams,
          });
      }
    }
  }
  drawNightAtmosphere(ctx, {
    lighting,
    width: vw,
    height: vh,
    ship: shipScreen,
    lighthouses: activeLighthouses,
    time: visualTime,
    reducedMotion: reducedMotion.matches,
    particleScale: graphics.particleScale,
    maskScale: graphics.maskScale,
    zoom: z,
  });

  // The ship and immediate docking cue remain readable above the fog layer.
  worldTransform();
  // Specular light sits above the night wash, within the current sight area.
  if (graphics.ambientEffects) {
    ctx.save();
    polygonPath(
      ctx,
      visibility.polygon,
      1,
      1,
      nearestWrappedX(ship.x, camera.x) - ship.x,
    );
    ctx.clip();
    seaRendering.drawLighting(ctx, {
      tick: renderTick,
      camera,
      vw,
      vh,
      time: visualTime,
      lighting,
      windAngle: game.windAngle,
      roughness: weather.roughness,
      detail: effectDetail(),
      reducedMotion: reducedMotion.matches,
    });
    ctx.restore();
  }
  if (
    (broadside && game.seaRaid.raider) ||
    (encounters.active?.kind === "raider" &&
      (encounters.active.preview || game.seaRaid.raider))
  ) {
    const raider = encounters.active?.preview
      ? encounters.active
      : game.seaRaid.raider;
    drawMerchantShip(
      ctx,
      {
        ...raider,
        vesselClass:
          raider.vesselClass || (raider.attackStrength > 1 ? "brig" : "cutter"),
      },
      z,
      nearestWrappedX(raider.x, camera.x),
      {
        time: reducedMotion.matches ? 0 : time / 1000,
        sailKey: raider,
        roughness: weather.roughness,
        windAngle: game.windAngle,
        windStrength: game.windStrength,
        reducedMotion: reducedMotion.matches,
        lighting,
        bioluminescence: vesselBioluminescence(
          raider,
          bioluminescentSeas,
          WORLD.w,
          lighting,
        ),
      },
    );
  }
  if (encounters.active?.preview && encounters.active.kind !== "raider") {
    seaRendering.drawEncounterCreature(ctx, {
      ...encounters.active,
      x: nearestWrappedX(encounters.active.x, camera.x),
    });
  }
  const playerDamage = shipDamageState();
  seaRendering.drawReflections(ctx, {
    camera,
    vw,
    vh,
    time: visualTime,
    roughness: weather.roughness,
    lighting,
    reducedMotion: reducedMotion.matches,
    vessels: [
      {
        x: ship.x,
        y: ship.y,
        angle: ship.angle,
        vesselClass: game.shipUpgrades.activeClass,
        scale: 1.82,
        speed: moving ? ship.speed : 0,
        anchored: ship.anchored,
        heel: playerDamage?.heel ?? 0,
        settle: playerDamage?.settle ?? 0,
      },
    ],
  });
  drawShip(
    ctx,
    ship.x,
    ship.y,
    ship.angle,
    game.windAngle,
    game.windStrength,
    game.shipUpgrades.activeClass,
    z,
    {
      sailKey: ship,
      time: visualTime / 1000,
      roughness: weather.roughness,
      swell: arc.swell,
      crew: arc.crew,
      speed: moving ? ship.speed : 0,
      anchored: ship.anchored,
      reducedMotion: reducedMotion.matches,
      lighting,
      worldWidth: WORLD.w,
      damage: playerDamage,
      damageKey: game,
      ...playerShipLook(),
      bioluminescence: vesselBioluminescence(
        ship,
        bioluminescentSeas,
        WORLD.w,
        lighting,
      ),
    },
  );
  drawBroadsideLayer(ctx, z);
  if (nearPort) {
    const px = nearestWrappedX(nearPort.x, ship.x);
    ctx.strokeStyle = "rgba(182,115,61,.75)";
    ctx.lineWidth = 1.7 / z;
    ctx.setLineDash([5 / z, 6 / z]);
    ctx.beginPath();
    ctx.arc(px, nearPort.y, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  if (edgeRecoveryActive) {
    ctx.save();
    ctx.strokeStyle = "rgba(225,176,86,.55)";
    ctx.lineWidth = 7;
    ctx.shadowColor = "rgba(225,176,86,.5)";
    ctx.shadowBlur = 14;
    ctx.strokeRect(5, 5, vw - 10, vh - 10);
    ctx.restore();
  }
  // Atmospheric weather — clouds, fog, rain, and storms are drawn over the
  // ship so they read as something the vessel is sailing through.
  {
    drawWeatherEffects(ctx, {
      name: weather.name,
      softLayerScale: graphics.maskScale,
      particleScale: graphics.particleScale,
      lightning: graphics.lightning,
      front: weather.front,
      arc,
      daylight: lighting.daylight,
      roughness: weather.roughness,
      visibilityKm: weather.visibilityKm,
      aheadVisibilityKm: currentWeather(ship.angle).visibilityKm,
      asternVisibilityKm: currentWeather(ship.angle + Math.PI).visibilityKm,
      headingAngle: ship.angle,
      windAngle: game.windAngle,
      windStrength: game.windStrength,
      vw,
      vh,
      time: visualTime,
      reducedMotion: reducedMotion.matches,
    });
  }
  drawShipLanterns(ctx, shipScreen, lighting);
  chartSpray.draw(ctx, { vw, vh, particleScale: graphics.particleScale });

  // Lamps and the docking ring sit above the weather wash, so ports and the
  // immediate approach remain discoverable as the scene darkens.
  worldTransform();
  drawHarborLights(ctx, lighting, z, visualTime, weather.roughness);
  if (nearPort) {
    const px = nearestWrappedX(nearPort.x, ship.x);
    ctx.strokeStyle = "rgba(255,231,172,.82)";
    ctx.lineWidth = 0.9 / z;
    ctx.beginPath();
    ctx.arc(px, nearPort.y, 29, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  drawPortLabels(ctx, z, typographyZoom);

  // vignette
  ctx.fillStyle = vignetteGradient;
  ctx.fillRect(0, 0, vw, vh);

  compositor.present(
    compositorGrade(lighting, {
      flash: lightningFlashLevel(visualTime),
      reducedMotion: reducedMotion.matches,
    }),
    { time: visualTime / 1000, pixelRatio: DPR, cssWidth: vw, cssHeight: vh },
  );
}

const input = { x: 0, y: 0, power: 0 };

function readInput() {
  const result = readSailingInput(keys, input, ship.angle);
  return result;
}
const MAP_MARGIN = 58;
const EDGE_RECOVERY_ZONE = 155;

function unlockEncounterAudio(event) {
  if (!event.isTrusted || automationConfig) return;
  // One shared context serves the soundscape, the cues, and the encounter
  // drums, so the menu's volume settings govern all of them.
  const context = soundscape.unlock();
  if (!context || encounterAudio) return;
  try {
    encounterAudio = context;
    encounterAudioGain = context.createGain();
    encounterAudioGain.gain.value = 0.6;
    encounterAudioGain.connect(
      soundscape.bus("effects") ?? context.destination,
    );
  } catch {
    // The visual entrance also works in browsers without Web Audio.
    encounterAudio = null;
  }
}
addEventListener("pointerdown", unlockEncounterAudio, { capture: true });
addEventListener("keydown", unlockEncounterAudio, { capture: true });

function stopEncounterDrums() {
  for (const drum of encounterDrums) drum.stop();
  encounterDrums = [];
}

function playEncounterDrums() {
  stopEncounterDrums();
  if (!encounterSoundEnabled || encounterAudio?.state !== "running") return;
  const beats = [0, 0.24, 0.52, 1.03];
  for (const [index, offset] of beats.entries()) {
    const start = encounterAudio.currentTime + offset;
    const drum = encounterAudio.createOscillator();
    const gain = encounterAudio.createGain();
    drum.type = "sine";
    drum.frequency.setValueAtTime(145 - index * 12, start);
    drum.frequency.exponentialRampToValueAtTime(38, start + 0.22);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.85, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
    drum.connect(gain);
    gain.connect(encounterAudioGain);
    drum.onended = () => {
      drum.disconnect();
      gain.disconnect();
      encounterDrums = encounterDrums.filter((source) => source !== drum);
    };
    drum.start(start);
    drum.stop(start + 0.55);
    encounterDrums.push(drum);
  }
}

function startEncounterIntro(encounter) {
  if (!beginEncounter(encounters, encounter, camera)) return false;
  if (encounter.preview) {
    debugPreviewPanels = [
      ...document.querySelectorAll(
        "body > div:not(#hud):not(#mapOpening):not(#encounterIntro):not(#debugMenu):not(#message)",
      ),
    ]
      .filter((panel) => panel.getClientRects().length > 0)
      .map((panel) => ({
        panel,
        display: panel.style.display,
      }));
    for (const { panel } of debugPreviewPanels) panel.style.display = "none";
  }
  if (encounterOverlay.hidden) {
    encounterFocus = document.activeElement;
    encounterInertElements = [...document.body.children].filter(
      (element) => element !== encounterOverlay && !element.inert,
    );
    for (const element of encounterInertElements) element.inert = true;
  }
  keys.clear();
  input.x = input.y = input.power = 0;
  joyPointer = null;
  stick.style.transform = "translate(0,0)";
  canvasTapStart = null;
  encounterOverlay.dataset.kind = encounter.kind;
  document.getElementById("encounterEyebrow").textContent = {
    raider: "Hostile sails · encounter",
    monster: "From the depths · sea monster",
  }[encounter.kind];
  document.getElementById("encounterName").textContent = encounter.name;
  encounterOverlay.style.setProperty(
    "--encounter-bars",
    reducedMotion.matches ? 1 : 0,
  );
  encounterOverlay.style.setProperty(
    "--encounter-banner",
    reducedMotion.matches ? 1 : 0,
  );
  encounterOverlay.hidden = false;
  document.body.classList.add("encounter-active");
  document.getElementById("skipEncounter").focus({ preventScroll: true });
  playEncounterDrums();
  return true;
}

function finishEncounterIntro(active = encounters.active) {
  encounters.active = null;
  stopEncounterDrums();
  encounterOverlay.hidden = true;
  document.body.classList.remove("encounter-active");
  for (const element of encounterInertElements) element.inert = false;
  encounterInertElements = [];
  for (const { panel, display } of debugPreviewPanels)
    panel.style.display = display;
  debugPreviewPanels = [];
  if (active?.kind !== "raider" || !pendingEncounterCombat) {
    camera.x = ship.x;
    camera.y = ship.y;
    camera.zoom = clamp(viewportZoom * userZoom, MIN_ZOOM, MAX_ZOOM);
  }
  keys.clear();
  if (pendingEncounterCombat) {
    const { encounter, stats } = pendingEncounterCombat;
    pendingEncounterCombat = null;
    // Opening the encounter focuses its heading, not a choice.
    openCombatEncounter(encounter, stats);
  } else if (encounterFocus?.isConnected)
    encounterFocus.focus({ preventScroll: true });
  encounterFocus = null;
}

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
  encounterSoundEnabled = !encounterSoundEnabled;
  event.currentTarget.setAttribute(
    "aria-pressed",
    String(encounterSoundEnabled),
  );
  event.currentTarget.textContent = encounterSoundEnabled
    ? "Drums on"
    : "Drums off";
  if (!encounterSoundEnabled) stopEncounterDrums();
});

function raiderEncounter(raider) {
  return {
    id: `raider:${raider.seed}`,
    kind: "raider",
    name: combatEnemyProfile(raider.seed, raider.attackStrength).label,
    caption: "Hostile sails turn toward you. Prepare to run.",
    x: raider.x,
    y: raider.y,
  };
}

function checkCreatureEncounters(now) {
  if (
    encounters.active ||
    encounters.cooldown > 0 ||
    ship.anchored ||
    pendingCombat
  )
    return;
  const time = reducedMotion.matches ? 0 : now;
  for (const [index, creature] of worldMonsters.entries()) {
    const [x, y] = creature;
    if (
      onLand(x, y) ||
      !pointCurrentlyVisible(x, y) ||
      !isWorldCircleInViewport(x, y, 0)
    )
      continue;
    const encounter = creatureEncounter(
      index,
      creature,
      sampleCreatureAppearance(time, index),
    );
    if (!encounter) continue;
    // An open dialog, menu or chart holds the encounter back. Measuring the
    // panels forces a style and layout pass, so only do it once a creature has
    // actually surfaced in view rather than on every game frame.
    if (
      [
        ...document.querySelectorAll(
          "[aria-modal='true'], #menuPanel, #minimapWrap",
        ),
      ].some((panel) => panel.getClientRects().length > 0)
    )
      return;
    if (startEncounterIntro(encounter)) return;
  }
}

function raiderRouteToward(from, to) {
  const path = findSeaPath(seaField, from.x, from.y, to.x, to.y, {
    maxNodes: 6000,
  });
  return path ? smoothSeaPath(seaField, path).slice(1) : null;
}
function raiderOpenWater(x, y) {
  return y > MAP_MARGIN + 20 && y < WORLD.h - MAP_MARGIN - 20 && !onLand(x, y);
}
// Where a raider may first appear: open water with room for her hull all
// round, so she is never drawn over a coast.
const RAIDER_HULL_ROOM = 22;
function raiderSpawnWater(x, y) {
  if (!raiderOpenWater(x, y)) return false;
  for (let step = 0; step < 8; step++) {
    const angle = (step * Math.PI) / 4;
    if (
      onLand(
        x + Math.cos(angle) * RAIDER_HULL_ROOM,
        y + Math.sin(angle) * RAIDER_HULL_ROOM,
      )
    )
      return false;
  }
  return true;
}
function updateSeaRaid(dt) {
  if (pendingEncounterCombat) return;
  if (
    !game.seaRaid.checkedThisVoyage &&
    game.departedFromPort &&
    game.voyageDistance > 240
  ) {
    game.seaRaid.checkedThisVoyage = true;
    const destination =
      game.navigation.destination || game.activeContracts[0]?.destination;
    const risk = destination
      ? hostileRiskBetween(game.departedFromPort, destination)
      : 0.2;
    const seed =
      game.day * 23 +
      game.departedFromPort.length * 17 +
      Math.round(ship.x / 200) * 7 +
      Math.round(ship.y / 200);
    const chance = raidChance({
      risk,
      cargoValue: combatCargoValue(),
      deterrence: routePlanEffects(game.operations.routePlan)
        .hostileRiskMultiplier,
      shelter: earlyRaidShelter({
        day: game.day,
        completedContracts: game.completedContracts,
        graceDays: EARLY_GRACE_DAYS,
      }),
    });
    if (encounterRollLike(seed) < chance) {
      game.seaRaid.raider = spawnRaider({
        player: ship,
        worldWidth: WORLD.w,
        isOpen: raiderSpawnWater,
        seed,
        attackStrength: rollRaiderStrength(encounterRollLike(seed + 1), {
          day: game.day,
          completedContracts: game.completedContracts,
        }),
      });
      if (game.seaRaid.raider)
        showMessage(
          "LOOKOUT · An unfamiliar sail lies ahead. Change course or prepare to run.",
          5,
        );
    }
  }
  const raider = game.seaRaid.raider;
  if (!raider) return;
  const sightRange = Math.max(100, currentVisibilityKm() * 20);
  const result = advanceRaider({
    raider,
    player: ship,
    dt,
    worldWidth: WORLD.w,
    sightRange,
    hasSight: segmentClear(seaField, raider.x, raider.y, ship.x, ship.y),
    isOpen: raiderOpenWater,
  });
  game.seaRaid.raider = result.raider;
  if (result.event === "spotted") {
    startEncounterIntro(raiderEncounter(result.raider));
    showMessage(
      "RAIDER · Hostile sails turn toward you! Steer away to escape.",
      4,
    );
  } else if (result.event === "caught") {
    const stats = operationalShipStats();
    stats.defense += routePlanEffects(game.operations.routePlan).defenseBonus;
    const encounter = {
      encountered: true,
      attackStrength: raider.attackStrength,
      seed: raider.seed,
    };
    if (encounters.active?.kind !== "raider")
      startEncounterIntro(raiderEncounter(raider));
    if (encounters.active) {
      game.seaRaid.raider = raider;
      pendingEncounterCombat = { encounter, stats };
    } else openCombatEncounter(encounter, stats);
  } else if (result.event === "escaped") {
    showMessage("RAIDER EVADED · The hostile ship falls behind.", 4);
    addNews(
      "Raider evaded",
      "Your course and seamanship shook a hostile ship at sea.",
    );
    announceHonors(recordRaiderEvaded(game.flagship, { day: game.day }));
  } else if (result.raider?.mode === "chase" && !encounters.active) {
    startEncounterIntro(raiderEncounter(result.raider));
  }
}

function resolveUnderwayDanger(type, exposure, speed, label) {
  const result = resolveUnderwayHazard({
    type,
    exposure,
    speed,
    seamanship: seamanshipBonus(),
    stormResistance: operationalShipStats().stormResistance,
  });
  if (!result) return false;
  game.operations = applyComponentDamage(
    game.operations,
    result.componentDamage,
  ).operations;
  game.operations.morale = clampNumber(
    game.operations.morale + result.moraleChange,
    0,
    100,
  );
  ship.speed *= result.speedMultiplier;
  let cargoText = "";
  if (
    game.cargoLots.length &&
    encounterRollLike(game.day + game.voyageDistance + exposure * 100) <
      result.cargoLossRisk
  ) {
    const lost = game.cargoLots.shift();
    syncCargoCounts(game, goods);
    cargoText = ` A ${goods[lost.key].name} lot was lost.`;
  }
  const damage = Object.entries(result.componentDamage)
    .filter(([, amount]) => amount > 0)
    .map(([key, amount]) => `${SHIP_COMPONENTS[key].label} -${amount}`)
    .join(", ");
  addNews(result.outcome, `${label}: ${damage}.${cargoText}`);
  showMessage(`${result.outcome.toUpperCase()} · ${damage}`, 4);
  if (checkFlagshipFoundering(`${label} stove in her hull.`)) return true;
  if (type === "storm")
    announceHonors(
      recordStormWeathered(game.flagship, {
        day: game.day,
        label,
        detail: `${damage}.${cargoText}`,
        hullAfter: game.operations.components.hull,
      }),
    );
  updateHud();
  return true;
}

// Hazards only harm a ship above their safe speed, so say whether the
// current speed already clears it.
function hazardSpeedAdvice(safeSpeed) {
  const limit = shipSpeedKnots(safeSpeed).toFixed(1);
  return ship.speed <= safeSpeed
    ? `speed safe below ${limit} knots`
    : `slow below ${limit} knots or steer clear`;
}

// Stores are settled at landfall; this previews that bill while underway.
function seaProvisionStatus() {
  if (game.departedFromPort === null || ship.anchored || currentPort)
    return null;
  const stats = operationalShipStats();
  const crewModifiers = crewVoyageModifiers(game.operations.crew);
  const specialistModifiers = specialistVoyageModifiers(game.specialists);
  return voyageProvisionStatus(
    game.operations.provisions,
    settledVoyageWatches(),
    {
      ...stats,
      routePlan: game.operations.routePlan,
      provisionMultiplier: specialistModifiers.provisionMultiplier,
      crewProvisionMultiplier: crewModifiers.provisionMultiplier,
      moraleLossMultiplier: specialistModifiers.moraleLossMultiplier,
    },
  );
}

function updateSeaWarning() {
  const warning = document.getElementById("seaWarning");
  // Sea notices wait until a cinematic has finished.
  if (!encounterOverlay.hidden) {
    warning.hidden = true;
    return;
  }
  const lines = [];
  // The storm arc keeps its own line in the warning rail so the build-up is
  // readable even before any squall zone is actually ahead of the bow. Only
  // the stages that call for seamanship get a line; the break and afterglow
  // are scenery, not warnings.
  const arc = currentStormArc();
  const arcWarnings = {
    gathering: "WEATHER BUILDING · sky darkening to the windward",
    brewing: "STORM TELEGRAPH · swell rising, seabirds gone silent",
    tempest: "SQUALL OVERHEAD · all hands, shorten sail",
  };
  const arcWarning = arcWarnings[arc.stage];
  if (arcWarning && arc.grade >= 1) lines.push(arcWarning);
  const stormCue = stormWarningCue(lastStormStage, arc.stage);
  lastStormStage = arc.stage;
  const ahead = hazardAhead({
    position: ship,
    heading: ship.angle,
    distance: Math.max(230, ship.speed * 2),
    shoals: worldShoals,
    roughSeas,
    worldWidth: WORLD.w,
    iceAt: localSeaIce,
  });
  if (ahead?.type === "ice")
    lines.push(
      `SEA ICE ${ahead.distance < 60 ? "UNDER KEEL" : "AHEAD"} · floes slow the ship; steer for open water`,
    );
  else if (ahead?.type === "shoal")
    lines.push(
      `${ahead.name.toUpperCase()} ${ahead.distance < 60 ? "UNDER KEEL" : "AHEAD"} · ${hazardSpeedAdvice(45)}`,
    );
  const squallAhead = ahead?.type === "storm";
  if (stormCue) playCue(stormCue.cue, { severity: stormCue.severity });
  else if (squallAhead && !lastSquallAhead && !ship.anchored)
    playCue("storm", { severity: 1 });
  lastSquallAhead = squallAhead;
  if (ahead?.type === "storm")
    lines.push(
      `SQUALL ${ahead.distance < 60 ? "AROUND YOU" : "AHEAD"} · ${hazardSpeedAdvice(95)}`,
    );
  const stores = seaProvisionStatus();
  if (stores?.shortage)
    lines.push(
      `STORES EXHAUSTED · short rations cost about ${stores.moralePenalty} morale at landfall; make port`,
    );
  else if (stores && stores.watchesLeft <= 1)
    lines.push(
      `STORES RUNNING LOW · rations for about ${stores.watchesLeft} more watch${stores.watchesLeft === 1 ? "" : "es"}`,
    );
  const hullReading = hullConditionReadout();
  if (!currentPort && hullReading <= HULL_CRITICAL)
    lines.push(
      `HULL CRITICAL · ${hullReading}% · she will founder if the hull gives out; make port for repairs`,
    );
  const raider = game.seaRaid.raider;
  if (raider) {
    const distance = Math.round(
      wrappedDistance(ship.x, ship.y, raider.x, raider.y),
    );
    if (distance < 850)
      lines.push(
        raider.mode === "chase"
          ? "RAIDER PURSUING · turn or outrun them"
          : "UNKNOWN SAIL AHEAD · alter course to avoid",
      );
  }
  warning.hidden = lines.length === 0 || ship.anchored;
  const text = lines.join("  ·  ");
  if (warning.textContent !== text) warning.textContent = text;
}
function update(dt) {
  if (debugPaused || encounters.active?.preview || game.shipwreck) return;
  // Notices expire on every screen, including while docked or in a duel.
  if (messageTimer > 0) {
    messageTimer -= dt;
    if (messageTimer <= 0) ui.message.classList.remove("show");
    // A panel opened or resized under a showing notice moves it again.
    messagePlacementTimer -= dt;
    if (messagePlacementTimer <= 0) {
      messagePlacementTimer = 0.2;
      placeMessage();
    }
  }
  if (queuedNotices.length && messageTimer <= 0) {
    const next = queuedNotices.shift();
    showMessage(next.text, next.seconds);
  }
  chartSpray.update(dt, currentStormArc());
  if (!reducedMotion.matches) seaIceTime += dt * 1000;
  // Fleet vessels trade autonomously in real time and keep sailing even while
  // the player is docked or has a town dossier open — otherwise commissioning a
  // ship, assigning a route, and checking the Fleet tab from port would appear
  // to do nothing. Rivals (updateMerchantShips) stay paused at port as ambient
  // traffic, unchanged.
  if (gameStarted) {
    // The sun is read from the calendar clock, which only runs underway.
    game.timeOfDay = clockTimeOfDay(game.clock.watch, game.clock.progress);
    updateFleetShips(dt);
  }
  if (broadside && gameStarted) {
    updateMerchantShips(dt);
    updateBroadside(dt);
    // Keep the speed, wind and hull readouts live through the duel.
    updateHud();
    return;
  }
  if (
    !gameStarted ||
    currentPort ||
    selectedTown ||
    selectedMerchant ||
    pendingCombat ||
    combatReportOpen()
  )
    return;
  updateMerchantShips(dt);
  edgeMessageCooldown = Math.max(0, edgeMessageCooldown - dt);
  const inp = readInput();
  const edge = edgeInwardVector(ship.y, WORLD.h, EDGE_RECOVERY_ZONE);
  edgeRecoveryActive = edge.strength > 0.56;
  if (ship.anchored) {
    ship.speed = 0;
    if (inp.active) {
      const departurePort = departurePortAtAnchor();
      if (game.departedFromPort === null && departurePort) {
        game.departedFromPort = departurePort.name;
        resetVoyageTimeState();
      }
      ship.anchored = false;
    }
  }
  if (inp.active) {
    const diff = normalizeAngle(inp.desiredAngle - ship.angle);
    const edgeTurnBoost = edge.strength > 0.35 ? 1 + edge.strength * 2.8 : 1;
    const maxTurn =
      ship.turnRate *
      edgeTurnBoost *
      dt *
      (1.2 - Math.min(0.45, (ship.speed / ship.maxSpeed) * 0.45));
    ship.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
    const alignment = Math.max(0, Math.cos(diff));
    const thrustFactor =
      alignment < 0.15 ? 0 : 0.12 + 0.88 * alignment * alignment;
    ship.speed += ship.accel * inp.power * thrustFactor * dt;
  } else if (edge.strength > 0.72 && !ship.anchored) {
    const inwardAngle = Math.atan2(edge.y, edge.x);
    const diff = normalizeAngle(inwardAngle - ship.angle);
    const maxTurn = ship.turnRate * 2.2 * dt;
    ship.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
  }
  ship.speed *= Math.pow(inp.active ? 0.992 : 0.978, dt * 60);
  const ice = localSeaIce(ship);
  ship.speed = seaIceSpeed(ship.speed, ship.maxSpeed, ice, dt);
  const windPush = ship.anchored
    ? 0
    : game.windStrength * 18 * calculateShipStats(game.shipUpgrades).windDrift;
  const safeWind = limitOutwardWind(
    Math.cos(game.windAngle) * windPush,
    Math.sin(game.windAngle) * windPush,
    ship.y,
    WORLD.h,
    MAP_MARGIN,
    EDGE_RECOVERY_ZONE,
  );
  const recoveryPush =
    !inp.active && edge.strength > 0.55 ? 30 * edge.strength : 0;
  const current = ship.anchored ? { x: 0, y: 0 } : localCurrent();
  const currentPush = 34;
  let nx =
    ship.x +
    (Math.cos(ship.angle) * ship.speed +
      safeWind.x +
      current.x * currentPush +
      edge.x * recoveryPush) *
      dt *
      ice.speedMultiplier;
  let ny =
    ship.y +
    (Math.sin(ship.angle) * ship.speed +
      safeWind.y +
      current.y * currentPush +
      edge.y * recoveryPush) *
      dt *
      ice.speedMultiplier;
  const hitBoundary = ny < MAP_MARGIN || ny > WORLD.h - MAP_MARGIN;
  // The hull is drawn well forward of its centre, so probe the bow as well:
  // otherwise a ship sailing head-on into a coast parks half its length on
  // the drawn land before the centre point touches it.
  const bowX = nx + Math.cos(ship.angle) * SHIP_BOW_CLEARANCE;
  const bowY = ny + Math.sin(ship.angle) * SHIP_BOW_CLEARANCE;
  const centreAground = !hitBoundary && onLand(nx, ny);
  const bowAground =
    !hitBoundary && !centreAground && ship.speed > 0 && onLand(bowX, bowY);
  const hitLand = centreAground || bowAground;
  if (hitBoundary) {
    const inward = edgeInwardVector(
      nx,
      clamp(ny, MAP_MARGIN, WORLD.h - MAP_MARGIN),
    );
    const requestedAngle = inp.active
      ? inp.desiredAngle
      : Math.atan2(inward.y, inward.x);
    const requestedDot =
      Math.cos(requestedAngle) * inward.x + Math.sin(requestedAngle) * inward.y;
    const recoveryAngle =
      requestedDot > 0.12 ? requestedAngle : Math.atan2(inward.y, inward.x);
    const diff = normalizeAngle(recoveryAngle - ship.angle);
    const maxTurn = ship.turnRate * 4 * dt;
    ship.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
    ship.speed = Math.min(14, ship.speed * 0.18);
    ship.x = ship.x + inward.x * 24 * dt;
    ship.y = clamp(
      ship.y + inward.y * 24 * dt,
      MAP_MARGIN,
      WORLD.h - MAP_MARGIN,
    );
    edgeRecoveryActive = true;
    if (edgeMessageCooldown <= 0 && encounterOverlay.hidden) {
      showMessage(
        "The chart ends here. Point the wheel back toward open water — the crew is pushing the bow inward.",
        2.5,
      );
      edgeMessageCooldown = 2.8;
    }
  } else if (hitLand) {
    // Back the bow off the shallows. A hard stop here pins the ship against
    // the coast — wind drift keeps biasing the next proposed step back onto
    // land — so recover the way the chart-edge branch does: point the bow at
    // the nearest open water off the seaward normal and march the hull to a
    // position with clear water ahead, which wind can't immediately undo.
    const recovered = recoverFromShallows({
      x: ship.x,
      y: ship.y,
      blockedX: bowAground ? bowX : nx,
      blockedY: bowAground ? bowY : ny,
      isOpen: (px, py) => !onLand(px, py),
    });
    const diff = normalizeAngle(recovered.heading - ship.angle);
    const maxTurn = ship.turnRate * 4 * dt;
    ship.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
    ship.speed = Math.min(14, ship.speed * 0.18);
    ship.x = recovered.x;
    ship.y = clamp(recovered.y, MAP_MARGIN, WORLD.h - MAP_MARGIN);
    // Hold the notice back while a cinematic title is on screen.
    if (edgeMessageCooldown <= 0 && encounterOverlay.hidden) {
      showMessage(
        "Shallows ahead — the crew is dragging the bow toward open water.",
        1.8,
      );
      edgeMessageCooldown = 2;
    }
  } else {
    const oldCycle = Math.floor(ship.x / WORLD.w),
      newCycle = Math.floor(nx / WORLD.w);
    const d = Math.hypot(nx - ship.x, ny - ship.y);
    game.voyageDistance += d;
    recordVoyageWeather(game.voyageWeather, d, currentWeather().roughness);
    if (d > 0.1) advanceUnderwayTime(dt);
    ship.x = nx;
    ship.y = ny;

    // Wind and weather change continuously with distance and time
    game.windAngle += 0.003 * dt + 0.25 * (d / 620);
    const windPhase =
      (game.day * 620 + game.voyageDistance) / 250 +
      (automationConfig ? automationTime * 1000 : performance.now()) / 15000;
    game.windStrength = 0.08 + (Math.sin(windPhase) + 1) * 0.07;

    const weather = currentWeather();
    game.weatherName = weather.name;
    game.weatherVisibilityKm = weather.visibilityKm;

    const shoal = shoalAtPosition(ship, worldShoals, WORLD.w);
    if (shoal)
      shoal.exposure = guardedShoalExposure(
        ship,
        shoal.exposure,
        fundedLighthousePositions(),
        WORLD.w,
      );
    if (
      shoal &&
      game.voyageDistance - game.maritimeHazards.lastShoalDistance > 180 &&
      resolveUnderwayDanger("shoal", shoal.exposure, ship.speed, shoal.name)
    ) {
      game.maritimeHazards = markHazardEncounter(game.maritimeHazards, {
        type: "shoal",
        voyageDistance: game.voyageDistance,
      });
      saveGameState();
    } else {
      const squall = roughSeaAtPosition(ship, roughSeas, WORLD.w);
      if (
        squall &&
        shouldTriggerStorm(game.maritimeHazards, {
          day: game.day,
          voyageDistance: game.voyageDistance,
          roughness: squall.exposure,
          minRoughness: 0.55,
        }) &&
        resolveUnderwayDanger(
          "storm",
          squall.exposure,
          ship.speed,
          "Squall waters",
        )
      ) {
        game.maritimeHazards = markHazardEncounter(game.maritimeHazards, {
          type: "storm",
          cycle: stormCycle(game.day, game.voyageDistance),
          voyageDistance: game.voyageDistance,
          day: game.day,
        });
        saveGameState();
      }
    }

    if (oldCycle !== newCycle && !game.firstMeridianCrossed) {
      game.firstMeridianCrossed = true;
      announceHonors(
        recordMilestone(game.flagship, {
          day: game.day,
          title: "Crossed the first meridian",
          detail: "The chart wraps on around the globe.",
        }),
      );
      showMessage(
        "FIRST MERIDIAN CROSSED · the world continues around the globe.",
        3.8,
      );
    }
  }
  if (!encounters.active || reducedMotion.matches) {
    camera.x += (ship.x - camera.x) * Math.min(1, dt * 4.5);
    camera.y += (ship.y - camera.y) * Math.min(1, dt * 4.5);
  }
  visibility.revealCooldown -= dt;
  if (visibility.revealCooldown <= 0) {
    revealCurrentView();
    visibility.revealCooldown = 0.12;
    const sighting = landSighting(landSightingState, {
      landVisible: Boolean(visibility.landInSight),
      voyageDistance: game.voyageDistance,
    });
    landSightingState = sighting.state;
    if (sighting.sighted && !nearPort) {
      playCue("land");
      showMessage("LAND HO · a coast rises over the horizon.", 2.8);
    }
  }
  ship.trail.unshift({
    x: ship.x - Math.cos(ship.angle) * 20,
    y: ship.y - Math.sin(ship.angle) * 20,
  });
  if (ship.trail.length > 28) ship.trail.pop();
  if (!ship.anchored) updateSeaRaid(dt);
  checkRumorLeads();
  const previousNearPort = nearPort;
  nearPort = selectNearPort(ports, ship, {
    radius: DOCK_RADIUS,
    releaseRadius: DOCK_RELEASE_RADIUS,
    previous: previousNearPort,
    distance: (a, b) => wrappedDistance(a.x, a.y, b.x, b.y),
  });
  if (
    shouldMoorOffPort({
      nearPort,
      anchored: ship.anchored,
      steering: inp.active,
      speed: ship.speed,
      voyageDistance: game.voyageDistance,
    })
  ) {
    ship.anchored = true;
    ship.speed = 0;
  }
  ui.dock.style.display = nearPort ? "block" : "none";
  nearExplorationSite = null;
  if (!nearPort && ship.speed < 8) {
    let nearestSiteDistance = Infinity;
    for (const site of explorationSites) {
      if (expeditionConcluded(game.exploration.sites[site.id])) continue;
      const distance = wrappedDistance(ship.x, ship.y, site.x, site.y);
      if (distance <= site.radius && distance < nearestSiteDistance) {
        nearestSiteDistance = distance;
        nearExplorationSite = site;
      }
    }
  }
  ui.explore.style.display = nearExplorationSite ? "block" : "none";
  nearDiscovery = null;
  if (!nearPort && !nearExplorationSite) {
    let nearestDiscoveryDistance = Infinity;
    // A clear day (or a taller mast) lets you spot a find from farther off,
    // while fog forces you close. Current sight range sets the detection
    // radius, floored at the site's own radius so one you're atop is always
    // investigable regardless of weather.
    const sight = Math.max(visibility.radius, 0);
    for (const site of discoverySites) {
      if (site.requiresExpedition) continue;
      if (game.discoveries.found[site.id]) continue;
      const distance = wrappedDistance(ship.x, ship.y, site.x, site.y);
      if (
        distance <= Math.max(site.radius, sight) &&
        distance < nearestDiscoveryDistance
      ) {
        nearestDiscoveryDistance = distance;
        nearDiscovery = site;
      }
    }
  }
  updateSeaWarning();
  updateHud();
}
const fpsCounter = document.getElementById("fpsCounter");
let fpsSampleStart = 0;
let fpsFrameCount = 0;
function advanceGameFrame(dt, encounterDt, now) {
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
      encounters.active.kind,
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
            zoom: clamp(viewportZoom * userZoom, MIN_ZOOM, MAX_ZOOM),
          },
          WORLD.w,
        ),
      );
    encounterOverlay.style.setProperty("--encounter-bars", presentation.bars);
    encounterOverlay.style.setProperty(
      "--encounter-banner",
      presentation.banner,
    );
  } else if (gameStarted && !currentPort && !selectedTown && !selectedMerchant)
    checkCreatureEncounters(now);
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
        birds: arc.birds,
        speed: ship.anchored ? 0 : ship.speed,
        maxSpeed: ship.maxSpeed,
        portProximity: portProximity(harborDistance),
        docked: Boolean(currentPort),
      }),
      season: seasonalKey(debugSeasonDay ?? game.day),
      storm: musicIntensity({ stormBuild: arc.build, stage: arc.stage }),
    });
  }
  soundscape.tick();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) soundscape.suspend();
  else soundscape.resume();
});
function loop(now) {
  if (!fpsSampleStart || now - fpsSampleStart > 2000) {
    fpsSampleStart = now;
    fpsFrameCount = 0;
  }
  fpsFrameCount++;
  const fpsElapsed = now - fpsSampleStart;
  if (fpsElapsed >= 750) {
    fpsCounter.textContent = `${Math.round((fpsFrameCount * 1000) / fpsElapsed)} FPS`;
    fpsSampleStart = now;
    fpsFrameCount = 0;
  }
  const frameMs = now - last;
  // Simulation time for this frame; advanceGameFrame splits it into stable
  // substeps so low frame rates do not slow the voyage down.
  const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, frameMs / 1000));
  last = now;
  if (automation) {
    try {
      automation.frame(frameMs / 1000);
    } catch (error) {
      console.error("Automation stopped:", error);
    }
    render();
    animatePortPanels(automationTime * 1000);
    requestAnimationFrame(loop);
    return;
  }
  if (mapOpening?.active) mapOpening.render(now);
  else {
    if (adaptiveResolution && renderQuality.sample(frameMs)) {
      const ratio = renderPixelRatio(
        vw,
        vh,
        window.devicePixelRatio,
        resolutionQuality(),
      );
      if (Math.abs(ratio - DPR) > 0.01) resize();
    }
    if (
      graphicsSetting === "auto" &&
      autoGraphicsTier.sample(
        frameMs,
        adaptiveResolution ? renderQuality.quality : 1,
      )
    ) {
      detectedTier = autoGraphicsTier.tier;
      applyGraphicsProfile();
    }
    advanceGameFrame(dt, Math.max(0, frameMs / 1000), now);
    updateSoundscape(dt);
    render();
    animatePortPanels(now);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

function changeZoom(direction) {
  if (encounters.active) return;
  const targetZoom = Math.max(
    MIN_ZOOM,
    Math.min(
      MAX_ZOOM,
      camera.zoom * (direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP),
    ),
  );
  userZoom = targetZoom / viewportZoom;
  camera.zoom = targetZoom;
}

// Open panels, dialogs and tab lists keep the helm keys for their own controls.
const HELM_KEY_FOCUS_TRAPS = [
  "[role='dialog']",
  "[aria-modal='true']",
  "[role='tablist']",
  "#minimapWrap",
  "#ledgerPanel",
  "#shipPanel",
  "#menuPanel",
].join(", ");
addEventListener("keydown", (e) => {
  if (encounters.active || e.defaultPrevented) return;
  if (e.target.closest?.("input, textarea, select, [contenteditable='true']"))
    return;
  // Closing a panel returns focus to its HUD button. Buttons do nothing with
  // the helm keys, so let those steer unless focus is inside an open dialog
  // or tab list, where they belong to that control.
  if (
    e.target.closest?.("button, summary, a") &&
    (!isHelmKey(e.key) || e.target.closest(HELM_KEY_FOCUS_TRAPS))
  )
    return;
  const zoomIn = e.key === "+" || e.key === "=" || e.code === "NumpadAdd";
  const zoomOut = e.key === "-" || e.key === "_" || e.code === "NumpadSubtract";
  if (zoomIn || zoomOut) {
    changeZoom(zoomIn ? 1 : -1);
    e.preventDefault();
    return;
  }
  keys.add(e.key.toLowerCase());
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key))
    e.preventDefault();
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
// A key held while the window loses focus never sends its keyup, so release
// the helm rather than letting the ship sail on unattended.
addEventListener("blur", () => keys.clear());

canvas.addEventListener(
  "wheel",
  (e) => {
    changeZoom(e.deltaY < 0 ? 1 : -1);
    e.preventDefault();
  },
  { passive: false },
);

// touch joystick
const joy = document.getElementById("joystick"),
  stick = document.getElementById("stick");
let joyPointer = null;
function moveJoy(e) {
  const r = joy.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2),
    dy = e.clientY - (r.top + r.height / 2);
  const max = 42,
    rawLen = Math.hypot(dx, dy),
    len = rawLen || 1;
  if (len > max) {
    dx = (dx / len) * max;
    dy = (dy / len) * max;
  }
  stick.style.transform = `translate(${dx}px,${dy}px)`;
  input.x = dx / max;
  input.y = dy / max;
  input.power = Math.min(1, rawLen / max);
}
joy.addEventListener("pointerdown", (e) => {
  joyPointer = e.pointerId;
  joy.setPointerCapture(e.pointerId);
  moveJoy(e);
});
joy.addEventListener("pointermove", (e) => {
  if (e.pointerId === joyPointer) moveJoy(e);
});
function endJoy(e) {
  if (e.pointerId === joyPointer) {
    joyPointer = null;
    input.x = 0;
    input.y = 0;
    input.power = 0;
    stick.style.transform = "translate(0,0)";
  }
}
joy.addEventListener("pointerup", endJoy);
joy.addEventListener("pointercancel", endJoy);

let canvasTapStart = null;
canvas.addEventListener("pointerdown", (e) => {
  if (!gameStarted || selectedTown || currentPort) return;
  canvasTapStart = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener("pointerup", (e) => {
  if (!canvasTapStart || !gameStarted || selectedTown || currentPort) {
    canvasTapStart = null;
    return;
  }
  const moved = Math.hypot(
    e.clientX - canvasTapStart.x,
    e.clientY - canvasTapStart.y,
  );
  canvasTapStart = null;
  if (moved > 12) return;
  const world = screenToWorld(e.clientX, e.clientY);
  const fleetShip = nearestFleetShip(
    world.x,
    world.y,
    Math.max(34, 26 / camera.zoom),
  );
  if (fleetShip) {
    openFleetLedger();
    return;
  }
  const merchant = nearestVisibleMerchant(
    world.x,
    world.y,
    Math.max(34, 26 / camera.zoom),
  );
  if (merchant) {
    openVesselDetails(merchant);
    return;
  }
  if (nearDiscovery) {
    const dx = nearestWrappedX(nearDiscovery.x, world.x) - world.x;
    if (
      Math.hypot(dx, nearDiscovery.y - world.y) < Math.max(30, 18 / camera.zoom)
    ) {
      claimDiscovery(nearDiscovery);
      return;
    }
  }
  const discovery = discoveryAtPoint(
    world.x,
    world.y,
    Math.max(30, 18 / camera.zoom),
  );
  if (discovery) {
    openDiscoveryDetails(discovery);
    return;
  }
  const port = nearestKnownPort(
    world.x,
    world.y,
    Math.max(45, 34 / camera.zoom),
  );
  if (port) openTownDetails(port);
});
canvas.addEventListener("pointermove", (e) => {
  if (
    matchMedia("(pointer:fine)").matches &&
    gameStarted &&
    !selectedTown &&
    !currentPort
  ) {
    const world = screenToWorld(e.clientX, e.clientY);
    canvas.style.cursor =
      nearestFleetShip(world.x, world.y, Math.max(34, 26 / camera.zoom)) ||
      nearestVisibleMerchant(
        world.x,
        world.y,
        Math.max(34, 26 / camera.zoom),
      ) ||
      discoveryAtPoint(world.x, world.y, Math.max(30, 18 / camera.zoom)) ||
      nearestKnownPort(world.x, world.y, Math.max(45, 34 / camera.zoom))
        ? "pointer"
        : "default";
  }
});

function pricingOptions(port, key) {
  return {
    state: economyState(port, key),
    good: { ...goods[key], key },
    bias: port.bias[key],
    day: game.day,
    portName: port.name,
    eventMultiplier: eventPriceMultiplier(port, key),
    lawMultiplier: lawPriceMultiplier(port, key),
  };
}
function buyPriceFor(port, key) {
  return buyPrice(pricingOptions(port, key));
}
function sellPriceFor(port, key) {
  return sellPrice(pricingOptions(port, key));
}
function rememberLocalMarket() {
  if (currentPort) rememberMarket(currentPort);
}
// Records a harbor's sale quotes in the ledger: on a visit, or daily from a
// trading post's factor.
function rememberMarket(port) {
  game.marketNotes[port.name] = {
    day: game.day,
    prices: Object.fromEntries(
      [
        ...availableMarketGoods(
          game.regionalEconomy[port.name],
          productionChains,
          Object.keys(goods),
          port.industries,
        ),
      ].map((key) => [
        key,
        tradeQuote(sellPriceFor(port, key), legalStatusAt(port, key), "sell"),
      ]),
    ),
  };
}
function legalStatusAt(port, key) {
  return jurisdictionLaw(port.name, key, {
    crises: crisisAtPort(game.regionalCrises, port.name),
    dominantFaction: dominantFaction(port).name,
  });
}

function describeCargoRequirements(requirements) {
  return Object.entries(requirements || {})
    .map(([key, units]) => `${units} ${goods[key]?.name || key}`)
    .join(" + ");
}

function resolveCrisisIntervention(result, body, standingReward) {
  game.regionalCrises = result.state;
  if (Number.isFinite(result.coins)) game.coins = result.coins;
  applyCrisisAftermath(
    game.regionalEconomy[currentPort.name],
    result.template,
    "resolved",
  );
  changeStanding(dominantFaction(currentPort).name, standingReward);
  addNews(result.template.title + ": intervention succeeds", body);
  showMessage(
    `STORY ARC RESOLVED · ${result.template.title} leaves a lasting recovery.`,
    5,
  );
  renderPortSystems();
  updateHud();
  saveGameState();
}

function leadingVoyageMentor(specialists) {
  const officer = normalizeSpecialistState(specialists)
    .officers.filter((candidate) => candidate.loyalty >= 70)
    .sort((a, b) => b.loyalty - a.loyalty || b.events - a.events)[0];
  return officer?.id || null;
}

function applyCrewVoyageEvent(event) {
  for (const [component, amount] of Object.entries(event.repair || {})) {
    if (game.operations.components[component] === undefined) continue;
    game.operations.components[component] = clampNumber(
      game.operations.components[component] + amount,
      0,
      100,
    );
  }
  if (event.provisions) {
    game.operations.provisions = clampNumber(
      game.operations.provisions + event.provisions,
      0,
      30,
    );
  }
  game.operations.condition =
    Object.values(game.operations.components).reduce(
      (sum, value) => sum + value,
      0,
    ) / Object.values(game.operations.components).length;
  game.operations.morale = clampNumber(
    game.operations.morale + event.morale,
    0,
    100,
  );
  if (event.officer && event.officerLoyalty) {
    game.specialists = adjustSpecialistLoyalty(
      game.specialists,
      event.officer,
      event.officerLoyalty,
    );
  }
  addNews(
    event.title,
    `${event.body} ${event.roleLabel} gained ${event.traitLabel}.`,
  );
  showMessage(`CREW PROGRESSION · ${event.traitLabel} gained.`, 4);
}

function openPort() {
  if (!nearPort || currentPort) return;
  document.getElementById("townPanel").style.display = "none";
  selectedTown = null;
  minimapWrap.style.display = "none";
  currentPort = nearPort;
  game.dockedPortName = currentPort.name;
  // Each visit opens the exchange on all goods, not a filter left from an
  // earlier call at this harbor.
  resetMarketSelection();
  recordQuestPort(game, currentPort.name);
  // Harbor talk marks the port the tracked goal names on the chart, as a
  // commission marks its destination.
  const goalPort = objectivePort();
  if (
    goalPort &&
    goalPort !== currentPort &&
    !isWorldPointExplored(goalPort.x, goalPort.y)
  )
    revealContractDestination(goalPort);
  document.body.classList.add("port-open");
  game.seaRaid.raider = null;
  document.getElementById("seaWarning").hidden = true;
  // Sea notices ("Welcome home", "At anchor…") belong to the chart; clear
  // them so they do not sit over the harbor. Arrival notices raised below
  // still show.
  ui.message.classList.remove("show");
  messageTimer = 0;
  ship.speed = 0;
  ship.anchored = true;
  const arrivedFrom = game.departedFromPort;
  // Commissions are judged on the day the ship actually tied up, before the
  // voyage clock settles any partial day.
  const arrivalDay = game.day;
  if (
    game.departedFromPort !== null &&
    game.voyageDistance > PASSAGE_SETTLE_DISTANCE
  ) {
    const lighterage = lighterageFee(
      activeShipClass(),
      portProjectsAt(game.portProjects, currentPort.name),
      game.regionalEconomy[currentPort.name],
    );
    const fee = dockingFee(game.regionalEconomy[currentPort.name]) + lighterage;
    const paid = Math.min(game.coins, fee);
    game.coins -= paid;
    recordVoyageEntry(game.voyageLedger, "harbor", paid);
    if (paid < fee)
      game.regionalEconomy[currentPort.name].unrest = clampNumber(
        game.regionalEconomy[currentPort.name].unrest + 3,
        0,
        100,
      );
    addNews(
      `Docked at ${currentPort.name}`,
      `${paid} crown${paid === 1 ? "" : "s"} paid in harbor dues${lighterage ? `, including ${lighterage} for lighters to work a deep keel in shallow berths` : ""}.${paid < fee ? " The unpaid balance angered local officials." : ""}`,
    );
    const watches = settledVoyageWatches();
    const distance = game.voyageDistance;
    settleClockAtDocking();
    const { operations, roughness } = passageWear(distance, watches);
    game.operations = operations.operations;
    const outcome = resolveVoyageCargo(game.cargoLots, {
      distance,
      roughness:
        roughness / componentEfficiency(game.operations.components.fittings),
      inspectionRisk: 0,
      seed: game.day + currentPort.name.length,
    });
    game.cargoLots = outcome.remaining;
    recordVoyageEntry(
      game.voyageLedger,
      "cargoLost",
      [...outcome.lost, ...outcome.confiscated].reduce(
        (sum, lot) => sum + lot.cost,
        0,
      ),
    );
    syncCargoCounts(game, goods);
    if (outcome.lost.length)
      addNews(
        "Cargo damaged at sea",
        `${outcome.lost.length} fragile cargo unit${outcome.lost.length === 1 ? "" : "s"} broke during the voyage.`,
      );
    if (outcome.confiscated.length) {
      const reputationLoss = outcome.counterfeits.length * 6;
      if (reputationLoss)
        changeStanding(currentPort.factions[0].name, -reputationLoss);
      addNews(
        "Customs seizure",
        `${outcome.confiscated.length} illegal cargo unit${outcome.confiscated.length === 1 ? "" : "s"} confiscated at ${currentPort.name}.${reputationLoss ? " Discovered counterfeits damaged your reputation." : ""}`,
      );
      showMessage("CUSTOMS SEIZURE · Illegal goods confiscated.", 4);
    } else if (outcome.lost.length)
      showMessage("ROUGH VOYAGE · Fragile cargo was damaged.", 4);
    const laws = Object.fromEntries(
      Object.keys(goods).map((key) => [key, legalStatusAt(currentPort, key)]),
    );
    const customs = inEarlyVoyageGrace(game)
      ? gracefulCustomsClearance(game.legal)
      : resolveCustoms({
          state: game.legal,
          portName: currentPort.name,
          lots: game.cargoLots,
          day: game.day,
          reputation:
            game.factionStanding[dominantFaction(currentPort).name] || 0,
          laws,
          seed: `${game.departedFromPort}:${distance}`,
          scrutinyRelief: specialistCustomsRelief(game.specialists),
        });
    if (!customs.admitted) {
      addNews("Entry refused at " + currentPort.name, customs.reason);
      showMessage("PORT BAN · Registered trade is unavailable.", 4);
    }
    const customsPaid = Math.min(game.coins, customs.fine + customs.remoteFee);
    game.coins -= customsPaid;
    recordVoyageEntry(game.voyageLedger, "customs", customsPaid);
    if (customs.confiscated.length) {
      recordVoyageEntry(
        game.voyageLedger,
        "cargoLost",
        customs.confiscated.reduce((sum, lot) => sum + lot.cost, 0),
      );
      const seized = new Set(customs.confiscated.map((lot) => lot.id));
      game.cargoLots = game.cargoLots.filter((lot) => !seized.has(lot.id));
      syncCargoCounts(game, goods);
    }
    if (customs.standingChange)
      changeStanding(dominantFaction(currentPort).name, customs.standingChange);
    if (customs.admitted && !customs.waived)
      addNews(
        customs.inspected ? "Customs inspection" : "Customs clearance",
        customs.inspected
          ? `${Math.round(customs.scrutiny * 100)}% scrutiny. ${customs.confiscated.length} units confiscated and ${customs.fine} crowns fined.${customs.forgeryDetected ? " The forged manifest was exposed." : ""}`
          : `The manifest cleared at ${Math.round(customs.scrutiny * 100)}% scrutiny.${customs.remoteFee ? " Cargo moved through a remote anchorage." : ""}`,
      );
    if (operations.shortage)
      addNews(
        "Provisions exhausted",
        `The crew went short by ${operations.shortage} provisions. Morale fell sharply.`,
      );
    if (operations.damage)
      addNews(
        "Voyage wear",
        `The passage consumed ${operations.provisionsUsed} provisions and caused ${operations.damage}% wear.`,
      );
    const crewProgress = resolveCrewVoyageEvent(game.operations.crew, {
      origin: game.departedFromPort,
      destination: currentPort.name,
      // Crew workload thresholds are tuned in watches.
      days: watches,
      distance,
      roughness,
      shortage: operations.shortage,
      routePlan: operations.routePlan,
      specialistId: leadingVoyageMentor(game.specialists),
      seed: `${game.departedFromPort}:${currentPort.name}:${game.day}:${Math.round(distance)}`,
    });
    game.operations.crew = crewProgress.crew;
    if (crewProgress.event) applyCrewVoyageEvent(crewProgress.event);
    arriveVoyageReceipt(
      game.voyageLedger,
      game.departedFromPort,
      currentPort.name,
      // The day she tied up, as the deadlines and the HUD reckon it.
      arrivalDay,
    );
    announceHonors(
      recordPortCall(game.flagship, {
        day: game.day,
        port: currentPort.name,
        origin: game.departedFromPort,
        days: Math.ceil(watches / WATCHES_PER_DAY),
      }),
    );
    game.voyageDistance = 0;
    game.voyageWeather = createVoyageWeather();
    resetVoyageTimeState();
    game.departedFromPort = null;
  }
  const obligations = fulfillObligationsAtPort(
    game.operations,
    currentPort.factions.map((faction) => faction.name),
    game.day,
  );
  game.operations = obligations.operations;
  for (const obligation of obligations.fulfilled) {
    changeStanding(obligation.faction, 4);
    addNews(
      "Faction obligation honored",
      `Your call at ${currentPort.name} satisfied ${obligation.faction}.`,
    );
  }
  resolveContractsAtPort(currentPort, arrivalDay);
  // A course that ended here is spent; offer the next delivery instead.
  if (
    !game.navigation.destination ||
    game.navigation.destination === currentPort.name
  ) {
    const next = nextContractDestination(
      game.activeContracts,
      currentPort.name,
    );
    if (next)
      plotCourse(
        game.navigation,
        next,
        ports.map((port) => port.name),
      );
  }
  rivalsAtDocking(currentPort, arrivedFrom);
  rememberLocalMarket();
  const officerAtPort = game.specialists.officers.find(
    (officer) =>
      officer.ambition.status === "accepted" &&
      OFFICER_AMBITIONS[officer.id].destination === currentPort.name,
  );
  if (officerAtPort)
    showMessage(
      "An officer’s promise can be fulfilled here · Open Dock → Officers",
      6,
    );
  document.getElementById("portName").textContent = currentPort.name;
  document.getElementById("portFlavor").textContent = currentPort.flavor;
  renderPortSystems();
  // Docking opens on the Harbor tab so arrival context — harbor state,
  // current events, and customs standing — is seen before trading. While
  // the guidance card is sending a new captain to take a commission, open
  // the Guildhall it names instead.
  const arrivalObjective = objectiveFor({
    game,
    currentPortName: currentPort.name,
    nearPortName: currentPort.name,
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

function encounterRollLike(seed) {
  const value = Math.sin(Number(seed || 0) * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function combatCargoValue() {
  return game.cargoLots.reduce(
    (sum, lot) => sum + (goods[lot.key]?.base || 0),
    0,
  );
}

function combatLocationAdvantage() {
  const weather = currentWeather(ship.angle);
  let advantage = 0;
  if (weather.visibilityKm < 8) advantage += 0.04;
  if ((weather.roughness || 0) > 0.35) advantage += 0.03;
  if (nearPort && nearPort === currentPort) advantage += 0.03;
  return advantage;
}

function combatOfficerBonus(action) {
  if (action === "fight")
    return specialistPower(game.specialists, "gunner") * 0.42;
  if (action === "flee")
    return specialistPower(game.specialists, "navigator") * 0.28;
  if (action === "parley")
    return specialistPower(game.specialists, "factor") * 0.32;
  if (action === "surrender")
    return specialistPower(game.specialists, "purser") * 0.18;
  return 0;
}

function combatOfficerNote(action) {
  if (action === "fight" && specialistPower(game.specialists, "gunner") > 0)
    return "Gunner steadies the batteries";
  if (action === "flee" && specialistPower(game.specialists, "navigator") > 0)
    return "Navigator finds broken water";
  if (action === "parley" && specialistPower(game.specialists, "factor") > 0)
    return "Factor bargains down the ransom";
  if (action === "surrender" && specialistPower(game.specialists, "purser") > 0)
    return "Purser hides the strongbox";
  return "";
}

function prizedCargoLot(profile) {
  if (!game.cargoLots.length) return null;
  const preferred = profile.cargoPreference || [];
  return (
    preferred
      .map((key) => game.cargoLots.find((lot) => lot.key === key))
      .find(Boolean) ||
    [...game.cargoLots].sort(
      (a, b) => (goods[b.key]?.base || 0) - (goods[a.key]?.base || 0),
    )[0]
  );
}

function removeCombatCargo(profile) {
  const lot = prizedCargoLot(profile);
  if (!lot) return null;
  game.cargoLots = game.cargoLots.filter((item) => item.id !== lot.id);
  syncCargoCounts(game, goods);
  return lot;
}

function openCombatEncounter(encounter, shipStats) {
  // The crew's fighting quality counts here as it does in the register and
  // in duels with rivals.
  const stats = {
    ...shipStats,
    defense:
      shipStats.defense + crewVoyageModifiers(game.operations.crew).defense,
  };
  const seed =
    encounter.seed ?? game.day + (game.departedFromPort?.length || 0) + 31;
  const profile = combatEnemyProfile(seed, encounter.attackStrength);
  pendingCombat = {
    encounter,
    stats,
    profile,
    seed,
  };
  // Advice to steer clear no longer applies once the raider has closed.
  hideMessage();
  const strengthLabels = [
    "",
    "Light raider",
    "Armed corsair",
    "Heavy boarding ship",
  ];
  const playerClass = SHIP_CLASSES[game.shipUpgrades.activeClass];
  document.getElementById("combatDescription").textContent =
    profile.description;
  document.getElementById("combatPlayerName").textContent = game.flagship.name;
  document.getElementById("combatPlayerClass").textContent = playerClass.name;
  document.getElementById("combatEnemyName").textContent = profile.label;
  document.getElementById("combatEnemyClass").textContent =
    strengthLabels[encounter.attackStrength];
  renderCombatStats("combatPlayer", [
    ["Speed", `${shipSpeedKnots(stats.maxSpeed).toFixed(1)} kn`],
    // Fitted armament, crew and passage plan on top of the ship's standard
    // guns, as the Ship's Register reckons it.
    ["Defense", stats.defense.toFixed(1)],
    ["Morale", `${Math.round(game.operations.morale)}%`],
  ]);
  renderCombatStats("combatEnemy", [
    ["Strength", `${encounter.attackStrength} / 3`],
    ["Range", "Boarding"],
  ]);
  document
    .getElementById("combatPlayerShip")
    .setAttribute("aria-label", `${game.flagship.name}, ${playerClass.name}`);
  document
    .getElementById("combatEnemyShip")
    .setAttribute(
      "aria-label",
      `${profile.label}, ${strengthLabels[encounter.attackStrength]}`,
    );
  const panel = document.getElementById("combatPanel");
  combatFocus = encounterFocus || document.activeElement;
  combatInertElements = [...document.body.children].filter(
    (element) => element !== panel && !element.inert,
  );
  for (const element of combatInertElements) element.inert = true;
  keys.clear();
  hideCombatTooltip();
  panel.style.display = "grid";
  document.body.classList.add("combat-active");
  panel.querySelector(".combat-dialog").scrollTop = 0;
  renderCombatActions();
  renderCombatShips();
  // Focus the heading, not the first choice, so a stray Enter or Space
  // carried over from sailing cannot choose to flee before the captain has
  // read the encounter.
  document.getElementById("combatTitle").focus({ preventScroll: true });
}

function renderCombatStats(id, stats) {
  document.getElementById(id).replaceChildren(
    ...stats.map(([label, value]) => {
      const item = document.createElement("div");
      const term = document.createElement("dt");
      const description = document.createElement("dd");
      term.textContent = label;
      description.textContent = value;
      item.append(term, description);
      return item;
    }),
  );
}

function renderCombatShips() {
  if (!pendingCombat) return;
  // Reuse the map's vessel renderers, including the player's current damage.
  // Stable, daylight portraits keep both silhouettes readable at any sea time.
  for (const side of ["Player", "Enemy"]) {
    const portrait = document.getElementById(`combat${side}Ship`);
    const { width, height } = portrait.getBoundingClientRect();
    if (!width || !height) continue;
    const pixelRatio = Math.min(devicePixelRatio || 1, 2);
    portrait.width = Math.round(width * pixelRatio);
    portrait.height = Math.round(height * pixelRatio);
    const context = portrait.getContext("2d");
    const scale = Math.min(width / 130, height / 110);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.translate(width / 2, height * 0.6);
    context.scale(scale, scale * MAP_TILT_COS);
    const environment = {
      time: 0,
      reducedMotion: true,
      windAngle: -Math.PI / 2,
      windStrength: game.windStrength,
      lighting: sceneLighting(0.43),
    };
    if (side === "Player") {
      drawShip(
        context,
        0,
        0,
        -1.05,
        environment.windAngle,
        game.windStrength,
        game.shipUpgrades.activeClass,
        scale,
        {
          ...environment,
          damage: shipDamageState(),
          sailKey: portrait,
          ...playerShipLook(),
        },
      );
    } else {
      const raider = game.seaRaid.raider;
      context.scale(1.82, 1.82);
      drawMerchantShip(
        context,
        {
          ...raider,
          x: 0,
          y: 0,
          angle: 2.1,
          speed: 0,
          vesselClass:
            pendingCombat.encounter.attackStrength > 1 ? "brig" : "cutter",
        },
        scale * 1.82,
        0,
        { ...environment, sailKey: portrait },
      );
    }
  }
}

new ResizeObserver(renderCombatShips).observe(
  document.getElementById("combatPlayerShip"),
);

function combatActionOptions(action) {
  return {
    action,
    attackStrength: pendingCombat.encounter.attackStrength,
    defense:
      pendingCombat.stats.defense + specialistCombatBonus(game.specialists),
    maxSpeed: pendingCombat.stats.maxSpeed,
    morale: game.operations.morale,
    coins: game.coins,
    seed: pendingCombat.seed,
    profile: pendingCombat.profile,
    cargoValue: combatCargoValue(),
    officerBonus: combatOfficerBonus(action),
    locationAdvantage: combatLocationAdvantage(),
  };
}

function previewCombatAction(action) {
  return resolveCombatAction(combatActionOptions(action));
}

// Gambles show their odds and both branches; only certain outcomes are
// described as settled, so the tooltip never reveals this encounter's roll.
function describeCombatPreview(action) {
  const { chance, success, failure } = combatActionOdds(
    combatActionOptions(action),
  );
  const settled = failure ? (success ? null : failure) : success;
  if (settled)
    return {
      description: settled.preview,
      consequence: describeCombatConsequence(action, settled),
    };
  const percent = Math.round(chance * 100);
  const goal = action === "flee" ? "break pursuit" : "repel the raiders";
  return {
    description: `About a ${percent}% chance to ${goal}. If it fails: ${failure.preview}`,
    consequence: `${percent}%: ${describeCombatConsequence(action, success, false)}  ·  ${100 - percent}%: ${describeCombatConsequence(action, failure)}`,
  };
}

function broadsidePreviewGuns() {
  return broadsideGunCount(
    pendingCombat.stats.defense + specialistCombatBonus(game.specialists),
    game.operations.components?.weapons,
  );
}

function describeCombatConsequence(action, result, withNotes = true) {
  const outcomeLabels = {
    escaped: "Escapes",
    caught: "Caught",
    parleyed: "Pays them off",
    repelled: "Repels boarders",
    boarded: "Boarded",
    surrendered: "Surrenders",
  };
  const parts = [outcomeLabels[result.outcome] ?? result.outcome];
  const damage = Object.entries(result.componentDamage || {})
    .filter(([, amount]) => amount > 0)
    .map(([key, amount]) => `${SHIP_COMPONENTS[key]?.label ?? key} -${amount}`);
  if (damage.length) parts.push(damage.join(", "));
  if (
    (result.componentDamage?.hull ?? 0) > 0 &&
    result.componentDamage.hull >= game.operations.components.hull
  )
    parts.push(
      game.fleet.ships.length
        ? "SHIP FOUNDERS · cargo lost"
        : "SHIP FOUNDERS · voyage ends",
    );
  if (result.moraleChange)
    parts.push(
      `${result.moraleChange > 0 ? "+" : ""}${result.moraleChange} morale`,
    );
  if (result.coinsLost) parts.push(`−${formatCrowns(result.coinsLost)}`);
  if (result.prizeValue) parts.push(`+${result.prizeValue} salvage`);
  if (result.cargoLossRisk > 0) {
    const risk = Math.round(result.cargoLossRisk * 100);
    parts.push(`${risk}% cargo risk`);
  }
  if (!withNotes) return parts.join(", ");
  const note = combatOfficerNote(action);
  if (note) parts.push(note);
  if (action === "surrender") parts.push("Gunner loyalty -8");
  return parts.join("  ·  ");
}

function renderCombatActions() {
  // Engaging is a choice like any other, not the default. Say plainly when
  // the raider carries more guns than the ship can answer with.
  const guns = broadsidePreviewGuns();
  const enemyGuns = enemyBroadsideGuns(pendingCombat.encounter.attackStrength);
  const outgunned = guns < enemyGuns;
  document.getElementById("combatHint-fight").textContent = outgunned
    ? `Outgunned · ${guns} guns to their ${enemyGuns}`
    : "Take the helm in a broadside duel";
  document
    .querySelector('[data-combat-action="fight"]')
    .classList.toggle("outgunned", outgunned);
  const parley = previewCombatAction("parley");
  document.getElementById("combatHint-parley").textContent = parley.coinsLost
    ? `Pay ${formatCrowns(parley.coinsLost)}`
    : "No coin · they take it from the ship";
  document.querySelectorAll("[data-combat-action]").forEach((button) => {
    const action = button.dataset.combatAction;
    const tooltip = document.getElementById(`combatTooltip-${action}`);
    const duel = action === "fight" && !automation;
    const preview = duel ? null : describeCombatPreview(action);
    tooltip.querySelector(".combat-tooltip-description").textContent = duel
      ? `Take the helm against ${pendingCombat.encounter.attackStrength > 2 ? "a heavy boarding ship" : "the raider"}. Steer to bring a battery to bear, fire on the roll, and choose round, chain, or grape shot.`
      : preview.description;
    tooltip.querySelector(".combat-tooltip-consequence").textContent = duel
      ? `${broadsidePreviewGuns()} guns a side  ·  Q / E fire  ·  1–3 shot  ·  Win to take prize salvage; lose and be boarded`
      : preview.consequence;
  });
}

function hideCombatTooltip() {
  if (combatTooltipOption) {
    combatTooltipOption.querySelector("[role='tooltip']").hidden = true;
    combatTooltipOption
      .querySelector(".combat-info")
      .setAttribute("aria-expanded", "false");
  }
  combatTooltipOption = null;
  combatTooltipPinned = false;
}

function showCombatTooltip(option, pinned = false) {
  if (!pendingCombat) return;
  if (combatTooltipOption !== option) hideCombatTooltip();
  combatTooltipOption = option;
  combatTooltipPinned = pinned || combatTooltipPinned;
  const tooltip = option.querySelector("[role='tooltip']");
  tooltip.hidden = false;
  option.querySelector(".combat-info").setAttribute("aria-expanded", "true");
  const bounds = option.getBoundingClientRect();
  const tip = tooltip.getBoundingClientRect();
  tooltip.style.left = `${clamp(bounds.left + (bounds.width - tip.width) / 2, 12, innerWidth - tip.width - 12)}px`;
  const above = bounds.top - tip.height - 10;
  const top = above >= 12 ? above : bounds.bottom + 10;
  tooltip.style.top = `${clamp(top, 12, innerHeight - tip.height - 12)}px`;
}

function chooseCombatAction(action) {
  if (!pendingCombat || broadside) return;
  if (action === "fight" && !automation) {
    startBroadside();
    return;
  }
  if (action === "fight") playCue("cannon");
  const result = resolveCombatAction({
    action,
    attackStrength: pendingCombat.encounter.attackStrength,
    defense:
      pendingCombat.stats.defense + specialistCombatBonus(game.specialists),
    maxSpeed: pendingCombat.stats.maxSpeed,
    morale: game.operations.morale,
    coins: game.coins,
    seed: pendingCombat.seed,
    profile: pendingCombat.profile,
    cargoValue: combatCargoValue(),
    officerBonus: combatOfficerBonus(action),
    locationAdvantage: combatLocationAdvantage(),
  });
  const aftermath = applyCombatResult(action, result);
  closeCombatEncounter();
  announceCombatAftermath("HOSTILE ENCOUNTER", aftermath);
  settlePendingShipwreck();
}

function applyCombatResult(action, result) {
  const hullBefore = game.operations.components.hull;
  const coinsBefore = game.coins;
  const componentsBefore = { ...game.operations.components };
  const moraleBefore = game.operations.morale;
  let cargoSeized = null;
  game.operations = applyComponentDamage(
    game.operations,
    result.componentDamage,
  ).operations;
  game.operations.morale = clampNumber(
    game.operations.morale + result.moraleChange,
    0,
    100,
  );
  if (action === "surrender")
    game.specialists = adjustSpecialistLoyalty(game.specialists, "gunner", -8);
  if (result.outcome === "repelled" || result.victory) {
    game.legacyProgress ||= { piratesRepelled: 0 };
    game.legacyProgress.piratesRepelled += 1;
  }
  let cargoText = "";
  if (
    result.cargoLossRisk &&
    encounterRollLike(pendingCombat.seed + 23) < result.cargoLossRisk
  ) {
    const lost = removeCombatCargo(pendingCombat.profile);
    if (lost) recordVoyageEntry(game.voyageLedger, "cargoLost", lost.cost);
    if (lost) cargoText = ` Raiders seized ${goods[lost.key].name}.`;
    if (lost) cargoSeized = { name: goods[lost.key].name, cost: lost.cost };
  }
  // Striking the colors with cargo aboard risks a share of it; say which.
  if (action === "surrender" && result.cargoLossRisk && !cargoSeized)
    cargoText = " They found nothing in the hold worth taking.";
  // Hands lost in a duel's fighting are wounded, not just disheartened.
  const wounds = woundCrewInBattle(
    game.operations.crew,
    result.crewCasualtyShare,
  );
  if (wounds.injured) game.operations.crew = wounds.crew;
  if (result.prizeValue) game.coins += result.prizeValue;
  game.coins -= result.coinsLost;
  recordVoyageEntry(game.voyageLedger, "salvage", result.prizeValue);
  recordVoyageEntry(game.voyageLedger, "encounters", result.coinsLost);
  announceHonors(
    recordBattle(game.flagship, {
      day: game.day,
      outcome: result.outcome,
      victory: Boolean(result.victory),
      description: `${result.description}${cargoText}`,
      hullBefore,
      hullAfter: game.operations.components.hull,
    }),
  );
  addNews(
    `Sea encounter: ${result.outcome}`,
    `${result.description}${cargoText}${result.prizeValue ? ` Prize salvage yielded ${result.prizeValue} crowns.` : ""}`,
  );
  pendingShipwreckCause = isFoundering(game.operations)
    ? "Raiders holed her below the waterline."
    : null;
  return combatAftermath({
    outcome: result.outcome,
    description: `${result.description}${cargoText}`,
    victory: Boolean(result.victory),
    coinsBefore,
    coinsAfter: game.coins,
    componentsBefore,
    componentsAfter: game.operations.components,
    moraleBefore,
    moraleAfter: game.operations.morale,
    cargoSeized,
    prizeValue: result.prizeValue,
    founders: Boolean(pendingShipwreckCause),
    crewInjured: wounds.injured,
  });
}

// A defeat stops the voyage on a report of exactly what was lost; anything
// else is told in a notice. Foundering hands over to the shipwreck screen,
// and automation keeps sailing on notices alone.
function announceCombatAftermath(prefix, aftermath, accuracyNote = "") {
  // The HUD behind the report shows the ship as the fight left her.
  updateHud();
  if (aftermath.report && !automation) {
    openCombatReport(aftermath, accuracyNote);
    return;
  }
  showMessage(`${prefix} · ${aftermath.notice}${accuracyNote}`, 6);
}

const combatReport = document.getElementById("combatReport");
function combatReportOpen() {
  return !combatReport.hidden;
}
function openCombatReport(aftermath, accuracyNote = "") {
  hideMessage();
  document.getElementById("combatReportKicker").textContent =
    aftermath.kicker ?? "After the encounter";
  document.getElementById("combatReportLinesTitle").textContent =
    aftermath.linesTitle ??
    (aftermath.gains?.length
      ? aftermath.losses?.length
        ? "What it cost and earned"
        : "What you gained"
      : "What you lost");
  document.getElementById("combatReportTitle").textContent = aftermath.title;
  document.getElementById("combatReportDescription").textContent =
    `${aftermath.description}${accuracyNote}`;
  const list = document.getElementById("combatReportLosses");
  list.replaceChildren();
  const lines = [
    ...aftermath.losses.map((line) => ({ ...line, gain: false })),
    ...aftermath.gains.map((line) => ({ ...line, gain: true })),
  ];
  if (!lines.length)
    lines.push({
      label: "Nothing of value",
      value: "—",
      detail: "",
      gain: true,
    });
  for (const line of lines) {
    const term = document.createElement("dt");
    term.textContent = line.label;
    const value = document.createElement("dd");
    value.textContent = line.value;
    if (line.gain) value.classList.add("gain");
    if (line.detail) {
      const detail = document.createElement("small");
      detail.textContent = line.detail;
      value.append(detail);
    }
    list.append(term, value);
  }
  combatReport.hidden = false;
  combatReportOpenedAt = performance.now();
  // Focus the heading, not a button: a captain still hammering Space or a
  // fire key from the duel must not dismiss the report unread.
  document.getElementById("combatReportTitle").focus({ preventScroll: true });
}
// Clicks and key presses this soon after the report opens are carry-over from
// the fight, not a decision to move on.
const COMBAT_REPORT_INPUT_GUARD_MS = 700;
let combatReportOpenedAt = -Infinity;
function combatReportGuarded() {
  return (
    performance.now() - combatReportOpenedAt < COMBAT_REPORT_INPUT_GUARD_MS
  );
}
function closeCombatReport() {
  if (combatReport.hidden) return;
  combatReport.hidden = true;
  if (pendingShipwreckCause) {
    settlePendingShipwreck();
    if (game.shipwreck) return;
  }
  // Return focus to the chart itself. A HUD button would turn the next Space
  // or Enter into an unintended action, such as opening the chart.
  canvas.focus({ preventScroll: true });
}
document.getElementById("closeCombatReport").addEventListener("click", () => {
  if (!combatReportGuarded()) closeCombatReport();
});
document.getElementById("combatReportLedger").addEventListener("click", () => {
  if (combatReportGuarded()) return;
  closeCombatReport();
  if (!game.shipwreck) openShipRegister("logbook");
});

function closeCombatEncounter() {
  hideCombatTooltip();
  pendingCombat = null;
  game.seaRaid.raider = null;
  document.getElementById("combatPanel").style.display = "none";
  document.body.classList.remove("combat-active");
  camera.x = ship.x;
  camera.y = ship.y;
  camera.zoom = clamp(viewportZoom * userZoom, MIN_ZOOM, MAX_ZOOM);
  for (const element of combatInertElements) element.inert = false;
  combatInertElements = [];
  renderPortSystems();
  updateHud();
  saveGameState();
  if (
    combatFocus?.isConnected &&
    combatFocus !== document.body &&
    combatFocus.getClientRects().length
  )
    combatFocus.focus({ preventScroll: true });
  else document.getElementById("mapButton").focus({ preventScroll: true });
  combatFocus = null;
}

const broadsideHud = document.getElementById("broadsideHud");
const BROADSIDE_PORT_COLOR = "rgba(176, 52, 38, 0.6)";
const BROADSIDE_STARBOARD_COLOR = "rgba(54, 128, 74, 0.6)";

function startBroadside() {
  const raider = game.seaRaid.raider;
  const { profile, stats, encounter, seed } = pendingCombat;
  hideCombatTooltip();
  // Just after casting off the hull can overlap the coast. Float her onto the
  // nearest open water first, so the duel never opens with the ship ashore.
  const afloat = nearestOpenWater(ship.x, ship.y, raiderOpenWater);
  if (afloat && afloat.distance > 0) {
    ship.x = afloat.x;
    ship.y = afloat.y;
  }
  const enemy = openingEnemyStation({
    player: ship,
    enemy: raider
      ? { x: raider.x, y: raider.y, angle: raider.angle }
      : { x: ship.x + 220, y: ship.y, angle: Math.PI },
    worldWidth: WORLD.w,
    isOpen: raiderOpenWater,
  });
  const weather = currentWeather();
  broadside = createBroadsideState({
    seed,
    windAngle: game.windAngle,
    roughness: weather.roughness,
    worldWidth: WORLD.w,
    strength: encounter.attackStrength,
    profile,
    playerStats: {
      ...stats,
      defense: stats.defense + specialistCombatBonus(game.specialists),
    },
    morale: game.operations.morale,
    components: game.operations.components,
    gunnery: specialistPower(game.specialists, "gunner"),
    player: { x: ship.x, y: ship.y, angle: ship.angle },
    enemy,
  });
  broadside.player.speed = Math.min(
    ship.speed * 0.6,
    broadside.player.maxSpeed,
  );
  enterBroadside(profile);
}

// The duel's own state is the save's record of the fight, so a reload
// resumes it rather than reopening the flee and parley choices.
function rememberBroadside() {
  if (!broadside || !pendingCombat) {
    game.seaRaid.duel = null;
    return;
  }
  const { encounter, stats, seed } = pendingCombat;
  game.seaRaid.duel = {
    state: broadside,
    attackStrength: encounter.attackStrength,
    seed,
    stats,
  };
}

function resumeSavedBroadside() {
  const saved = game.seaRaid.duel;
  game.seaRaid.duel = null;
  const state = saved && restoreBroadsideState(saved.state, WORLD.w);
  if (!state) return false;
  const encounter = {
    encountered: true,
    attackStrength: state.strength,
    seed: saved.seed,
  };
  pendingCombat = {
    encounter,
    stats: saved.stats,
    profile: combatEnemyProfile(saved.seed, state.strength),
    seed: saved.seed,
  };
  broadside = state;
  game.seaRaid.raider ||= {
    x: state.enemy.x,
    y: state.enemy.y,
    angle: state.enemy.angle,
    seed: saved.seed,
    attackStrength: state.strength,
    mode: "chase",
  };
  ship.anchored = false;
  enterBroadside(pendingCombat.profile);
  camera.x = ship.x;
  camera.y = ship.y;
  return true;
}

function enterBroadside(profile) {
  broadsideFx = [];
  broadsideShake = 0;
  Object.assign(broadsideQueue, { fire: null, ammo: null, strike: false });
  syncBroadsideWorld();
  document.getElementById("combatPanel").style.display = "none";
  document.body.classList.remove("combat-active");
  document.body.classList.add("broadside-active");
  for (const element of combatInertElements) element.inert = false;
  combatInertElements = [];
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

function syncBroadsideWorld() {
  const { player, enemy } = broadside;
  ship.x = player.x;
  ship.y = player.y;
  ship.angle = player.angle;
  ship.speed = player.speed;
  if (game.seaRaid.raider)
    Object.assign(game.seaRaid.raider, {
      x: enemy.x,
      y: enemy.y,
      angle: enemy.angle,
      speed: enemy.speed,
      mode: "chase",
    });
}

function queueBroadsideFire(side) {
  if (broadside) broadsideQueue.fire = side;
}

function selectBroadsideAmmo(ammo) {
  if (!broadside || !AMMUNITION[ammo]) return;
  broadsideQueue.ammo = ammo;
  broadside.player.ammo = ammo;
  announceBroadside(
    `${AMMUNITION[ammo].label} loaded. ${AMMUNITION[ammo].description}`,
  );
  updateBroadsideHud();
}

function addBroadsideFx(effect) {
  broadsideFx.push({ age: 0, ...effect });
  if (broadsideFx.length > 160) broadsideFx.splice(0, broadsideFx.length - 160);
}

function handleBroadsideEvents(events) {
  for (const event of events) {
    if (event.type === "broadside") {
      const vessel = broadside[event.owner];
      const forward = { x: Math.cos(vessel.angle), y: Math.sin(vessel.angle) };
      for (let gun = 0; gun < event.guns; gun++) {
        const along =
          event.guns === 1 ? 0 : (gun / (event.guns - 1) - 0.5) * 26;
        const x = event.x + forward.x * along + Math.cos(event.angle) * 12;
        const y = event.y + forward.y * along + Math.sin(event.angle) * 12;
        addBroadsideFx({ type: "flash", x, y, angle: event.angle, life: 0.18 });
        addBroadsideFx({
          type: "smoke",
          x,
          y,
          vx: Math.cos(event.angle) * 22 + Math.cos(game.windAngle) * 16,
          vy: Math.sin(event.angle) * 22 + Math.sin(game.windAngle) * 16,
          size: 7 + (gun % 3) * 2,
          life: 2.6 + (gun % 2) * 0.6,
        });
      }
      broadsideShake = Math.max(
        broadsideShake,
        event.owner === "player" ? 0.55 : 0.3,
      );
      playCue("cannon");
    } else if (event.type === "hit") {
      addBroadsideFx({
        type: "hit",
        x: event.x,
        y: event.y,
        life: 0.7,
        ammo: event.ammo,
      });
      if (event.owner === "enemy")
        broadsideShake = Math.max(broadsideShake, 0.8);
    } else if (event.type === "splash") {
      addBroadsideFx({ type: "splash", x: event.x, y: event.y, life: 0.9 });
    } else if (event.type === "grapple") {
      showMessage(
        "GRAPNELS · the ships are locked together. Repel boarders!",
        3,
      );
      announceBroadside("Grappled. Boarding fight under way.");
    } else if (event.type === "cutFree") {
      showMessage("Grapnels cut · the ships drift apart.", 2);
      announceBroadside("Cut free. The ships are no longer grappled.");
    } else if (event.type === "aground") {
      if (edgeMessageCooldown <= 0 && encounterOverlay.hidden) {
        showMessage("Shoal water — bear away from the coast.", 1.8);
        edgeMessageCooldown = 2;
      }
    }
  }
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
  edgeMessageCooldown = Math.max(0, edgeMessageCooldown - dt);
  const helm = readInput();
  const command = {
    active: helm.active,
    desiredAngle: helm.active ? helm.desiredAngle : broadside.player.angle,
    power: helm.active ? helm.power : 0.85,
    fire: broadsideQueue.fire,
    ammo: broadsideQueue.ammo,
    strike: broadsideQueue.strike,
  };
  Object.assign(broadsideQueue, { fire: null, ammo: null, strike: false });
  const { events } = stepBroadside(broadside, command, dt, {
    worldWidth: WORLD.w,
    isOpen: raiderOpenWater,
    // A raider pinned in a bay is routed round the land toward the player.
    routeToward: raiderRouteToward,
    clearPath: (from, to) => segmentClear(seaField, from.x, from.y, to.x, to.y),
  });
  syncBroadsideWorld();
  handleBroadsideEvents(events);
  for (const effect of broadsideFx) {
    effect.age += dt;
    if (effect.vx) {
      effect.x += effect.vx * dt;
      effect.y += effect.vy * dt;
      effect.vx *= Math.pow(0.4, dt);
      effect.vy *= Math.pow(0.4, dt);
    }
  }
  broadsideFx = broadsideFx.filter((effect) => effect.age < effect.life);
  broadsideShake = Math.max(0, broadsideShake - dt * 2.4);
  const readout = broadsideReadout(broadside);
  const midX = ship.x + wrappedDelta(broadside.enemy.x, ship.x, WORLD.w) / 2;
  const midY = (ship.y + broadside.enemy.y) / 2;
  const baseZoom = clamp(viewportZoom * userZoom, MIN_ZOOM, MAX_ZOOM);
  const fitZoom =
    (Math.min(vw, vh) * 0.36) / Math.max(120, readout.distance / 2 + 70);
  const targetZoom = clamp(Math.min(baseZoom, fitZoom), MIN_ZOOM, MAX_ZOOM);
  const follow = Math.min(1, dt * 3.5);
  camera.x += (midX - camera.x) * follow;
  camera.y += (midY - camera.y) * follow;
  camera.zoom += (targetZoom - camera.zoom) * follow;
  visibility.revealCooldown -= dt;
  if (visibility.revealCooldown <= 0) {
    revealCurrentView();
    visibility.revealCooldown = 0.12;
  }
  ship.trail.unshift({
    x: ship.x - Math.cos(ship.angle) * 20,
    y: ship.y - Math.sin(ship.angle) * 20,
  });
  if (ship.trail.length > 28) ship.trail.pop();
  updateBroadsideHud(readout);
  if (broadside.outcome) finishBroadside();
}

function broadsideMeters(id, values) {
  const list = document.getElementById(id);
  const rows = [
    ["Hull", values.hull],
    ["Rigging", values.rigging],
    ["Crew", values.crew],
  ];
  if (list.children.length !== rows.length) {
    list.replaceChildren(
      ...rows.map(([label]) => {
        const item = document.createElement("div");
        const term = document.createElement("dt");
        const value = document.createElement("dd");
        const bar = document.createElement("span");
        const fill = document.createElement("span");
        const text = document.createElement("span");
        bar.className = "broadside-bar";
        bar.setAttribute("aria-hidden", "true");
        text.className = "broadside-value";
        term.textContent = label;
        bar.append(fill);
        value.append(bar, text);
        item.append(term, value);
        return item;
      }),
    );
  }
  rows.forEach(([, share], index) => {
    const item = list.children[index];
    const percent = Math.round(clamp(share, 0, 1) * 100);
    const fill = item.querySelector(".broadside-bar > span");
    const width = `${percent}%`;
    if (fill.style.width !== width) fill.style.width = width;
    fill.dataset.level = percent < 30 ? "low" : percent < 60 ? "mid" : "high";
    updateElementProperty(
      item.querySelector(".broadside-value"),
      "textContent",
      `${percent}%`,
    );
  });
}

function updateBroadsideHud(
  readout = broadside && broadsideReadout(broadside),
) {
  if (!readout) return;
  broadsideMeters("broadsidePlayerMeters", readout.player);
  broadsideMeters("broadsideEnemyMeters", readout.enemy);
  const ammo = AMMUNITION[broadside.player.ammo];
  const distanceText = `Range ${Math.round(readout.distance)} · ${ammo.short} reaches ${Math.round(ammo.range * (readout.weatherGauge ? 1.15 : 1))}`;
  updateElementProperty(
    document.getElementById("broadsideRange"),
    "textContent",
    distanceText,
  );
  updateElementProperty(
    document.getElementById("broadsideGauge"),
    "textContent",
    readout.weatherGauge
      ? "You hold the weather gauge"
      : readout.enemyGauge
        ? "Raider holds the weather gauge"
        : `Point of sail ${Math.round(readout.sailFactor * 100)}%`,
  );
  const intents = {
    engage: "Raider maneuvers for a broadside",
    board: "Raider closes to board — load grape!",
    flee: "Raider is breaking off",
  };
  updateElementProperty(
    document.getElementById("broadsideIntent"),
    "textContent",
    readout.boarding >= 1
      ? `Hand to hand on deck · your crew ${Math.round(readout.player.crew * 100)}% vs theirs ${Math.round(readout.enemy.crew * 100)}%`
      : readout.boarding > 0
        ? `Grappled · boarders crossing ${Math.round(readout.boarding * 100)}% · sail clear to cut free`
        : intents[readout.enemyIntent],
  );
  for (const side of ["port", "starboard"]) {
    const button = broadsideHud.querySelector(
      `[data-broadside-fire="${side}"]`,
    );
    const ready = readout.player.ready[side];
    button.classList.toggle("ready", ready);
    button.classList.toggle(
      "bears",
      readout.bearingSide === side && readout.inRange,
    );
    const fill = button.querySelector(".broadside-reload > span");
    const width = `${Math.round(clamp(readout.player.reload[side], 0, 1) * 100)}%`;
    if (fill.style.width !== width) fill.style.width = width;
    updateElementProperty(
      button.querySelector(".broadside-fire-label"),
      "textContent",
      ready ? `Fire ${side}` : `Reloading ${side}`,
    );
  }
  broadsideHud.querySelectorAll("[data-broadside-ammo]").forEach((button) => {
    const pressed = String(
      button.dataset.broadsideAmmo === broadside.player.ammo,
    );
    if (button.getAttribute("aria-pressed") !== pressed)
      button.setAttribute("aria-pressed", pressed);
  });
}

function finishBroadside() {
  const state = broadside;
  const result = broadsideResult(state, {
    coins: game.coins,
    cargoValue: combatCargoValue(),
    components: game.operations.components,
  });
  const action = state.outcome === "surrendered" ? "surrender" : "fight";
  broadside = null;
  game.seaRaid.duel = null;
  broadsideFx = [];
  broadsideShake = 0;
  broadsideHud.hidden = true;
  document.body.classList.remove("broadside-active");
  const aftermath = applyCombatResult(action, result);
  const accuracy = Math.round(result.accuracy * 100);
  const tally = !state.tally.playerShotsFired
    ? " Your guns never fired."
    : state.tally.playerHits
      ? ` ${accuracy}% of your shot struck home.`
      : " None of your shot struck home.";
  closeCombatEncounter();
  announceCombatAftermath("BROADSIDE", aftermath, tally);
  settlePendingShipwreck();
}

broadsideHud.addEventListener("click", (event) => {
  const fire = event.target.closest("[data-broadside-fire]");
  if (fire) queueBroadsideFire(fire.dataset.broadsideFire);
  const ammo = event.target.closest("[data-broadside-ammo]");
  if (ammo) selectBroadsideAmmo(ammo.dataset.broadsideAmmo);
  if (event.target.closest("#broadsideStrike")) {
    if (broadside) broadsideQueue.strike = true;
  }
  // Return focus to the region so helm keys keep steering after a tap.
  if (fire || ammo) broadsideHud.focus({ preventScroll: true });
});

addEventListener("keydown", (event) => {
  if (!broadside || event.defaultPrevented || event.repeat) return;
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
});

function broadsideShakeOffset(time) {
  if (!broadside || reducedMotion.matches || broadsideShake <= 0)
    return { x: 0, y: 0 };
  const strength = broadsideShake * broadsideShake * 7;
  return {
    x: Math.sin(time * 0.071) * strength,
    y: Math.cos(time * 0.093) * strength,
  };
}

function drawBroadsideArcs(c, z) {
  const player = broadside.player;
  const readout = broadsideReadout(broadside);
  const reach =
    AMMUNITION[player.ammo].range * (readout.weatherGauge ? 1.15 : 1);
  const x = nearestWrappedX(player.x, camera.x);
  for (const [side, color] of [
    ["port", BROADSIDE_PORT_COLOR],
    ["starboard", BROADSIDE_STARBOARD_COLOR],
  ]) {
    const center = sideAngle(player.angle, side);
    const ready = readout.player.ready[side];
    c.beginPath();
    c.moveTo(x, player.y);
    c.arc(x, player.y, reach, center - 0.42, center + 0.42);
    c.closePath();
    c.fillStyle = color.replace("0.6)", ready ? "0.1)" : "0.04)");
    c.fill();
    c.setLineDash(ready ? [] : [6 / z, 6 / z]);
    c.strokeStyle = color;
    c.lineWidth = (ready ? 1.6 : 1) / z;
    c.stroke();
    c.setLineDash([]);
  }
}

function drawBroadsideLayer(c, z) {
  if (!broadside) return;
  drawBroadsideArcs(c, z);
  for (const effect of broadsideFx) {
    const t = effect.age / effect.life;
    const x = nearestWrappedX(effect.x, camera.x);
    if (effect.type === "smoke") {
      c.beginPath();
      c.arc(x, effect.y, effect.size * (1 + t * 2.2), 0, Math.PI * 2);
      c.fillStyle = `rgba(226, 216, 196, ${0.5 * (1 - t)})`;
      c.fill();
    } else if (effect.type === "flash") {
      c.beginPath();
      c.arc(
        x + Math.cos(effect.angle) * 6,
        effect.y + Math.sin(effect.angle) * 6,
        6 * (1 - t) + 2,
        0,
        Math.PI * 2,
      );
      c.fillStyle = `rgba(255, 214, 120, ${1 - t})`;
      c.fill();
    } else if (effect.type === "splash") {
      c.beginPath();
      c.ellipse(x, effect.y, 3 + t * 11, 2 + t * 7, 0, 0, Math.PI * 2);
      c.strokeStyle = `rgba(240, 248, 250, ${0.85 * (1 - t)})`;
      c.lineWidth = 1.5 / z;
      c.stroke();
    } else if (effect.type === "hit") {
      for (let shard = 0; shard < 5; shard++) {
        const angle = shard * 1.256 + effect.x * 0.01;
        const reach = 4 + t * 14;
        c.fillStyle = `rgba(92, 54, 28, ${1 - t})`;
        c.fillRect(
          x + Math.cos(angle) * reach,
          effect.y + Math.sin(angle) * reach,
          2.4 / z + 1,
          2.4 / z + 1,
        );
      }
      c.beginPath();
      c.arc(x, effect.y, 4 + t * 8, 0, Math.PI * 2);
      c.fillStyle = `rgba(255, 170, 80, ${0.6 * (1 - t)})`;
      c.fill();
    }
  }
  for (const shot of broadside.shots) {
    const x = nearestWrappedX(shot.x, camera.x);
    const speed = Math.hypot(shot.vx, shot.vy) || 1;
    c.beginPath();
    c.moveTo(x, shot.y);
    c.lineTo(x - (shot.vx / speed) * 9, shot.y - (shot.vy / speed) * 9);
    c.strokeStyle = "rgba(40, 30, 22, 0.45)";
    c.lineWidth = 1.6;
    c.stroke();
    c.beginPath();
    c.arc(x, shot.y, shot.ammo === "grape" ? 1.6 : 2.4, 0, Math.PI * 2);
    c.fillStyle = "#1f1914";
    c.fill();
  }
  const enemy = broadside.enemy;
  const ex = nearestWrappedX(enemy.x, camera.x);
  const share = enemy.hull / enemy.maxHull;
  const width = 46 / z;
  c.fillStyle = "rgba(31, 18, 10, 0.75)";
  c.fillRect(ex - width / 2, enemy.y - 34 / z, width, 5 / z);
  c.fillStyle = share < 0.3 ? "#c0392b" : share < 0.6 ? "#d9a441" : "#7fae5a";
  c.fillRect(ex - width / 2, enemy.y - 34 / z, width * share, 5 / z);
  c.fillStyle = "#8c261b";
  c.font = `bold ${11 / z}px Georgia`;
  c.textAlign = "center";
  c.fillText(pendingCombat?.profile.label || "Raider", ex, enemy.y - 38 / z);
}

function activeRumorLeads() {
  return game.discoveries.rumorLeads.filter(
    (lead) =>
      !lead.resolvedDay && !lead.expiredDay && game.day <= lead.expiresDay,
  );
}
function hasRumorSpecialist() {
  return game.specialists.officers.some(
    (officer) =>
      ["navigator", "naturalist"].includes(officer.id) && officer.loyalty >= 45,
  );
}
function rumorTargetsForPort(port) {
  const localFactions = port.factions.map((faction) => faction.name);
  const known = new Set([
    ...Object.keys(game.discoveries.found),
    ...Object.keys(game.exploration.sites),
    ...game.discoveries.rumorLeads
      .filter((lead) => !lead.resolvedDay && !lead.expiredDay)
      .map((lead) => lead.targetId),
  ]);
  const candidates = [
    ...discoverySites.filter((site) => !known.has(site.id)),
    ...explorationSites.filter((site) => !known.has(site.id)),
  ];
  const factional = candidates.filter((target) =>
    targetMatchesFaction(target, localFactions),
  );
  return factional.length ? factional : candidates;
}
function buyRumorLead() {
  if (!currentPort) return;
  if (game.coins < RUMOR_COST)
    return showMessage("You cannot afford tavern rumors.");
  const targets = rumorTargetsForPort(currentPort);
  if (!targets.length) return showMessage("No fresh rumors circulate here.");
  const target = targets[game.day % targets.length];
  const lead = createRumorLead({
    port: currentPort,
    target,
    day: game.day,
    worldWidth: WORLD.w,
    factionRelated: targetMatchesFaction(
      target,
      currentPort.factions.map((f) => f.name),
    ),
    specialistBonus: hasRumorSpecialist(),
    falseLead: game.day % 9 === 0,
  });
  game.coins -= RUMOR_COST;
  game.discoveries.rumorLeads.unshift(lead);
  addNews(
    "Rumor purchased",
    `${currentPort.name} whispers point ${lead.clue} The search circle has been marked on your chart through Day ${lead.expiresDay}.`,
  );
  showMessage(`RUMOR LEAD · ${lead.clue}`, 4);
  renderPortSystems();
  updateHud();
  saveGameState();
}
function resolveRumorLead(lead) {
  lead.resolvedDay = game.day;
  if (lead.falseLead) {
    addNews("False rumor", `${lead.clue} led only to empty water.`);
    showMessage("FALSE RUMOR · the clue found only empty water", 3.5);
    return;
  }
  if (lead.targetKind === "expedition") {
    const site = explorationSites.find((entry) => entry.id === lead.targetId);
    if (site) {
      revealExplorationSurvey(site, false);
      addNews(
        "Expedition lead confirmed",
        `${site.name} has been sketched onto your chart. Sail there slowly to launch an expedition.`,
      );
      showMessage(`EXPEDITION LEAD · ${site.name} marked`, 4);
    }
    return;
  }
  const site = discoverySites.find((entry) => entry.id === lead.targetId);
  if (site) claimDiscovery(site);
}
function checkRumorLeads() {
  for (const lead of expireRumorLeads(game.discoveries.rumorLeads, game.day))
    addNews("Rumor expired", `${lead.clue} is no longer considered reliable.`);
  for (const lead of activeRumorLeads()) {
    const distance = wrappedDistance(ship.x, ship.y, lead.x, lead.y);
    if (distance <= lead.radius) resolveRumorLead(lead);
  }
}

function handleDiscoveryDisposition(id, disposition) {
  const result = resolveDiscovery(
    game.discoveries,
    discoverySites,
    id,
    disposition,
    game.day,
  );
  if (!result.ok) {
    showMessage(result.reason);
    return;
  }
  game.coins += result.consequence.coins;
  if (result.consequence.standing)
    changeStanding(
      result.consequence.standing.faction,
      result.consequence.standing.amount,
    );
  completeSurveyContracts({
    type: "discovery",
    site: result.site,
    disposition,
  });
  let outcome;
  if (disposition === "secret") {
    outcome = "The coordinates remain in your private log.";
  } else if (result.consequence.route) {
    const route = result.consequence.route;
    const perDay = Math.round(route.units);
    outcome = `A trade route has opened: about ${perDay} unit${perDay === 1 ? "" : "s"} of ${goods[route.good]?.name || route.good} per day will move from ${route.origin} to ${route.destination}, beginning Day ${route.maturesDay}.`;
  } else {
    outcome = "The information is now public.";
  }
  addNews("Fate of " + result.site.name, outcome);
  showMessage(
    result.site.name +
      " · " +
      DISCOVERY_DISPOSITIONS[disposition].label +
      (result.consequence.coins
        ? " · +" + result.consequence.coins + " crowns"
        : ""),
    3.5,
  );
  updateHud();
  renderLedger();
  saveGameState();
}
function claimDiscovery(site) {
  if (!site || game.discoveries.found[site.id]) return;
  const record = recordDiscovery(game.discoveries, site.id, game.day);
  announceHonors(
    recordDiscoveryLog(game.flagship, {
      day: game.day,
      name: site.name,
      detail: site.description,
    }),
  );
  let recovery = "";
  const sample = discoverySample(site);
  if (sample) {
    const grant = grantCargo(
      game,
      sample.good,
      sample.units,
      goods,
      cargoCapacities(),
      { origin: site.name, day: game.day },
    );
    record.recovered = { good: sample.good, units: grant.granted };
    if (grant.granted > 0)
      recovery = `Recovered ${grant.granted} ${goods[sample.good].name}`;
  }
  addNews(
    "Discovery: " + site.name,
    `${site.description}${recovery ? ` ${recovery}.` : ""} Decide in the Captain’s Ledger whether to keep, sell, or share it.`,
  );
  showMessage(
    `DISCOVERY · ${site.name}${recovery ? ` · ${recovery}` : ""}`,
    4.5,
  );
  updateHud();
  saveGameState();
  openDiscoveryDetails(site);
}
function openDiscoveryDetails(site) {
  if (!site) return;
  renderDiscoveryPanel(site.id);
  document.getElementById("discoveryPanel").style.display = "grid";
}
function closeDiscoveryDetails() {
  document.getElementById("discoveryPanel").style.display = "none";
}

function explorationHazardContext() {
  const weather = currentWeather();
  const stats = operationalShipStats();
  const equipped = game.shipUpgrades.equipped || {};
  const naturalist = specialistPower(game.specialists, "naturalist") * 10;
  return {
    hasSoundingGear:
      equipped.navigation === "brass-sextant" ||
      equipped.navigation === "tall-mast" ||
      game.shipUpgrades.activeClass === "barque" ||
      calculateShipIdentity(game.shipUpgrades).id === "explorer",
    hullCondition: game.operations.components.hull,
    visibilityKm: currentVisibilityKm(),
    weatherRoughness: weatherRoughness(weather, stats.stormResistance),
    hasClimberOrGuide: specialistPower(game.specialists, "navigator") >= 0.85,
    hasScholar: specialistPower(game.specialists, "naturalist") >= 0.85,
    hazardSpecialistBonus: naturalist,
  };
}

function applyExpeditionAftermath(events) {
  const notes = [];
  for (const event of events || []) {
    if (event.type === "crew-treatment") {
      const group =
        game.operations.crew.groups[event.role] ||
        game.operations.crew.groups.deck;
      group.injuries = Math.min(group.count, group.injuries + event.injuries);
      notes.push(`${event.title}: ${event.summary}`);
    } else if (event.type === "crew-trait") {
      const group = game.operations.crew.groups[event.role];
      if (!group) continue;
      group.experience = clamp(group.experience + event.experience, 0, 100);
      group.loyalty = clamp(group.loyalty + event.loyalty, 0, 100);
      group.traits = Array.from(
        new Set([...(group.traits || []), event.trait]),
      );
      notes.push(`${event.title}: ${event.summary}`);
    } else if (event.type === "rival-interest") {
      const rival = RIVAL_CAPTAINS[event.rivalIndex % RIVAL_CAPTAINS.length];
      const standing = game.rivals.captains[rival.id];
      standing.reputation = clamp(
        standing.reputation + event.reputation,
        0,
        100,
      );
      standing.relationship = clamp(
        standing.relationship + event.relationship,
        -100,
        100,
      );
      notes.push(`${rival.captain}: ${event.summary}`);
    } else if (event.type === "exclusive-demand") {
      changeStanding(event.faction, event.standing);
      notes.push(`${event.faction}: ${event.summary}`);
    } else if (event.type === "stranded-party") {
      game.operations.provisions = Math.max(
        0,
        game.operations.provisions - event.provisions,
      );
      advanceDays(event.days);
      notes.push(event.summary);
    } else if (event.type === "artifact-omen") {
      notes.push(
        `${event.summary} Watch for trouble near day ${event.triggerDay}.`,
      );
    } else if (event.type === "named-anchorage") {
      notes.push(event.summary);
    }
  }
  // The expedition's own news entry carries these notes.
  return notes;
}

function undertakeExpedition(site, approach) {
  const before = {
    day: game.day,
    provisions: game.operations.provisions,
    morale: game.operations.morale,
    coins: game.coins,
    components: { ...game.operations.components },
  };
  const result = resolveExpedition({
    state: game.exploration,
    site,
    approach,
    day: game.day,
    provisions: game.operations.provisions,
    morale: game.operations.morale,
    specialistBonus: specialistExplorationBonus(game.specialists),
    hazardContext: explorationHazardContext(),
  });
  if (!result.ok) {
    showMessage(result.reason);
    return;
  }
  game.operations.provisions = Math.max(
    0,
    game.operations.provisions - result.provisionsUsed,
  );
  const hazardDamage = result.record.hazard?.damage || {};
  const damageResult = applyComponentDamage(game.operations, hazardDamage);
  game.operations = damageResult.operations;
  if (
    !currentPort &&
    checkFlagshipFoundering("The expedition's hazards broke her hull.")
  )
    return;
  advanceDays(result.days);
  game.operations.morale = clamp(
    game.operations.morale + result.moraleChange,
    0,
    100,
  );
  game.coins += result.record.reward;
  const discovery = discoverySites.find(
    (entry) => entry.id === result.discoveryId,
  );
  let recovery = "";
  if (discovery && !game.discoveries.found[discovery.id]) {
    const record = recordDiscovery(game.discoveries, discovery.id, game.day);
    announceHonors(
      recordDiscoveryLog(game.flagship, {
        day: game.day,
        name: discovery.name,
        detail: "Charted by an expedition ashore.",
      }),
    );
    if (result.record.success) {
      const sample = discoverySample(discovery);
      if (sample) {
        const grant = grantCargo(
          game,
          sample.good,
          sample.units,
          goods,
          cargoCapacities(),
          { origin: discovery.name, day: game.day },
        );
        record.recovered = { good: sample.good, units: grant.granted };
        if (grant.granted > 0)
          recovery = `, plus ${grant.granted} ${goods[sample.good].name} for the hold`;
      }
    }
  }
  const aftermathNotes = applyExpeditionAftermath(result.record.aftermath);
  revealExplorationSurvey(site, result.record.success);
  if (result.record.success)
    completeSurveyContracts({ type: "exploration", site });
  const hazardSummary = result.record.hazard?.notes?.length
    ? ` Hazard: ${result.record.hazard.notes.join(" ")}`
    : "";
  const damageSummary = Object.entries(damageResult.applied)
    .filter(([, amount]) => amount > 0)
    .map(
      ([component, amount]) =>
        `${amount} ${SHIP_COMPONENTS[component].label.toLowerCase()}`,
    )
    .join(", ");
  const damageText = damageSummary ? ` Ship damage: ${damageSummary}.` : "";
  // Each note already reads "Who: what happened", so it follows the report
  // as its own sentence rather than after a second label and colon.
  const aftermathText = aftermathNotes.length
    ? ` In the aftermath — ${aftermathNotes.join(" ")}`
    : "";
  const outcome = result.record.success
    ? `${site.name} was surveyed${result.record.exceptional ? " with exceptional results" : ""}. The landmass is now inked on your chart, and ${result.record.reward} crowns of specimens and salvage were recovered${recovery}.${hazardSummary}${damageText}${aftermathText}`
    : `The expedition returned without completing its objective, but the landing area was added to your chart. ${result.record.injuries} crew members were injured.${hazardSummary}${damageText}${aftermathText}`;
  addNews("Shore expedition: " + site.name, outcome);
  closeExpeditionPanel();
  updateHud();
  saveGameState();
  const report = expeditionReport(site, approach, result, before, outcome);
  if (automation) showMessage(report.notice, 4.5);
  else openCombatReport(report);
}

// What a shore expedition actually cost, against what its card promised,
// for the report the captain reads on returning to the ship.
function expeditionReport(site, approach, result, before, description) {
  const plan = EXPLORATION_APPROACHES[approach];
  const losses = [];
  const gains = [];
  const days = Math.max(0, game.day - before.day);
  losses.push({
    label: "Days ashore",
    value: `${days}`,
    detail:
      days > plan.days
        ? `planned ${plan.days} · hazards and weather kept the party longer`
        : `planned ${plan.days}`,
  });
  const stores = Math.max(0, before.provisions - game.operations.provisions);
  losses.push({
    label: "Provisions",
    value: `−${stores}`,
    detail: `planned ${plan.provisions} · ${game.operations.provisions} left`,
  });
  if (result.record.injuries > 0)
    losses.push({
      label: "Crew injured",
      value: `${result.record.injuries}`,
      detail: "landing-party injuries need treatment",
    });
  for (const [key, component] of Object.entries(SHIP_COMPONENTS)) {
    const lost = Math.round(
      (before.components[key] ?? 0) - (game.operations.components[key] ?? 0),
    );
    if (lost > 0)
      losses.push({
        label: component.label,
        value: `−${lost}%`,
        detail: `now ${Math.round(game.operations.components[key])}%`,
      });
  }
  const morale = Math.round(game.operations.morale - before.morale);
  if (morale)
    (morale < 0 ? losses : gains).push({
      label: "Crew morale",
      value: `${morale > 0 ? "+" : "−"}${Math.abs(morale)}`,
      detail: `now ${Math.round(game.operations.morale)}`,
    });
  if (result.record.reward > 0)
    gains.push({
      label: "Specimens and salvage",
      value: `+${result.record.reward}`,
      detail: `purse now ${game.coins}`,
    });
  return {
    kicker: "Shore expedition",
    linesTitle: "What it cost and earned",
    title: result.record.success
      ? `${site.name} surveyed`
      : `Expedition failed · ${site.name}`,
    description,
    losses,
    gains,
    notice: result.record.success
      ? `EXPEDITION SUCCESS · ${site.name} charted · +${result.record.reward} crowns`
      : "EXPEDITION FAILED · landing area charted",
  };
}

ui.dock.addEventListener("click", openPort);
ui.explore.addEventListener("click", openExploration);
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
function closeIntelReport() {
  document.getElementById("reportPanel").style.display = "none";
  const tab = document.querySelector(
    '#portPanel .port-panel.active .activity-tab[aria-selected="true"]',
  );
  if (currentPort && tab) tab.focus({ preventScroll: true });
  else document.getElementById("ledgerButton").focus();
}
document
  .getElementById("closeReport")
  .addEventListener("click", closeIntelReport);
document.getElementById("reportPanel").addEventListener("click", (event) => {
  if (event.target === document.getElementById("reportPanel"))
    closeIntelReport();
});
document.getElementById("combatPanel").addEventListener("click", (event) => {
  const info = event.target.closest(".combat-info");
  if (info) {
    const option = info.closest(".combat-option");
    if (combatTooltipOption === option && combatTooltipPinned)
      hideCombatTooltip();
    else showCombatTooltip(option, event.pointerType === "touch");
    return;
  }
  const button = event.target.closest("[data-combat-action]");
  if (button) chooseCombatAction(button.dataset.combatAction);
});
for (const type of ["focusin", "pointerover"]) {
  document.getElementById("combatPanel").addEventListener(type, (event) => {
    if (event.pointerType === "touch") return;
    const info = event.target.closest(".combat-info");
    if (info && (type === "focusin" || !info.contains(event.relatedTarget)))
      showCombatTooltip(info.closest(".combat-option"));
  });
}
for (const type of ["focusout", "pointerout"]) {
  document.getElementById("combatPanel").addEventListener(type, (event) => {
    const trigger = event.target.closest(".combat-info, .combat-tooltip");
    const option = trigger?.closest(".combat-option");
    if (
      !option ||
      option !== combatTooltipOption ||
      option.querySelector(".combat-info").contains(event.relatedTarget) ||
      option.querySelector(".combat-tooltip").contains(event.relatedTarget)
    )
      return;
    if (
      type === "pointerout" &&
      (combatTooltipPinned ||
        option.querySelector(".combat-info").matches(":focus-visible"))
    )
      return;
    hideCombatTooltip();
  });
}
document.addEventListener("pointerdown", (event) => {
  if (combatTooltipOption && !combatTooltipOption.contains(event.target))
    hideCombatTooltip();
});
document
  .querySelector(".combat-dialog")
  .addEventListener("scroll", hideCombatTooltip);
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
document.getElementById("reportLedger").addEventListener("click", () => {
  document.getElementById("reportPanel").style.display = "none";
  openLedger("reports", "intel");
});
document.getElementById("townDockButton").addEventListener("click", () => {
  const port = selectedTown;
  document.getElementById("townPanel").style.display = "none";
  selectedTown = null;
  minimapWrap.style.display = "none";
  if (port && nearPort === port) {
    openPort();
    activateSectionTabs(document.getElementById("portPanel"), "city");
    document.querySelector("#portPanel .port-tab.active").focus();
  }
});
document.getElementById("townCourseButton").addEventListener("click", () => {
  if (!selectedTown) return;
  const destination = selectedTown.name;
  if (game.navigation.destination === destination) {
    clearCourse(game.navigation);
    showMessage(`Course for ${destination} cleared.`);
  } else {
    plotCourse(
      game.navigation,
      destination,
      ports.map((port) => port.name),
    );
    showMessage(`Course plotted for ${destination}.`);
  }
  // A plotted course sends the captain back to the helm, not to the chart.
  townReturnsToChart = false;
  closeTownDetails();
  minimapWrap.style.display = "none";
  updateHud();
  saveGameState();
});
function departPort() {
  const leaving = currentPort;
  if (leaving) beginVoyageReceipt(game.voyageLedger, leaving.name, game.day);
  document.body.classList.remove("port-open");
  document.getElementById("portPanel").style.display = "none";
  currentPort = null;
  game.dockedPortName = null;
  ship.anchored = true;
  game.departedFromPort = leaving ? leaving.name : null;
  game.seaRaid = createSeaRaidState();
  encounters.seen.clear();
  game.voyageDistance = 0;
  game.voyageWeather = createVoyageWeather();
  resetVoyageTimeState();
  revealCurrentView(true);
  // Touch screens have no keyboard to mention; a mouse player can use either.
  showMessage(
    matchMedia("(pointer: coarse)").matches
      ? "At anchor. Drag the wheel toward open water to cast off."
      : "At anchor. Steer toward open water — use WASD / arrow keys or drag the wheel — to cast off.",
    3,
  );
  saveGameState();
}
document.getElementById("closePort").addEventListener("click", departPort);

for (const panelId of [
  "portPanel",
  "townPanel",
  "reportPanel",
  "combatReport",
]) {
  const panel = document.getElementById(panelId);
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const controls = [
      ...panel.querySelectorAll(
        "button:not(:disabled), input, select, summary, a[href]",
      ),
    ].filter(
      (control) => control.tabIndex >= 0 && control.getClientRects().length,
    );
    const first = controls[0],
      last = controls[controls.length - 1];
    if (
      (event.shiftKey && document.activeElement === first) ||
      (!event.shiftKey && document.activeElement === last)
    ) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });
}

document.querySelectorAll(".port-tabs").forEach((bar) => {
  const root = bar.closest("#portPanel, #townPanel, #shipPanel, #ledgerPanel");
  bar.addEventListener("click", (event) => {
    const btn = event.target.closest(".port-tab");
    if (btn) activateSectionTabs(root, btn.dataset.tab);
  });
  bar.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = [...bar.querySelectorAll(".port-tab")];
    const index = tabs.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
            tabs.length;
    activateSectionTabs(root, tabs[next].dataset.tab);
    tabs[next].focus();
  });
});
const ledgerButton = document.getElementById("ledgerButton"),
  ledgerPanel = document.getElementById("ledgerPanel");
// Opens the Captain's Ledger at a section, and for Reports at a sub-report.
function openLedger(tab = "goals", report = "intel") {
  const panel = document.getElementById("ledgerPanel");
  renderLedger();
  activateSectionTabs(panel, tab);
  activateLedgerReport(panel, report);
  panel.style.display = "grid";
}
ledgerButton.addEventListener("click", () => openLedger());
// Opens the Captain's Ledger straight to the Fleet tab — used when a fleet
// vessel is clicked on the world map or minimap.
function openFleetLedger() {
  openLedger("fleet");
}
ledgerPanel.querySelectorAll(".activity-tab[data-report]").forEach((tab) => {
  tab.addEventListener("click", () =>
    activateLedgerReport(ledgerPanel, tab.dataset.report),
  );
  tab.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = [
      ...ledgerPanel.querySelectorAll(".activity-tab[data-report]"),
    ];
    const index = tabs.indexOf(tab);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
            tabs.length;
    event.preventDefault();
    activateLedgerReport(ledgerPanel, tabs[next].dataset.report);
    tabs[next].focus();
  });
});
document
  .getElementById("closeLedger")
  .addEventListener("click", () => (ledgerPanel.style.display = "none"));
ledgerPanel.addEventListener("click", (e) => {
  if (e.target === ledgerPanel) ledgerPanel.style.display = "none";
});

const shipButton = document.getElementById("shipButton"),
  shipPanel = document.getElementById("shipPanel");
function openShipRegister(tab = null) {
  renderShipPanel();
  const pendingRequest = officerRequestNeedingAction(
    game.specialists,
    currentPort?.name ?? null,
  );
  activateSectionTabs(
    shipPanel,
    tab || (pendingRequest ? "officers" : "vessel"),
  );
  shipPanel.style.display = "grid";
  document.querySelector("#shipPanel .port-tab.active").focus();
}
shipButton.addEventListener("click", () => openShipRegister());
document.getElementById("closeShip").addEventListener("click", () => {
  shipPanel.style.display = "none";
  (
    (currentPort && document.querySelector("#portPanel .port-tab.active")) ||
    canvas
  ).focus({
    preventScroll: true,
  });
});
shipPanel.addEventListener("click", (e) => {
  if (e.target === shipPanel) shipPanel.style.display = "none";
});

const menuButton = document.getElementById("menuButton"),
  menuPanel = document.getElementById("menuPanel");
const newGameConfirm = document.getElementById("newGameConfirm");
// The menu sits over the toast's usual spot, so toasts move up while it shows.
function setMenuOpen(open) {
  menuPanel.style.display = open ? "grid" : "none";
  document.body.classList.toggle("menu-open", open);
}
function setNewGameConfirm(open) {
  newGameConfirm.hidden = !open;
  document.querySelector("#menuPanel .menu-options").hidden = open;
  document.getElementById(open ? "cancelNewGame" : "newGameButton").focus();
}
menuButton.addEventListener("click", () => {
  newGameConfirm.hidden = true;
  document.querySelector("#menuPanel .menu-options").hidden = false;
  setMenuOpen(true);
  // Reduced motion can flip outside the session; read it fresh each open.
  updateGraphicsStatus();
});
document
  .getElementById("closeMenu")
  .addEventListener("click", () => setMenuOpen(false));
menuPanel.addEventListener("click", (e) => {
  if (e.target === menuPanel) setMenuOpen(false);
});
function beginNewVoyage() {
  // Abandoning a voyage still enters it; a wreck was entered when she sank.
  if (gameStarted && !game.shipwreck)
    recordVoyageOnLeaderboard(
      game.legacy?.capstoneComplete ? "legacy" : "retired",
    );
  suppressSaving = true;
  gameStarted = false;
  storage.removeItem(SAVE_KEY);
  storage.setItem(MAP_SEED_KEY, createDistinctMapSeed(mapSeed));
  location.reload();
}
document
  .getElementById("newGameButton")
  .addEventListener("click", () => setNewGameConfirm(true));
document
  .getElementById("cancelNewGame")
  .addEventListener("click", () => setNewGameConfirm(false));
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
document.getElementById("saveGameButton").addEventListener("click", () => {
  saveGameState();
  showMessage("Voyage progress saved.");
  setMenuOpen(false);
});
document.getElementById("loadGameButton").addEventListener("click", () => {
  if (loadGameState()) {
    updateHud();
    if (gameStarted) resumeSavedVoyage();
    setMenuOpen(false);
    showMessage(`Voyage restored · Day ${game.day}.`);
  } else showMessage("No saved voyage to load.");
});

const TIER_LABELS = { low: "Low", medium: "Medium", high: "High" };
const graphicsQualitySelect = document.getElementById("graphicsQuality");
const adaptiveResolutionToggle = document.getElementById("adaptiveResolution");
const webglEffectsToggle = document.getElementById("webglEffects");
const graphicsStatus = document.getElementById("graphicsStatus");
function updateGraphicsStatus() {
  if (!graphicsQualitySelect || !graphicsStatus) return;
  updateElementProperty(graphicsQualitySelect, "value", graphicsSetting);
  updateElementProperty(
    adaptiveResolutionToggle,
    "checked",
    adaptiveResolution,
  );
  updateElementProperty(webglEffectsToggle, "checked", webglEffects);
  const tier = TIER_LABELS[graphics.tier] || "High";
  const summary =
    graphicsSetting === "auto"
      ? `Auto — detected ${tier} from frame pacing.`
      : graphics.ambientEffects
        ? `${tier} — resolution, ocean detail, particles, haze, and storm flashes scale with this tier.`
        : `${tier} — reduced resolution and ocean detail; decorative shadows, underwater detail, glitter, caustics, and depth blur are disabled.`;
  // Only mention the WebGL toggle when it cannot take effect.
  const compositing =
    webglEffects && !compositor.supported
      ? " WebGL is unavailable, so bloom and grading are skipped."
      : "";
  updateElementProperty(
    graphicsStatus,
    "textContent",
    reducedMotion.matches
      ? `${summary}${compositing} Reduced motion keeps flashes and drifting weather still.`
      : `${summary}${compositing}`,
  );
}
graphicsQualitySelect.addEventListener("change", () => {
  setGraphicsSetting(graphicsQualitySelect.value);
});
adaptiveResolutionToggle.addEventListener("change", () => {
  adaptiveResolution = adaptiveResolutionToggle.checked;
  if (!automationConfig)
    storage.setItem(ADAPTIVE_RESOLUTION_KEY, String(adaptiveResolution));
  renderQuality = createRenderQuality();
  autoGraphicsTier.reset();
  applyGraphicsProfile();
});
webglEffectsToggle.addEventListener("change", () => {
  webglEffects = webglEffectsToggle.checked;
  if (!automationConfig)
    storage.setItem(WEBGL_EFFECTS_KEY, String(webglEffects));
  compositor.setEnabled(webglEffects);
  updateGraphicsStatus();
});
updateGraphicsStatus();

const audioEnabledToggle = document.getElementById("audioEnabled");
const audioSliders = ["master", "music", "ambience", "effects"].map(
  (channel) => [
    channel,
    document.getElementById(
      `audio${channel[0].toUpperCase()}${channel.slice(1)}`,
    ),
  ],
);
function renderAudioSettings() {
  updateElementProperty(audioEnabledToggle, "checked", audioSettings.enabled);
  for (const [channel, slider] of audioSliders) {
    updateElementProperty(
      slider,
      "value",
      String(Math.round(audioSettings[channel] * 100)),
    );
    slider.disabled = !audioSettings.enabled;
  }
}
function setAudioSettings(next) {
  audioSettings = soundscape.setSettings({ ...audioSettings, ...next });
  if (!automationConfig)
    storage.setItem(AUDIO_KEY, JSON.stringify(audioSettings));
  if (audioSettings.enabled) soundscape.unlock();
  renderAudioSettings();
}
audioEnabledToggle.addEventListener("change", () =>
  setAudioSettings({ enabled: audioEnabledToggle.checked }),
);
for (const [channel, slider] of audioSliders)
  slider.addEventListener("input", () =>
    setAudioSettings({ [channel]: Number(slider.value) / 100 }),
  );
renderAudioSettings();

const debugButton = document.getElementById("debugButton");
const debugMenu = document.getElementById("debugMenu");
const debugShipTypeSelect = document.getElementById("debugShipType");
for (const shipClass of Object.values(SHIP_CLASSES)) {
  const option = document.createElement("option");
  option.value = shipClass.id;
  option.textContent = shipClass.name;
  debugShipTypeSelect.append(option);
}
const debugRaiderStrengthSelect = document.getElementById(
  "debugRaiderStrength",
);
const debugWeatherSelect = document.getElementById("debugWeather");
const debugArcSelect = document.getElementById("debugArc");
const debugTimeSelect = document.getElementById("debugTime");
const debugSeasonSelect = document.getElementById("debugSeason");
const debugDamageSelect = document.getElementById("debugDamage");
const debugPauseToggle = document.getElementById("debugPause");
const debugWeatherPatterns = [
  ...new Map(
    weatherPatterns.map((weather) => [weather.name, weather]),
  ).values(),
  { name: "Heavy storm", visibilityKm: 3, roughness: 0.9 },
];
for (const weather of debugWeatherPatterns) {
  const option = document.createElement("option");
  option.value = weather.name;
  option.textContent = weather.name;
  debugWeatherSelect.append(option);
}
for (const [id, preset] of Object.entries(DEBUG_DAMAGE_PRESETS)) {
  const option = document.createElement("option");
  option.value = id;
  option.textContent = preset.label;
  debugDamageSelect.append(option);
}

const DEBUG_SETTINGS_KEY = "parchment-maps-debug-settings";
const debugSelects = {
  raiderStrength: debugRaiderStrengthSelect,
  weather: debugWeatherSelect,
  arc: debugArcSelect,
  time: debugTimeSelect,
  season: debugSeasonSelect,
  damage: debugDamageSelect,
};
function readDebugSettings() {
  return {
    ...Object.fromEntries(
      Object.entries(debugSelects).map(([field, select]) => [
        field,
        select.value,
      ]),
    ),
    paused: debugPauseToggle.checked,
  };
}
function saveDebugSettings() {
  if (automationConfig) return;
  try {
    storage.setItem(DEBUG_SETTINGS_KEY, JSON.stringify(readDebugSettings()));
  } catch {
    // Keep the controls usable if preference storage is unavailable or full.
  }
}
function applyDebugSettings() {
  const settings = readDebugSettings();
  const pattern = debugWeatherPatterns.find(
    (weather) => weather.name === settings.weather,
  );
  debugWeather = pattern
    ? { ...pattern, front: sampleWeatherFront([pattern], 0) }
    : null;
  debugStormArc =
    settings.arc === "auto" ? null : stormArcForStage(settings.arc);
  debugTimeOfDay = settings.time === "auto" ? null : Number(settings.time);
  debugSeasonDay = settings.season === "auto" ? null : Number(settings.season);
  debugDamagePreset = DEBUG_DAMAGE_PRESETS[settings.damage] ?? null;
  debugPaused = settings.paused;
}
let debugToolsEnabled = false;
try {
  const access = resolveDebugToolsAccess(
    location.search,
    storage.getItem(DEBUG_TOOLS_KEY),
  );
  debugToolsEnabled = access.enabled;
  if (access.store) storage.setItem(DEBUG_TOOLS_KEY, access.store);
} catch {
  debugToolsEnabled = new URLSearchParams(location.search).has("debug");
}
// Players never see the developer menu, and its scene overrides (weather,
// time, pause, damage) only apply while the tools are switched on.
debugButton.hidden = !debugToolsEnabled;
let storedDebugSettings = null;
try {
  storedDebugSettings =
    automationConfig || !debugToolsEnabled
      ? null
      : storage.getItem(DEBUG_SETTINGS_KEY);
} catch {
  // Fall back to defaults when preference storage cannot be read.
}
const restoredDebugSettings = parseDebugSettings(
  storedDebugSettings,
  Object.fromEntries(
    Object.entries(debugSelects).map(([field, select]) => [
      field,
      [...select.options].map((option) => option.value),
    ]),
  ),
);
for (const [field, select] of Object.entries(debugSelects)) {
  select.value = restoredDebugSettings[field];
}
debugPauseToggle.checked = restoredDebugSettings.paused;
applyDebugSettings();

function closeDebugMenu(restoreFocus = true) {
  debugMenu.hidden = true;
  debugButton.setAttribute("aria-expanded", "false");
  if (restoreFocus) debugButton.focus({ preventScroll: true });
}
debugButton.addEventListener("click", () => {
  if (!debugMenu.hidden) {
    closeDebugMenu();
    return;
  }
  debugShipTypeSelect.value = game.shipUpgrades.activeClass;
  debugMenu.hidden = false;
  debugButton.setAttribute("aria-expanded", "true");
  document.getElementById("closeDebug").focus({ preventScroll: true });
});
document
  .getElementById("closeDebug")
  .addEventListener("click", () => closeDebugMenu());
document.addEventListener("pointerdown", (event) => {
  if (
    !debugMenu.hidden &&
    !debugMenu.contains(event.target) &&
    !debugButton.contains(event.target)
  )
    closeDebugMenu(false);
});
debugMenu.addEventListener("keydown", (event) => {
  if (event.key === "Tab") {
    const controls = [...debugMenu.querySelectorAll("button, select, input")];
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

function refreshDebugScene() {
  visibility.lastRadius = -1;
  revealCurrentView(true);
  fogCadence.reset();
  updateHud();
  if (currentPort) renderHarborPresentation();
  if (selectedTown)
    drawMenuPort(document.getElementById("townIllustration"), selectedTown, 0);
  render();
}
debugShipTypeSelect.addEventListener("change", () => {
  const result = setDebugShipClass(
    game,
    debugShipTypeSelect.value,
    cargoCount(),
  );
  if (!result.ok) {
    debugShipTypeSelect.value = game.shipUpgrades.activeClass;
    showMessage(result.reason);
    return;
  }
  applyShipUpgrades();
  ship.speed = Math.min(ship.speed, ship.maxSpeed);
  if (currentPort) renderShipyard();
  if (document.getElementById("shipPanel").style.display === "grid")
    renderShipPanel();
  refreshDebugScene();
  saveGameState();
  showMessage(`Now sailing ${result.shipClass.name}.`);
});
for (const select of Object.values(debugSelects)) {
  select.addEventListener("change", () => {
    applyDebugSettings();
    saveDebugSettings();
    refreshDebugScene();
  });
}
debugPauseToggle.addEventListener("change", () => {
  debugPaused = debugPauseToggle.checked;
  saveDebugSettings();
  keys.clear();
  input.x = input.y = input.power = 0;
});
document.getElementById("resetDebug").addEventListener("click", () => {
  debugWeather = null;
  debugTimeOfDay = null;
  debugStormArc = null;
  debugSeasonDay = null;
  debugSeasonSelect.value = "auto";
  debugDamagePreset = null;
  debugPaused = false;
  debugWeatherSelect.value =
    debugArcSelect.value =
    debugTimeSelect.value =
    debugDamageSelect.value =
      "auto";
  debugPauseToggle.checked = false;
  saveDebugSettings();
  refreshDebugScene();
});

function runDebugEncounter(kind, startCombat = false) {
  if (encounters.active || pendingEncounterCombat || pendingCombat) return;
  // Search from the ship's unwrapped longitude and keep the subject on open
  // water with a clear line of sight, including beside a harbor or map seam.
  let target = { x: ship.x, y: ship.y };
  // Prefer water with room for the whole hull before settling for any
  // open point.
  search: for (const [distance, open] of [
    [85, raiderSpawnWater],
    [120, raiderSpawnWater],
    [55, raiderSpawnWater],
    [85, raiderOpenWater],
    [55, raiderOpenWater],
    [25, raiderOpenWater],
  ]) {
    for (let step = 0; step < 16; step++) {
      const angle = ship.angle + (step * Math.PI) / 8;
      const x = ship.x + Math.cos(angle) * distance;
      const y = ship.y + Math.sin(angle) * distance;
      if (open(x, y) && segmentClear(seaField, ship.x, ship.y, x, y)) {
        target = { x, y };
        break search;
      }
    }
  }
  const strength = Number(debugRaiderStrengthSelect.value);
  const subject =
    kind === "raider"
      ? {
          ...raiderEncounter({
            ...target,
            seed: 333,
            attackStrength: strength,
          }),
          attackStrength: strength,
          angle: Math.atan2(ship.y - target.y, ship.x - target.x),
          seed: 333,
          vesselClass: strength > 1 ? "brig" : "cutter",
        }
      : {
          ...creatureEncounter(2, [target.x, target.y], {
            rise: 1,
          }),
          scale: 1.4,
        };
  closeDebugMenu();
  // Stage the camera safely even while paused or docked; combat still uses
  // the normal resolution and save flow after the cinematic finishes.
  if (!startEncounterIntro({ ...subject, id: `debug:${kind}`, preview: true }))
    return;
  if (startCombat && kind === "raider") {
    const stats = operationalShipStats();
    stats.defense += routePlanEffects(game.operations.routePlan).defenseBonus;
    game.seaRaid.raider = { ...subject, ...target, mode: "chase" };
    pendingEncounterCombat = {
      encounter: {
        encountered: true,
        attackStrength: strength,
        seed: subject.seed,
      },
      stats,
    };
  }
}
debugMenu.addEventListener("click", (event) => {
  const button = event.target.closest("[data-debug-encounter]");
  if (button)
    runDebugEncounter(
      button.dataset.debugEncounter,
      button.dataset.debugCombat === "true",
    );
});

let territoryCache = null;
function chartTerritories() {
  const claims = warClaims(game.factionWars, portsByName, WORLD.w);
  const key = JSON.stringify(
    Object.entries(claims).map(([name, claim]) => [name, Math.round(claim)]),
  );
  if (territoryCache?.key !== key)
    territoryCache = {
      key,
      grid: buildTerritoryGrid({
        lands,
        ports,
        claims,
        width: WORLD.w,
        height: WORLD.h,
        cell: 24,
      }),
    };
  return territoryCache.grid;
}
function renderChart() {
  renderChartPanel({
    charterPath: game.laws.charter ? scenarioCharterPath() : null,
    territories: chartTerritories(),
    warFronts: warFronts(game.factionWars, portsByName, WORLD.w),
    activeRumorLeads,
    buildVisibilityPolygon,
    chartedCities,
    planCourse,
    currentObjective: objectiveFor,
    currentPort,
    drawShipOptions: {
      angle: ship.angle,
      classId: game.shipUpgrades.activeClass,
      windAngle: game.windAngle,
      windStrength: game.windStrength,
    },
    eventTemplates,
    exploredMask,
    explorationSites,
    game,
    getPortByName,
    homePortName: HOME_PORT.name,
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
    nearPort,
    onOpenTown: openTownDetails,
    ports,
    punchCurrentVisibility,
    rivalSightings: rivalSightings(game.rivals, game.day),
    rivalSightingList: document.getElementById("rivalSightings"),
    ship,
    world: WORLD,
    wrapX,
  });
}
// Each opening centers the chart on the ship; panning holds until it closes.
function openChart() {
  recenterChart();
  minimapWrap.style.display = "grid";
  renderChart();
}
mapButton.addEventListener("click", openChart);
new ResizeObserver(() => {
  if (minimapWrap.style.display === "grid") renderChart();
}).observe(minimap);
// A chart narrower than the world pans by dragging; a short press is a tap.
let chartDrag = null;
minimap.addEventListener("pointerdown", (e) => {
  chartDrag = { id: e.pointerId, x: e.clientX, moved: 0 };
  if (chartIsPannable()) minimap.setPointerCapture?.(e.pointerId);
});
minimap.addEventListener("pointermove", (e) => {
  if (!chartDrag || chartDrag.id !== e.pointerId) return;
  const dx = e.clientX - chartDrag.x;
  chartDrag.x = e.clientX;
  chartDrag.moved += Math.abs(dx);
  if (chartDrag.moved > 6) panChart(-dx);
});
minimap.addEventListener("pointercancel", () => (chartDrag = null));
minimapWrap.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
  if (step && panChart(step * Math.max(40, minimap.clientWidth / 4))) {
    e.preventDefault();
    renderChart();
  }
});
minimap.addEventListener("pointerup", (e) => {
  const dragged = chartDrag?.id === e.pointerId && chartDrag.moved > 6;
  chartDrag = null;
  // Lay the callouts out again for the part of the chart now in view.
  if (dragged) return renderChart();
  const point = chartWorldPoint(
    e.clientX,
    e.clientY,
    minimap.getBoundingClientRect(),
    WORLD,
  );
  if (!point) return;
  const { x, y } = point;
  const fleetShip = nearestFleetShip(x, y, 58);
  if (fleetShip) {
    openFleetLedger();
    return;
  }
  const merchant = nearestVisibleMerchant(x, y, 58);
  if (merchant) {
    openVesselDetails(merchant);
    return;
  }
  const port = nearestKnownPort(x, y, 72);
  if (port) openTownDetails(port);
});
document
  .getElementById("closeMap")
  .addEventListener("click", () => (minimapWrap.style.display = "none"));
minimapWrap.addEventListener("click", (e) => {
  if (e.target === minimapWrap) minimapWrap.style.display = "none";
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
    newGameConfirm.hidden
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
if (restoredSavedGame && gameStarted) {
  resumeSavedVoyage();
} else {
  beginGame();
}

// Capture the actual starting view so the cinematic lands on the same ship,
// chart, camera, and weather for both new games and restored voyages.
await yieldToBrowser();
render();
await yieldToBrowser();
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
  encounterSoundEnabled = false;
  for (const id of ["newGameButton", "saveGameButton", "loadGameButton"]) {
    document.getElementById(id).disabled = true;
  }
  automation = createGameAutomation(automationConfig, {
    game,
    ship,
    ports,
    world: WORLD,
    seaField,
    currentPort: () => currentPort,
    nearPort: () => nearPort,
    inCombat: () => Boolean(pendingCombat),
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
      automationTime = seconds + dt;
      advanceGameFrame(dt, dt, automationTime * 1000);
    },
    refresh() {
      applyShipUpgrades();
      renderPortSystems();
      updateHud();
    },
    render() {
      render();
      animatePortPanels(automationTime * 1000);
    },
  });
  window.parchmentAutomation = automation;
}

if (!automationConfig) window.setInterval(saveGameState, 5000);
window.addEventListener("pagehide", saveGameState);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveGameState();
});
