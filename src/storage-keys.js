// localStorage keys. Saves and preferences live under separate keys so that a
// damaged save never takes the player's settings with it.

// Display preferences.
export const GRAPHICS_KEY = "parchment-maps-graphics";
export const ADAPTIVE_RESOLUTION_KEY = "parchment-maps-adaptive-resolution";
export const WEBGL_EFFECTS_KEY = "parchment-maps-webgl-effects";
export const TILT_SHIFT_KEY = "parchment-maps-tilt-shift";
export const FPS_COUNTER_KEY = "parchment-maps-fps-counter";
export const AUDIO_KEY = "parchment-maps-audio";
export const DEBUG_SETTINGS_KEY = "parchment-maps-debug-settings";

// The world seed is stored beside the save; the save's own seed wins.
export const MAP_SEED_KEY = "parchment-maps-map-seed";
export const SAVE_KEY = "parchment-maps-save";
// The captain's own save from the menu. Autosave rewrites SAVE_KEY every few
// seconds, so a manual save needs a slot of its own for Load to return to.
export const MANUAL_SAVE_KEY = "parchment-maps-save-manual";
// A save this version cannot read (damaged, or written by a newer version)
// is copied here before the new game's autosave replaces it.
export const SAVE_BACKUP_KEY = "parchment-maps-save-unreadable";
// The hall of fame outlives every voyage, so it keeps its own storage key.
export const LEADERBOARD_KEY = "parchment-maps-leaderboard";
