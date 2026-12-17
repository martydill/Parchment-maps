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
  limitOutwardWind,
  recoverFromShallows,
} from "../core/sailing.js";
import { selectNearPort, shouldMoorOffPort } from "../core/navigation.js";
import { guardedShoalExposure } from "../core/port-projects.js";
import {
  markHazardEncounter,
  roughSeaAtPosition,
  shoalAtPosition,
  shouldTriggerStorm,
  stormCycle,
} from "../core/maritime-hazards.js";
import { seaIceSpeed } from "../core/sea-ice.js";
import {
  createTackState,
  groundingHitstop,
  helmAuthority,
  pointOfSail,
  settleSailSpeed,
  updateTackState,
} from "../core/sail-trim.js";
import { recordVoyageWeather } from "../core/voyage-weather.js";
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
// The chart's north and south edges: the ship is held this far inside them,
// and is steered back once it sails into the recovery zone.
export const MAP_MARGIN = 58;
export const EDGE_RECOVERY_ZONE = 155;

/**
 * Turns and accelerates the ship toward the helm's heading. Input weighs
 * anchor; near the chart's edge the crew turns harder, and with the helm
 * released they bring her round toward open water. `sail` carries the point
 * of sail: its drive scales thrust and a luffing rig answers the helm slowly
 * when she has little way on. Mutates `ship`.
 */
export function steer(ship, input, edge, dt, sail = null) {
  if (input.active) {
    const diff = normalizeAngle(input.desiredAngle - ship.angle);
    const edgeTurnBoost = edge.strength > 0.35 ? 1 + edge.strength * 2.8 : 1;
    const authority = sail
      ? helmAuthority(sail, ship.speed / ship.maxSpeed)
      : 1;
    const maxTurn =
      ship.turnRate *
      edgeTurnBoost *
      authority *
      dt *
      (1.2 - Math.min(0.45, (ship.speed / ship.maxSpeed) * 0.45));
    ship.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));
    const alignment = Math.max(0, Math.cos(diff));
    const thrustFactor =
      alignment < 0.15 ? 0 : 0.12 + 0.88 * alignment * alignment;
    const drive = sail ? Math.min(1, sail.limit) : 1;
    ship.speed += ship.accel * input.power * thrustFactor * drive * dt;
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
  // Optional presentation hooks: a sailing event (tack, gybe, in irons) and a
  // hit worth a screen shake and a few frames of hit-stop.
  // followCamera returns the camera's lead offset in world units.
  const { followCamera, onImpact, onSailEvent } = ctx;

  /**
   * One frame of the world at sea. Returns "duel" while a broadside runs,
   * "idle" when the ship is not sailing (not started, docked, or a panel or
   * encounter holds the helm), and "sailing" after a full sailing step.
   */
  function advance(dt) {
    // Fleet vessels trade autonomously in real time and keep sailing even while
    // the player is docked or has a town dossier open — otherwise commissioning a
    // ship, assigning a route, and checking the Fleet tab from port would appear
    // to do nothing. Rivals (updateMerchantShips) stay paused at port as ambient
    // traffic, unchanged.
    if (session.gameStarted) {
      // The sun is read from the calendar clock, which only runs underway.
      game.timeOfDay = clockTimeOfDay(game.clock.watch, game.clock.progress);
      updateFleetShips(dt);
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
    let inp = readInput();
    // After "Cast off" a harbor pilot takes her out along the plotted course
    // until she clears the harbor or the captain takes the wheel.
    if (session.harborPilot) {
      const pilot = session.harborPilot;
      const step = pilotStep(pilot, inp, {
        heading: pilotHeading()?.angle,
        shipAngle: ship.angle,
        distance: wrappedDistance(ship.x, ship.y, pilot.fromX, pilot.fromY),
        dt,
      });
      session.harborPilot = step.pilot;
      inp = step.input;
      if (step.released === "clear")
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
          resetVoyageTimeState();
        }
        ship.anchored = false;
      }
    }
    const weatherNow = currentWeather();
    const trim = pointOfSail(ship.angle, game.windAngle, {
      windStrength: game.windStrength,
      roughness: weatherNow.roughness,
    });
    session.sailTrim = trim;
    const headingBefore = ship.angle;
    steer(ship, inp, edge, dt, trim);
    const ice = localSeaIce(ship);
    // A following sea can surf her a little past hull speed.
    ship.speed = seaIceSpeed(
      ship.speed,
      ship.maxSpeed * Math.max(1, trim.limit),
      ice,
      dt,
    );
    if (!ship.anchored) {
      ship.speed = settleSailSpeed(ship.speed, ship.maxSpeed, trim, dt);
      const tacking = updateTackState(
        session.tackState ?? createTackState(),
        trim,
        ship.speed,
        ship.maxSpeed,
        dt,
      );
      session.tackState = tacking.state;
      if (tacking.event) onSailEvent(tacking.event, trim);
    }
    const speedBeforeContact = ship.speed;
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
      // Every hard strike is felt, not only the first one that is announced.
      if (speedBeforeContact > ship.maxSpeed * 0.16)
        onImpact(
          groundingImpactStrength(speedBeforeContact, ship.maxSpeed),
          groundingHitstop(speedBeforeContact, ship.maxSpeed),
        );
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
      if (d > 0.1) advanceUnderwayTime(dt);
      ship.x = nx;
      ship.y = ny;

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
        // The hazard jolts the view itself; add a beat of hit-stop.
        onImpact(0, 0.09);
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
          onImpact(0, 0.06);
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
      // The camera leads the bow and swings into turns (see cameraFeel).
      const lead = followCamera(
        dt > 0 ? normalizeAngle(ship.angle - headingBefore) / dt : 0,
        dt,
      );
      camera.x += (ship.x + lead.x - camera.x) * Math.min(1, dt * 4.5);
      camera.y += (ship.y + lead.y - camera.y) * Math.min(1, dt * 4.5);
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
    if (!session.nearPort && !session.nearExplorationSite) {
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
          session.nearDiscovery = site;
        }
      }
    }
    return "sailing";
  }

  return { advance };
}
