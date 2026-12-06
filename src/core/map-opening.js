import { smoothstep } from "./math.js";

export const MAP_OPENING_DURATION = 2400;

// The opening cinematic plays once per browser; later visits go straight to
// the chart once it is drawn.
export const MAP_OPENING_SEEN_KEY = "parchment-maps-intro-seen";
export const MAP_OPENING_SEEN = "1";

export function shouldPlayMapOpening(storedValue, { automation = false } = {}) {
  return !automation && storedValue !== MAP_OPENING_SEEN;
}
const TIMELINE_DURATION = 3000;

// The weighted roll and camera move overlap. Material wear fades only during
// the final handoff, so zooming early does not wash out the old parchment.
// Everything is derived from elapsed time so dropped frames cannot hold up play.
export function mapOpeningFrame(elapsed, reducedMotion = false) {
  const time =
    Math.max(0, elapsed) * (TIMELINE_DURATION / MAP_OPENING_DURATION);
  const unroll = smoothstep(0, 1, (time - 150) / 1850);
  const approach = smoothstep(0, 1, (time - 550) / (TIMELINE_DURATION - 550));
  const handoff = smoothstep(0, 1, (time - 2100) / (TIMELINE_DURATION - 2100));
  const settle = Math.sin(unroll * Math.PI * 3) * (1 - unroll) * 0.008;
  const complete = reducedMotion || time >= TIMELINE_DURATION;
  if (complete)
    return {
      complete: true,
      unroll: 1,
      approach: 1,
      handoff: 1,
      scale: 1,
      tilt: 0,
      rotation: 0,
      lift: 0,
      curl: 0,
    };

  return {
    complete: false,
    unroll,
    approach,
    handoff,
    scale: 0.78 + approach * 0.22,
    tilt: (0.12 + settle) * (1 - approach),
    rotation: (-0.025 + unroll * 0.012) * (1 - approach),
    lift: (Math.sin(unroll * Math.PI) * 10 + settle * 180) * (1 - approach),
    curl: (1 - handoff) * (0.06 - unroll * 0.036),
  };
}
