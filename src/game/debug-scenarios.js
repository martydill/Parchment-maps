// Developer scenarios behind the debug menu: the scene overrides (weather,
// storm stage, time of day, season, damage, pause) and staging a raider or
// sea creature beside the ship. Only reached while debug tools are on.
import {
  DEBUG_DAMAGE_PRESETS,
  debugWeatherPatterns,
} from "../data/debug-presets.js";
import { creatureEncounter } from "../core/encounters.js";
import { routePlanEffects } from "../core/operations.js";
import { segmentClear } from "../core/navfield.js";
import { stormArcForStage } from "../core/storm-arc.js";
import { sampleWeatherFront } from "../core/weather.js";

// Where a staged encounter may appear: open water with room for a hull,
// nearest first, then any open point.
const STAGING_RINGS = [
  [85, "spawn"],
  [120, "spawn"],
  [55, "spawn"],
  [85, "open"],
  [55, "open"],
  [25, "open"],
];

export function createDebugScenarios(ctx) {
  const {
    encounters,
    game,
    operationalShipStats,
    raiderEncounter,
    raiderOpenWater,
    raiderSpawnWater,
    seaField,
    session,
    ship,
    startEncounterIntro,
  } = ctx;

  /** Applies the debug menu's choices to the scene. */
  function applyDebugSettings(settings) {
    const pattern = debugWeatherPatterns.find(
      (weather) => weather.name === settings.weather,
    );
    session.debugWeather = pattern
      ? { ...pattern, front: sampleWeatherFront([pattern], 0) }
      : null;
    session.debugStormArc =
      settings.arc === "auto" ? null : stormArcForStage(settings.arc);
    session.debugTimeOfDay =
      settings.time === "auto" ? null : Number(settings.time);
    session.debugSeasonDay =
      settings.season === "auto" ? null : Number(settings.season);
    session.debugDamagePreset = DEBUG_DAMAGE_PRESETS[settings.damage] ?? null;
    session.debugPaused = settings.paused;
  }

  /** Clears every scene override. */
  function resetDebugScene() {
    session.debugWeather = null;
    session.debugTimeOfDay = null;
    session.debugStormArc = null;
    session.debugSeasonDay = null;
    session.debugDamagePreset = null;
    session.debugPaused = false;
  }

  // Search from the ship's unwrapped longitude and keep the subject on open
  // water with a clear line of sight, including beside a harbor or map seam.
  function stagingPoint() {
    const water = { spawn: raiderSpawnWater, open: raiderOpenWater };
    for (const [distance, kind] of STAGING_RINGS)
      for (let step = 0; step < 16; step++) {
        const angle = ship.angle + (step * Math.PI) / 8;
        const x = ship.x + Math.cos(angle) * distance;
        const y = ship.y + Math.sin(angle) * distance;
        if (water[kind](x, y) && segmentClear(seaField, ship.x, ship.y, x, y))
          return { x, y };
      }
    return { x: ship.x, y: ship.y };
  }

  function debugEncounterSubject(kind, target, strength) {
    if (kind === "raider")
      return {
        ...raiderEncounter({ ...target, seed: 333, attackStrength: strength }),
        attackStrength: strength,
        angle: Math.atan2(ship.y - target.y, ship.x - target.x),
        seed: 333,
        vesselClass: strength > 1 ? "brig" : "cutter",
      };
    return {
      ...creatureEncounter(2, [target.x, target.y], { rise: 1 }),
      scale: 1.4,
    };
  }

  /**
   * Stages a raider or creature beside the ship and plays its encounter;
   * a raider staged for combat then opens the flee, parley and fight
   * choices. `beforeIntro` runs once the encounter is sure to be staged.
   * Returns whether it was.
   */
  function runDebugEncounter(
    kind,
    { startCombat = false, strength = 1, beforeIntro = () => {} } = {},
  ) {
    if (
      encounters.active ||
      session.pendingEncounterCombat ||
      session.pendingCombat
    )
      return false;
    const target = stagingPoint();
    const subject = debugEncounterSubject(kind, target, strength);
    beforeIntro();
    // Stage the camera safely even while paused or docked; combat still uses
    // the normal resolution and save flow after the cinematic finishes.
    if (
      !startEncounterIntro({ ...subject, id: `debug:${kind}`, preview: true })
    )
      return false;
    if (startCombat && kind === "raider") {
      const stats = operationalShipStats();
      stats.defense += routePlanEffects(game.operations.routePlan).defenseBonus;
      game.seaRaid.raider = { ...subject, ...target, mode: "chase" };
      session.pendingEncounterCombat = {
        encounter: {
          encountered: true,
          attackStrength: strength,
          seed: subject.seed,
        },
        stats,
      };
    }
    return true;
  }

  return {
    applyDebugSettings,
    debugEncounterSubject,
    resetDebugScene,
    runDebugEncounter,
    stagingPoint,
  };
}
