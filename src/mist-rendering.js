import { MAP_TILT_COS } from "./core/projection.js";

// The banks only translate: keep a padded screen-sized image and move it until
// the viewport reaches its edge. This also follows the camera while sailing.
// `scale` paints the image at the resolution of the surface it is composited
// into (the fog canvas is a fraction of CSS size), so soft banks are never
// painted at full resolution only to be shrunk again on every fog refresh.
export function createMistRendering(worldWidth, stamp) {
  const layer = document.createElement("canvas");
  const context = layer.getContext("2d");
  const padding = 128;
  let cachedX = NaN;
  let cachedY = NaN;
  let cachedZoom = NaN;
  let cachedScale = NaN;
  let version = 0;

  // Rebuilds the cached banks when needed and returns where the layer sits,
  // in viewport CSS pixels. `version` changes whenever the layer is repainted.
  function prepare({ camera, vw, vh, time, scale = 1 }) {
    const z = camera.zoom;
    const centerX = camera.x - time * 0.003;
    const centerY = camera.y;
    const width = Math.ceil((vw + padding * 2) * scale);
    const height = Math.ceil((vh + padding * 2) * scale);
    if (
      layer.width !== width ||
      layer.height !== height ||
      cachedZoom !== z ||
      cachedScale !== scale ||
      Math.abs(centerX - cachedX) * z > padding ||
      Math.abs(centerY - cachedY) * z * MAP_TILT_COS > padding
    ) {
      layer.width = width;
      layer.height = height;
      cachedX = centerX;
      cachedY = centerY;
      cachedZoom = z;
      cachedScale = scale;
      version++;
      context.setTransform(
        z * scale,
        0,
        0,
        z * MAP_TILT_COS * scale,
        width / 2 - centerX * z * scale,
        height / 2 - centerY * z * MAP_TILT_COS * scale,
      );
      const halfW = width / (2 * z * scale);
      const halfH = height / (2 * z * MAP_TILT_COS * scale);
      const columns = Math.ceil(worldWidth / 240);
      const spacing = worldWidth / columns;
      const left = Math.floor((centerX - halfW - 325) / spacing);
      const right = Math.ceil((centerX + halfW + 325) / spacing);
      const top = Math.floor((centerY - halfH - 140) / 160);
      const bottom = Math.ceil((centerY + halfH + 140) / 160);
      for (let row = top; row <= bottom; row++) {
        for (let column = left; column <= right; column++) {
          const phase =
            (((column % columns) + columns) % columns) * 2.4 + row * 1.7;
          const x = column * spacing + Math.sin(row * 4.1) * 65;
          const y = row * 160 + Math.sin(phase) * 45;
          if (
            Math.abs(x - centerX) > halfW + 260 ||
            Math.abs(y - centerY) > halfH + 95
          )
            continue;
          context.globalAlpha = 0.38 + Math.sin(phase) * 0.15;
          context.drawImage(stamp, x - 260, y - 95, 520, 190);
        }
      }
    }
    if (scale === 1)
      return {
        layer,
        version,
        x: (cachedX - centerX) * z - padding,
        y: (cachedY - centerY) * z * MAP_TILT_COS - padding,
        width: layer.width,
        height: layer.height,
      };
    // The layer's center stays on the cached bank center; rounding its
    // size up to whole pixels must not shift the banks.
    return {
      layer,
      version,
      x: vw / 2 + (cachedX - centerX) * z - width / (2 * scale),
      y: vh / 2 + (cachedY - centerY) * z * MAP_TILT_COS - height / (2 * scale),
      width: width / scale,
      height: height / scale,
    };
  }

  return {
    prepare,
    draw(c, options) {
      const placed = prepare(options);
      if ((options.scale ?? 1) === 1)
        c.drawImage(placed.layer, placed.x, placed.y);
      else
        c.drawImage(
          placed.layer,
          placed.x,
          placed.y,
          placed.width,
          placed.height,
        );
    },
  };
}
