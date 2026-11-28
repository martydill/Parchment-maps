import { clamp, normalizeAngle } from "./math.js";

// Presentation-only hull attitude: how far a vessel leans into its turn, how
// far it lists away from a beam wind, and how its bow lifts or digs as it
// gathers and sheds way. Never persisted; frame rate never changes the pose.
export const MAX_TURN_HEEL = 0.16;
export const MAX_WIND_HEEL = 0.07;
export const MAX_SURGE_PITCH = 0.05;
const HEEL_FREQUENCY = 3.4;
const PITCH_FREQUENCY = 4.2;

// Exact critically damped step, as the sail cloth uses: no overshoot, no
// dependence on how the elapsed time was sliced into frames.
function dampedStep(value, velocity, target, frequency, dt) {
  const decay = Math.exp(-frequency * dt);
  const offset = value - target;
  const impulse = velocity + frequency * offset;
  return {
    value: target + (offset + impulse * dt) * decay,
    velocity: (velocity - frequency * impulse * dt) * decay,
  };
}

// The swell runs downwind. A hull heading into or away from it pitches more;
// one taking it on the beam rolls more. Multipliers keep the base motion's
// character and only redistribute it between the two axes.
export function swellResponse(angle = 0, windAngle = 0) {
  const relative = windAngle - angle;
  const along = Math.abs(Math.cos(relative));
  const beam = Math.abs(Math.sin(relative));
  return { pitch: 0.6 + along * 0.8, roll: 0.6 + beam * 0.8 };
}

export function attitudeTargets({
  turnRate = 0,
  acceleration = 0,
  speed = 0,
  angle = 0,
  windAngle = 0,
  windStrength = 0,
  anchored = false,
} = {}) {
  const underway = anchored ? 0 : clamp(speed / 150, 0, 1);
  // Positive roll dips the starboard rail; a starboard turn increases the
  // heading angle, so the hull leans into the turn like a carving keel.
  const turn = clamp(turnRate * underway * 0.45, -1, 1) * MAX_TURN_HEEL;
  // A beam wind presses the sails and lists the hull to leeward.
  const wind =
    Math.sin(windAngle - angle) *
    clamp(windStrength / 0.22, 0, 1) *
    (anchored ? 0.25 : 0.4 + underway * 0.6) *
    MAX_WIND_HEEL;
  // Gathering way lifts the bow (negative pitch); shedding it digs in.
  const surge =
    -clamp(acceleration / 120, -1, 1) * MAX_SURGE_PITCH * (anchored ? 0 : 1);
  return {
    heel: clamp(turn + wind, -MAX_TURN_HEEL - MAX_WIND_HEEL, 0.23),
    pitch: surge,
  };
}

export function updateHullAttitude(
  previous,
  {
    time = 0,
    angle = 0,
    speed = 0,
    windAngle = 0,
    windStrength = 0,
    anchored = false,
    reducedMotion = false,
  } = {},
) {
  const swell = swellResponse(angle, windAngle);
  const dt = previous ? time - previous.time : 0;
  if (reducedMotion)
    return {
      time,
      angle,
      speed,
      heel: 0,
      heelVelocity: 0,
      pitch: 0,
      pitchVelocity: 0,
      swellPitch: 1,
      swellRoll: 1,
    };
  // First sight, a paused clock running backwards, or a long stall: start at
  // the steady pose for the current wind rather than snapping through a turn.
  if (!previous || !(dt > 0) || dt > 1) {
    const target = attitudeTargets({
      speed,
      angle,
      windAngle,
      windStrength,
      anchored,
    });
    return {
      time,
      angle,
      speed,
      heel: target.heel,
      heelVelocity: 0,
      pitch: 0,
      pitchVelocity: 0,
      swellPitch: swell.pitch,
      swellRoll: swell.roll,
    };
  }
  const target = attitudeTargets({
    turnRate: normalizeAngle(angle - previous.angle) / dt,
    acceleration: (speed - previous.speed) / dt,
    speed,
    angle,
    windAngle,
    windStrength,
    anchored,
  });
  const heel = dampedStep(
    previous.heel,
    previous.heelVelocity,
    target.heel,
    HEEL_FREQUENCY,
    dt,
  );
  const pitch = dampedStep(
    previous.pitch,
    previous.pitchVelocity,
    target.pitch,
    PITCH_FREQUENCY,
    dt,
  );
  return {
    time,
    angle,
    speed,
    heel: heel.value,
    heelVelocity: heel.velocity,
    pitch: pitch.value,
    pitchVelocity: pitch.velocity,
    swellPitch: swell.pitch,
    swellRoll: swell.roll,
  };
}

// Fold the attitude into a sampled swell motion without mutating either.
export function applyHullAttitude(motion, attitude) {
  if (!attitude) return motion;
  return {
    ...motion,
    roll: motion.roll * attitude.swellRoll + attitude.heel,
    pitch: motion.pitch * attitude.swellPitch + attitude.pitch,
  };
}
