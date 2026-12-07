import { HOME_PORT, explorationSites, lands, ports } from "../world-data.js";
import {
  buildTerritoryGrid,
  warClaims,
  warFronts,
} from "../core/faction-wars.js";
import { eventTemplates } from "../data/world-events.js";
import { recenterChart, renderChartPanel } from "./chart-panel.js?v=10";
import { rivalSightings } from "../core/rivals.js";

export function createChartScreen(ctx) {
  const {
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

  // Each opening centers the chart on the ship; panning holds until it closes.
  function openChart() {
    recenterChart();
    minimapWrap.style.display = "grid";
    renderChart();
  }

  return { openChart, renderChart };
}
