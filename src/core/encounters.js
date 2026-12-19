import { nearestWrapped, smoothstep } from "./math.js";

export const ENCOUNTER_DURATION = 2.6;

// Presentation state is deliberately transient: a save never resumes midway
// through a camera move, and the pursuit remains owned by the raider system.
// Raiders are the only subjects; sea creatures stay ambient scenery.
export function createEncounterState() {
  return { active: null, seen: new Set() };
}

export function beginEncounter(state, encounter, camera) {
  const preview = encounter.preview === true;
  if (
    encounter.kind !== "raider" ||
    !encounter.id ||
    !encounter.name ||
    ![encounter.x, encounter.y].every(Number.isFinite) ||
    (!preview && state.seen.has(encounter.id)) ||
    state.active
  )
    return false;
  state.active = { ...encounter, elapsed: 0, origin: { ...camera } };
  if (!preview) state.seen.add(encounter.id);
  return true;
}

export function encounterFrame(elapsed, reducedMotion = false) {
  const t = Math.max(0, elapsed);
  const duration = reducedMotion ? 0.9 : ENCOUNTER_DURATION;
  const complete = t >= duration;
  const entrance = reducedMotion ? 1 : smoothstep(0, 1, t / 0.25);
  const exit = smoothstep(0, 1, (t - (duration - 0.55)) / 0.55);
  // The camera stays on the raider through the end so the chase or the
  // combat dialog picks up where the title card leaves off.
  const focus = reducedMotion ? 0 : smoothstep(0, 1, t / 0.65);
  return {
    complete,
    bars: complete ? 0 : reducedMotion ? 1 : entrance * (1 - exit),
    banner: complete
      ? 0
      : reducedMotion
        ? 1
        : smoothstep(0, 1, (t - 0.12) / 0.3) * (1 - exit),
    focus,
    timeScale: reducedMotion || complete ? 1 : 1 - entrance * (1 - exit) * 0.88,
  };
}

export function advanceEncounter(state, dt, reducedMotion = false) {
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  if (!state.active) return encounterFrame(ENCOUNTER_DURATION);
  state.active.elapsed += step;
  const frame = encounterFrame(state.active.elapsed, reducedMotion);
  if (frame.complete) state.active = null;
  return frame;
}

// The camera pans to the sighting but keeps the captain's own zoom.
export function encounterCamera(active, frame, home, worldWidth) {
  const { origin } = active;
  const targetX = nearestWrapped(active.x, origin.x, worldWidth);
  return {
    x: origin.x + (targetX - origin.x) * frame.focus,
    y: origin.y + (active.y - origin.y) * frame.focus,
    zoom: home.zoom,
  };
}
