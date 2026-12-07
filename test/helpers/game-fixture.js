// Shared fixtures for tests of the src/game modules: a fresh campaign state
// plus the ship, sight and session objects app.js passes to every module.
import { createGameState } from "../../src/core/state.js";
import { HOME_PORT } from "../../src/world-data.js";

export const WORLD = Object.freeze({ w: 6000, h: 3000 });

export function createShip(overrides = {}) {
  return {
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
    ...overrides,
  };
}

export function createVisibility(overrides = {}) {
  return {
    eyeHeightM: 12,
    worldUnitsPerKm: 20,
    horizonKm: 3.57 * Math.sqrt(12),
    radius: 0,
    lastRadius: -1,
    ...overrides,
  };
}

/** Records every call made through the effects a module reports with. */
export function createEffects() {
  const log = { news: [], messages: [], cues: [], queued: [] };
  return {
    log,
    addNews: (title, body) => log.news.push({ title, body }),
    showMessage: (text, seconds) => log.messages.push({ text, seconds }),
    playCue: (name, options) => log.cues.push({ name, options }),
  };
}

export function createFixture(overrides = {}) {
  return {
    WORLD,
    game: createGameState(),
    ship: createShip(),
    visibility: createVisibility(),
    session: {},
    ...overrides,
  };
}
