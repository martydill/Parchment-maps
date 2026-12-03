// The world chart keeps the world's true proportions. It is fitted to the
// panel's height; a panel narrower than the world (a phone held upright)
// shows a window onto the horizontally wrapping world that the captain can
// pan, and a wider panel centers the whole world with margins either side.
export function chartViewport({ viewWidth, viewHeight, world, pan = null }) {
  const width = Math.max(1, Number(viewWidth) || 1);
  const height = Math.max(1, Number(viewHeight) || 1);
  const scale = height / world.h;
  const sheetWidth = world.w * scale;
  const pannable = sheetWidth > width + 0.5;
  return {
    width,
    height,
    scale,
    sheetWidth,
    pannable,
    // Screen x of the sheet's left edge: centered when the whole world fits,
    // otherwise the negated pan (wrapped into one sheet width).
    originX: pannable
      ? -wrapPan(Number(pan) || 0, sheetWidth)
      : (width - sheetWidth) / 2,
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
// (plus a margin), so markers near the wrap seam appear on both edges.
export function chartScreenXs(worldX, view, margin = 0) {
  const base = view.originX + worldX * view.scale;
  const copies = view.pannable ? [-1, 0, 1] : [0];
  return copies
    .map((copy) => base + copy * view.sheetWidth)
    .filter((x) => x >= -margin && x <= view.width + margin);
}

// The world point under a screen position, or null outside the chart.
export function chartPointToWorld(screenX, screenY, view, world) {
  const sheetX = screenX - view.originX;
  if (!view.pannable && (sheetX < 0 || sheetX > view.sheetWidth)) return null;
  if (screenY < 0 || screenY > view.height) return null;
  const x = sheetX / view.scale;
  return { x: ((x % world.w) + world.w) % world.w, y: screenY / view.scale };
}
