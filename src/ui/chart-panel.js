import {
  centeredPan,
  chartPointToWorld,
  chartScreenXs,
  chartViewport,
  frameChartRegion,
  visibleSheetBounds,
  wrapPan,
  wrappedExtent,
  zoomChartAt,
} from "../core/chart.js";
import {
  CALLOUT_OFFSETS,
  boxInside,
  layoutWrappedMapLabels,
  withSeamCopies,
  wrapIntoWindow,
  wrappedLabelCopies,
  placeCallout,
} from "../core/label-layout.js";

// Rival callouts try a wider ring than map pennants elsewhere, because a
// captain is usually sighted right beside a harbor's name.
const CHART_CALLOUT_OFFSETS = Object.freeze([
  ...CALLOUT_OFFSETS,
  [-13, 4],
  [-13, -34],
  [13, 42],
  [-13, 23],
  [-13, -53],
  [13, -72],
]);

function boxesOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

// The "you are here" rings and their tag, as a box other labels keep clear of.
// The locator's rings and compass ticks.
function playerLocatorBox(x, y) {
  return { x: x - 38, y: y - 38, width: 76, height: 76 };
}

// Port markers are 22px HTML buttons centred on the harbor (with their ring).
const PORT_MARKER_HALF = 13;
function portMarkerBox(port, sx, sy) {
  return {
    x: port.x * sx - PORT_MARKER_HALF,
    y: port.y * sy - PORT_MARKER_HALF,
    width: PORT_MARKER_HALF * 2,
    height: PORT_MARKER_HALF * 2,
  };
}

const PLAYER_TAG_HEIGHT = 18;
// The "You" tag sits above the locator unless that covers a harbor marker,
// then below, then to either side.
function placePlayerTag(x, y, width, blockers, bounds) {
  const candidates = [
    { side: "above", x: x - width / 2, y: y - 58 },
    { side: "below", x: x - width / 2, y: y + 45 },
    { side: "right", x: x + 44, y: y - PLAYER_TAG_HEIGHT / 2 },
    { side: "left", x: x - 44 - width, y: y - PLAYER_TAG_HEIGHT / 2 },
  ].map((box) => ({ ...box, width, height: PLAYER_TAG_HEIGHT }));
  const inside = (box) => boxInside(box, bounds);
  const clear = (box) => !blockers.some((other) => boxesOverlap(box, other));
  return (
    candidates.find((box) => inside(box) && clear(box)) ||
    candidates.find(clear) ||
    candidates[0]
  );
}
import { drawShip } from "../rendering.js";
import { createSiteMarkerRendering } from "../site-marker-rendering.js";
import { drawCourseLine } from "../course-rendering.js";

// The chart keeps its own baked plates: top-down and at chart size.
const chartSiteMarkers = createSiteMarkerRendering();

// The whole world is drawn once onto this sheet at its true proportions;
// the visible chart shows the sheet centered, or a pannable window onto it
// (repeated across the wrap seam) when the panel is narrower than the world.
const chartSheet =
  typeof document === "undefined" ? null : document.createElement("canvas");
// Sheet pixels scrolled past the view's left edge; null recenters on the ship.
let chartPan = null;
// How far the chart is zoomed in, and the sheet pixels scrolled past the
// view's top edge once it is taller than the view.
let chartZoom = 1;
let chartPanY = 0;
// A narrow chart opens framed on the charted waters; see frameKnownWaters.
let chartNeedsFraming = true;
// The sheet is drawn whole at the chart's zoom: past this many backing
// pixels its density drops (a zoomed-in sheet is already large on screen).
const CHART_PIXEL_BUDGET = 16e6;
// The ship's longitude, which a framed (unpannable) chart turns to mid-frame.
let chartCenter = null;
let chartView = null;
let presentation = null;

export function recenterChart() {
  chartPan = null;
  chartZoom = 1;
  chartPanY = 0;
  chartNeedsFraming = true;
}

export function chartIsPannable() {
  return Boolean(chartView?.pannable || chartView?.maxPanY > 0);
}

// Scroll the chart by screen pixels, across the wrapping world when it is
// wider than the view and down it when zoomed taller; returns whether it
// moved.
export function panChart(dx, dy = 0) {
  if (!chartView) return false;
  let moved = false;
  if (chartView.pannable && Number.isFinite(dx) && dx) {
    chartPan = wrapPan((chartPan ?? 0) + dx, chartView.sheetWidth);
    moved = true;
  }
  if (chartView.maxPanY > 0 && Number.isFinite(dy) && dy) {
    const next = Math.min(chartView.maxPanY, Math.max(0, chartPanY + dy));
    moved ||= next !== chartPanY;
    chartPanY = next;
  }
  if (moved) presentChart();
  return moved;
}

// Zoom the chart by `factor` about a point in the view (the pointer, or the
// view's centre), keeping the waters under it in place. The sheet already
// drawn is shown stretched to the new scale at once; returns whether the
// zoom changed, and the caller then redraws the sheet sharp at its new
// scale.
export function zoomChart(factor, anchorX, anchorY) {
  if (!chartView || !presentation || !(factor > 0)) return false;
  const next = zoomChartAt({
    view: chartView,
    world: presentation.world,
    factor,
    anchorX: Number.isFinite(anchorX) ? anchorX : chartView.width / 2,
    anchorY: Number.isFinite(anchorY) ? anchorY : chartView.height / 2,
  });
  if (Math.abs(next.zoom - chartZoom) < 1e-6) return false;
  chartZoom = next.zoom;
  chartPan = next.pan;
  chartPanY = next.panY;
  chartNeedsFraming = false;
  presentChart();
  return true;
}

export function chartZoomLevel() {
  return chartZoom;
}

// A phone's chart, fitted to the whole world's height, would show the few
// harbors a new captain knows crowded into one corner of a blank sheet. It
// opens instead framed on the charted harbors and the ship. A chart wide
// enough to frame the whole world keeps that overview.
function frameKnownWaters({
  viewWidth,
  viewHeight,
  world,
  ports,
  ship,
  explored,
}) {
  const base = chartViewport({ viewWidth, viewHeight, world });
  if (!base.pannable) return;
  const known = ports.filter((port) => explored(port.x, port.y));
  const points = [...known, ship];
  const extent = wrappedExtent(
    points.map((point) => point.x),
    world.w,
  );
  const ys = points.map((point) => point.y);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  // Never closer than a sixth of the world's height, so a lone harbor
  // keeps its coasts and neighbors around it.
  const least = world.h / 6;
  const framed = frameChartRegion({
    viewWidth,
    viewHeight,
    world,
    centerX: extent.center,
    centerY: (top + bottom) / 2,
    width: Math.max(least, extent.width),
    height: Math.max(least, bottom - top),
  });
  chartZoom = framed.zoom;
  chartPan = framed.pan;
  chartPanY = framed.panY;
}

// The world point under a pointer, or null in the margins beside the chart.
export function chartWorldPoint(clientX, clientY, rect, world) {
  if (!chartView) return null;
  return chartPointToWorld(
    clientX - rect.left,
    clientY - rect.top,
    chartView,
    world,
  );
}

export function renderChartPanel({
  activeRumorLeads,
  charterPath = null,
  buildVisibilityPolygon,
  chartedCities,
  planCourse,
  currentObjective,
  currentPort,
  drawShipOptions,
  eventTemplates,
  exploredMask,
  explorationSites,
  game,
  getPortByName,
  homePortName,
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
  onOpenTown,
  ports,
  punchCurrentVisibility,
  rivalSightings = [],
  rivalSightingList = null,
  ship,
  territories,
  warFronts = [],
  world,
  wrapX,
}) {
  buildVisibilityPolygon(true);
  // Draw in CSS pixels with a dense backing store so labels and routes stay
  // sharp as the chart fills the viewport, including on Retina displays.
  const viewWidth = minimap.clientWidth;
  const viewHeight = minimap.clientHeight;
  if (!viewWidth || !viewHeight || !chartSheet) return;
  const screenRatio = Math.min(window.devicePixelRatio || 1, 2);
  chartCenter = wrapX(ship.x);
  if (chartNeedsFraming) {
    chartNeedsFraming = false;
    frameKnownWaters({
      viewWidth,
      viewHeight,
      world,
      ports,
      ship: { x: wrapX(ship.x), y: ship.y },
      explored: isWorldPointExplored,
    });
  }
  const layout = chartViewport({
    viewWidth,
    viewHeight,
    world,
    center: chartCenter,
    zoom: chartZoom,
  });
  if (chartPan === null)
    chartPan = layout.pannable ? centeredPan(chartCenter, layout) : 0;
  // One uniform scale for both axes keeps coastlines in proportion.
  const w = layout.sheetWidth;
  const h = layout.sheetHeight;
  const pixelRatio = Math.min(
    screenRatio,
    Math.sqrt(CHART_PIXEL_BUDGET / Math.max(1, w * h)),
  );
  const sx = layout.scale,
    sy = layout.scale;
  const width = Math.round(w * pixelRatio);
  const height = Math.round(h * pixelRatio);
  for (const canvas of [chartSheet, minimapFog]) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }
  const c = chartSheet.getContext("2d");
  c.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  c.globalCompositeOperation = "source-over";
  c.clearRect(0, 0, w, h);
  c.drawImage(mapLayer, 0, 0, w, h);
  c.save();
  c.scale(sx, sy);
  mapTypography.draw(c, { overview: true, copies: [-world.w, 0, world.w] });
  c.restore();
  if (territories) drawTerritories(c, territories, w, h);
  const f = minimapFogCtx;
  f.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  f.clearRect(0, 0, w, h);
  const unchartedPaper = f.createLinearGradient(0, 0, 0, h);
  unchartedPaper.addColorStop(0, "rgba(166,161,125,.95)");
  unchartedPaper.addColorStop(0.55, "rgba(148,153,123,.95)");
  unchartedPaper.addColorStop(1, "rgba(129,142,119,.95)");
  f.fillStyle = unchartedPaper;
  f.fillRect(0, 0, w, h);
  f.globalCompositeOperation = "destination-out";
  f.globalAlpha = 0.64;
  f.drawImage(exploredMask, 0, 0, w, h);
  f.globalAlpha = 1;
  f.save();
  f.filter = "blur(3px)";
  punchCurrentVisibility(f, sx, sy, true);
  f.restore();
  f.globalCompositeOperation = "source-over";
  c.drawImage(minimapFog, 0, 0, w, h);
  drawCharterRoute(c, sx, sy, charterPath, world);
  drawActiveContracts(c, sx, sy, game, getPortByName);
  drawObjective(c, sx, sy, {
    currentObjective,
    currentPort,
    game,
    getPortByName,
    homePortName,
    isWorldPointExplored,
    nearPort,
  });
  drawRumorLeads(c, sx, sy, activeRumorLeads(), world);
  drawPlottedCourse(c, sx, sy, {
    planCourse,
    game,
    getPortByName,
    ship,
    world,
  });
  drawExplorationSites(c, sx, sy, {
    explorationSites,
    game,
    isWorldPointExplored,
    pixelRatio,
  });
  drawScheduledEventMarkers(c, sx, sy, { eventTemplates, game, getPortByName });
  drawWarFronts(c, sx, sy, warFronts, isWorldPointExplored);
  drawMerchantMarkers(c, sx, sy, { merchantShips, merchantVisible, wrapX });
  // Rival pennants go under the port names so a captain seen in harbor does
  // not hide the harbor's name; their callouts are then routed around both.
  const sightingAnchors = rivalSightings.map((sighting) => ({
    sighting,
    x: wrapX(sighting.x) * sx,
    y: sighting.y * sy,
  }));
  drawRivalPennants(c, sightingAnchors);
  // Port markers are HTML buttons layered above this canvas, so labels are
  // routed around them rather than drawn beneath them.
  const portMarkerBoxes = ports
    .filter((port) => isWorldPointExplored(port.x, port.y))
    .map((port) => portMarkerBox(port, sx, sy));
  // The player's locator is drawn last and on top, so its "You" tag is placed
  // clear of the harbor markers first, and port names and rival callouts are
  // then laid out around both instead of disappearing beneath them.
  const playerX = wrapX(ship.x) * sx;
  const playerY = ship.y * sy;
  const playerBox = playerLocatorBox(playerX, playerY);
  c.font = PLAYER_TAG_FONT;
  // On a pannable chart (a phone) only part of the sheet is in view, so a
  // callout keeps inside that part rather than being cut off at its edge.
  const visibleBounds = (x) =>
    layout.pannable
      ? visibleSheetBounds(x, chartPan, viewWidth, w, h)
      : { width: w, height: h };
  const playerTag = placePlayerTag(
    playerX,
    playerY,
    c.measureText(PLAYER_TAG).width + 12,
    portMarkerBoxes,
    visibleBounds(playerX),
  );
  // A framed chart is turned to centre the ship, so its edges fall inside
  // the sheet: names and callouts are kept whole within the frame, not the
  // sheet, and drawn on both sides of the sheet's seam.
  const frameLeft = layout.pannable ? 0 : layout.frameX - layout.originX;
  // Port names sit above passing merchant markers so they stay legible.
  const portLabelBoxes = drawChartPortLabels(
    c,
    ports,
    isWorldPointExplored,
    sx,
    sy,
    w,
    h,
    [playerBox, playerTag, ...portMarkerBoxes],
    frameLeft,
  );
  drawRivalCallouts(
    c,
    layout.pannable
      ? sightingAnchors
      : sightingAnchors.map((anchor) => ({
          ...anchor,
          x: wrapIntoWindow(anchor.x, frameLeft, w),
        })),
    withSeamCopies(
      [...portMarkerBoxes, ...portLabelBoxes, playerBox, playerTag],
      w,
    ),
    layout.pannable
      ? visibleBounds
      : () => ({ x: frameLeft, width: w, height: h }),
    w,
  );
  renderRivalSightingList(rivalSightingList, rivalSightings);
  drawPlayerShip(c, sx, sy, { drawShipOptions, ship, wrapX }, playerTag);
  presentation = {
    chartedCities,
    isWorldPointExplored,
    minimap,
    minimapCtx,
    minimapWrap,
    onOpenTown,
    pixelRatio: screenRatio,
    // The scale the sheet and its labels were drawn at; a zoom shows the
    // sheet stretched to its new scale until it is drawn again.
    sheetScale: layout.scale,
    portLabels: portLabelBoxes,
    ports,
    world,
  };
  presentChart();
}

// Place the drawn sheet in the view at the current pan, and position the
// clickable harbor markers to match. Panning repeats only this step.
function presentChart() {
  if (!presentation || !chartSheet) return;
  const { minimap, minimapCtx, pixelRatio, world } = presentation;
  const viewWidth = minimap.clientWidth;
  const h = minimap.clientHeight;
  if (!viewWidth || !h) return;
  chartView = chartViewport({
    viewWidth,
    viewHeight: h,
    world,
    pan: chartPan,
    panY: chartPanY,
    center: chartCenter,
    zoom: chartZoom,
  });
  const width = Math.round(viewWidth * pixelRatio);
  const height = Math.round(h * pixelRatio);
  if (minimap.width !== width) minimap.width = width;
  if (minimap.height !== height) minimap.height = height;
  const c = minimapCtx;
  c.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  c.globalCompositeOperation = "source-over";
  c.clearRect(0, 0, viewWidth, h);
  // A framed chart is turned to centre the ship, so the sheet's seam can
  // fall inside the frame: draw both copies and clip them to it.
  c.save();
  c.beginPath();
  c.rect(chartView.frameX, 0, chartView.frameWidth, h);
  c.clip();
  for (const copy of [-1, 0, 1]) {
    const x = chartView.originX + copy * chartView.sheetWidth;
    if (x + chartView.sheetWidth < 0 || x > viewWidth) continue;
    c.drawImage(
      chartSheet,
      x,
      chartView.originY,
      chartView.sheetWidth,
      chartView.sheetHeight,
    );
  }
  c.restore();
  if (!chartView.pannable && !chartView.maxPanY) {
    // Ink the world's edges so the margins read as the chart's border.
    c.strokeStyle = "rgba(88,61,34,.45)";
    c.lineWidth = 1;
    c.strokeRect(chartView.frameX + 0.5, 0.5, chartView.frameWidth - 1, h - 1);
  }
  renderChartedCities(presentation, chartView);
}

// Sheet labels drawn at the sheet's scale, moved to where a zoom since has
// stretched them.
function labelsAtScale(labels, from, to) {
  const ratio = from > 0 ? to / from : 1;
  if (Math.abs(ratio - 1) < 1e-9) return labels;
  return labels.map((label) => ({
    ...label,
    x: label.x * ratio,
    y: label.y * ratio,
  }));
}

function drawChartPortLabels(
  c,
  ports,
  isWorldPointExplored,
  sx,
  sy,
  w,
  h,
  blockers = [],
  left = 0,
) {
  c.save();
  c.font = "700 15px Georgia";
  const labels = ports
    .filter((port) => isWorldPointExplored(port.x, port.y))
    .map((port) => ({
      id: port.name,
      x: port.x * sx,
      y: port.y * sy,
      width: Math.ceil(c.measureText(port.name).width) + 16,
      height: 26,
      priority: port.home ? 2 : 1,
    }));
  c.textAlign = "center";
  c.textBaseline = "middle";
  const placed = layoutWrappedMapLabels(labels, blockers, w, h, left).flatMap(
    (label) => wrappedLabelCopies(label, w).map((x) => ({ ...label, x })),
  );
  for (const label of placed) {
    c.fillStyle = "rgba(250,236,201,.96)";
    c.strokeStyle = "rgba(88,61,34,.7)";
    c.lineWidth = 1;
    c.beginPath();
    c.roundRect(label.x, label.y, label.width, label.height, 4);
    c.fill();
    c.stroke();
    c.fillStyle = "#302318";
    c.fillText(label.id, label.x + label.width / 2, label.y + label.height / 2);
  }
  c.restore();
  return placed;
}

// The lane protected by the passed Merchant Prince law, on every wrapped copy.
function drawCharterRoute(c, sx, sy, path, world) {
  if (!path?.length) return;
  c.strokeStyle = "rgba(190,132,45,.95)";
  c.lineWidth = 3;
  c.setLineDash([9, 6]);
  for (const offset of [-world.w, 0, world.w]) {
    c.beginPath();
    path.forEach(([x, y], index) =>
      index
        ? c.lineTo((x + offset) * sx, y * sy)
        : c.moveTo((x + offset) * sx, y * sy),
    );
    c.stroke();
  }
  c.setLineDash([]);
}

function drawActiveContracts(c, sx, sy, game, getPortByName) {
  for (const contract of game.activeContracts) {
    const p = getPortByName(contract.destination);
    if (!p) continue;
    c.strokeStyle = "#d5a13d";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(p.x * sx, p.y * sy, 12, 0, Math.PI * 2);
    c.stroke();
  }
}

function drawObjective(
  c,
  sx,
  sy,
  {
    currentObjective,
    currentPort,
    game,
    getPortByName,
    homePortName,
    isWorldPointExplored,
    nearPort,
  },
) {
  const objective = currentObjective({
    game,
    currentPortName: currentPort?.name || null,
    nearPortName: nearPort?.name || null,
    homePortName,
  });
  if (!objective.destination) return;
  const p = getPortByName(objective.destination);
  if (!p) return;
  c.save();
  c.strokeStyle = "#75c978";
  c.lineWidth = 4;
  c.beginPath();
  c.arc(p.x * sx, p.y * sy, 19, 0, Math.PI * 2);
  c.stroke();
  // Name the goal's port when it lies in uncharted water with no label of
  // its own.
  if (isWorldPointExplored?.(p.x, p.y)) {
    c.restore();
    return;
  }
  c.font = "700 12px Georgia";
  c.textAlign = "center";
  c.textBaseline = "top";
  c.lineWidth = 3;
  c.strokeStyle = "rgba(244,232,205,.92)";
  c.strokeText(p.name, p.x * sx, p.y * sy + 23);
  c.fillStyle = "#2f6a33";
  c.fillText(p.name, p.x * sx, p.y * sy + 23);
  c.restore();
}

function drawRumorLeads(c, sx, sy, leads, world) {
  for (const lead of leads) {
    c.strokeStyle = lead.falseLead
      ? "rgba(180,92,70,.75)"
      : "rgba(244,218,157,.85)";
    c.fillStyle = "rgba(244,218,157,.12)";
    c.lineWidth = 2;
    c.setLineDash([6, 6]);
    for (const offset of [-world.w, 0, world.w]) {
      c.beginPath();
      c.arc(
        (lead.x + offset) * sx,
        lead.y * sy,
        lead.radius * sx,
        0,
        Math.PI * 2,
      );
      c.fill();
      c.stroke();
    }
    c.setLineDash([]);
  }
}

export function drawPlottedCourse(
  c,
  sx,
  sy,
  { planCourse, game, getPortByName, ship, world },
) {
  const courseDestination = getPortByName(game.navigation.destination);
  if (!courseDestination) return;
  const points = planCourse(ship, courseDestination);
  // Canonicalize the route as a whole so an unbounded ship x cannot move it
  // off the overview after sailing around the horizontally wrapping world.
  const base = Math.floor(ship.x / world.w) * world.w;
  drawCourseLine(c, points, {
    sx,
    sy,
    offsets: [-base - world.w, -base, -base + world.w],
  });
  c.save();
  c.strokeStyle = "rgba(100, 159, 148, .58)";
  c.lineWidth = 1.5;
  c.beginPath();
  c.arc(courseDestination.x * sx, courseDestination.y * sy, 23, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

function drawExplorationSites(
  c,
  sx,
  sy,
  { explorationSites, game, isWorldPointExplored, pixelRatio = 1 },
) {
  for (const site of explorationSites) {
    const progress = game.exploration.sites[site.id];
    if (!progress && !isWorldPointExplored(site.x, site.y)) continue;
    c.save();
    c.translate(site.x * sx, site.y * sy);
    chartSiteMarkers.draw(c, site, {
      size: 25,
      surveyed: progress?.status === "surveyed",
      pixelRatio,
      tilt: 1,
    });
    c.restore();
  }
}

function drawScheduledEventMarkers(
  c,
  sx,
  sy,
  { eventTemplates, game, getPortByName },
) {
  for (const event of game.scheduledEvents) {
    if (!event.known || event.started) continue;
    const t = eventTemplates[event.templateId],
      p = getPortByName(t.port);
    c.strokeStyle = "#8b4e2d";
    c.lineWidth = 3;
    c.setLineDash([5, 4]);
    c.beginPath();
    c.arc(p.x * sx, p.y * sy, 15, 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
  }
}

function drawMerchantMarkers(
  c,
  sx,
  sy,
  { merchantShips, merchantVisible, wrapX },
) {
  for (const merchant of merchantShips) {
    if (!merchantVisible(merchant)) continue;
    c.fillStyle = merchant.color;
    c.strokeStyle = "#f1ddb0";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(wrapX(merchant.x) * sx, (merchant.y - 8) * sy);
    c.lineTo((wrapX(merchant.x) + 6) * sx, (merchant.y + 6) * sy);
    c.lineTo((wrapX(merchant.x) - 6) * sx, (merchant.y + 6) * sy);
    c.closePath();
    c.fill();
    c.stroke();
  }
}

// A small house pennant where each rival captain was last seen, fading with
// age, labelled with the captain's surname and how many days ago.
function drawRivalPennants(c, anchors) {
  c.save();
  for (const { sighting, x, y } of anchors) {
    c.globalAlpha = Math.max(0.45, 1 - sighting.age * 0.06);
    c.strokeStyle = "#3a2414";
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(x, y + 7);
    c.lineTo(x, y - 11);
    c.stroke();
    c.fillStyle = "#9c2f22";
    c.beginPath();
    c.moveTo(x, y - 11);
    c.lineTo(x + 11, y - 7.5);
    c.lineTo(x, y - 4);
    c.closePath();
    c.fill();
    c.stroke();
  }
  c.restore();
}

function drawRivalCallouts(c, anchors, blockers, boundsFor, sheetWidth) {
  c.save();
  c.font = "italic 700 11px Georgia";
  c.textBaseline = "middle";
  // Labels already placed block later ones, so captains seen at the same spot
  // stack instead of overprinting.
  const occupied = [...blockers];
  for (const { sighting, x, y } of anchors) {
    const age = Math.max(0.6, 1 - sighting.age * 0.06);
    const label = `${rivalSurname(sighting.rival.captain)} · ${sighting.age === 0 ? "today" : `${sighting.age}d`}`;
    const width = c.measureText(label).width + 8;
    const bounds = boundsFor(x);
    const box = placeCallout(
      { x, y },
      { width, height: 15 },
      occupied,
      CHART_CALLOUT_OFFSETS,
      bounds,
    );
    // With every nearby spot taken, or only spots off the sheet's edge, the
    // pennant stands unlabelled rather than printing over a harbor name or
    // being clipped; the sighting list still names the captain.
    if (
      occupied.some((other) => boxesOverlap(box, other)) ||
      !boxInside(box, bounds)
    )
      continue;
    occupied.push(box);
    // Older sightings fade in their ink only: a translucent card would let
    // the chart's lines show through and read as a ghost.
    for (const x of wrappedLabelCopies(box, sheetWidth)) {
      c.globalAlpha = 1;
      c.fillStyle = "rgb(250,236,201)";
      c.fillRect(x, box.y, width, 15);
      c.globalAlpha = age;
      c.fillStyle = "#5b1d14";
      c.fillText(label, x + 4, box.y + 7.5);
    }
  }
  c.restore();
}

function rivalSurname(captain) {
  return String(captain).trim().split(/\s+/).at(-1);
}

function renderRivalSightingList(list, sightings) {
  if (!list) return;
  list.replaceChildren();
  list.hidden = sightings.length === 0;
  for (const sighting of sightings.slice(0, 4)) {
    const item = document.createElement("li");
    const name = document.createElement("b");
    name.textContent = `${sighting.rival.captain}${sighting.age === 0 ? "" : ` · ${sighting.age}d ago`}`;
    item.append(name, document.createTextNode(` ${sighting.line}`));
    list.append(item);
  }
}

// A bold "you are here" mark: the half-scale ship alone is sepia on sepia and
// vanishes into the chart, so it sits on a bright disc inside inked rings,
// with a tag the eye can find from across the sheet.
function drawPlayerLocator(c, x, y) {
  c.save();
  c.fillStyle = "rgba(255,246,214,.82)";
  c.beginPath();
  c.arc(x, y, 17, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = "#1f1712";
  c.stroke();
  c.lineWidth = 2;
  c.strokeStyle = "#d8a23a";
  c.beginPath();
  c.arc(x, y, 21, 0, Math.PI * 2);
  c.stroke();
  c.lineWidth = 1.5;
  c.strokeStyle = "rgba(31,23,18,.7)";
  c.setLineDash([4, 4]);
  c.beginPath();
  c.arc(x, y, 27, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);
  // Compass ticks pointing in at the ship.
  c.lineWidth = 2.5;
  c.strokeStyle = "#1f1712";
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    c.beginPath();
    c.moveTo(x + Math.cos(a) * 31, y + Math.sin(a) * 31);
    c.lineTo(x + Math.cos(a) * 38, y + Math.sin(a) * 38);
    c.stroke();
  }
  c.restore();
}

const PLAYER_TAG = "You";
const PLAYER_TAG_FONT = "700 12px Georgia";

// The tag, with a small pointer toward the ship on whichever side it sits.
function drawPlayerTag(c, x, y, tag) {
  c.save();
  c.font = PLAYER_TAG_FONT;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#1f1712";
  c.fillRect(tag.x, tag.y, tag.width, tag.height);
  c.beginPath();
  if (tag.side === "above" || tag.side === "below") {
    const edge = tag.side === "above" ? tag.y + tag.height : tag.y;
    const tip = tag.side === "above" ? edge + 5 : edge - 5;
    c.moveTo(x - 5, edge);
    c.lineTo(x + 5, edge);
    c.lineTo(x, tip);
  } else {
    const edge = tag.side === "right" ? tag.x : tag.x + tag.width;
    const tip = tag.side === "right" ? edge - 5 : edge + 5;
    c.moveTo(edge, y - 5);
    c.lineTo(edge, y + 5);
    c.lineTo(tip, y);
  }
  c.closePath();
  c.fill();
  c.fillStyle = "#f6d98a";
  c.fillText(PLAYER_TAG, tag.x + tag.width / 2, tag.y + tag.height / 2 + 0.5);
  c.restore();
}

function drawPlayerShip(c, sx, sy, { drawShipOptions, ship, wrapX }, tag) {
  const x = wrapX(ship.x) * sx;
  const y = ship.y * sy;
  drawPlayerLocator(c, x, y);
  c.save();
  c.translate(x, y);
  c.scale(0.5, 0.5);
  drawShip(
    c,
    0,
    0,
    drawShipOptions.angle,
    drawShipOptions.windAngle,
    drawShipOptions.windStrength,
    drawShipOptions.classId,
  );
  c.restore();
  drawPlayerTag(c, x, y, tag);
}

function renderChartedCities(
  {
    chartedCities,
    isWorldPointExplored,
    onOpenTown,
    portLabels: drawnLabels = [],
    ports,
    sheetScale,
  },
  view,
) {
  chartedCities.replaceChildren();
  const portLabels = labelsAtScale(drawnLabels, sheetScale, view.scale);
  // A harbor's printed name opens it too, not only its small marker. The
  // name buttons repeat the markers' action, so they stay out of the tab
  // order and the accessibility tree.
  const portsByName = new Map(ports.map((port) => [port.name, port]));
  const placed = new Set();
  for (const label of portLabels) {
    const city = portsByName.get(label.id);
    if (!city) continue;
    for (const copy of [-1, 0, 1]) {
      const left = view.originX + label.x + copy * view.sheetWidth;
      const visible = view.pannable
        ? left + label.width > 0 && left < view.width
        : left >= view.frameX &&
          left + label.width <= view.frameX + view.frameWidth;
      const key = `${label.id}:${Math.round(left)}`;
      if (!visible || placed.has(key)) continue;
      placed.add(key);
      const name = document.createElement("button");
      name.type = "button";
      name.className = "charted-city-name";
      name.tabIndex = -1;
      name.setAttribute("aria-hidden", "true");
      name.title = `Open ${city.name}`;
      Object.assign(name.style, {
        left: `${left}px`,
        top: `${label.y + view.originY}px`,
        width: `${label.width}px`,
        height: `${label.height}px`,
      });
      name.addEventListener("click", () => onOpenTown(city, true));
      chartedCities.append(name);
    }
  }
  for (const city of ports) {
    if (!isWorldPointExplored(city.x, city.y)) continue;
    // A harbor near the wrap seam of a panned chart can show on both edges.
    for (const left of chartScreenXs(city.x, view, 11)) {
      const marker = document.createElement("button");
      marker.type = "button";
      marker.className = "charted-city";
      marker.style.left = `${left}px`;
      marker.style.top = `${city.y * view.scale + view.originY}px`;
      marker.setAttribute("aria-label", `Open ${city.name}`);
      // The atlas hides the chart itself, and brings it back when closed.
      marker.addEventListener("click", () => onOpenTown(city, true));
      chartedCities.append(marker);
    }
  }
}

// Muted inks so neighboring realms read apart without hiding the terrain.
const TERRITORY_INKS = [
  "158,62,48",
  "54,92,128",
  "78,110,58",
  "128,86,140",
  "176,122,44",
  "52,118,112",
  "140,70,96",
  "96,88,60",
];
const territoryCanvas =
  typeof document === "undefined" ? null : document.createElement("canvas");

function drawTerritories(c, { cols, rows, owners }, w, h) {
  if (!territoryCanvas) return;
  if (territoryCanvas.width !== cols) territoryCanvas.width = cols;
  if (territoryCanvas.height !== rows) territoryCanvas.height = rows;
  const t = territoryCanvas.getContext("2d");
  const image = t.createImageData(cols, rows);
  for (let index = 0; index < owners.length; index++) {
    const owner = owners[index];
    if (owner < 0) continue;
    const [r, g, b] = TERRITORY_INKS[owner % TERRITORY_INKS.length]
      .split(",")
      .map(Number);
    image.data.set([r, g, b, 34], index * 4);
  }
  t.putImageData(image, 0, 0);
  c.save();
  c.imageSmoothingEnabled = true;
  c.drawImage(territoryCanvas, 0, 0, w, h);
  // Hand-inked dotted borders wherever two harbors' claims meet on land.
  const cw = w / cols;
  const ch = h / rows;
  c.fillStyle = "rgba(92,40,30,.72)";
  c.beginPath();
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const owner = owners[row * cols + col];
      if (owner < 0) continue;
      const right = owners[row * cols + ((col + 1) % cols)];
      if (right >= 0 && right !== owner) {
        c.moveTo((col + 1) * cw + 1, (row + 0.5) * ch);
        c.arc((col + 1) * cw, (row + 0.5) * ch, 1, 0, Math.PI * 2);
      }
      const below = row + 1 < rows ? owners[(row + 1) * cols + col] : -1;
      if (below >= 0 && below !== owner) {
        c.moveTo((col + 0.5) * cw + 1, (row + 1) * ch);
        c.arc((col + 0.5) * cw, (row + 1) * ch, 1, 0, Math.PI * 2);
      }
    }
  c.fill();
  c.restore();
}

function drawWarFronts(c, sx, sy, fronts, isWorldPointExplored) {
  c.save();
  c.font = "italic 700 12px Georgia";
  c.textAlign = "center";
  c.textBaseline = "top";
  for (const front of fronts) {
    if (front.phase !== "active") continue;
    const { x, y } = front.point;
    if (!isWorldPointExplored(x, y)) continue;
    const px = x * sx;
    const py = y * sy;
    c.strokeStyle = "rgba(120,30,24,.9)";
    c.lineWidth = 2.4;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(px - 7, py - 7);
    c.lineTo(px + 7, py + 7);
    c.moveTo(px + 7, py - 7);
    c.lineTo(px - 7, py + 7);
    c.stroke();
    c.fillStyle = "rgba(250,236,201,.9)";
    const width = c.measureText(front.template.title).width + 10;
    c.fillRect(px - width / 2, py + 10, width, 16);
    c.fillStyle = "#6e1f18";
    c.fillText(front.template.title, px, py + 12);
  }
  c.restore();
}
