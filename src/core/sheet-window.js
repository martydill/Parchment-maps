// The parts of the world chart's sheet that have to be painted for one view,
// so startup need not paint the whole world first. Coordinates are world
// units; `pixels` holds the sheet's size in pixels, and every edge sits on a
// whole sheet pixel, so parts painted at different times join without a seam.
import { MAP_TILT_COS } from "./projection.js";

function snap(value, scale, round) {
  return round(value * scale) / scale;
}

// What is left of a rectangle once another has been cut out of it.
function cutRect(rect, hole) {
  if (
    hole.left >= rect.right ||
    hole.right <= rect.left ||
    hole.top >= rect.bottom ||
    hole.bottom <= rect.top
  )
    return [rect];
  const top = Math.max(rect.top, hole.top);
  const bottom = Math.min(rect.bottom, hole.bottom);
  const pieces = [];
  if (rect.top < top) pieces.push({ ...rect, bottom: top });
  if (rect.bottom > bottom) pieces.push({ ...rect, top: bottom });
  if (rect.left < hole.left)
    pieces.push({ ...rect, top, bottom, right: hole.left });
  if (rect.right > hole.right)
    pieces.push({ ...rect, top, bottom, left: hole.right });
  return pieces;
}

/**
 * `view` is `{ x, y, halfWidth, halfHeight }`. Returns the rectangles of the
 * sheet it takes in, less those in `painted`: an empty list means that all of
 * the view is painted already. The world wraps east to west, so a view across
 * the seam becomes two rectangles.
 */
export function sheetRects(view, world, pixels, painted = []) {
  const scaleX = pixels.width / world.w;
  const scaleY = pixels.height / world.h;
  const top = Math.max(0, snap(view.y - view.halfHeight, scaleY, Math.floor));
  const bottom = Math.min(
    world.h,
    snap(view.y + view.halfHeight, scaleY, Math.ceil),
  );
  const centre = ((view.x % world.w) + world.w) % world.w;
  const left = snap(centre - view.halfWidth, scaleX, Math.floor);
  const right = snap(centre + view.halfWidth, scaleX, Math.ceil);
  let rects = [];
  if (right - left >= world.w) rects = [{ left: 0, right: world.w }];
  else
    for (const offset of [-world.w, 0, world.w]) {
      const from = Math.max(0, left + offset);
      const to = Math.min(world.w, right + offset);
      if (to > from) rects.push({ left: from, right: to });
    }
  if (bottom <= top) return [];
  rects = rects.map((rect) => ({ ...rect, top, bottom }));
  for (const hole of painted)
    rects = rects.flatMap((rect) => cutRect(rect, hole));
  return rects;
}

/**
 * Whether anything drawn within these bounds could show in one of `rects`.
 * Bounds may run past the seam, where the chart draws a second copy.
 */
export function touchesRects(rects, world, left, top, right, bottom) {
  return rects.some(
    (rect) =>
      bottom >= rect.top &&
      top <= rect.bottom &&
      [-world.w, 0, world.w].some(
        (offset) => right + offset >= rect.left && left + offset <= rect.right,
      ),
  );
}

/**
 * The waters a camera looks at, in world units, as `sheetRects` takes them.
 * `margin` widens the view on every side.
 */
export function chartView({ camera, vw, vh, zoom, margin = 0 }) {
  return {
    x: camera.x,
    y: camera.y,
    halfWidth: vw / (2 * zoom) + margin,
    halfHeight: vh / (2 * zoom * MAP_TILT_COS) + margin,
  };
}
