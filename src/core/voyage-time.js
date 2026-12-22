// The calendar and the sun share one clock. A day is six watches: three run
// from dawn to dusk and three from dusk to dawn, so the day number turns over
// at sunrise and a full day and night lasts 72 seconds of sailing.
//
// The economy, crew and voyage formulas were tuned when a day lasted one
// 12-second watch. Voyage costs are still measured in watches, and the
// world's rate processes (markets, spoilage) still run once per watch, so
// lengthening the day keeps the game's pace per minute of play.
export const WATCH_SECONDS = 12;
export const WATCHES_PER_DAY = 6;
export const SAILING_SECONDS_PER_DAY = WATCH_SECONDS * WATCHES_PER_DAY;

// Day counts and once-a-day amounts that are not reckoned in watches were
// tuned when a day was two watches. DAY_SCALE is how many of those days fit in
// one of today's, so the helpers below keep their pace per minute of play.
const TUNED_WATCHES_PER_DAY = 2;
export const DAY_SCALE = WATCHES_PER_DAY / TUNED_WATCHES_PER_DAY;

// A span tuned in two-watch days, as whole calendar days (at least one).
export function tunedDays(days) {
  return Math.max(1, Math.round((Number(days) || 0) / DAY_SCALE));
}

// A once-a-day amount tuned for two-watch days, for one of today's days.
export function dailyAmount(amount) {
  return Math.round((Number(amount) || 0) * DAY_SCALE);
}
const BASELINE_WORLD_SPEED = 175;
const ESTIMATED_CRUISE_SPEED_FACTOR = 0.5;
// Time of day (0 = midnight, 0.25 = sunrise) at which a calendar day begins.
export const DAY_START_TIME = 0.25;

function estimatedSailingSeconds(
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
  return (
    (Math.max(0, Number(distance) || 0) / effectiveSpeed) *
    Math.max(0.1, Number(daysMultiplier) || 1)
  );
}

// Watches a passage is expected to take; voyage wages, provisions, wear and
// crew workload are charged per watch.
export function estimateVoyageWatches(distance, options = {}) {
  return Math.max(
    1,
    Math.ceil(estimatedSailingSeconds(distance, options) / WATCH_SECONDS),
  );
}

// Calendar days a passage is expected to take, for deadlines and estimates
// shown to the player.
export function estimateVoyageDays(distance, options = {}) {
  return Math.max(
    1,
    Math.ceil(
      estimatedSailingSeconds(distance, options) / SAILING_SECONDS_PER_DAY,
    ),
  );
}

export function watchesToDays(watches) {
  return Math.max(
    1,
    Math.ceil(Math.max(0, Number(watches) || 0) / WATCHES_PER_DAY),
  );
}

function wrapUnit(value) {
  return ((value % 1) + 1) % 1;
}

// The sun's position follows the calendar exactly.
export function clockTimeOfDay(watch = 0, progress = 0) {
  const elapsed =
    (Math.max(0, Math.floor(Number(watch) || 0)) % WATCHES_PER_DAY) +
    Math.min(1, Math.max(0, Number(progress) || 0));
  return wrapUnit(DAY_START_TIME + elapsed / WATCHES_PER_DAY);
}

// Place a saved time of day on the clock (used for saves made before the
// calendar and the sun were joined).
export function clockFromTimeOfDay(timeOfDay) {
  const time = Number.isFinite(Number(timeOfDay)) ? Number(timeOfDay) : 0.5;
  const elapsed = wrapUnit(time - DAY_START_TIME) * WATCHES_PER_DAY;
  const watch = Math.min(WATCHES_PER_DAY - 1, Math.floor(elapsed));
  return { watch, progress: elapsed - watch, watches: WATCHES_PER_DAY };
}

// A clock records how many watches its day held. One saved before the day
// grew to six watches (or with no record) is placed again by its time of day,
// so the sun stays where the captain left it.
export function normalizeClock(value) {
  const watch = Math.floor(Number(value?.watch));
  const progress = Number(value?.progress);
  if (
    value?.watches !== WATCHES_PER_DAY ||
    !Number.isInteger(watch) ||
    watch < 0 ||
    watch >= WATCHES_PER_DAY ||
    !Number.isFinite(progress) ||
    progress < 0 ||
    progress >= 1
  )
    return clockFromTimeOfDay(value?.timeOfDay);
  return { watch, progress, watches: WATCHES_PER_DAY };
}

// Advance the clock by simulated seconds. Returns the boundaries crossed in
// order: "watch" ends a watch within the day, "dawn" ends the last night watch
// and begins the next calendar day.
export function advanceClock(clock, seconds) {
  let { watch, progress } = normalizeClock(clock);
  progress += Math.max(0, Number(seconds) || 0) / WATCH_SECONDS;
  const boundaries = [];
  while (progress >= 1) {
    progress -= 1;
    watch += 1;
    if (watch >= WATCHES_PER_DAY) {
      watch = 0;
      boundaries.push("dawn");
    } else boundaries.push("watch");
  }
  return { watch, progress, watches: WATCHES_PER_DAY, boundaries };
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

// "1 day" or "3 days", for passage estimates and deadlines.
export function dayCount(days) {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

// A passage's length as a captain reckons it: in watches while it is
// shorter than a day ("2 watches"), in whole days beyond ("2 days").
export function passageLength(watches) {
  const count = Math.max(1, Math.ceil(Number(watches) || 0));
  if (count < WATCHES_PER_DAY)
    return `${count} ${count === 1 ? "watch" : "watches"}`;
  return dayCount(Math.round(count / WATCHES_PER_DAY));
}

// The calendar day a passage of `watches` ends on, sailing from where the
// clock stands today. The day turns over at dawn, at the first watch, so a
// short hop begun in the morning lands the same day.
export function arrivalDayAfter(day, clock, watches) {
  const today = Math.max(1, Math.floor(Number(day) || 1));
  const elapsed =
    Math.min(
      WATCHES_PER_DAY - 1,
      Math.max(0, Math.floor(Number(clock?.watch) || 0)),
    ) + Math.min(1, Math.max(0, Number(clock?.progress) || 0));
  const span = Math.max(0, Number(watches) || 0);
  return today + Math.floor((elapsed + span) / WATCHES_PER_DAY);
}
