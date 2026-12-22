import { SCENARIO_LAW_COST } from "../core/merchant-scenario.js";
import { crewVoyageModifiers } from "../core/crew.js";
import { estimateVoyageReadiness } from "../core/operations.js";
import { eventTemplates } from "../data/world-events.js";
import { nextContractDestination } from "../core/contracts.js";
import {
  orientRoute as buildOrientedRoute,
  pathLength,
  routesFrom as findRoutesFrom,
} from "../core/routes.js";
import { ports } from "../world-data.js";
import { routeGuidance } from "../core/navigation.js";
import { crewWeeklyWage } from "../core/crew.js";
import { courseLegHazard } from "../core/maritime-hazards.js";
import { roughSeas, worldShoals } from "../world-data.js";

export function createRoutePlanning(ctx) {
  const {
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
  } = ctx;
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
    return `${ruler.name} holds the strongest bloc (${ruler.influence}%). Crises can shift the balance.`;
  }

  function canPassConvoyLaw() {
    return (
      session.currentPort &&
      session.currentPort.name === scenario().port &&
      game.completedContracts >= 3 &&
      game.milestone.shortageExploited &&
      guildStanding() >= SCENARIO_LAW_COST &&
      !game.laws.charter
    );
  }

  function orientRoute(route, origin, destination) {
    const originPort = getPortByName(origin);
    return buildOrientedRoute(
      route,
      origin,
      destination,
      originPort?.x,
      WORLD.w,
    );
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
    if (session.nearPort) return session.nearPort;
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

  // Stores and days for a passage of `distance` with this ship and crew,
  // under the chosen sailing plan unless another is named.
  function voyageEstimateFor(distance, routePlan = game.operations.routePlan) {
    const stats = operationalShipStats();
    const crew = crewVoyageModifiers(game.operations.crew);
    return estimateVoyageReadiness(
      distance,
      {
        ...stats,
        stormResistance: stats.stormResistance * crew.stormResistance,
        crewProvisionMultiplier: crew.provisionMultiplier,
      },
      routePlan,
    );
  }

  // How far the ship must sail from where she lies, along a plotted course.
  function courseDistanceFromShip(destination) {
    return (
      routeGuidance(
        planEstimateCourse({ x: ship.x, y: ship.y }, destination),
        WORLD.w,
      )?.distance ??
      wrappedDistance(ship.x, ship.y, destination.x, destination.y)
    );
  }

  // Days to reach a port from the harbor the ship is docked in, or from her
  // position at sea.
  function voyageDaysTo(destination) {
    return session.currentPort
      ? portVoyageEstimate(session.currentPort, destination).days
      : voyageEstimateFor(courseDistanceFromShip(destination)).days;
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
    const estimate = voyageEstimateFor(courseDistanceFromShip(destination));
    return {
      destination: name,
      provisions: estimate.provisionsNeeded,
      days: estimate.days,
      deadline: Number.isFinite(contract?.deadline) ? contract.deadline : null,
      day: game.day,
    };
  }

  function portVoyageEstimate(origin, destination, routePlan) {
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
      ...voyageEstimateFor(distance, routePlan),
      distance: Math.round(distance),
      direct,
    };
  }

  // The crew's next pay: what it costs and the day it falls due.
  function nextWages() {
    return {
      amount: crewWeeklyWage(game.operations.crew),
      day: game.operations.wagesDueDay,
    };
  }

  function routeGuidanceTo(destination) {
    return routeGuidance(planCourse(ship, destination), WORLD.w);
  }

  // The first charted shoal or squall on the leg the course card steers. A
  // calm first passage raises no squalls, so it warns of shoals alone.
  function courseLegHazardOn(bearing) {
    return courseLegHazard({
      position: ship,
      heading: bearing.angle,
      distance: bearing.distance,
      shoals: worldShoals,
      roughSeas: game.calmPassage ? [] : roughSeas,
      worldWidth: WORLD.w,
    });
  }

  return {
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
    voyageDaysTo,
  };
}
