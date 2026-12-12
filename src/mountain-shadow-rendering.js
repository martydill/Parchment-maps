import {
  mountainShadowBlend,
  mountainShadowSun,
  SHADOW_PHASES,
} from "./core/mountain-shadows.js";
import { nearestWrapped } from "./core/math.js";
import { MAP_TILT_COS } from "./core/projection.js";
import { sceneLighting } from "./core/lighting.js";
import { createWorldLayerCache } from "./world-layer-cache.js";

// Shared sun buckets hold mountain penumbras and glazes together.
// Local half-resolution plates avoid terrain paths and gradients per frame.
export function createMountainShadowRendering({
  world,
  lands,
  terrainPlans,
  ports,
}) {
  const plates = lands.map((land, index) => {
    // Every shade is clipped to the island, so the plate needs no skirt.
    const margin = 4;
    const left = Math.min(...land.poly.map((p) => p[0])) - margin;
    const top = Math.min(...land.poly.map((p) => p[1])) - margin;
    const width = Math.max(...land.poly.map((p) => p[0])) - left + margin;
    const height = Math.max(...land.poly.map((p) => p[1])) - top + margin;
    // Only the bounds are needed up front. Each sun-phase plate is painted
    // the first time its island is on screen in that light, so startup and
    // memory no longer pay for every island in the world.
    const paintBucket = (bucketIndex) => {
      const phase = SHADOW_PHASES[bucketIndex];
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(width * 0.5);
      canvas.height = Math.ceil(height * 0.5);
      const c = canvas.getContext("2d");
      c.scale(0.5, 0.5);
      c.translate(-left, -top);
      const sun = mountainShadowSun(phase);
      const light = sceneLighting(phase);
      const polygon = () => {
        c.beginPath();
        land.poly.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
      };
      c.save();
      polygon();
      c.clip();
      const terrain = terrainPlans.get(index);
      const peaks = terrain.ranges.flatMap((range) => range.peaks);
      for (const peak of [...terrain.hills, ...peaks]) {
        for (const spread of [1.18, 1, 0.82]) {
          const length = peak.size * sun.length * spread;
          c.beginPath();
          c.moveTo(peak.x - peak.size * spread, peak.y + 3);
          c.lineTo(peak.x + sun.x * length, peak.y + sun.y * length);
          c.lineTo(peak.x + peak.size * spread, peak.y + 3);
          c.closePath();
          const wash = c.createLinearGradient(
            peak.x,
            peak.y,
            peak.x + sun.x * length,
            peak.y + sun.y * length,
          );
          wash.addColorStop(0, "rgba(35,39,48,.17)");
          wash.addColorStop(1, "rgba(35,39,48,0)");
          c.fillStyle = wash;
          c.fill();
        }
      }
      // Glazes follow the same sun as the cast shadows, lifting exposed
      // mountain planes and cooling their receding sides over the chart ink.
      for (const peak of peaks) {
        for (const side of [-1, 1]) {
          const direct = Math.max(
            0,
            side * light.sunDirection.x * 0.8 + light.sunDirection.z * 0.35,
          );
          c.beginPath();
          c.moveTo(peak.x - peak.size * 0.08, peak.y - peak.size);
          c.lineTo(peak.x + side * peak.size, peak.y + peak.size * 0.58);
          c.lineTo(peak.x, peak.y + peak.size * 0.4);
          c.closePath();
          c.fillStyle =
            direct > 0.3
              ? `rgba(255,190,105,${direct * (0.08 + light.dusk * 0.2)})`
              : `rgba(33,49,79,${(1 - direct) * (0.09 + light.dusk * 0.12)})`;
          c.fill();
        }
      }
      c.restore();
      // Keep port lettering and harbor art legible beneath the cached shade.
      c.globalCompositeOperation = "destination-out";
      c.fillStyle = "#000000";
      for (const port of ports) {
        c.beginPath();
        c.ellipse(
          nearestWrapped(port.x, left + width / 2, world.w),
          port.y,
          60,
          45,
          0,
          0,
          Math.PI * 2,
        );
        c.fill();
      }
      return canvas;
    };
    const buckets = new Array(SHADOW_PHASES.length).fill(null);
    const bucket = (index) => (buckets[index] ??= paintBucket(index));
    return { left, top, width, height, bucket };
  });
  // Plates (and the world copy of each) that reach into a view.
  function visiblePlates(camera, vw, vh) {
    const halfW = vw / (2 * camera.zoom),
      halfH = vh / (2 * camera.zoom * MAP_TILT_COS);
    const visible = [];
    for (const plate of plates) {
      if (
        plate.top + plate.height < camera.y - halfH ||
        plate.top > camera.y + halfH
      )
        continue;
      const first = Math.ceil(
        (camera.x - halfW - plate.left - plate.width) / world.w,
      );
      const last = Math.floor((camera.x + halfW - plate.left) / world.w);
      for (let copy = first; copy <= last; copy++)
        visible.push({ plate, x: plate.left + copy * world.w });
    }
    return visible;
  }
  // The plates change only with the sun, so their overlapping composites are
  // kept in one padded image that pans with the chart. The crossfade between
  // sun buckets steps in 1/128 of the shade, far below a visible change.
  const cache = createWorldLayerCache({ padding: 128 });
  return {
    draw(c, { camera, vw, vh, lighting }) {
      const blend = mountainShadowBlend(
        lighting.time,
        lighting.daylight,
        lighting.storm,
      )
        .map(({ bucket, alpha }) => ({
          bucket,
          alpha: Math.round(alpha * 128) / 128,
        }))
        .filter(({ alpha }) => alpha > 0.001);
      if (!blend.length || !visiblePlates(camera, vw, vh).length) return;
      cache.draw(c, {
        zoom: camera.zoom,
        vw,
        vh,
        // Plates are baked at half world resolution; CSS pixels suffice.
        resolution: 1,
        key: blend.map(({ bucket, alpha }) => `${bucket}:${alpha}`).join(":"),
        paint: (layer, view) => {
          const alpha = layer.globalAlpha;
          for (const { plate, x } of visiblePlates(camera, view.vw, view.vh))
            for (const sample of blend) {
              layer.globalAlpha = alpha * sample.alpha;
              layer.drawImage(
                plate.bucket(sample.bucket),
                x,
                plate.top,
                plate.width,
                plate.height,
              );
            }
          layer.globalAlpha = alpha;
        },
      });
    },
  };
}
