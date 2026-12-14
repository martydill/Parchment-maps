// The wind's slow wandering. It veers a little with time and with distance
// sailed, a little more at each change of watch, and its strength rises and
// falls over minutes rather than seconds, so a captain can set a course and
// trim for it.

// Radians the wind veers per second at sea, per world unit sailed, and at
// each change of watch.
export const WIND_VEER_PER_SECOND = 0.002;
export const WIND_VEER_PER_DISTANCE = 0.06 / 620;
export const WIND_VEER_PER_WATCH = 0.15;

export function windVeer(seconds = 0, distance = 0) {
  return (
    WIND_VEER_PER_SECOND * Math.max(0, Number(seconds) || 0) +
    WIND_VEER_PER_DISTANCE * Math.max(0, Number(distance) || 0)
  );
}

// World units sailed, and milliseconds elapsed, for the wind's strength to
// swing through one radian of its cycle.
export const WIND_GUST_DISTANCE = 900;
export const WIND_GUST_MS = 40000;

// Wind strength in the sailing model's units: 0.08 (light airs) to 0.22.
export function windStrengthAt({ day = 1, voyageDistance = 0, timeMs = 0 }) {
  const phase =
    ((Number(day) || 0) * 620 + (Number(voyageDistance) || 0)) /
      WIND_GUST_DISTANCE +
    (Number(timeMs) || 0) / WIND_GUST_MS;
  return 0.08 + (Math.sin(phase) + 1) * 0.07;
}
