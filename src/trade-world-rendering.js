import {
  bioluminescentSeas,
  discoverySites,
  explorationSites,
  ports,
} from "./world-data.js";
import { drawCourseArrow, drawCourseLine } from "./course-rendering.js";
import { routeGuidance } from "./core/navigation.js";
import { helmAdvice } from "./core/helm.js";
import {
  drawHarborBoats,
  drawPortActivity,
  drawSeasonalFishingBoat,
} from "./port-miniatures.js";
import { eventTemplates } from "./data/world-events.js";
import { fleetRenderObject } from "./core/fleet.js";
import { seasonalAppearance, seasonalFishingBoats } from "./core/seasons.js";
import { segmentClear } from "./core/navfield.js";
import { vesselBioluminescence } from "./core/bioluminescence.js";
import { placeCaption } from "./core/label-layout.js";
import { MAP_TILT_COS } from "./core/projection.js";

// The least time between two repaints of harbor plates whose light changed.
const PLATE_INTERVAL_MS = 66;

export function createTradeWorldRendering(ctx) {
  const {
    WORLD,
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
    placedPortLabels,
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
  } = ctx;
  let offshoreFleetDay;
  let platesDrawnAt = -Infinity;

  // A caption written at world (x, y) and `dy` screen pixels from it: a
  // screen box centred on it, `width` wide, for clearing port names.
  function captionBox(x, y, dy, width, z, height = 16) {
    return {
      x: view.vw / 2 + (x - camera.x) * z - width / 2,
      y: view.vh / 2 + ((y - camera.y) * z + dy) * MAP_TILT_COS - height / 2,
      width,
      height,
    };
  }

  const CAPTION_MARGIN = 3;
  // Captions already written this frame, so a later one does not overprint.
  let frameCaptions = [];

  // The first of `offsets` (screen pixels from the subject, to the text's
  // middle) at which a caption clears this frame's port names and earlier
  // captions, or null. Draw it with textBaseline "middle".
  function captionOffset(c, z, x, y, text, offsets) {
    const width = c.measureText(text).width + 8;
    // A little room around each port name keeps descenders and the
    // label's border apart; the captain's own ship is drawn over captions.
    const shipHalf = Math.max(14, 24 * z);
    const avoid = [
      ...placedPortLabels(c, z).map((label) => ({
        x: label.x - CAPTION_MARGIN,
        y: label.y - CAPTION_MARGIN,
        width: label.width + CAPTION_MARGIN * 2,
        height: label.height + CAPTION_MARGIN * 2,
      })),
      {
        x:
          view.vw / 2 +
          (nearestWrappedX(ship.x, camera.x) - camera.x) * z -
          shipHalf,
        y:
          view.vh / 2 +
          (ship.y - camera.y) * z * MAP_TILT_COS -
          shipHalf * 0.75,
        width: shipHalf * 2,
        height: shipHalf * 1.5,
      },
      ...frameCaptions,
    ];
    const boxes = offsets.map((dy) => captionBox(x, y, dy, width, z));
    const box = placeCaption(boxes, avoid);
    if (!box) return null;
    frameCaptions.push(box);
    return offsets[boxes.indexOf(box)];
  }

  // Harbor plates to repaint this frame: one every PLATE_INTERVAL_MS, however
  // fast frames arrive, and never more than one a frame. A dusk or a building
  // storm changes the light many times a second for every harbor in view.
  function plateBudget(time) {
    const elapsed = time - platesDrawnAt;
    platesDrawnAt = time;
    return elapsed > 0 ? Math.min(1, elapsed / PLATE_INTERVAL_MS) : 1;
  }

  function drawDynamicTradeWorld(c, z, time, lighting) {
    frameCaptions = [];
    chartPortArt.beginFrame(plateBudget(time));
    c.save();
    const seasonDay = session.debugSeasonDay ?? game.day;
    if (offshoreFleetDay !== seasonDay) {
      offshoreFleetDay = seasonDay;
      offshoreFleetPlans.clear();
    }
    for (const site of fishingGrounds) {
      if (!isWorldCircleInViewport(site.x, site.y, site.radius + 25, z))
        continue;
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
              segmentClear(
                seaField,
                boat.x - 10,
                boat.y,
                boat.x + 10,
                boat.y,
              ) &&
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
        // The town stands inland of its harbor, where a coastal sight line may
        // never reach; a charted harbor is enough to know it.
        (isWorldPointExplored(placement.x, placement.y) ||
          isWorldPointExplored(port.x, port.y))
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
      // An arrow at the ship along the next leg: steer the bow onto it.
      const guidance = routeGuidance(points, WORLD.w);
      if (guidance && !session.currentPort)
        drawCourseArrow(c, ship.x + offset, ship.y, guidance.angle, {
          zoom: z,
          onCourse: helmAdvice(ship.angle, guidance.angle).onCourse,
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
      const active = visible && site === session.nearExplorationSite;
      c.save();
      c.translate(x, site.y);
      c.scale(1 / z, 1 / z);
      siteMarkerRendering.draw(c, site, {
        size: active ? 54 : 48,
        surveyed: progress?.status === "surveyed",
        active,
        pixelRatio: view.DPR,
      });
      if ((visible || progress) && progress?.status !== "surveyed") {
        c.fillStyle = "rgba(47,29,15,.82)";
        c.font = `${progress ? "700 " : ""}12px Georgia`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        // Port names win: the note moves below its marker, or is left off.
        const dy = captionOffset(c, z, x, site.y, "shore survey", [-34, 34]);
        if (dy !== null) c.fillText("shore survey", 0, dy);
      }
      c.restore();
    }
    if (session.nearDiscovery) {
      const x = nearestWrappedX(session.nearDiscovery.x, camera.x);
      c.save();
      c.translate(x, session.nearDiscovery.y);
      c.scale(1 / z, 1 / z);
      siteMarkerRendering.draw(c, session.nearDiscovery, {
        kind: "discovery",
        size: 54,
        active: true,
        pixelRatio: view.DPR,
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
        pixelRatio: view.DPR,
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
        detail: view.graphics.detail,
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
        if (
          merchant === labeledMerchant ||
          session.selectedMerchant === merchant
        ) {
          c.fillStyle = "rgba(47,29,15,.9)";
          // Measure at screen size, then write at world scale. A name that
          // would run into a port's label moves below the hull, or is
          // left off while the ship lies in harbor.
          c.font = "700 11px Georgia";
          c.textAlign = "center";
          c.textBaseline = "middle";
          const dy = captionOffset(
            c,
            z,
            x,
            merchant.y,
            merchant.name,
            [-26, 26],
          );
          c.font = `700 ${11 / z}px Georgia`;
          c.strokeStyle = "rgba(241,225,185,.94)";
          c.lineWidth = 3 / z;
          if (dy !== null) {
            c.strokeText(merchant.name, x, merchant.y + dy / z);
            c.fillText(merchant.name, x, merchant.y + dy / z);
          }
        }
      }
    }
    const raider = game.seaRaid.raider;
    if (
      raider &&
      !session.broadside &&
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
        {
          ...raider,
          vesselClass: raider.attackStrength > 1 ? "brig" : "cutter",
        },
        z,
        x,
        {
          time: reducedMotion.matches ? 0 : time / 1000,
          sailKey: raider,
          roughness: currentWeather().roughness,
          windAngle: game.windAngle,
          windStrength: game.windStrength,
          detail: view.graphics.detail,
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
        detail: view.graphics.detail,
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

  return { drawDynamicTradeWorld };
}
