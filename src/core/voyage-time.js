export const SAILING_SECONDS_PER_DAY = 12;
export const BASELINE_WORLD_SPEED = 175;
export const ESTIMATED_CRUISE_SPEED_FACTOR = 0.5;

export function estimateVoyageDays(
  distance,
  {
    maxSpeed = BASELINE_WORLD_SPEED,
    daysMultiplier = 1,
    speedMultiplier = 1,
    cruiseSpeedFactor = ESTIMATED_CRUISE_SPEED_FACTOR,
  } = {},
) {
  const effectiveSpeed =
    Math.max(1, Number(maxSpeed) || BASELINE_WORLD_SPEED) *
    Math.max(0.1, Number(speedMultiplier) || 1) *
    Math.max(0.1, Number(cruiseSpeedFactor) || ESTIMATED_CRUISE_SPEED_FACTOR);
  const realSeconds = Math.max(0, Number(distance) || 0) / effectiveSpeed;
  return Math.max(
    1,
    Math.ceil(
      (realSeconds / SAILING_SECONDS_PER_DAY) *
        Math.max(0.1, Number(daysMultiplier) || 1),
    ),
  );
}

// Physics stays stable at steps up to MAX_SIMULATION_STEP seconds. A slow
// frame is split into equal steps rather than clamped, so a game running at
// 8 FPS keeps real-time pace instead of slowing down; very long pauses (a
// backgrounded tab) advance at most MAX_FRAME_SECONDS.
export const MAX_SIMULATION_STEP = 0.05;
export const MAX_FRAME_SECONDS = 0.25;

export function frameSubsteps(
  seconds,
  maxStep = MAX_SIMULATION_STEP,
  maxFrame = MAX_FRAME_SECONDS,
) {
  const total = Math.min(maxFrame, Math.max(0, Number(seconds) || 0));
  if (total === 0) return [0];
  const count = Math.ceil(total / maxStep - 1e-9);
  return Array.from({ length: count }, () => total / count);
}
