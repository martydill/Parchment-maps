import { clamp, clamp01 } from "./math.js";
import { seasonAtDay } from "./seasons.js";

// Pure soundscape decisions: what the sea, the ship, the harbor, and the
// score should sound like for a given moment. The Web Audio engine in
// src/audio-engine.js only turns these numbers into nodes, so every choice
// here stays deterministic and testable without a browser.

export const AUDIO_CHANNELS = ["music", "ambience", "effects"];

const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  master: 0.8,
  music: 0.55,
  ambience: 0.7,
  effects: 0.8,
});

// Older installs never stored audio settings, and a hand-edited value must not
// make the mixer blow up, so every field falls back independently.
export function normalizeAudioSettings(saved) {
  let value = saved;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      value = null;
    }
  }
  const source = value && typeof value === "object" ? value : {};
  const settings = {
    enabled:
      typeof source.enabled === "boolean"
        ? source.enabled
        : DEFAULT_SETTINGS.enabled,
  };
  for (const key of ["master", ...AUDIO_CHANNELS]) {
    const level = Number(source[key]);
    settings[key] =
      source[key] !== null && source[key] !== "" && Number.isFinite(level)
        ? clamp(level, 0, 1)
        : DEFAULT_SETTINGS[key];
  }
  return settings;
}

// The effective gain of a channel after the master fader and mute switch.
export function channelGain(settings, channel) {
  const normalized = normalizeAudioSettings(settings);
  if (!normalized.enabled) return 0;
  const level = AUDIO_CHANNELS.includes(channel) ? normalized[channel] : 1;
  // A squared fader feels closer to perceived loudness than a linear one.
  return (normalized.master * level) ** 2;
}

// Ambient bed: wind through the rigging, the hull working in the swell, the
// sea itself, and gulls that crowd around harbors and vanish before storms.
export function ambientMix({
  roughness = 0,
  windStrength = 0,
  stormBuild = 0,
  rain = 0,
  birds = 1,
  speed = 0,
  maxSpeed = 1,
  portProximity = 0,
  docked = false,
} = {}) {
  const rough = clamp01(roughness / 0.6);
  const wind = clamp01((windStrength - 0.08) / 0.14);
  const storm = clamp01(stormBuild);
  const way = clamp01(speed / Math.max(1, maxSpeed));
  const harbor = docked ? 1 : clamp01(portProximity);
  const shelter = docked ? 0.45 : 1 - harbor * 0.3;
  const gale = clamp01(wind * 0.35 + rough * 0.4 + storm * 0.55);
  return {
    windGain: Number(((0.08 + gale * 0.62) * shelter).toFixed(4)),
    // A rising gale whistles higher through the shrouds.
    windPitch: Math.round(320 + gale * 900),
    windGust: Number((0.12 + gale * 0.5).toFixed(4)),
    waveGain: Number(
      ((0.14 + rough * 0.42 + storm * 0.22 + way * 0.12) * shelter).toFixed(4),
    ),
    // Seconds between the long swells breaking past the hull.
    swellPeriod: Number((7.5 - rough * 3 - storm * 1.8).toFixed(3)),
    creakGain: Number(
      clamp01(0.12 + rough * 0.45 + storm * 0.3 + way * 0.15).toFixed(4),
    ),
    // Mean seconds between timber groans: heavier seas work the hull harder.
    creakInterval: Number((6.5 - rough * 3.5 - storm * 1.6).toFixed(3)),
    gullGain: Number(
      (clamp01(birds) * (0.08 + harbor * 0.72) * (1 - storm * 0.9)).toFixed(4),
    ),
    gullInterval: Number((harbor > 0.5 ? 3.2 : 14 - harbor * 9).toFixed(3)),
    // Rain on deck only while rain is actually falling, never from cloud alone.
    rain: Number((rain > 0.01 ? clamp01(rain) : 0).toFixed(4)),
  };
}

// How close the ship is to a harbor, as a 0..1 weight for harbor sounds.
export function portProximity(distance, hearingRange = 420) {
  if (!Number.isFinite(distance)) return 0;
  const t = clamp01(1 - distance / Math.max(1, hearingRange));
  return Number((t * t).toFixed(4));
}

// Each season plays in its own key and mode. Keys sit a fourth or fifth apart
// so a modulation at the turn of the season resolves rather than jars.
const SEASON_KEYS = {
  spring: {
    tonic: "D",
    root: 62,
    mode: "ionian",
    scale: [0, 2, 4, 5, 7, 9, 11],
  },
  summer: {
    tonic: "G",
    root: 67,
    mode: "mixolydian",
    scale: [0, 2, 4, 5, 7, 9, 10],
  },
  autumn: {
    tonic: "A",
    root: 69,
    mode: "dorian",
    scale: [0, 2, 3, 5, 7, 9, 10],
  },
  winter: {
    tonic: "E",
    root: 64,
    mode: "aeolian",
    scale: [0, 2, 3, 5, 7, 8, 10],
  },
};

export function seasonalKey(day = 1) {
  const season = seasonAtDay(day);
  const key = SEASON_KEYS[season.id];
  return {
    season: season.id,
    tonic: key.tonic,
    root: key.root,
    mode: key.mode,
    scale: [...key.scale],
    label: `${key.tonic} ${key.mode}`,
  };
}

export function midiToFrequency(note) {
  return Number((440 * 2 ** ((note - 69) / 12)).toFixed(3));
}

// The MIDI note of a scale degree, where degree 0 is the tonic and degrees
// beyond the scale climb (or fall) by octaves.
export function scaleNote(key, degree, octave = 0) {
  const length = key.scale.length;
  const index = ((degree % length) + length) % length;
  const octaves = Math.floor(degree / length) + octave;
  return key.root + key.scale[index] + octaves * 12;
}

// The score swells as the storm builds: louder, quicker, denser, darker.
export function musicIntensity({ stormBuild = 0, stage = "fair" } = {}) {
  const build = clamp01(stormBuild);
  const tempest = stage === "tempest" ? 1 : 0;
  const breaking = stage === "breaking" || stage === "afterglow" ? 1 : 0;
  const swell = clamp01(build * 0.85 + tempest * 0.25);
  return {
    swell: Number(swell.toFixed(4)),
    gain: Number((0.34 + swell * 0.5 - breaking * 0.06).toFixed(4)),
    // Seconds per beat: a calm 76 bpm hornpipe drives toward 120 bpm.
    beat: Number((60 / (76 + swell * 44)).toFixed(4)),
    // Melody notes per four-beat bar.
    density: 2 + Math.round(swell * 5),
    // Low drum pulses join once the swell is properly up.
    drums: swell > 0.45,
    padCutoff: Math.round(900 + swell * 2600 + breaking * 600),
    droneGain: Number((0.18 + swell * 0.32).toFixed(4)),
    // Brightness lift once the sky breaks gold.
    brightness: breaking,
  };
}

function hash(value) {
  let h = Math.imul((value | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// The chord roots of a gentle four-bar cycle, as scale degrees.
const PROGRESSIONS = {
  ionian: [0, 4, 5, 3],
  mixolydian: [0, 6, 3, 0],
  dorian: [0, 3, 6, 4],
  aeolian: [0, 5, 2, 6],
};

// One bar of the score, built deterministically from the bar number so a
// reload or a different frame rate plays the same tune.
export function musicBar(key, bar = 0, intensity = musicIntensity()) {
  const progression = PROGRESSIONS[key.mode] ?? PROGRESSIONS.ionian;
  const index =
    ((bar % progression.length) + progression.length) % progression.length;
  const chord = progression[index];
  const beats = 4;
  const steps = beats * 2;
  const count = clamp(intensity.density, 1, steps);
  const melody = [];
  let previous = chord + 2;
  for (let step = 0; step < steps && melody.length < count; step++) {
    // Downbeats always sound; the rest fill in as the storm adds density.
    const chance = step % 2 === 0 ? 0.92 : 0.18 + intensity.swell * 0.6;
    if (hash(bar * 131 + step * 17) > chance) continue;
    const leap = Math.round((hash(bar * 977 + step * 31) - 0.5) * 4);
    const degree = clamp(previous + leap, chord - 2, chord + 7);
    previous = degree;
    melody.push({
      time: step / 2,
      note: scaleNote(key, degree),
      length: step % 2 === 0 ? 0.9 : 0.45,
    });
  }
  return {
    chord: [chord, chord + 2, chord + 4].map((degree) =>
      scaleNote(key, degree, -1),
    ),
    bass: scaleNote(key, chord, -2),
    melody,
    drums: intensity.drums
      ? [0, 2, ...(intensity.swell > 0.75 ? [3.5] : [])]
      : [],
  };
}

const STORM_RANK = {
  fair: 0,
  afterglow: 0,
  breaking: 1,
  gathering: 1,
  brewing: 2,
  tempest: 3,
};

// A storm warning sounds once each time the weather escalates a stage, not
// every frame the warning line stays up.
export function stormWarningCue(previousStage, nextStage) {
  if (!previousStage || previousStage === nextStage) return null;
  const before = STORM_RANK[previousStage] ?? 0;
  const after = STORM_RANK[nextStage] ?? 0;
  if (
    after <= before ||
    !["gathering", "brewing", "tempest"].includes(nextStage)
  )
    return null;
  return { cue: "storm", severity: after };
}

// "Land ho" only rings out after the coast has been out of sight for a real
// stretch of open water, so hugging a shoreline does not spam the bell.
export function landSighting(
  state = {},
  { landVisible = false, voyageDistance = 0, openWater = 900 } = {},
) {
  const lastLandDistance = Number.isFinite(state.lastLandDistance)
    ? state.lastLandDistance
    : voyageDistance;
  const wasVisible = Boolean(state.landVisible);
  if (landVisible) {
    const sighted =
      !wasVisible && voyageDistance - lastLandDistance >= openWater;
    return {
      state: { landVisible: true, lastLandDistance: voyageDistance },
      sighted,
    };
  }
  return {
    state: { landVisible: false, lastLandDistance },
    sighted: false,
  };
}

// Envelope recipes for the one-shot cues. Notes are scale degrees in the
// current season's key, so even the bells belong to the score.
const CUES = {
  purchase: {
    channel: "effects",
    voices: [
      { type: "coin", degree: 4, time: 0, length: 0.18, gain: 0.5 },
      { type: "coin", degree: 7, time: 0.07, length: 0.22, gain: 0.4 },
    ],
  },
  sale: {
    channel: "effects",
    voices: [
      { type: "coin", degree: 7, time: 0, length: 0.2, gain: 0.45 },
      { type: "coin", degree: 9, time: 0.06, length: 0.2, gain: 0.4 },
      { type: "coin", degree: 11, time: 0.12, length: 0.3, gain: 0.45 },
    ],
  },
  contract: {
    channel: "effects",
    voices: [
      { type: "horn", degree: 0, time: 0, length: 0.32, gain: 0.5 },
      { type: "horn", degree: 4, time: 0.18, length: 0.32, gain: 0.5 },
      { type: "horn", degree: 7, time: 0.36, length: 0.9, gain: 0.55 },
      { type: "horn", degree: 2, time: 0.36, length: 0.9, gain: 0.3 },
    ],
  },
  cannon: {
    channel: "effects",
    voices: [
      { type: "boom", time: 0, length: 1.4, gain: 1 },
      { type: "boom", time: 0.32, length: 1.2, gain: 0.75 },
      { type: "boom", time: 0.58, length: 1.6, gain: 0.85 },
    ],
  },
  land: {
    channel: "effects",
    voices: [
      { type: "bell", degree: 7, time: 0, length: 2.2, gain: 0.5 },
      { type: "bell", degree: 7, time: 0.55, length: 2.6, gain: 0.42 },
    ],
  },
  storm: {
    channel: "effects",
    voices: [
      { type: "thunder", time: 0, length: 2.8, gain: 0.7 },
      {
        type: "bell",
        degree: 0,
        time: 0.1,
        length: 1.6,
        gain: 0.35,
        octave: -1,
      },
      {
        type: "bell",
        degree: 0,
        time: 0.45,
        length: 1.6,
        gain: 0.35,
        octave: -1,
      },
      { type: "bell", degree: 0, time: 0.8, length: 2, gain: 0.35, octave: -1 },
    ],
  },
  // The hull striking a shoal or a hazard tearing at her: a dull thud.
  impact: {
    channel: "effects",
    voices: [
      { type: "boom", time: 0, length: 0.7, gain: 0.8 },
      { type: "boom", time: 0.09, length: 0.5, gain: 0.45 },
    ],
  },
  // A delivery milestone: the contract call, held longer and crowned with coin.
  milestone: {
    channel: "effects",
    voices: [
      { type: "horn", degree: 0, time: 0, length: 0.3, gain: 0.5 },
      { type: "horn", degree: 4, time: 0.16, length: 0.3, gain: 0.5 },
      { type: "horn", degree: 7, time: 0.32, length: 0.3, gain: 0.5 },
      { type: "horn", degree: 7, time: 0.5, length: 1.4, gain: 0.55 },
      { type: "horn", degree: 4, time: 0.5, length: 1.4, gain: 0.35 },
      { type: "coin", degree: 11, time: 0.62, length: 0.3, gain: 0.35 },
      { type: "coin", degree: 14, time: 0.72, length: 0.4, gain: 0.35 },
    ],
  },
  // Canvas cracking full as the sails fill on the new tack.
  sails: {
    channel: "effects",
    voices: [
      { type: "thunder", time: 0, length: 0.32, gain: 0.32 },
      { type: "bell", degree: 4, time: 0.08, length: 0.7, gain: 0.18 },
    ],
  },
};

export const SOUND_CUES = Object.keys(CUES);

// `thunder: false` leaves the thunder out of a cue, so a storm warning under a
// sky with no lightning tolls only its bells.
export function cueRecipe(
  name,
  key = seasonalKey(1),
  severity = 1,
  { thunder = true } = {},
) {
  const recipe = CUES[name];
  if (!recipe) return null;
  const strength = clamp(Number(severity) || 1, 1, 3);
  const voices = recipe.voices
    // Milder storm warnings toll fewer bells.
    .filter(
      (voice, index) =>
        name !== "storm" || voice.type !== "bell" || index <= strength,
    )
    .filter((voice) => thunder || voice.type !== "thunder");
  return {
    channel: recipe.channel,
    duration: Math.max(...voices.map((voice) => voice.time + voice.length)),
    voices: voices.map((voice) => ({
      ...voice,
      gain: Number(
        (voice.gain * (name === "storm" ? 0.7 + strength * 0.1 : 1)).toFixed(4),
      ),
      frequency:
        voice.degree === undefined
          ? undefined
          : midiToFrequency(scaleNote(key, voice.degree, voice.octave ?? 0)),
    })),
  };
}
