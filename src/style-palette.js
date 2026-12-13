// Build once at renderer initialization; lookups only round and index, so they
// never allocate a color string. Include both opacity endpoints.
export function createAlphaPalette(rgb, minAlpha, maxAlpha, buckets = 20) {
  const last = buckets - 1;
  const scale = last / (maxAlpha - minAlpha);
  const styles = Array.from(
    { length: buckets },
    (_, index) =>
      `rgba(${rgb},${minAlpha + (index / last) * (maxAlpha - minAlpha)})`,
  );
  const style = (alpha) =>
    styles[Math.max(0, Math.min(last, Math.round((alpha - minAlpha) * scale)))];
  // Opacity below this rounds to a bucket that paints nothing, so a caller
  // can leave such a mark out of its path instead of stroking it invisibly.
  // A palette whose lowest bucket is visible has no such opacity.
  style.visibleFrom =
    minAlpha > 0
      ? -Infinity
      : minAlpha + (Math.floor(-minAlpha * scale) + 0.5) / scale;
  return style;
}
