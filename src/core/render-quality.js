const PIXEL_BUDGET = 5_000_000;

// The animated map may render below CSS resolution on slower devices. HUD
// text stays native DOM; the backing store also stays bounded on large displays.
export function renderPixelRatio(
  width,
  height,
  devicePixelRatio = 1,
  quality = 1,
) {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    return 1;
  const device = Number.isFinite(devicePixelRatio)
    ? Math.max(1, Math.min(2, devicePixelRatio))
    : 1;
  const scale = Number.isFinite(quality)
    ? Math.max(0.5, Math.min(1, quality))
    : 1;
  return Math.min(device, Math.sqrt(PIXEL_BUDGET / (width * height))) * scale;
}

// Sample real frame intervals, including GPU/compositor waits. A single save
// or a suspended tab must not lower quality, and recovery is deliberately slow
// so changing weather cannot repeatedly resize the canvas.
export function createRenderQuality() {
  let quality = 1;
  let elapsed = 0;
  let frames = 0;
  let healthyTime = 0;
  let longestFrame = 0;
  return {
    get quality() {
      return quality;
    },
    reset() {
      elapsed = 0;
      frames = 0;
      healthyTime = 0;
      longestFrame = 0;
    },
    sample(frameMs) {
      if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 1000) {
        this.reset();
        return false;
      }
      elapsed += frameMs;
      frames++;
      longestFrame = Math.max(longestFrame, frameMs);
      if (elapsed < 1000 || frames < 2) return false;
      // Discard one isolated hitch, but retain a sustained low frame rate.
      const average = (elapsed - longestFrame) / (frames - 1);
      const previous = quality;
      if (average > 18.5) {
        quality = Math.max(0.5, quality * 0.85);
        healthyTime = 0;
      } else if (average <= 17.5) {
        healthyTime += elapsed;
        if (healthyTime >= 10000) {
          quality = Math.min(1, quality / 0.85);
          healthyTime = 0;
        }
      } else healthyTime = 0;
      elapsed = 0;
      frames = 0;
      longestFrame = 0;
      return previous !== quality;
    },
  };
}

// Soft atmospheric motion can update less often than controls and vessels.
// A changed reveal, viewport, projection, or camera jump must redraw at once.
// `drift` names inputs that change a little on most frames (daylight, storm,
// roughness, wind). While the clock runs the interval refresh already picks
// them up, so they must not force extra redraws; on a frozen clock (reduced
// motion) nothing else would refresh the layer, so a change redraws at once.
//
// `phase` (0 or 1) staggers layers that share an interval. Left alone, every
// 30 Hz layer refreshes on the same display frame at 60 Hz, so frames alternate
// between all of them and none of them: the heavy frame misses its deadline
// while the light one idles. When about two frames arrive per interval (48 to
// 66 FPS for 30 Hz layers) and each carries a running `tick` (one per rendered
// frame), a phased layer whose refresh falls due only because time passed
// refreshes on ticks of its own parity instead, still once per two frames.
// Other frame rates, frames without a tick, and real changes keep the behavior
// above.
export function createRenderCadence(
  interval = 1000 / 30,
  tolerance = 2,
  phase = null,
) {
  let previous = null;
  let lastCall = null;
  // Smoothed frame interval: render timestamps jitter by milliseconds, which
  // must not flip a 60 FPS display in and out of the phased band.
  let pace = null;
  return {
    // Forgets the last image; the observed frame pacing still holds.
    reset() {
      previous = null;
    },
    shouldRender(time, frame) {
      const gap = lastCall === null ? NaN : time - lastCall;
      lastCall = time;
      if (gap > 0 && gap < 1000)
        pace = pace === null ? gap : pace + (gap - pace) * 0.25;
      const steady =
        previous &&
        time >= previous.time &&
        frame.key === previous.key &&
        frame.width === previous.width &&
        frame.height === previous.height &&
        Math.abs(frame.x - previous.x) <= tolerance &&
        Math.abs(frame.y - previous.y) <= tolerance;
      const elapsed = steady ? time - previous.time : 0;
      if (
        steady &&
        phase !== null &&
        Number.isInteger(frame.tick) &&
        gap > 0 &&
        pace >= interval * 0.45 &&
        pace <= interval * 0.625
      ) {
        // Allow a quarter interval early so the matching tick two frames on
        // is never missed through timestamp jitter; never lag past 1.6x.
        if (
          elapsed < interval * 1.6 &&
          (elapsed < interval * 0.75 || ((frame.tick % 2) + 2) % 2 !== phase)
        )
          return false;
      } else if (
        steady &&
        elapsed < interval &&
        (time !== previous.time || frame.drift === previous.drift)
      )
        return false;
      previous = { ...frame, time };
      return true;
    },
  };
}
