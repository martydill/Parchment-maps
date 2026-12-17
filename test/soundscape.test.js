import test from "node:test";
import assert from "node:assert/strict";
import {
  AUDIO_CHANNELS,
  SOUND_CUES,
  ambientMix,
  channelGain,
  cueRecipe,
  landSighting,
  midiToFrequency,
  musicBar,
  musicIntensity,
  normalizeAudioSettings,
  portProximity,
  scaleNote,
  seasonalKey,
  stormWarningCue,
} from "../src/core/soundscape.js";
import { SEASON_LENGTH } from "../src/core/seasons.js";

test("audio settings default for old saves and clamp hand-edited values", () => {
  const defaults = normalizeAudioSettings(null);
  assert.deepEqual(defaults, {
    enabled: true,
    master: 0.8,
    music: 0.55,
    ambience: 0.7,
    effects: 0.8,
  });
  assert.deepEqual(normalizeAudioSettings("not json"), defaults);
  assert.deepEqual(normalizeAudioSettings(42), defaults);
  const parsed = normalizeAudioSettings(
    JSON.stringify({
      enabled: false,
      master: 3,
      music: -1,
      ambience: "0.25",
      effects: null,
    }),
  );
  assert.equal(parsed.enabled, false);
  assert.equal(parsed.master, 1);
  assert.equal(parsed.music, 0);
  assert.equal(parsed.ambience, 0.25);
  assert.equal(parsed.effects, 0.8);
  assert.equal(normalizeAudioSettings({ music: "" }).music, 0.55);
  assert.equal(normalizeAudioSettings({ enabled: "yes" }).enabled, true);
  assert.deepEqual(AUDIO_CHANNELS, ["music", "ambience", "effects"]);
});

test("channel gain follows the master fader and mute switch", () => {
  const settings = { master: 0.5, music: 1, ambience: 0.5, effects: 0 };
  assert.equal(channelGain(settings, "music"), 0.25);
  assert.equal(channelGain(settings, "ambience"), 0.0625);
  assert.equal(channelGain(settings, "effects"), 0);
  assert.equal(channelGain(settings, "unknown"), 0.25);
  assert.equal(channelGain({ ...settings, enabled: false }, "music"), 0);
});

test("ambience rises with weather, roughness, and the storm build", () => {
  const calm = ambientMix({ roughness: 0.06, windStrength: 0.08 });
  const gale = ambientMix({
    roughness: 0.55,
    windStrength: 0.22,
    stormBuild: 0.9,
    rain: 0.8,
    birds: 0,
    speed: 90,
    maxSpeed: 100,
  });
  assert.ok(gale.windGain > calm.windGain * 3);
  assert.ok(gale.windPitch > calm.windPitch);
  assert.ok(gale.waveGain > calm.waveGain);
  assert.ok(gale.swellPeriod < calm.swellPeriod);
  assert.ok(gale.creakGain > calm.creakGain);
  assert.ok(gale.creakInterval < calm.creakInterval);
  assert.equal(gale.rain, 0.8);
  assert.equal(calm.rain, 0);
  assert.equal(gale.gullGain, 0);
});

test("rain is only heard while rain is falling", () => {
  // Heavy cloud ahead of a squall builds the storm arc but drops no rain.
  const gathering = ambientMix({ roughness: 0.3, stormBuild: 0.9 });
  assert.equal(gathering.rain, 0);
  assert.equal(ambientMix({ stormBuild: 1, rain: 0.01 }).rain, 0);
  assert.equal(ambientMix({ rain: 0.02 }).rain, 0.02);
  assert.equal(ambientMix({ rain: 1.7 }).rain, 1);
  assert.equal(ambientMix({ rain: -0.5 }).rain, 0);
});

test("gulls crowd around harbors and fall silent in a storm", () => {
  const open = ambientMix({ portProximity: 0 });
  const approach = ambientMix({ portProximity: 0.6 });
  const docked = ambientMix({ docked: true, roughness: 0.4 });
  const stormyHarbor = ambientMix({ docked: true, stormBuild: 1 });
  assert.ok(approach.gullGain > open.gullGain);
  assert.ok(docked.gullGain > approach.gullGain);
  assert.equal(docked.gullInterval, 3.2);
  assert.ok(open.gullInterval > approach.gullInterval);
  assert.ok(stormyHarbor.gullGain < docked.gullGain * 0.2);
  // The harbor wall shelters the wind and the swell.
  const exposed = ambientMix({ roughness: 0.4 });
  assert.ok(docked.windGain < exposed.windGain);
  assert.ok(docked.waveGain < exposed.waveGain);
});

test("ambient mix tolerates missing and invalid inputs", () => {
  const mix = ambientMix();
  for (const value of Object.values(mix)) assert.ok(Number.isFinite(value));
  const odd = ambientMix({ roughness: NaN, speed: 10, maxSpeed: 0 });
  assert.ok(Number.isFinite(odd.waveGain));
});

test("port proximity fades harbor sounds in over the hearing range", () => {
  assert.equal(portProximity(0), 1);
  assert.equal(portProximity(210, 420), 0.25);
  assert.equal(portProximity(500, 420), 0);
  assert.equal(portProximity(Infinity), 0);
  assert.equal(portProximity(0, 0), 1);
});

test("each season plays in its own key", () => {
  const keys = [0, 1, 2, 3].map((season) =>
    seasonalKey(1 + season * SEASON_LENGTH),
  );
  assert.deepEqual(
    keys.map((key) => key.season),
    ["spring", "summer", "autumn", "winter"],
  );
  assert.equal(new Set(keys.map((key) => key.label)).size, 4);
  assert.equal(keys[0].label, "D ionian");
  assert.equal(keys[3].label, "E aeolian");
  assert.equal(seasonalKey().season, "spring");
  // The calendar wraps into a new year.
  assert.equal(seasonalKey(1 + 4 * SEASON_LENGTH).label, "D ionian");
  // Callers get a copy of the scale.
  keys[0].scale.push(99);
  assert.equal(seasonalKey(1).scale.length, 7);
});

test("scale notes climb by octaves past the scale", () => {
  const key = seasonalKey(1);
  assert.equal(midiToFrequency(69), 440);
  assert.equal(midiToFrequency(57), 220);
  assert.equal(scaleNote(key, 0), 62);
  assert.equal(scaleNote(key, 7), 74);
  assert.equal(scaleNote(key, -1), 61);
  assert.equal(scaleNote(key, 2, -1), 54);
});

test("the score swells as storms build", () => {
  const calm = musicIntensity();
  const brewing = musicIntensity({ stormBuild: 0.5, stage: "brewing" });
  const tempest = musicIntensity({ stormBuild: 1, stage: "tempest" });
  assert.equal(calm.drums, false);
  assert.ok(brewing.gain > calm.gain);
  assert.ok(tempest.gain > brewing.gain);
  assert.ok(tempest.beat < calm.beat);
  assert.ok(tempest.density > calm.density);
  assert.ok(tempest.droneGain > calm.droneGain);
  assert.equal(tempest.drums, true);
  assert.equal(tempest.swell, 1);
  const breaking = musicIntensity({ stormBuild: 0.5, stage: "breaking" });
  assert.equal(breaking.brightness, 1);
  assert.ok(breaking.padCutoff > brewing.padCutoff);
  assert.ok(breaking.gain < brewing.gain);
});

test("music bars are deterministic and stay in the seasonal key", () => {
  const key = seasonalKey(1 + 3 * SEASON_LENGTH);
  const intensity = musicIntensity({ stormBuild: 1, stage: "tempest" });
  const bar = musicBar(key, 5, intensity);
  assert.deepEqual(bar, musicBar(key, 5, intensity));
  assert.ok(bar.melody.length > 0);
  assert.ok(bar.melody.length <= intensity.density);
  const pitchClasses = new Set(key.scale.map((step) => (key.root + step) % 12));
  for (const note of [...bar.chord, bar.bass, ...bar.melody.map((n) => n.note)])
    assert.ok(pitchClasses.has(note % 12), `note ${note} out of key`);
  assert.deepEqual(bar.drums, [0, 2, 3.5]);
  for (let index = 1; index < bar.melody.length; index++)
    assert.ok(bar.melody[index].time > bar.melody[index - 1].time);
});

test("calm bars are sparse and the chord cycle repeats every four bars", () => {
  const key = seasonalKey(1);
  const calm = musicBar(key, 0);
  assert.deepEqual(calm.drums, []);
  assert.ok(calm.melody.length <= musicIntensity().density);
  assert.deepEqual(musicBar(key, 4).chord, calm.chord);
  assert.deepEqual(musicBar(key, -4).chord, calm.chord);
  assert.notDeepEqual(musicBar(key, 1).chord, calm.chord);
  const unknownMode = { ...key, mode: "lydian" };
  assert.deepEqual(musicBar(unknownMode, 0).chord, calm.chord);
  const brewing = musicBar(
    key,
    2,
    musicIntensity({ stormBuild: 0.6, stage: "brewing" }),
  );
  assert.deepEqual(brewing.drums, [0, 2]);
});

test("storm warnings sound only when the weather escalates", () => {
  assert.equal(stormWarningCue(null, "tempest"), null);
  assert.equal(stormWarningCue("fair", "fair"), null);
  assert.deepEqual(stormWarningCue("fair", "gathering"), {
    cue: "storm",
    severity: 1,
  });
  assert.deepEqual(stormWarningCue("gathering", "brewing"), {
    cue: "storm",
    severity: 2,
  });
  assert.deepEqual(stormWarningCue("fair", "tempest"), {
    cue: "storm",
    severity: 3,
  });
  assert.equal(stormWarningCue("tempest", "breaking"), null);
  assert.equal(stormWarningCue("breaking", "afterglow"), null);
  assert.equal(stormWarningCue("unknown", "mystery"), null);
  // Breaking and gathering share a rank, so a storm breaking up never warns.
  assert.equal(stormWarningCue("breaking", "gathering"), null);
});

test("land ho rings once after a real stretch of open water", () => {
  let result = landSighting({}, { landVisible: true, voyageDistance: 0 });
  assert.equal(result.sighted, false);
  result = landSighting(result.state, {
    landVisible: false,
    voyageDistance: 400,
  });
  assert.equal(result.state.lastLandDistance, 0);
  result = landSighting(result.state, {
    landVisible: true,
    voyageDistance: 500,
  });
  assert.equal(result.sighted, false, "hugging a coast stays quiet");
  result = landSighting(result.state, {
    landVisible: false,
    voyageDistance: 600,
  });
  result = landSighting(result.state, {
    landVisible: true,
    voyageDistance: 1600,
  });
  assert.equal(result.sighted, true);
  result = landSighting(result.state, {
    landVisible: true,
    voyageDistance: 3000,
  });
  assert.equal(result.sighted, false, "a coast still in view does not repeat");
  assert.equal(landSighting().sighted, false);
  assert.equal(
    landSighting(
      { landVisible: false, lastLandDistance: 0 },
      { landVisible: true, voyageDistance: 200, openWater: 100 },
    ).sighted,
    true,
  );
});

test("cue recipes are tuned to the season and scale storm severity", () => {
  assert.deepEqual(SOUND_CUES, [
    "purchase",
    "sale",
    "contract",
    "cannon",
    "land",
    "storm",
    "impact",
    "milestone",
    "sails",
  ]);
  assert.equal(cueRecipe("missing"), null);
  const spring = cueRecipe("contract", seasonalKey(1));
  const winter = cueRecipe("contract", seasonalKey(1 + 3 * SEASON_LENGTH));
  assert.equal(spring.channel, "effects");
  assert.equal(spring.voices[0].frequency, midiToFrequency(62));
  assert.notEqual(spring.voices[0].frequency, winter.voices[0].frequency);
  assert.ok(spring.duration > 1);
  const cannon = cueRecipe("cannon");
  assert.equal(cannon.voices.length, 3);
  assert.equal(cannon.voices[0].frequency, undefined);
  const mild = cueRecipe("storm", seasonalKey(1), 1);
  const severe = cueRecipe("storm", seasonalKey(1), 3);
  const bells = (recipe) =>
    recipe.voices.filter((voice) => voice.type === "bell").length;
  assert.equal(bells(mild), 1);
  assert.equal(bells(severe), 3);
  assert.ok(severe.voices[0].gain > mild.voices[0].gain);
  assert.equal(bells(cueRecipe("storm", undefined, "x")), 1);
  assert.equal(cueRecipe("storm", undefined, 10).voices.length, 4);
  assert.ok(cueRecipe("milestone").duration > spring.duration);
  assert.equal(cueRecipe("impact").voices[0].frequency, undefined);
  // A low bell tolls an octave down.
  assert.equal(severe.voices[1].frequency, midiToFrequency(50));
  // Without lightning on screen a storm warning tolls its bells, no thunder.
  const quiet = cueRecipe("storm", seasonalKey(1), 2, { thunder: false });
  assert.ok(quiet.voices.every((voice) => voice.type === "bell"));
  assert.equal(bells(quiet), 2);
  assert.ok(Math.abs(quiet.duration - 2.05) < 1e-9);
  assert.equal(cueRecipe("storm", seasonalKey(1), 2).voices[0].type, "thunder");
  assert.deepEqual(
    cueRecipe("cannon", seasonalKey(1), 1, { thunder: false }),
    cannon,
  );
  for (const name of SOUND_CUES)
    for (const voice of cueRecipe(name).voices)
      assert.ok(voice.gain > 0 && voice.length > 0);
});
