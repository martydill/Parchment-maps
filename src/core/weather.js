import { WATCHES_PER_DAY } from "./voyage-time.js";
import { clamp, smoothstep } from "./math.js";

function angularDifference(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

export function weatherAppearance({
  name = "",
  roughness = 0,
  visibilityKm,
} = {}) {
  const lower = String(name).toLowerCase();
  const sea = Number.isFinite(roughness) ? roughness : 0;
  const storm = clamp((sea - 0.2) / 0.28, 0, 1);
  let nameFog = 0;
  if (/mist/.test(lower)) nameFog = 0.62;
  if (/fog/.test(lower)) nameFog = Math.max(nameFog, 0.82);
  if (/haze/.test(lower)) nameFog = Math.max(nameFog, 0.26);
  const visFog = Number.isFinite(visibilityKm)
    ? clamp((7.5 - visibilityKm) / 5.5, 0, 1)
    : 0;
  return {
    storm,
    fog: Math.max(nameFog, visFog),
    cloud: clamp(
      (/(cloud|overcast|haze)/.test(lower) ? 0.5 : 0) + storm * 0.6,
      0,
      1,
    ),
    rain: clamp(storm + (/rain/.test(lower) ? 0.4 : 0), 0, 1),
    lightning: clamp((storm - 0.45) / 0.2, 0, 1),
  };
}

// A channel as the weather layer actually draws it: the voyage front's value,
// with a named squall zone forcing its own over a fairer front. Weather sounds
// follow these so nothing is heard that is not seen.
function drawnWeatherChannel(
  channel,
  { name, roughness, visibilityKm, front },
) {
  const local = () =>
    weatherAppearance({ name, roughness, visibilityKm })[channel];
  if (!front) return local();
  const value = clamp(
    Number.isFinite(front[channel]) ? front[channel] : 0,
    0,
    1,
  );
  return name === "Squall waters" ? Math.max(value, local()) : value;
}

// The rainfall drawn on screen, which the rain on deck follows.
export function weatherRainfall(weather = {}) {
  return drawnWeatherChannel("rain", weather);
}

// The lightning strikes drawn on screen, which thunder follows.
export function weatherLightning(weather = {}) {
  return drawnWeatherChannel("lightning", weather);
}

// Visual fronts follow the voyage's existing weather cycle. Clouds lead the
// rain on approach, rain stops first on departure, and sunlight breaks through
// lingering cloud. All channels meet continuously at pattern boundaries.
export function sampleWeatherFront(patterns, progress = 0) {
  if (!Array.isArray(patterns) || !patterns.length)
    return {
      ...weatherAppearance(),
      phase: "fair",
      sunbreak: 0,
      seaDarkness: 0,
    };
  const cycle = Number.isFinite(progress) ? progress : 0;
  const segment = Math.floor(cycle);
  const index =
    ((segment % patterns.length) + patterns.length) % patterns.length;
  const t = cycle - segment;
  const from = weatherAppearance(patterns[index] ?? {});
  const to = weatherAppearance(patterns[(index + 1) % patterns.length] ?? {});
  const incoming = to.storm > from.storm;
  const outgoing = to.storm < from.storm;
  const blend = (a, b, response) => a + (b - a) * response;
  const storm = blend(from.storm, to.storm, smoothstep(0.05, 0.95, t));
  const cloud = blend(
    Math.max(from.cloud, from.storm * 0.95),
    Math.max(to.cloud, to.storm * 0.95),
    incoming
      ? smoothstep(0, 0.7, t)
      : outgoing
        ? smoothstep(0.35, 1, t)
        : smoothstep(0, 1, t),
  );
  const rain = blend(
    from.rain,
    to.rain,
    incoming
      ? smoothstep(0.42, 0.95, t)
      : outgoing
        ? smoothstep(0, 0.65, t)
        : smoothstep(0, 1, t),
  );
  const lightning = blend(
    from.lightning,
    to.lightning,
    incoming
      ? smoothstep(0.7, 1, t)
      : outgoing
        ? smoothstep(0, 0.42, t)
        : smoothstep(0, 1, t),
  );
  const fog = blend(from.fog, to.fog, smoothstep(0, 1, t));
  const sunbreak = outgoing
    ? smoothstep(0.2, 0.6, t) *
      (1 - smoothstep(0.8, 1, t)) *
      (from.storm - to.storm) *
      (1 - fog * 0.5)
    : 0;
  return {
    phase:
      storm > 0.75
        ? "storm"
        : incoming && to.storm > 0.2
          ? "approaching"
          : outgoing && from.storm > 0.2
            ? "clearing"
            : fog > 0.55
              ? "fog"
              : "fair",
    storm,
    cloud,
    rain,
    lightning,
    fog,
    sunbreak,
    seaDarkness: clamp(storm * 0.8 + cloud * 0.22, 0, 1),
  };
}

// Where and when a weather patch is read: the parts of it that do not turn
// with the bearing.
function patchSite(position, day = 1, voyageDistance = 0) {
  const x = position?.x || 0;
  const y = position?.y || 0;
  // Weather patches drift each watch as they once did each day.
  const phase = day * 0.37 * WATCHES_PER_DAY + voyageDistance * 0.0011;
  const drift = x * 0.0027 - y * 0.0034 + phase;
  const bankAngle = Math.atan2(
    Math.sin(y * 0.004 + phase * 1.9),
    Math.cos(x * 0.003 - phase * 1.3),
  );
  return { x, y, phase, drift, bankAngle };
}

function patchAt({ x, y, phase, drift, bankAngle }, angle) {
  const bandA = Math.sin(drift + Math.cos(angle * 1.7 + phase) * 1.2);
  const bandB = Math.cos(x * 0.0015 + y * 0.0021 - angle * 2.4 + phase * 1.6);
  const bank = Math.cos(angularDifference(angle, bankAngle));
  return clamp(bandA * 0.48 + bandB * 0.32 + bank * 0.55, -1, 1);
}

function weatherPatch(position, angle, day = 1, voyageDistance = 0) {
  return patchAt(patchSite(position, day, voyageDistance), angle);
}

export function localWeatherAtBearing({
  baseWeather,
  position,
  angle,
  day = 1,
  voyageDistance = 0,
  horizonKm = Infinity,
}) {
  const baseVisibilityKm = Math.max(
    0.5,
    baseWeather?.visibilityKm ?? horizonKm,
  );
  const patch = weatherPatch(position, angle, day, voyageDistance);
  const patchy = clamp((10 - baseVisibilityKm) / 8, 0.15, 1);
  const visibilityScale = clamp(1 + patch * patchy * 0.42, 0.45, 1.45);
  return {
    name: baseWeather?.name || "Fair",
    visibilityKm: Math.min(horizonKm, baseVisibilityKm * visibilityScale),
    roughness: clamp((baseWeather?.roughness || 0) - patch * 0.08, 0, 1),
    patch,
    front: baseWeather?.front,
  };
}

export function directionalVisibilityRadius({
  baseWeather,
  position,
  angle,
  day,
  voyageDistance,
  horizonKm,
  worldUnitsPerKm,
}) {
  return (
    localWeatherAtBearing({
      baseWeather,
      position,
      angle,
      day,
      voyageDistance,
      horizonKm,
    }).visibilityKm * worldUnitsPerKm
  );
}

// directionalVisibilityRadius at many bearings from one place and moment, as
// `radiusAt(angle)`. What does not turn with the bearing is worked out once;
// each radius is the same, bit for bit.
export function visibilityRadiusByBearing({
  baseWeather,
  position,
  day = 1,
  voyageDistance = 0,
  horizonKm = Infinity,
  worldUnitsPerKm,
}) {
  const site = patchSite(position, day, voyageDistance);
  const baseVisibilityKm = Math.max(
    0.5,
    baseWeather?.visibilityKm ?? horizonKm,
  );
  const patchy = clamp((10 - baseVisibilityKm) / 8, 0.15, 1);
  return (angle) => {
    const visibilityScale = clamp(
      1 + patchAt(site, angle) * patchy * 0.42,
      0.45,
      1.45,
    );
    return (
      Math.min(horizonKm, baseVisibilityKm * visibilityScale) * worldUnitsPerKm
    );
  };
}

// The weather as the HUD names it. A pattern's name describes the sky by day,
// so "Bright" at midnight or "Clear" in a thick wash of mist reads as a
// contradiction: at night a fair sky is a clear night, and a fair sky the
// captain can barely see through by day is named for the murk.
export function weatherReading(
  name,
  { night = 0, visibilityKm = Infinity } = {},
) {
  const label = String(name || "Clear");
  const fair = /^(clear|bright)$/i.test(label);
  if (!fair) return label;
  if (night > 0.6) return "Clear night";
  if (visibilityKm < 6) return "Murky";
  return label;
}

// Weather patterns pass with sailing distance and the calendar. A pattern
// lasts about WEATHER_PATTERN_DISTANCE world units of sailing (roughly half a
// minute at cruising speed), and each calendar day moves the sky on a little.
export const WEATHER_PATTERN_DISTANCE = 3000;
export const WEATHER_DAY_DRIFT = 620;

export function weatherProgress(day = 1, voyageDistance = 0) {
  const days = Math.max(0, (Number(day) || 1) - 1);
  const distance = Math.max(0, Number(voyageDistance) || 0);
  return (days * WEATHER_DAY_DRIFT + distance) / WEATHER_PATTERN_DISTANCE;
}

// The fair sky a new captain's opening passages keep, whatever the cycle.
export const CALM_PASSAGE_WEATHER = Object.freeze({
  name: "Clear",
  visibilityKm: 20,
  roughness: 0.08,
});

// Holds a passage's weather fair: no worse than CALM_PASSAGE_WEATHER, with a
// front that brings no storm, rain or lightning and only light cloud and fog.
export function calmPassageWeather(weather = {}) {
  const front = sampleWeatherFront([CALM_PASSAGE_WEATHER], 0);
  return {
    ...weather,
    name: CALM_PASSAGE_WEATHER.name,
    visibilityKm: Math.max(
      CALM_PASSAGE_WEATHER.visibilityKm,
      Number(weather.visibilityKm) || 0,
    ),
    roughness: Math.min(
      CALM_PASSAGE_WEATHER.roughness,
      Math.max(0, Number(weather.roughness) || 0),
    ),
    front,
  };
}
