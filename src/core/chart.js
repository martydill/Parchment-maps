// The world chart keeps the world's true proportions. It is fitted to the
// panel's height; a panel narrower than the world (a phone held upright)
// shows a window onto the horizontally wrapping world that the captain can
// pan, and a wider panel frames the whole world with margins either side.
// Because the world wraps east to west, a framed chart is turned so `center`
// (the ship's longitude) sits mid-frame rather than wherever the sheet's
// seam happens to fall.
export function chartViewport({
  viewWidth,
  viewHeight,
  world,
  pan = null,
  center = null,
}) {
  const width = Math.max(1, Number(viewWidth) || 1);
  const height = Math.max(1, Number(viewHeight) || 1);
  const scale = height / world.h;
  const sheetWidth = world.w * scale;
  const pannable = sheetWidth > width + 0.5;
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
    sheetWidth,
    pannable,
    frameX,
    frameWidth: pannable ? width : sheetWidth,
    originX: pannable ? -wrapPan(Number(pan) || 0, sheetWidth) : frameX - turn,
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
  return { x: ((x % world.w) + world.w) % world.w, y: screenY / view.scale };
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
