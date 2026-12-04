export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function wrap(value, size) {
  // Most callers pass coordinates already on the sheet. For them the general
  // formula reduces to (value + size) % size, and because that sum lies in
  // [size, 2 * size) the remainder is an exact subtraction. Rounding stays
  // bit-identical, so every world copy of a point still wraps to one value.
  if (value >= 0 && value < size) {
    const shifted = value + size;
    return shifted < size * 2 ? shifted - size : 0;
  }
  return ((value % size) + size) % size;
}

export function wrappedDelta(target, origin, size) {
  let delta = wrap(target, size) - wrap(origin, size);
  if (delta > size / 2) delta -= size;
  if (delta < -size / 2) delta += size;
  return delta;
}

export function nearestWrapped(value, reference, size) {
  return reference + wrappedDelta(value, reference, size);
}

export function wrappedDistance(x1, y1, x2, y2, width) {
  return Math.hypot(wrappedDelta(x1, x2, width), y1 - y2);
}

export function normalizeAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

// Non-finite input collapses to 0 so a bad intensity never poisons a blend.
export function clamp01(value) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

export function smoothstep(start, end, value) {
  const t = clamp01((value - start) / (end - start));
  return t * t * (3 - 2 * t);
}

// FNV-1a over UTF-16 code units: a stable 32-bit hash for seeding from text.
export function hashString(text) {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

// Linear congruential generator returning values in [0, 1).
export function lcgRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

// Mulberry32 generator returning values in [0, 1).
export function mulberry32(seed) {
  let t = seed + 0x6d2b79f5;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
