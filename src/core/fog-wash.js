// Colour stops of the exploration haze that covers unsurveyed water. Both the
// Canvas 2D fog and the experimental WebGL fog read these, so the two paths
// tint the haze identically. `daylight` runs 0..1; `season` carries the
// seasonal blend weights `autumn` and `snow` (missing weights count as 0).

const STOPS = [
  { offset: 0, base: [104, 111, 99], sun: [99, 87, 61], alpha: 0.86 },
  { offset: 0.55, base: [118, 119, 99], sun: [95, 81, 62], alpha: 0.85 },
  { offset: 1, base: [95, 103, 88], sun: [98, 81, 58], alpha: 0.86 },
];

export function fogWashStops(daylight, season = {}) {
  const sun = Number.isFinite(daylight) ? daylight : 0;
  const autumn = season.autumn || 0;
  const snow = season.snow || 0;
  return STOPS.map(({ offset, base, sun: lift, alpha }) => ({
    offset,
    r: base[0] + sun * lift[0] + autumn * 8 - snow * 8,
    g: base[1] + sun * lift[1] + snow * 9,
    b: base[2] + sun * lift[2] + snow * 43 - autumn * 12,
    a: alpha - sun * 0.07,
  }));
}

// CSS colour for a stop, as Canvas gradients take it.
export function fogWashColor({ r, g, b, a }) {
  return `rgba(${r},${g},${b},${a})`;
}
