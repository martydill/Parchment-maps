import { normalizeAngle } from "./math.js";

// Helping a captain follow a plotted course: plain words for the turn the
// helm needs, and a harbor pilot who takes her out of port along the course
// after "Cast off" until the captain takes the wheel.

// Within this many degrees of the course the ship is on it.
export const ON_COURSE_DEGREES = 12;
const EASE_DEGREES = 45;
const TURN_DEGREES = 135;

/**
 * Which way and how hard to turn from `heading` to `course` (radians, with
 * angles growing clockwise on screen, so a positive turn is to the right).
 */
export function helmAdvice(heading, course) {
  const raw = Number(course) - Number(heading);
  // An infinite angle would never normalize; a missing one gives no advice.
  if (!Number.isFinite(raw))
    return { side: 0, offBy: 0, onCourse: false, text: "" };
  const diff = normalizeAngle(raw);
  const offBy = Math.round(Math.abs((diff * 180) / Math.PI));
  if (offBy <= ON_COURSE_DEGREES)
    return {
      side: 0,
      offBy,
      onCourse: true,
      text: "on course, hold her steady",
    };
  const side = diff > 0 ? 1 : -1;
  const way = side > 0 ? "right" : "left";
  const text =
    offBy <= EASE_DEGREES
      ? `ease ${way}`
      : offBy <= TURN_DEGREES
        ? `turn ${way}`
        : `come about, hard ${way}`;
  return { side, offBy, onCourse: false, text };
}

// The pilot holds the helm this long at most, and lets go once the ship has
// cleared the harbor mouth.
export const PILOT_SECONDS = 15;
export const PILOT_CLEAR_DISTANCE = 900;
// Half sail: brisk enough to feel under way, gentle enough to correct.
export const PILOT_POWER = 0.7;

export function createHarborPilot(x, y) {
  return {
    remaining: PILOT_SECONDS,
    fromX: Number(x) || 0,
    fromY: Number(y) || 0,
  };
}

/**
 * One step of the harbor pilot. The captain's own helm always wins and
 * dismisses the pilot; so does losing the course. On a short passage the
 * pilot may reach the destination's roads (`arrived`) before letting go, and
 * hands over there, so she can lose way and moor rather than circle the
 * harbor under sail. Clear of the harbor, the pilot hands over only with the
 * bow on course (`shipAngle`), never in the middle of a turn, unless time
 * runs out. Returns the input to sail with and the pilot that remains (null
 * once dismissed or done), with `released` naming why the pilot let go.
 */
export function pilotStep(
  pilot,
  playerInput,
  { heading, shipAngle = heading, distance = 0, dt = 0, arrived = false },
) {
  if (!pilot) return { pilot: null, input: playerInput, released: null };
  if (playerInput?.active)
    return { pilot: null, input: playerInput, released: "captain" };
  if (arrived) return { pilot: null, input: playerInput, released: "arrived" };
  if (!Number.isFinite(heading))
    return { pilot: null, input: playerInput, released: "course" };
  const remaining = pilot.remaining - Math.max(0, Number(dt) || 0);
  const lined = helmAdvice(shipAngle, heading).onCourse;
  if (remaining <= 0 || (distance >= PILOT_CLEAR_DISTANCE && lined))
    return { pilot: null, input: playerInput, released: "clear" };
  return {
    pilot: { ...pilot, remaining },
    input: {
      ...playerInput,
      active: true,
      desiredAngle: heading,
      power: PILOT_POWER,
      keyboardActive: false,
    },
    released: null,
  };
}
