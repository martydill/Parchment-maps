import assert from "node:assert/strict";
import test from "node:test";
import { graphicsStatusText } from "../src/core/graphics-quality.js";
import { createPreferences } from "../src/game/preferences.js";
import {
  ADAPTIVE_RESOLUTION_KEY,
  AUDIO_KEY,
  FPS_COUNTER_KEY,
  GRAPHICS_KEY,
  TILT_SHIFT_KEY,
  WEBGL_EFFECTS_KEY,
} from "../src/storage-keys.js";
import { createMemoryStorage } from "./helpers/test-world.js";

test("a fresh install starts on Auto, full resolution, plain canvas", () => {
  const preferences = createPreferences({ storage: createMemoryStorage() });
  assert.equal(preferences.graphics, "auto");
  assert.equal(preferences.adaptiveResolution, false);
  assert.equal(preferences.webglEffects, false);
  assert.equal(preferences.fpsCounter, false);
  assert.equal(preferences.tiltShift, false);
  assert.equal(typeof preferences.audio.enabled, "boolean");
});

test("the frame-rate readout is shown only when stored as on", () => {
  for (const [stored, expected] of [
    ["true", true],
    ["false", false],
    ["yes", false],
    [null, false],
  ]) {
    const storage = createMemoryStorage();
    if (stored !== null) storage.setItem(FPS_COUNTER_KEY, stored);
    assert.equal(createPreferences({ storage }).fpsCounter, expected);
  }
  const storage = createMemoryStorage();
  const preferences = createPreferences({ storage });
  preferences.setFpsCounter(true);
  assert.equal(preferences.fpsCounter, true);
  assert.equal(storage.getItem(FPS_COUNTER_KEY), "true");
  preferences.setFpsCounter(0);
  assert.equal(storage.getItem(FPS_COUNTER_KEY), "false");
  const automated = createMemoryStorage();
  createPreferences({ storage: automated, automated: true }).setFpsCounter(
    true,
  );
  assert.equal(automated.getItem(FPS_COUNTER_KEY), null);
});

test("tilt-shift focus is on only when stored as on, and saves its toggle", () => {
  for (const [stored, expected] of [
    ["true", true],
    ["false", false],
    ["1", false],
    [null, false],
  ]) {
    const storage = createMemoryStorage();
    if (stored !== null) storage.setItem(TILT_SHIFT_KEY, stored);
    assert.equal(createPreferences({ storage }).tiltShift, expected);
  }
  const storage = createMemoryStorage();
  const preferences = createPreferences({ storage });
  preferences.setTiltShift("yes");
  assert.equal(preferences.tiltShift, true);
  assert.equal(storage.getItem(TILT_SHIFT_KEY), "true");
  preferences.setTiltShift(null);
  assert.equal(storage.getItem(TILT_SHIFT_KEY), "false");
  const automated = createMemoryStorage();
  createPreferences({ storage: automated, automated: true }).setTiltShift(true);
  assert.equal(automated.getItem(TILT_SHIFT_KEY), null);
});

test("stored preferences are read back, and bad ones fall back", () => {
  const storage = createMemoryStorage();
  storage.setItem(GRAPHICS_KEY, " LOW ");
  storage.setItem(ADAPTIVE_RESOLUTION_KEY, "true");
  storage.setItem(WEBGL_EFFECTS_KEY, "yes");
  storage.setItem(AUDIO_KEY, '{"enabled":true,"music":0.25}');
  const preferences = createPreferences({ storage });
  assert.equal(preferences.graphics, "low");
  assert.equal(preferences.adaptiveResolution, true);
  assert.equal(preferences.webglEffects, false);
  assert.equal(preferences.audio.enabled, true);
  assert.equal(preferences.audio.music, 0.25);
});

test("changes are written to storage", () => {
  const storage = createMemoryStorage();
  const preferences = createPreferences({ storage });
  assert.equal(preferences.setGraphics("medium"), "medium");
  assert.equal(preferences.setGraphics("ultra"), "auto");
  preferences.setAdaptiveResolution(true);
  preferences.setWebglEffects(true);
  preferences.setAudio({ enabled: false, master: 0.5 });
  assert.equal(storage.getItem(GRAPHICS_KEY), "auto");
  assert.equal(storage.getItem(ADAPTIVE_RESOLUTION_KEY), "true");
  assert.equal(storage.getItem(WEBGL_EFFECTS_KEY), "true");
  assert.deepEqual(JSON.parse(storage.getItem(AUDIO_KEY)), {
    enabled: false,
    master: 0.5,
  });
  assert.equal(preferences.webglEffects, true);
});

test("an automated voyage reads preferences, starts silent, never writes", () => {
  const storage = createMemoryStorage();
  storage.setItem(GRAPHICS_KEY, "high");
  storage.setItem(AUDIO_KEY, '{"enabled":true}');
  const preferences = createPreferences({ storage, automated: true });
  assert.equal(preferences.graphics, "high");
  assert.equal(preferences.audio.enabled, false);
  preferences.setGraphics("low");
  preferences.setAdaptiveResolution(true);
  preferences.setAudio({ enabled: true });
  assert.equal(storage.getItem(GRAPHICS_KEY), "high");
  assert.equal(storage.getItem(ADAPTIVE_RESOLUTION_KEY), null);
  assert.equal(storage.getItem(AUDIO_KEY), '{"enabled":true}');
  assert.equal(preferences.graphics, "low");
});

test("the graphics status says what the chosen tier does", () => {
  const base = {
    setting: "high",
    tierLabel: "High",
    ambientEffects: true,
    webglEffects: false,
    webglSupported: true,
    reducedMotion: false,
  };
  assert.match(graphicsStatusText(base), /^High — resolution, ocean detail/);
  assert.equal(
    graphicsStatusText({ ...base, setting: "auto", tierLabel: "Medium" }),
    "Auto — detected Medium from frame pacing.",
  );
  assert.match(
    graphicsStatusText({ ...base, setting: "low", ambientEffects: false }),
    /reduced resolution and ocean detail/,
  );
  assert.match(
    graphicsStatusText({ ...base, webglEffects: true, webglSupported: false }),
    /WebGL is unavailable/,
  );
  assert.doesNotMatch(
    graphicsStatusText({ ...base, webglEffects: true }),
    /WebGL/,
  );
  assert.match(
    graphicsStatusText({ ...base, reducedMotion: true }),
    /Reduced motion keeps flashes and drifting weather still\.$/,
  );
  assert.match(
    graphicsStatusText({ ...base, tierLabel: undefined, setting: "auto" }),
    /detected High/,
  );
});
