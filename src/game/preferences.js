// The captain's display and sound preferences: read from storage at startup,
// with fallbacks for missing or hand-edited values, and written back when
// changed. An automated voyage reads them but never writes, and starts silent.
import {
  normalizeAdaptiveResolution,
  normalizeGraphicsSetting,
  normalizeWebglEffects,
} from "../core/graphics-quality.js";
import { normalizeAudioSettings } from "../core/soundscape.js";
import {
  ADAPTIVE_RESOLUTION_KEY,
  AUDIO_KEY,
  GRAPHICS_KEY,
  WEBGL_EFFECTS_KEY,
} from "../storage-keys.js";

export function createPreferences({ storage, automated = false }) {
  const write = (key, value) => {
    if (!automated) storage.setItem(key, value);
  };
  const preferences = {
    graphics: normalizeGraphicsSetting(storage.getItem(GRAPHICS_KEY)),
    // Opting in lets the frame-time controller lower resolution below the
    // tier. Otherwise Auto adjusts effects at full resolution.
    adaptiveResolution: normalizeAdaptiveResolution(
      storage.getItem(ADAPTIVE_RESOLUTION_KEY),
    ),
    // GPU post-processing is its own toggle, independent of the quality tier.
    webglEffects: normalizeWebglEffects(storage.getItem(WEBGL_EFFECTS_KEY)),
    audio: normalizeAudioSettings(
      automated ? { enabled: false } : storage.getItem(AUDIO_KEY),
    ),
    setGraphics(value) {
      preferences.graphics = normalizeGraphicsSetting(value);
      write(GRAPHICS_KEY, preferences.graphics);
      return preferences.graphics;
    },
    setAdaptiveResolution(on) {
      preferences.adaptiveResolution = Boolean(on);
      write(ADAPTIVE_RESOLUTION_KEY, String(preferences.adaptiveResolution));
    },
    setWebglEffects(on) {
      preferences.webglEffects = Boolean(on);
      write(WEBGL_EFFECTS_KEY, String(preferences.webglEffects));
    },
    // Takes the mixer's normalized settings.
    setAudio(settings) {
      preferences.audio = settings;
      write(AUDIO_KEY, JSON.stringify(settings));
    },
  };
  return preferences;
}
