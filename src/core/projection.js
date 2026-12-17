// A shallow orthographic camera keeps the chart readable while revealing
// vertical terrain faces. The sea remains the z = 0 interaction plane.
const MAP_TILT = Math.PI / 7;
export const MAP_TILT_COS = Math.cos(MAP_TILT);
export const MAP_TILT_SIN = Math.sin(MAP_TILT);
export const MAP_TILT_TAN = Math.tan(MAP_TILT);

export function unprojectMapPoint(
  screenX,
  screenY,
  cameraX,
  cameraY,
  zoom,
  viewportWidth,
  viewportHeight,
) {
  return {
    x: (screenX - viewportWidth / 2) / zoom + cameraX,
    y: (screenY - viewportHeight / 2) / (zoom * MAP_TILT_COS) + cameraY,
  };
}

export function visibleWorldCopies(cameraX, viewportWidth, zoom, worldWidth) {
  if (zoom <= 0 || worldWidth <= 0 || viewportWidth <= 0) {
    const base =
      worldWidth > 0 ? Math.floor(cameraX / worldWidth) * worldWidth : 0;
    return [base];
  }
  const halfWidth = viewportWidth / (2 * zoom);
  const left = cameraX - halfWidth;
  const right = cameraX + halfWidth;
  const minCopy = Math.floor(left / worldWidth);
  const maxCopy = Math.ceil(right / worldWidth) - 1;
  const copies = [];
  for (let copy = minCopy; copy <= maxCopy; copy++) {
    copies.push(copy * worldWidth);
  }
  return copies;
}

// Rounds a screen coordinate in CSS pixels to the nearest whole device pixel.
// The world is drawn from a pixel-aligned origin, so as the camera drifts the
// whole chart moves in whole-pixel steps: cached lettering and coastlines stay
// in register, and type is rasterized the same way every frame instead of
// shimmering at a new sub-pixel phase.
export function alignToDevicePixel(value, pixelRatio) {
  if (!(pixelRatio > 0) || !Number.isFinite(value)) return value;
  return Math.round(value * pixelRatio) / pixelRatio;
}

// Where world point (0, 0) lands on screen for the sailing view, snapped to
// whole device pixels. `offsetX`/`offsetY` (such as a broadside shake) shift
// the view before it is snapped.
export function pixelAlignedMapOrigin(
  cameraX,
  cameraY,
  zoom,
  viewportWidth,
  viewportHeight,
  pixelRatio,
  offsetX = 0,
  offsetY = 0,
) {
  return {
    x: alignToDevicePixel(
      viewportWidth / 2 + offsetX - cameraX * zoom,
      pixelRatio,
    ),
    y: alignToDevicePixel(
      viewportHeight / 2 + offsetY - cameraY * zoom * MAP_TILT_COS,
      pixelRatio,
    ),
  };
}
