// The world chart keeps the world's true proportions. At zoom 1 it is
// fitted to the panel's height; a panel narrower than the world (a phone held
// upright) shows a window onto the horizontally wrapping world that the
// captain can pan, and a wider panel frames the whole world with margins
// either side. Because the world wraps east to west, a framed chart is turned
// so `center` (the ship's longitude) sits mid-frame rather than wherever the
// sheet's seam happens to fall.
//
// Zooming in (up to CHART_MAX_ZOOM) enlarges the sheet past the panel: it
// then pans both across the wrapping world and, within the world's top and
// bottom edges, `panY` pixels down it.
export const CHART_MAX_ZOOM = 4;
export const CHART_ZOOM_STEP = 1.25;

export function clampChartZoom(zoom) {
  const value = Number(zoom);
  return Number.isFinite(value)
    ? Math.min(CHART_MAX_ZOOM, Math.max(1, value))
    : 1;
}

export function chartViewport({
  viewWidth,
  viewHeight,
  world,
  pan = null,
  panY = 0,
  center = null,
  zoom = 1,
}) {
  const width = Math.max(1, Number(viewWidth) || 1);
  const height = Math.max(1, Number(viewHeight) || 1);
  const zoomed = clampChartZoom(zoom);
  const scale = (height / world.h) * zoomed;
  const sheetWidth = world.w * scale;
  const sheetHeight = world.h * scale;
  const pannable = sheetWidth > width + 0.5;
  const maxPanY = Math.max(0, sheetHeight - height);
  // Screen x of the frame's left edge, and of the sheet's left edge: the
  // negated pan (wrapped into one sheet width) when pannable, otherwise the
  // frame turned to bring `center` to its middle.
  const frameX = pannable ? 0 : (width - sheetWidth) / 2;
  const turn =
    pannable || !Number.isFinite(Number(center)) || center === null
      ? 0
      : wrapPan(Number(center) * scale - sheetWidth / 2, sheetWidth);
  return {
    width,
    height,
    scale,
    zoom: zoomed,
    sheetWidth,
    sheetHeight,
    pannable,
    maxPanY,
    frameX,
    frameWidth: pannable ? width : sheetWidth,
    originX: pannable ? -wrapPan(Number(pan) || 0, sheetWidth) : frameX - turn,
    originY: -Math.min(maxPanY, Math.max(0, Number(panY) || 0)),
  };
}

export function wrapPan(pan, sheetWidth) {
  if (!(sheetWidth > 0)) return 0;
  return ((pan % sheetWidth) + sheetWidth) % sheetWidth;
}

// The pan that puts a world x at the middle of the view.
export function centeredPan(worldX, view) {
  return wrapPan(worldX * view.scale - view.width / 2, view.sheetWidth);
}

// Screen x positions of every copy of a world x that falls within the view
// (plus a margin), so markers near the wrap seam appear on both edges. A
// framed chart keeps its markers inside the frame.
export function chartScreenXs(worldX, view, margin = 0) {
  const base = view.originX + worldX * view.scale;
  const copies = [-1, 0, 1].map((copy) => base + copy * view.sheetWidth);
  if (view.pannable)
    return copies.filter((x) => x >= -margin && x <= view.width + margin);
  // The frame holds exactly one sheet width: one copy of every point.
  return copies.filter(
    (x) => x >= view.frameX && x < view.frameX + view.frameWidth,
  );
}

// The world point under a screen position, or null outside the chart.
export function chartPointToWorld(screenX, screenY, view, world) {
  if (
    !view.pannable &&
    (screenX < view.frameX || screenX > view.frameX + view.frameWidth)
  )
    return null;
  if (screenY < 0 || screenY > view.height) return null;
  const x = (screenX - view.originX) / view.scale;
  const y = (screenY - (view.originY || 0)) / view.scale;
  return { x: ((x % world.w) + world.w) % world.w, y };
}

// The zoom and pans that keep the world point under a screen anchor (the
// pointer, or a pinch's midpoint) in place while the chart zooms by
// `factor`. A chart zoomed back out to fit its panel's width returns to
// its framed, ship-centred view (pan null).
export function zoomChartAt({ view, world, factor, anchorX, anchorY }) {
  const zoom = clampChartZoom(view.zoom * factor);
  const before = {
    x: (anchorX - view.originX) / view.scale,
    y: (anchorY - (view.originY || 0)) / view.scale,
  };
  const next = chartViewport({
    viewWidth: view.width,
    viewHeight: view.height,
    world,
    zoom,
  });
  return {
    zoom,
    pan: next.pannable
      ? wrapPan(before.x * next.scale - anchorX, next.sheetWidth)
      : null,
    panY: Math.min(next.maxPanY, Math.max(0, before.y * next.scale - anchorY)),
  };
}

// The zoom and pans that frame a region of the world (the charted harbors
// and the ship) with a margin, so a phone's chart opens on the waters the
// captain knows rather than on a mostly blank sheet. The region is given by
// its centre and extent; `width` may wrap the seam.
export function frameChartRegion({
  viewWidth,
  viewHeight,
  world,
  centerX,
  centerY,
  width,
  height,
  margin = 0.15,
}) {
  const base = chartViewport({ viewWidth, viewHeight, world });
  const fit = Math.min(
    base.width / Math.max(1, width * base.scale * (1 + margin * 2)),
    base.height / Math.max(1, height * base.scale * (1 + margin * 2)),
  );
  const zoom = clampChartZoom(fit);
  const view = chartViewport({ viewWidth, viewHeight, world, zoom });
  return {
    zoom,
    pan: view.pannable ? centeredPan(centerX, view) : null,
    panY: Math.min(
      view.maxPanY,
      Math.max(0, centerY * view.scale - view.height / 2),
    ),
  };
}

// The stretch of sheet in view around sheet x, for a view `viewWidth` wide
// panned `pan` pixels into a sheet `sheetWidth` wide that repeats at its seam.
// A point outside the view gets the whole sheet.
export function visibleSheetBounds(x, pan, viewWidth, sheetWidth, height) {
  for (const start of [pan, pan - sheetWidth])
    if (x >= start && x <= start + viewWidth)
      return { x: start, width: viewWidth, height };
  return { width: sheetWidth, height };
}

// The narrowest stretch of the wrapping world holding every x: its centre
// and width. The widest gap between neighbouring points (counting the gap
// across the seam) is the stretch left out.
export function wrappedExtent(xs, worldWidth) {
  const points = xs
    .filter(Number.isFinite)
    .map((x) => ((x % worldWidth) + worldWidth) % worldWidth)
    .sort((a, b) => a - b);
  if (!points.length) return null;
  let gap = points[0] + worldWidth - points.at(-1);
  let start = points[0];
  for (let i = 1; i < points.length; i++) {
    const between = points[i] - points[i - 1];
    if (between > gap) {
      gap = between;
      start = points[i];
    }
  }
  const width = worldWidth - gap;
  return { center: (start + width / 2) % worldWidth, width };
}
