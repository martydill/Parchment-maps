import { clamp } from "../core/math.js";
import {
  RIVAL_CAPTAINS,
  describeRivalActivity,
  recordPlayerCompetition,
  recordRivalDelivery,
  recordRivalSighting,
  rivalForMerchant,
  rivalShadowTarget,
} from "../core/rivals.js";
import {
  assignRoute,
  clearFleetRoute,
  fleetLayUpSale,
  loadDepartureCargo,
  resolveFleetArrival,
  resumeFleetShip,
  suggestRouteTemplates,
  updateFleetShip,
} from "../core/fleet.js";
import { fortuneStanding } from "../core/fortune.js";
import { goods, ports } from "../world-data.js";
import {
  merchantColors,
  merchantVesselClasses,
} from "../data/merchant-lanes.js";
import { merchantShipName } from "../names.js";
import { pathLength, pointAlongPath, unwrapPath } from "../core/routes.js";

export function createTraffic(ctx) {
  const {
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
    onFleetPurseChange,
    orientRoute,
    passagePlanner,
    pricingOptions,
    routesFrom,
    sellPriceFor,
    ship,
    visibility,
    wrapX,
  } = ctx;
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
    state.stock = clamp(state.stock - units, 0, 70);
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
    state.stock = clamp(state.stock + merchant.cargoUnits, 0, 70);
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
      state.stock = clamp(state.stock - units, 0, 70);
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
    if (!fleet || !Array.isArray(fleet.ships) || fleet.ships.length === 0)
      return;
    const ctx = fleetContext();
    const coinsBefore = game.coins;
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
    // Fleet vessels trade while the captain is docked, so their takings can
    // change what the harbor's purchases allow.
    if (game.coins !== coinsBefore) onFleetPurseChange();
  }

  // Routine deliveries, loads and light weather show in the fleet ledger's
  // tallies; only events worth a captain's attention reach the news.
  function reportFleetEvents(ship, events) {
    for (const event of events) {
      if (event.type === "delivery") {
        if (!event.significant) continue;
        const goodName = goods[event.key]?.name || event.key;
        addNews(
          "Fleet delivery",
          `${ship.name} delivered ${event.units} ${goodName} to ${event.port}.`,
        );
      } else if (event.type === "stores") {
        addNews(
          "Fleet vessel waiting",
          `${ship.name} waits in ${event.port}: her stores cost ${event.cost} crowns and the purse cannot pay.`,
        );
      } else if (event.type === "storm") {
        if (event.significant)
          addNews(
            "Fleet vessel storms",
            `${ship.name} rode out a storm${event.damage ? ` · ${event.damage} damage` : ""}.`,
          );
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
    if (Math.hypot(wx - ship.x, y - ship.y) > visibility.radius + 8)
      return false;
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

  return {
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
  };
}
