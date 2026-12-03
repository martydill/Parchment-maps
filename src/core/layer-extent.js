// Cached overlay layers are sized to the view, but their content is often a
// thin band (a surf line, a shoal) across it. A single bounding box of such a
// band is usually the whole layer, so content rectangles are rasterized into
// a coarse tile grid instead. Callers clip, composite, and blit only the
// covered tiles, merged into horizontal runs.
export function layerCoverage(
  rects,
  { anchorX, anchorY, scaleX, scaleY, width, height, pad = 0, tile = 32 },
) {
  if (
    !(scaleX > 0) ||
    !(scaleY > 0) ||
    !(width > 0) ||
    !(height > 0) ||
    !(tile >= 1) ||
    !Number.isFinite(anchorX) ||
    !Number.isFinite(anchorY)
  )
    return null;
  const cols = Math.ceil(width / tile);
  const rows = Math.ceil(height / tile);
  const grid = new Uint8Array(cols * rows);
  let covered = 0;
  for (const rect of rects) {
    if (!(rect.right > rect.left) || !(rect.bottom > rect.top)) continue;
    // One pixel of slack covers antialiasing at the edges.
    const x0 = width / 2 + (rect.left - pad - anchorX) * scaleX - 1;
    const x1 = width / 2 + (rect.right + pad - anchorX) * scaleX + 1;
    const y0 = height / 2 + (rect.top - pad - anchorY) * scaleY - 1;
    const y1 = height / 2 + (rect.bottom + pad - anchorY) * scaleY + 1;
    const c0 = Math.max(0, Math.floor(x0 / tile));
    const c1 = Math.min(cols - 1, Math.floor(x1 / tile));
    const r0 = Math.max(0, Math.floor(y0 / tile));
    const r1 = Math.min(rows - 1, Math.floor(y1 / tile));
    for (let row = r0; row <= r1; row++)
      for (let col = c0; col <= c1; col++) {
        const index = row * cols + col;
        if (!grid[index]) {
          grid[index] = 1;
          covered++;
        }
      }
  }
  if (!covered) return null;
  const runs = [];
  for (let row = 0; row < rows; row++) {
    let col = 0;
    while (col < cols) {
      if (!grid[row * cols + col]) {
        col++;
        continue;
      }
      const start = col;
      while (col < cols && grid[row * cols + col]) col++;
      const x = start * tile;
      const y = row * tile;
      runs.push({
        x,
        y,
        width: Math.min(width, col * tile) - x,
        height: Math.min(height, y + tile) - y,
      });
    }
  }
  const area = runs.reduce((sum, run) => sum + run.width * run.height, 0);
  return { runs, fraction: area / (width * height) };
}
