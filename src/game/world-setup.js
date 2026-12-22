// One-time construction of the seeded world: moving the authored world data
// onto the generated map, rasterizing the sea for course planning, and
// plotting the merchant lanes around the generated coastlines.
// Each step is separate so the caller can let the browser paint between them.
import { LAND_NAMES } from "../names.js";
import {
  createWrappedPolygonLookup,
  polygonCentroid,
} from "../core/geometry.js";
import {
  moveUnreachablePointsToOpenWater,
  separateWrappedPoints,
} from "../core/map-generation.js";
import {
  blockSeaEllipses,
  buildSeaField,
  findCoursePath,
  segmentClear,
} from "../core/navfield.js";
import { createCoursePlanner } from "../core/navigation.js";
import { createPassagePlanner } from "../core/passages.js";
import { generateWorldMap } from "../core/world-generation.js";
import {
  bioluminescentSeas,
  discoverySites,
  explorationSites,
  forests,
  HOME_PORT,
  lands,
  mountains,
  ports,
  roughSeas,
  seaRegionLabels,
  worldCurrents,
  worldMonsters,
  worldShoals,
} from "../world-data.js";

/**
 * Moves every authored world record (ports, sites, terrain, seas) onto the
 * map generated for `mapTransform`, in place.
 */
export function transformWorldData(mapTransform) {
  const width = mapTransform.width;
  const generated = generateWorldMap(lands, mapTransform, {
    anchorages: [
      {
        land: LAND_NAMES.orravelle,
        x: HOME_PORT.spawnX,
        y: HOME_PORT.spawnY,
        radius: 45,
      },
    ],
  });
  const mapPoint = generated.point;
  const mapRecord = (record, regionName) => {
    const mapped = mapPoint(record.x, record.y, regionName);
    record.x = mapped.x;
    record.y = mapped.y;
  };
  const mapTuple = (tuple, scaleSize = true) => {
    const mapped = mapPoint(tuple[0], tuple[1]);
    tuple[0] = mapped.x;
    tuple[1] = mapped.y;
    if (scaleSize && typeof tuple[2] === "number")
      tuple[2] = mapTransform.averageLength(tuple[2]);
  };

  lands.forEach((land, index) => {
    land.poly = generated.lands[index].poly;
  });
  // The coastlines are final from here on; index them once for the many
  // open-water probes that follow.
  const onLand = createWrappedPolygonLookup(
    lands.map((land) => land.poly),
    width,
  );
  const openWaterAt = (x, y) => !onLand(x, y);
  for (const port of ports) mapRecord(port, port.land);
  separateWrappedPoints(ports, {
    width: width,
    height: mapTransform.height,
    minDistance: 150,
    margin: 90,
    locked: (port) => port.home,
  });
  moveUnreachablePointsToOpenWater(ports, {
    isOpen: openWaterAt,
    width: width,
    maxReach: 70,
    searchRadius: 460,
    locked: (port) => port.home,
  });
  for (const site of discoverySites) mapRecord(site);
  for (const site of explorationSites) mapRecord(site, site.land);
  for (const tuple of forests) mapTuple(tuple);
  for (const tuple of mountains) mapTuple(tuple);
  for (const tuple of worldShoals) {
    mapTuple(tuple, false);
    tuple[2] = mapTransform.horizontalLength(tuple[2]);
    tuple[3] = mapTransform.verticalLength(tuple[3]);
  }
  for (const tuple of worldCurrents) mapTuple(tuple, false);
  for (const tuple of worldMonsters) mapTuple(tuple, false);
  for (const tuple of seaRegionLabels) {
    const mapped = mapPoint(tuple[1], tuple[2]);
    tuple[1] = mapped.x;
    tuple[2] = mapped.y;
  }
  for (const sea of roughSeas) {
    mapRecord(sea);
    sea.rx = mapTransform.horizontalLength(sea.rx);
    sea.ry = mapTransform.verticalLength(sea.ry);
  }
  for (const sea of bioluminescentSeas) {
    mapRecord(sea);
    sea.rx = mapTransform.horizontalLength(sea.rx);
    sea.ry = mapTransform.verticalLength(sea.ry);
  }
  const spawn = mapPoint(
    HOME_PORT.spawnX,
    HOME_PORT.spawnY,
    LAND_NAMES.orravelle,
  );
  mapRecord(HOME_PORT, LAND_NAMES.orravelle);
  HOME_PORT.spawnX = spawn.x;
  HOME_PORT.spawnY = spawn.y;
}

/**
 * Sea fields and planners. Lanes route around land only; player courses also
 * steer around charted shoals, and where shallows close the only passage the
 * land-only field still yields a course.
 */
export function buildNavigation({ lands, shoals, w, h }) {
  const seaField = buildSeaField(lands, { width: w, height: h });
  const courseField = () =>
    buildSeaField(lands, { width: w, height: h, conservative: true });
  const courseSeaField = blockSeaEllipses(courseField(), shoals);
  const courseLandField = courseField();
  return {
    seaField,
    passagePlanner: createPassagePlanner(seaField),
    planCourse: createCoursePlanner(courseSeaField, courseLandField),
    // Port-to-port estimates (the atlas, commissions, departure readiness)
    // plot the same course the chart steers, with a planner of their own so
    // they never evict the course the ship is following from its cache.
    planEstimateCourse: createCoursePlanner(courseSeaField, courseLandField),
  };
}

/**
 * Plots each lane's `points` from harbor to harbor around the generated
 * coastlines. `landCrossings` counts segments that still cross land, which
 * happens only when no course exists and the lane falls back to a straight
 * line.
 */
export function bakeMerchantLanes(lanes, ports, seaField) {
  const portsByName = new Map(ports.map((port) => [port.name, port]));
  for (const route of lanes) {
    const origin = portsByName.get(route.a);
    const destination = portsByName.get(route.b);
    const course = findCoursePath(seaField, origin, destination);
    route.points =
      course.length >= 2
        ? course
        : [
            [origin.x, origin.y],
            [destination.x, destination.y],
          ];
  }
  let landCrossings = 0;
  for (const route of lanes) {
    for (let i = 0; i + 1 < route.points.length; i += 1) {
      const [x1, y1] = route.points[i];
      const [x2, y2] = route.points[i + 1];
      if (!segmentClear(seaField, x1, y1, x2, y2)) landCrossings += 1;
    }
  }
  return { lanes, landCrossings };
}

/** Centroid and padded bounds for each coastline, for sight-ray tests. */
export function landSightGeometry(lands) {
  return lands.map(({ poly }) => {
    const xs = poly.map(([x]) => x);
    const ys = poly.map(([, y]) => y);
    return {
      poly,
      center: polygonCentroid(poly),
      // A small conservative margin keeps floating-point boundary hits in the
      // exact edge tests; these bounds only reject impossible intersections.
      bounds: {
        left: Math.min(...xs) - 1,
        right: Math.max(...xs) + 1,
        top: Math.min(...ys) - 1,
        bottom: Math.max(...ys) + 1,
      },
    };
  });
}
