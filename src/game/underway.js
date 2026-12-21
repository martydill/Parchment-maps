// The ship under way: fleet and rival traffic time, the helm (steering,
// thrust, anchoring), movement under wind, current and sea ice, recovery from
// the chart's edge and from shallows, hazards on the passage, the camera
// following the hull, land sightings, and which harbor, expedition site or
// discovery is close enough to act on. DOM work (the dock button, the HUD)
// stays with the caller, which reads the outcome advance() returns.
import { calculateShipStats } from "../core/upgrades.js";
import { clamp, normalizeAngle } from "../core/math.js";
import {
  createNoticeGates,
  fireNoticeGate,
  tickNoticeGate,
} from "../core/notices.js";
import { clockTimeOfDay } from "../core/voyage-time.js";
import {
  SHIP_BOW_CLEARANCE,
  edgeInwardVector,
  landAhead,
  limitOutwardWind,
  openWaterHeading,
  recoverFromShallows,
} from "../core/sailing.js";
import {
  compassDirection,
  selectNearPort,
  shouldMoorOffPort,
} from "../core/navigation.js";
import { guardedShoalExposure } from "../core/port-projects.js";
import {
  SHOAL_SAFE_SPEED,
  SHOAL_STRIKE_EXPOSURE,
  markHazardEncounter,
  roughSeaAtPosition,
  shoalAtPosition,
  shouldTriggerStorm,
  stormCycle,
} from "../core/maritime-hazards.js";
import { seaIceSpeed } from "../core/sea-ice.js";
import { recordVoyageWeather } from "../core/voyage-weather.js";
import { beginVoyageReceipt } from "../core/voyage-ledger.js";
import { recordMilestone } from "../core/ship-identity.js";
import { landSighting } from "../core/soundscape.js";
import { windStrengthAt, windVeer } from "../core/wind.js";
import { groundingImpactStrength } from "../core/impact.js";
import { pilotStep } from "../core/helm.js";
import { expeditionConcluded } from "../core/exploration.js";
import {
  discoverySites,
  explorationSites,
  ports,
  roughSeas,
  worldShoals,
} from "../world-data.js";

// A ship within this many world units of a harbor can dock; once in range it
// stays in range until it passes the wider release radius.
export const DOCK_RADIUS = 78;
const DOCK_RELEASE_RADIUS = 104;
// The leadsman calls shoal water this many seconds' sailing ahead of the
// bow, once she makes way faster than a drift, except where she is making
// for a harbor: one within this reach of the land ahead and within this
// arc of her bow.
const LEADSMAN_SECONDS = 1.2;
const LEADSMAN_MIN_SPEED = 30;
const LEADSMAN_HARBOR_REACH = DOCK_RELEASE_RADIUS * 2;
const LEADSMAN_HARBOR_ARC = 0.7;
// The chart's north and south edges: the ship is held this far inside them,
// and is steered back once it sails into the recovery zone.
export const MAP_MARGIN = 58;
export const EDGE_RECOVERY_ZONE = 155;

/**
 * Turns and accelerates the ship toward the helm's heading. Input weighs
 * anchor; near the chart's edge the crew turns harder, and with the helm
 * released they bring her round toward open water. Mutates `ship`.
 */
export function steer(ship, input, edge, dt) {
  if (input.active) {
    const diff = normalizeAngle(input.desiredAngle - ship.angle);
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
    ship.speed += ship.accel * input.power * thrustFactor * dt;
  } else if (edge.strength > 0.72 && !ship.anchored) {
    const inwardAngle = Math.atan2(edge.y, edge.x);
    const diff = normalizeAngle(inwardAngle - ship.angle);
    const maxTurn = ship.turnRate * 2.2 * dt;
    ship.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
  }
  ship.speed *= Math.pow(input.active ? 0.992 : 0.978, dt * 60);
}

export function createUnderway(ctx) {
  const {
    WORLD,
    advanceUnderwayTime,
    announceHonors,
    camera,
    chargeSeaHunger,
    checkRumorLeads,
    combatReportOpen,
    currentWeather,
    departurePortAtAnchor,
    encounterTitleShowing,
    encounters,
    fundedLighthousePositions,
    game,
    localCurrent,
    localSeaIce,
    onLand,
    // Whether a full-screen panel (ledger, register, menu, chart) covers the
    // sea; the voyage holds still until the captain closes it.
    panelCoversSea = () => false,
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
  } = ctx;
  // Milliseconds for the wind's slow swing; automation passes its own clock.
  const clock = ctx.now ?? (() => performance.now());
  // Shakes the view for a blow to the hull.
  const jolt = ctx.jolt ?? (() => {});
  // The bearing of the plotted course's next leg, or null without one.
  const pilotHeading = ctx.pilotHeading ?? (() => null);
  let sightingState = {};

  /**
   * One frame of the world at sea. Returns "duel" while a broadside runs,
   * "idle" when the ship is not sailing (not started, docked, or a panel or
   * encounter holds the helm), and "sailing" after a full sailing step.
   */

  // The leadsman sounds ahead. With the bow running at a coast that is no
  // harbor's, or fast into a charted shoal deep enough to strike her, he
  // calls it a moment before she would touch and says which way open water
  // lies, so a captain new to these waters can bear away (or, over a shoal,
  // ease her) instead of running aground. A pilot at the helm needs no
  // warning.
  function soundAhead(gates, inp) {
    if (session.harborPilot || !inp.active) return;
    if (ship.speed < LEADSMAN_MIN_SPEED) return;
    const clearOfLand = (px, py) => !onLand(px, py);
    const clearOfShoals = (px, py) =>
      (shoalAtPosition({ x: px, y: py }, worldShoals, WORLD.w)?.exposure ?? 0) <
      SHOAL_STRIKE_EXPOSURE;
    const sounding = {
      x: ship.x,
      y: ship.y,
      heading: ship.angle,
      lookahead: SHIP_BOW_CLEARANCE + ship.speed * LEADSMAN_SECONDS,
    };
    const land = landAhead({ ...sounding, isOpen: clearOfLand });
    const shoal =
      ship.speed > SHOAL_SAFE_SPEED
        ? landAhead({ ...sounding, isOpen: clearOfShoals })
        : null;
    if (land === null && shoal === null) return;
    if (shoal === null && harborAhead(land)) return;
    const call = fireNoticeGate(gates.leadsman, !encounterTitleShowing());
    gates.leadsman = call.gate;
    if (!call.show) return;
    const open =
      openWaterHeading({
        x: ship.x,
        y: ship.y,
        isOpen: (px, py) => clearOfLand(px, py) && clearOfShoals(px, py),
      }) ?? openWaterHeading({ x: ship.x, y: ship.y, isOpen: clearOfLand });
    const away = open
      ? `bear away to the ${compassDirection(open.heading)}`
      : "bear away";
    showMessage(
      shoal !== null && (land === null || shoal <= land)
        ? `SHOAL WATER AHEAD · the leadsman finds bottom; ease her or ${away}.`
        : `SHOAL WATER AHEAD · the leadsman finds bottom; ${away}.`,
      2.6,
    );
  }

  // Whether she is making for a harbor whose quay is the coast ahead.
  function harborAhead(land) {
    return ports.some((port) => {
      const dx =
        ((((port.x - ship.x + WORLD.w / 2) % WORLD.w) + WORLD.w) % WORLD.w) -
        WORLD.w / 2;
      const dy = port.y - ship.y;
      return (
        Math.hypot(dx, dy) < land + LEADSMAN_HARBOR_REACH &&
        Math.abs(normalizeAngle(Math.atan2(dy, dx) - ship.angle)) <
          LEADSMAN_HARBOR_ARC
      );
    });
  }

  function advance(dt) {
    // Fleet vessels trade autonomously in real time while the captain is at
    // sea, even with a town dossier or panel open. In port the calendar stands
    // still, so the fleet waits too: it earns nothing while the captain is
    // docked, and wages and days pass for both together. Rivals
    // (updateMerchantShips) likewise stay paused at port.
    if (session.gameStarted) {
      // The sun is read from the calendar clock, which only runs underway.
      game.timeOfDay = clockTimeOfDay(game.clock.watch, game.clock.progress);
      if (!session.currentPort) updateFleetShips(dt);
    }
    if (session.broadside && session.gameStarted) {
      updateMerchantShips(dt);
      updateBroadside(dt);
      return "duel";
    }
    if (
      !session.gameStarted ||
      session.currentPort ||
      session.selectedTown ||
      session.selectedMerchant ||
      session.pendingCombat ||
      combatReportOpen() ||
      panelCoversSea()
    )
      return "idle";
    updateMerchantShips(dt);
    const gates = (session.noticeGates ??= createNoticeGates());
    gates.edge = tickNoticeGate(gates.edge, dt);
    gates.shallows = tickNoticeGate(gates.shallows, dt);
    gates.leadsman = tickNoticeGate(
      gates.leadsman ?? { armed: true, quietFor: 0 },
      dt,
    );
    let inp = readInput();
    // After "Cast off" a harbor pilot takes her out along the plotted course
    // until she clears the harbor or the captain takes the wheel.
    if (session.harborPilot) {
      const pilot = session.harborPilot;
      // Lying off the harbor she was bound for, the pilot's work is done.
      const arrivedAt =
        session.nearPort?.name === game.navigation.destination
          ? session.nearPort
          : null;
      const step = pilotStep(pilot, inp, {
        heading: pilotHeading()?.angle,
        shipAngle: ship.angle,
        distance: wrappedDistance(ship.x, ship.y, pilot.fromX, pilot.fromY),
        dt,
        arrived: Boolean(arrivedAt),
      });
      session.harborPilot = step.pilot;
      inp = step.input;
      if (step.released === "arrived")
        showMessage(
          `The pilot brings her into ${arrivedAt.name}'s roads. Dock when you are ready.`,
          4,
        );
      else if (step.released === "clear")
        showMessage(
          "The pilot hands you the wheel. Follow the red course line; the course card says which way to turn.",
          4,
        );
    }
    const edge = edgeInwardVector(ship.y, WORLD.h, EDGE_RECOVERY_ZONE);
    session.edgeRecoveryActive = edge.strength > 0.56;
    if (ship.anchored) {
      ship.speed = 0;
      if (inp.active) {
        const departurePort = departurePortAtAnchor();
        if (game.departedFromPort === null && departurePort) {
          game.departedFromPort = departurePort.name;
          // Weighing anchor without casting off from the quay still begins
          // the voyage's receipt, so it shows the day she sailed.
          beginVoyageReceipt(game.voyageLedger, departurePort.name, game.day);
          resetVoyageTimeState();
        }
        ship.anchored = false;
      }
    }
    steer(ship, inp, edge, dt);
    const ice = localSeaIce(ship);
    ship.speed = seaIceSpeed(ship.speed, ship.maxSpeed, ice, dt);
    const windPush = ship.anchored
      ? 0
      : game.windStrength *
        18 *
        calculateShipStats(game.shipUpgrades).windDrift;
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
        Math.cos(requestedAngle) * inward.x +
        Math.sin(requestedAngle) * inward.y;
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
      session.edgeRecoveryActive = true;
      // Once per incident: it rearms after a spell clear of the edge.
      const edgeNotice = fireNoticeGate(gates.edge, !encounterTitleShowing());
      gates.edge = edgeNotice.gate;
      if (edgeNotice.show)
        showMessage(
          "The chart ends here. Point the wheel back toward open water — the crew is pushing the bow inward.",
          2.5,
        );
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
      const strikeSpeed = ship.speed;
      const diff = normalizeAngle(recovered.heading - ship.angle);
      const maxTurn = ship.turnRate * 4 * dt;
      ship.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
      ship.speed = Math.min(14, ship.speed * 0.18);
      ship.x = recovered.x;
      ship.y = clamp(recovered.y, MAP_MARGIN, WORLD.h - MAP_MARGIN);
      // Once per incident, and held back while a cinematic title is on
      // screen; it rearms after a spell in open water.
      const shallowsNotice = fireNoticeGate(
        gates.shallows,
        !encounterTitleShowing(),
      );
      gates.shallows = shallowsNotice.gate;
      if (shallowsNotice.show) {
        // The keel touching bottom should be felt, not only read.
        jolt(groundingImpactStrength(strikeSpeed, ship.maxSpeed));
        playCue("impact");
        showMessage(
          "AGROUND · The keel scrapes the shoal — the crew is dragging the bow toward open water.",
          2.4,
        );
      }
    } else {
      const oldCycle = Math.floor(ship.x / WORLD.w),
        newCycle = Math.floor(nx / WORLD.w);
      const d = Math.hypot(nx - ship.x, ny - ship.y);
      game.voyageDistance += d;
      recordVoyageWeather(game.voyageWeather, d, currentWeather().roughness);
      if (d > 0.1) {
        advanceUnderwayTime(dt);
        chargeSeaHunger();
      }
      ship.x = nx;
      ship.y = ny;
      soundAhead(gates, inp);

      // Wind and weather change slowly with distance and time.
      game.windAngle += windVeer(dt, d);
      game.windStrength = windStrengthAt({
        day: game.day,
        voyageDistance: game.voyageDistance,
        timeMs: clock(),
      });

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
        // A calm opening passage sails through squall water unharmed.
        const squall =
          !game.calmPassage && roughSeaAtPosition(ship, roughSeas, WORLD.w);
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
      const sighting = landSighting(sightingState, {
        landVisible: Boolean(visibility.landInSight),
        voyageDistance: game.voyageDistance,
      });
      sightingState = sighting.state;
      if (sighting.sighted && !session.nearPort) {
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
    const previousNearPort = session.nearPort;
    session.nearPort = selectNearPort(ports, ship, {
      radius: DOCK_RADIUS,
      releaseRadius: DOCK_RELEASE_RADIUS,
      previous: previousNearPort,
      distance: (a, b) => wrappedDistance(a.x, a.y, b.x, b.y),
    });
    if (
      shouldMoorOffPort({
        nearPort: session.nearPort,
        anchored: ship.anchored,
        steering: inp.active,
        speed: ship.speed,
        voyageDistance: game.voyageDistance,
      })
    ) {
      ship.anchored = true;
      ship.speed = 0;
    }
    session.nearExplorationSite = null;
    if (!session.nearPort && ship.speed < 8) {
      let nearestSiteDistance = Infinity;
      for (const site of explorationSites) {
        if (expeditionConcluded(game.exploration.sites[site.id])) continue;
        const distance = wrappedDistance(ship.x, ship.y, site.x, site.y);
        if (distance <= site.radius && distance < nearestSiteDistance) {
          nearestSiteDistance = distance;
          session.nearExplorationSite = site;
        }
      }
    }
    session.nearDiscovery = null;
    if (!session.nearExplorationSite) {
      let nearestDiscoveryDistance = Infinity;
      // A clear day (or a taller mast) lets you spot a find from farther off,
      // while fog forces you close. Current sight range sets the detection
      // radius, floored at the site's own radius so one you're atop is always
      // investigable regardless of weather. Within a harbor's roads only a
      // find the ship is atop counts, so one lying beside a quay can still be
      // investigated without leaving the harbor's reach.
      const sight = session.nearPort ? 0 : Math.max(visibility.radius, 0);
      for (const site of discoverySites) {
        if (site.requiresExpedition) continue;
        if (game.discoveries.found[site.id]) continue;
        const distance = wrappedDistance(ship.x, ship.y, site.x, site.y);
        if (
          distance <= Math.max(site.radius, sight) &&
          distance < nearestDiscoveryDistance
        ) {
          nearestDiscoveryDistance = distance;
          session.nearDiscovery = site;
        }
      }
    }
    return "sailing";
  }

  return { advance };
}
