// The sea a passage actually crossed. Wear is settled when the ship docks, so
// the weather is sampled along the way and averaged by distance: a passage
// through squalls that ends in a calm harbor still pays for the squalls, and a
// fair passage is not punished for a storm that breaks over the quay.

export function createVoyageWeather() {
  return { distance: 0, exposure: 0 };
}

function nonNegative(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

export function normalizeVoyageWeather(value) {
  if (!value || typeof value !== "object") return createVoyageWeather();
  return {
    distance: nonNegative(value.distance),
    exposure: nonNegative(value.exposure),
  };
}

// Add a stretch of sailing under weather of the given roughness.
export function recordVoyageWeather(state, distance, roughness) {
  const stretch = nonNegative(distance);
  if (!stretch) return state;
  state.distance += stretch;
  state.exposure += stretch * nonNegative(roughness);
  return state;
}

// The distance-weighted roughness of the passage so far. With no distance
// recorded (an older save, or a ship that has not yet moved) the caller's
// current weather stands in.
export function averageVoyageRoughness(state, fallback = 0) {
  const distance = nonNegative(state?.distance);
  if (!distance) return nonNegative(fallback);
  return nonNegative(state.exposure) / distance;
}
