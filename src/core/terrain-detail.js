// Illustration geometry lives in unwrapped island coordinates, just like the
// geographic terrain. None of this detail changes navigation or saved state.
export function terrainDetailRasterScale(
  area,
  pixelBudget = 8_000_000,
  maxScale = 1.5,
) {
  if (area <= 0 || pixelBudget <= 0 || maxScale <= 0) return 0;
  // Two detail layers share the budget. Leave room for rounding canvas edges.
  return Math.min(maxScale, Math.sqrt(pixelBudget / (area * 2)) * 0.99);
}

export function terrainDetailLevels(zoom, detail = 1) {
  const smooth = (start, end) => {
    const t = Math.max(0, Math.min(1, (zoom - start) / (end - start)));
    return t * t * (3 - 2 * t);
  };
  const quality = Math.max(0, Math.min(1, detail));
  return {
    sculpting: smooth(0.72, 1.16) * quality,
    engraving: smooth(1.02, 1.48) * quality * quality,
  };
}

export function createTerrainDetailReveal() {
  let previousTime = null;
  let levels = { sculpting: 0, engraving: 0 };
  return {
    update(zoom, detail, time, reducedMotion = false) {
      const target = terrainDetailLevels(zoom, detail);
      const blend =
        previousTime === null || reducedMotion
          ? 1
          : 1 - Math.exp(-Math.max(0, time - previousTime) / 110);
      previousTime = time;
      levels = {
        sculpting:
          levels.sculpting + (target.sculpting - levels.sculpting) * blend,
        engraving:
          levels.engraving + (target.engraving - levels.engraving) * blend,
      };
      return levels;
    },
  };
}

export function sculptedRidgeLayers({ a, b, width }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  return [0.6, 0.25, -0.15].map((offset, index) => {
    const height = width * (0.6 + index * 0.3);
    const spine = [0, 0.22, 0.48, 0.73, 1].map((t, step) => ({
      x: a.x + dx * t + nx * width * offset,
      y: a.y + dy * t + ny * width * offset - height * (step % 2 ? 0.65 : 1),
    }));
    const foot = [...spine].reverse().map((point, step) => ({
      x: point.x - nx * width * 0.5,
      y: point.y + height + width * (0.45 + (step % 2) * 0.12),
    }));
    return { spine, foot, height };
  });
}
