import { ARC_STAGE_PHRASES } from "../data/labels.js";
import { clamp } from "../core/math.js";
import {
  currentAtPosition,
  roughSeaAtPosition,
} from "../core/maritime-hazards.js";
import {
  calmPassageWeather,
  localWeatherAtBearing,
  sampleWeatherFront,
  weatherProgress,
} from "../core/weather.js";
import { nightSightLimit, sceneLighting } from "../core/lighting.js";
import { roughSeas, weatherPatterns, worldCurrents } from "../world-data.js";
import {
  specialistExplorationBonus,
  specialistsAboard,
} from "../core/specialists.js";
import { stormArc } from "../core/storm-arc.js";

// Weather, sight and sea conditions around the ship, read from the campaign
// clock and the ship's position. Debug overrides on `session` (weather, time
// of day, storm arc) take precedence over the simulated values.
export function createConditions(ctx) {
  const { WORLD, game, session, ship, visibility } = ctx;
  // The sampled front is cached until the weather progress moves on.
  let weatherFrontProgress = -1;
  let weatherFront;

  function sceneTimeOfDay() {
    return session.debugTimeOfDay ?? game.timeOfDay;
  }

  // A new captain's opening passages keep fair weather from cast-off to
  // landfall; the flag is set when the ship leaves port, so the sky never
  // turns mid-passage.
  function getInterpolatedWeather() {
    if (session.debugWeather) return session.debugWeather;
    const weather = cycleWeather();
    return game.calmPassage ? calmPassageWeather(weather) : weather;
  }

  function cycleWeather() {
    const progress = weatherProgress(game.day, game.voyageDistance);
    if (progress !== weatherFrontProgress) {
      weatherFront = sampleWeatherFront(weatherPatterns, progress);
      weatherFrontProgress = progress;
    }
    const idx1 = Math.floor(progress) % weatherPatterns.length;
    const idx2 = (idx1 + 1) % weatherPatterns.length;
    const t = progress % 1;
    const smoothT = (1 - Math.cos(t * Math.PI)) / 2;

    const w1 = weatherPatterns[idx1];
    const w2 = weatherPatterns[idx2];

    return {
      name: t < 0.5 ? w1.name : w2.name,
      visibilityKm:
        w1.visibilityKm + (w2.visibilityKm - w1.visibilityKm) * smoothT,
      roughness: w1.roughness + (w2.roughness - w1.roughness) * smoothT,
      front: weatherFront,
    };
  }

  function setWeatherForDay() {
    const weather = getInterpolatedWeather();
    game.weatherName = weather.name;
    game.weatherVisibilityKm = weather.visibilityKm;
    visibility.lastRadius = -1;
  }

  function weatherInSeaZone(baseWeather, position = ship) {
    if (session.debugWeather || game.calmPassage) return baseWeather;
    const sea = roughSeaAtPosition(position, roughSeas, WORLD.w);
    if (!sea) return baseWeather;
    return {
      ...baseWeather,
      name: sea.exposure > 0.4 ? "Squall waters" : baseWeather.name,
      roughness: clamp(
        baseWeather.roughness + sea.exposure * sea.strength * 0.55,
        0,
        1,
      ),
      visibilityKm: Math.max(
        2,
        baseWeather.visibilityKm * (1 - sea.exposure * 0.55),
      ),
    };
  }

  function currentVisibilityKm(angle = ship.angle) {
    const weather = currentWeather(angle);
    return nightSightLimit(
      sceneLighting(sceneTimeOfDay(), weather.roughness, game.day),
      weather.visibilityKm,
    );
  }

  function currentWeather(angle = ship.angle) {
    if (session.debugWeather) return session.debugWeather;
    return localWeatherAtBearing({
      baseWeather: weatherInSeaZone(getInterpolatedWeather()),
      position: ship,
      angle,
      day: game.day,
      voyageDistance: game.voyageDistance,
      horizonKm: visibility.horizonKm,
    });
  }

  // The storm narrative arc: sky grades, swell, birds, crew, lightning cadence,
  // and the golden break with its rainbow. Derived purely from the weather
  // front, so it needs no state of its own.
  function currentStormArc() {
    if (session.debugStormArc) return session.debugStormArc;
    const weather = getInterpolatedWeather();
    return stormArc({ front: weather.front, roughness: weather.roughness });
  }

  function stormArcPhrase() {
    return ARC_STAGE_PHRASES[currentStormArc().stage] || "";
  }

  function seamanshipBonus() {
    return specialistExplorationBonus(specialistsAboard(game)) / 4;
  }

  function localCurrent(position = ship) {
    return currentAtPosition(position, worldCurrents, WORLD.w);
  }

  return {
    currentStormArc,
    currentVisibilityKm,
    currentWeather,
    getInterpolatedWeather,
    localCurrent,
    sceneTimeOfDay,
    seamanshipBonus,
    setWeatherForDay,
    stormArcPhrase,
    weatherInSeaZone,
  };
}
