import { HOME_PORT, explorationSites, lands, ports } from "../world-data.js";
import {
  buildTerritoryGrid,
  warClaims,
  warFronts,
} from "../core/faction-wars.js";
import { eventTemplates } from "../data/world-events.js";
import { recenterChart, renderChartPanel } from "./chart-panel.js";
import { rivalSightings } from "../core/rivals.js";

export function createChartScreen(ctx) {
  const {
    WORLD,
    activeRumorLeads,
    buildVisibilityPolygon,
    chartedCities,
    exploredMask,
    paintUncharted,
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
  } = ctx;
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
      currentPort: session.currentPort,
      drawShipOptions: {
        angle: ship.angle,
        classId: game.shipUpgrades.activeClass,
        windAngle: game.windAngle,
        windStrength: game.windStrength,
      },
      eventTemplates,
      exploredMask,
      paintUncharted,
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
      nearPort: session.nearPort,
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

  // Where focus was when the chart opened, to hand it back on close.
  let returnFocus = null;

  // Each opening centers the chart on the ship; panning holds until it closes.
  // Focus moves onto the chart, so the keyboard pans it and Tab reaches its
  // harbors rather than the buttons it covers.
  function openChart() {
    if (minimapWrap.style.display !== "grid")
      returnFocus = minimapWrap.ownerDocument.activeElement;
    recenterChart();
    minimapWrap.style.display = "grid";
    renderChart();
    minimapWrap.querySelector("#closeMap")?.focus({ preventScroll: true });
  }

  function closeChart() {
    if (minimapWrap.style.display === "none") return;
    minimapWrap.style.display = "none";
    const document = minimapWrap.ownerDocument;
    const target =
      returnFocus?.isConnected && returnFocus.getClientRects().length
        ? returnFocus
        : document.getElementById("mapButton");
    returnFocus = null;
    target?.focus({ preventScroll: true });
  }

  return { closeChart, openChart, renderChart };
}
