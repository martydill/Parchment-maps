import { chartedCityIndicators } from "../core/chart.js";
import { layoutMapLabels } from "../core/label-layout.js";
import { drawShip } from "../rendering.js?v=5";
import { drawExplorationSite } from "../exploration-rendering.js";
import { drawCourseLine } from "../course-rendering.js";

export function renderChartPanel({
  activeRumorLeads,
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
  world,
  wrapX,
}) {
  buildVisibilityPolygon(true);
  // Draw in CSS pixels with a dense backing store so labels and routes stay
  // sharp as the chart fills the viewport, including on Retina displays.
  const w = minimap.clientWidth;
  const h = minimap.clientHeight;
  if (!w || !h) return;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(w * pixelRatio);
  const height = Math.round(h * pixelRatio);
  for (const canvas of [minimap, minimapFog]) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }
  const c = minimapCtx,
    sx = w / world.w,
    sy = h / world.h;
  c.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  c.globalCompositeOperation = "source-over";
  c.clearRect(0, 0, w, h);
  c.drawImage(mapLayer, 0, 0, w, h);
  c.save();
  c.scale(sx, sy);
  mapTypography.draw(c, { overview: true, copies: [-world.w, 0, world.w] });
  c.restore();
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
  drawChartPortLabels(c, ports, isWorldPointExplored, sx, sy, w, h);
  drawAmberConvoyRoute(c, sx, sy, game);
  drawActiveContracts(c, sx, sy, game, getPortByName);
  drawObjective(c, sx, sy, {
    currentObjective,
    currentPort,
    game,
    getPortByName,
    homePortName,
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
  });
  drawScheduledEventMarkers(c, sx, sy, { eventTemplates, game, getPortByName });
  drawMerchantMarkers(c, sx, sy, { merchantShips, merchantVisible, wrapX });
  drawRivalSightings(c, sx, sy, rivalSightings, wrapX);
  renderRivalSightingList(rivalSightingList, rivalSightings);
  drawPlayerShip(c, sx, sy, { drawShipOptions, ship, wrapX });
  renderChartedCities({
    chartedCities,
    isWorldPointExplored,
    minimapWrap,
    onOpenTown,
    ports,
    world,
  });
}

function drawChartPortLabels(c, ports, isWorldPointExplored, sx, sy, w, h) {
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
  for (const label of layoutMapLabels(labels, [], w, h)) {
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
}

function drawAmberConvoyRoute(c, sx, sy, game) {
  if (!game.laws.amberConvoy) return;
  c.strokeStyle = "rgba(190,132,45,.95)";
  c.lineWidth = 3;
  c.setLineDash([9, 6]);
  c.beginPath();
  c.moveTo(650 * sx, 485 * sy);
  c.bezierCurveTo(
    850 * sx,
    570 * sy,
    1070 * sx,
    780 * sy,
    1190 * sx,
    1050 * sy,
  );
  c.lineTo(1450 * sx, 1185 * sy);
  c.stroke();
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
  c.strokeStyle = "#75c978";
  c.lineWidth = 4;
  c.beginPath();
  c.arc(p.x * sx, p.y * sy, 19, 0, Math.PI * 2);
  c.stroke();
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
  { explorationSites, game, isWorldPointExplored },
) {
  for (const site of explorationSites) {
    const progress = game.exploration.sites[site.id];
    if (!progress && !isWorldPointExplored(site.x, site.y)) continue;
    drawExplorationSite(
      c,
      site,
      site.x * sx,
      site.y * sy,
      25,
      progress?.status === "surveyed",
    );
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
export function drawRivalSightings(c, sx, sy, sightings, wrapX) {
  c.save();
  c.font = "italic 700 11px Georgia";
  c.textBaseline = "middle";
  const placed = [];
  for (const sighting of sightings) {
    const x = wrapX(sighting.x) * sx;
    const y = sighting.y * sy;
    // Stack labels for captains seen at the same spot instead of overprinting.
    const crowd = placed.filter(
      (point) => Math.abs(point.x - x) < 70 && Math.abs(point.y - y) < 18,
    ).length;
    placed.push({ x, y });
    const labelY = y - 7.5 + crowd * 16;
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
    const label = `${rivalSurname(sighting.rival.captain)} · ${sighting.age === 0 ? "today" : `${sighting.age}d`}`;
    const width = c.measureText(label).width + 8;
    c.fillStyle = "rgba(250,236,201,.88)";
    c.fillRect(x + 13, labelY - 7.5, width, 15);
    c.fillStyle = "#5b1d14";
    c.fillText(label, x + 17, labelY);
  }
  c.restore();
}

export function rivalSurname(captain) {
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

function drawPlayerShip(c, sx, sy, { drawShipOptions, ship, wrapX }) {
  c.save();
  c.translate(wrapX(ship.x) * sx, ship.y * sy);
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
}

function renderChartedCities({
  chartedCities,
  isWorldPointExplored,
  minimapWrap,
  onOpenTown,
  ports,
  world,
}) {
  chartedCities.replaceChildren();
  const indicators = chartedCityIndicators(
    ports,
    (port) => isWorldPointExplored(port.x, port.y),
    world,
  );
  for (const indicator of indicators) {
    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "charted-city";
    marker.style.left = indicator.left;
    marker.style.top = indicator.top;
    marker.setAttribute("aria-label", `Open ${indicator.city.name}`);
    marker.addEventListener("click", () => {
      minimapWrap.style.display = "none";
      onOpenTown(indicator.city, true);
    });
    chartedCities.append(marker);
  }
}
