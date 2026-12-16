import { visibilityRadiusByBearing } from "../core/weather.js";
import { nightSightLimit, sceneLighting } from "../core/lighting.js";
import { rayIntersectsBounds, raySegmentDistance } from "../core/geometry.js";

/**
 * What the lookout can see: the sight polygon cast from the ship, the terrain
 * polygon a little past the shore, and when they were last cast.
 */
export function createVisibilityState(overrides = {}) {
  return {
    eyeHeightM: 12,
    worldUnitsPerKm: 20,
    horizonKm: 3.57 * Math.sqrt(12),
    radius: 0,
    polygon: [],
    visualPolygon: [],
    visualTime: 0,
    terrainPolygon: [],
    nearShoreLandIndices: [],
    rays: 192,
    lastX: Infinity,
    lastY: Infinity,
    lastRadius: -1,
    revealCooldown: 0,
    ...overrides,
  };
}

export function createSight(ctx) {
  const {
    WORLD,
    currentVisibilityKm,
    game,
    getInterpolatedWeather,
    sceneTimeOfDay,
    ship,
    visibility,
    visibilityLandGeometry,
    weatherInSeaZone,
  } = ctx;
  function buildVisibilityPolygon(force = false) {
    const baseWeather = weatherInSeaZone(getInterpolatedWeather());
    const lighting = sceneLighting(
      sceneTimeOfDay(),
      baseWeather.roughness,
      game.day,
    );
    const radius = currentVisibilityKm() * visibility.worldUnitsPerKm;
    const moved = Math.hypot(
      ship.x - visibility.lastX,
      ship.y - visibility.lastY,
    );
    if (
      !force &&
      moved < 5 &&
      Math.abs(radius - visibility.lastRadius) < 0.5 &&
      visibility.polygon.length
    )
      return;
    visibility.radius = radius;
    visibility.polygon.length = 0;
    visibility.terrainPolygon.length = 0;
    const nearShoreLandIndices = new Set();
    let landInSight = false;
    const weatherRadiusAt = visibilityRadiusByBearing({
      baseWeather,
      position: ship,
      day: game.day,
      voyageDistance: game.voyageDistance,
      horizonKm: visibility.horizonKm,
      worldUnitsPerKm: visibility.worldUnitsPerKm,
    });
    for (let i = 0; i < visibility.rays; i++) {
      const a = (i / visibility.rays) * Math.PI * 2;
      const dx = Math.cos(a),
        dy = Math.sin(a);
      const weatherRadius = weatherRadiusAt(a);
      const localRadius =
        nightSightLimit(lighting, weatherRadius / visibility.worldUnitsPerKm) *
        visibility.worldUnitsPerKm;
      let hit = localRadius;
      let hitLandIndex = -1;
      for (const [landIndex, land] of visibilityLandGeometry.entries()) {
        const nearestOffset =
          Math.round((ship.x - land.center.x) / WORLD.w) * WORLD.w;
        for (const offset of [
          nearestOffset - WORLD.w,
          nearestOffset,
          nearestOffset + WORLD.w,
        ]) {
          if (
            !rayIntersectsBounds(
              ship.x - offset,
              ship.y,
              dx,
              dy,
              land.bounds,
              hit,
            )
          )
            continue;
          const poly = land.poly;
          for (let j = 0; j < poly.length; j++) {
            const a0 = poly[j],
              b0 = poly[(j + 1) % poly.length];
            const d = raySegmentDistance(
              ship.x,
              ship.y,
              dx,
              dy,
              a0[0] + offset,
              a0[1],
              b0[0] + offset,
              b0[1],
              hit,
            );
            if (d !== null && d < hit) {
              hit = d;
              hitLandIndex = landIndex;
            }
          }
        }
      }
      if (hitLandIndex >= 0) landInSight = true;
      const nearShore = hitLandIndex >= 0 && hit < 200;
      if (nearShore) nearShoreLandIndices.add(hitLandIndex);
      const visibleHit = Math.min(localRadius, hit + 5);
      const terrainHit = Math.min(localRadius, hit + (nearShore ? 170 : 5));
      visibility.polygon.push({
        x: ship.x + dx * visibleHit,
        y: ship.y + dy * visibleHit,
      });
      visibility.terrainPolygon.push({
        x: ship.x + dx * terrainHit,
        y: ship.y + dy * terrainHit,
      });
    }
    visibility.nearShoreLandIndices = [...nearShoreLandIndices];
    visibility.landInSight = landInSight;
    visibility.lastX = ship.x;
    visibility.lastY = ship.y;
    visibility.lastRadius = radius;
    visibility.revision = (visibility.revision || 0) + 1;
  }

  return { buildVisibilityPolygon };
}
