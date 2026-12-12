// Turns crisp painted chart art into a loose watercolour wash, in place, on an
// RGBA pixel buffer: ink softens to sepia, pigment blooms outward toward the
// lower right, wet edges pool darker, the paper grain shows, and pale washes go
// translucent so the chart beneath reads through them.

const SEPIA = [120, 88, 60];

function luminance(r, g, b) {
  return (0.3 * r + 0.59 * g + 0.11 * b) / 255;
}

// Two passes of a premultiplied box blur in each direction approximate a
// Gaussian without darkening the transparent fringe.
function boxBlur(source, width, height, radius) {
  const r = Math.max(0, Math.round(radius));
  if (!r) return Float32Array.from(source);
  let a = Float32Array.from(source);
  let b = new Float32Array(source.length);
  const span = r * 2 + 1;
  // A single pass keeps fine detail crisp when only a hint of softening is due.
  const passes = radius < 1.5 ? 1 : 2;
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let k = 0; k < 4; k++) {
        let sum = 0;
        for (let x = -r; x <= r; x++)
          sum += a[(row + Math.min(width - 1, Math.max(0, x))) * 4 + k];
        for (let x = 0; x < width; x++) {
          b[(row + x) * 4 + k] = sum / span;
          const out = Math.max(0, x - r);
          const next = Math.min(width - 1, x + r + 1);
          sum += a[(row + next) * 4 + k] - a[(row + out) * 4 + k];
        }
      }
    }
    for (let x = 0; x < width; x++) {
      for (let k = 0; k < 4; k++) {
        let sum = 0;
        for (let y = -r; y <= r; y++)
          sum += b[(Math.min(height - 1, Math.max(0, y)) * width + x) * 4 + k];
        for (let y = 0; y < height; y++) {
          a[(y * width + x) * 4 + k] = sum / span;
          const out = Math.max(0, y - r);
          const next = Math.min(height - 1, y + r + 1);
          sum += b[(next * width + x) * 4 + k] - b[(out * width + x) * 4 + k];
        }
      }
    }
  }
  return a;
}

// Desaturate and brighten a premultiplied layer, then scale its opacity.
function tone(layer, saturation, brightness, opacity) {
  for (let i = 0; i < layer.length; i += 4) {
    const r = layer[i],
      g = layer[i + 1],
      b = layer[i + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    layer[i] = Math.min(layer[i + 3], (l + (r - l) * saturation) * brightness);
    layer[i + 1] = Math.min(
      layer[i + 3],
      (l + (g - l) * saturation) * brightness,
    );
    layer[i + 2] = Math.min(
      layer[i + 3],
      (l + (b - l) * saturation) * brightness,
    );
    for (let k = 0; k < 4; k++) layer[i + k] *= opacity;
  }
}

export function washWatercolor(
  data,
  width,
  height,
  { unit = 1, seed = 7 } = {},
) {
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (!(w > 0 && h > 0) || data.length < w * h * 4) return data;
  const scale = Math.max(0.5, unit);
  // Work only on the painted area plus the reach of the bloom.
  let left = w,
    right = -1,
    top = h,
    bottom = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3]) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
  if (right < 0) return data;
  const margin = Math.ceil(scale * 6) + 2;
  left = Math.max(0, left - margin);
  top = Math.max(0, top - margin);
  right = Math.min(w - 1, right + margin);
  bottom = Math.min(h - 1, bottom + margin);
  const rw = right - left + 1;
  const rh = bottom - top + 1;
  const region = new Uint8ClampedArray(rw * rh * 4);
  for (let y = 0; y < rh; y++)
    region.set(
      data.subarray(
        ((top + y) * w + left) * 4,
        ((top + y) * w + right + 1) * 4,
      ),
      y * rw * 4,
    );
  washRegion(region, rw, rh, scale, seed);
  for (let y = 0; y < rh; y++)
    data.set(
      region.subarray(y * rw * 4, (y + 1) * rw * 4),
      ((top + y) * w + left) * 4,
    );
  return data;
}

function washRegion(data, w, h, scale, seed) {
  // Premultiplied copy, with dark ink softened toward sepia pencil.
  const art = new Float32Array(w * h * 4);
  for (let i = 0; i < art.length; i += 4) {
    let alpha = data[i + 3] / 255;
    if (!alpha) continue;
    let r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const l = luminance(r, g, b);
    if (l < 0.3) {
      const k = (0.3 - l) / 0.3;
      r += (SEPIA[0] - r) * k;
      g += (SEPIA[1] - g) * k;
      b += (SEPIA[2] - b) * k;
      alpha *= 1 - k * 0.35;
    }
    art[i] = r * alpha;
    art[i + 1] = g * alpha;
    art[i + 2] = b * alpha;
    art[i + 3] = alpha * 255;
  }

  // A wide, pale, offset bloom of pigment under a lightly softened body.
  const bloom = boxBlur(art, w, h, scale * 1.8);
  tone(bloom, 0.7, 1.1, 0.6);
  const body = boxBlur(art, w, h, scale * 0.45);
  tone(body, 0.65, 1.08, 0.9);
  const dx = Math.round(scale * 0.9);
  const dy = Math.round(scale * 0.6);
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const sx = x - dx,
        sy = y - dy;
      const j = sx >= 0 && sy >= 0 ? (sy * w + sx) * 4 : -1;
      const keep = 1 - body[i + 3] / 255;
      for (let k = 0; k < 4; k++)
        out[i + k] = body[i + k] + (j >= 0 ? bloom[j + k] * keep : 0);
    }

  // Wet edges, paper grain, and translucent pale washes.
  const reach = Math.max(1, Math.round(scale * 0.8));
  let state = Math.max(1, Math.floor(seed) % 2147483647);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const alpha = out[i + 3];
      if (alpha < 0.5) {
        data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 0;
        continue;
      }
      state = (state * 16807) % 2147483647;
      const grain = 0.9 + (state / 2147483647) * 0.14;
      const neighbour = Math.min(
        x >= reach ? out[i - reach * 4 + 3] : 0,
        x + reach < w ? out[i + reach * 4 + 3] : 0,
        y >= reach ? out[i - reach * w * 4 + 3] : 0,
        y + reach < h ? out[i + reach * w * 4 + 3] : 0,
      );
      const rim = alpha > 60 && neighbour < alpha * 0.55 ? 0.82 : 1;
      const r = Math.min(255, ((out[i] * 255) / alpha) * grain * rim);
      const g = Math.min(255, ((out[i + 1] * 255) / alpha) * grain * rim);
      const b = Math.min(255, ((out[i + 2] * 255) / alpha) * grain * rim);
      const pale = Math.max(0, luminance(r, g, b) - 0.5);
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = alpha * (0.92 - pale * 0.7);
    }
}
