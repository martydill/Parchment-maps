// One-dimensional Gaussian blur taps for a separable GPU blur. Neighbouring
// texels are merged into one bilinear fetch ("linear sampling"), so a kernel
// of radius r needs about r / 2 fetches per side. CSS `blur(σpx)` uses σ as
// the standard deviation, so the same σ gives a matching softness.
//
// Returns `{ offsets, weights }` for one side plus the centre: offsets[0] is
// 0 and every other tap is applied at ±offset. Weights sum to 1 over the
// whole (mirrored) kernel. `maxTaps` bounds the array length for a shader
// with a fixed uniform array; the radius shrinks to fit when needed.

export function gaussianTaps(sigma, maxTaps = 16) {
  if (!Number.isFinite(sigma) || sigma <= 0)
    return { offsets: [0], weights: [1] };
  const limit = Math.max(1, Math.floor(maxTaps));
  const radius = Math.min(Math.ceil(sigma * 3), (limit - 1) * 2);
  const raw = [];
  for (let i = 0; i <= radius; i++)
    raw.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const total = raw.reduce((sum, w, i) => sum + (i === 0 ? w : 2 * w), 0);
  const offsets = [0];
  const weights = [raw[0] / total];
  for (let i = 1; i <= radius; i += 2) {
    const a = raw[i];
    const b = i + 1 <= radius ? raw[i + 1] : 0;
    const weight = a + b;
    // Gaussian weights are positive, so the merged weight never is zero.
    offsets.push((i * a + (i + 1) * b) / weight);
    weights.push(weight / total);
  }
  return { offsets, weights };
}
