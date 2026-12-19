import { normalizeAngle } from "./math.js";

// Helping a captain follow a plotted course: plain words for the turn the
// helm needs. The captain always steers; nothing sails the ship for her.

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
