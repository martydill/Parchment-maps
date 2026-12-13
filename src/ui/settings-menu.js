// The menu panel and its settings: graphics quality, adaptive resolution,
// WebGL effects, tilt-shift focus, the frame-rate readout and the audio mixer. Preferences are kept and stored by
// game/preferences.js; this keeps the controls in step with them.
import { graphicsStatusText } from "../core/graphics-quality.js";
import { TIER_LABELS } from "../data/labels.js";
import { updateElementProperty } from "./dom.js";

const AUDIO_CHANNELS = ["master", "music", "ambience", "effects"];

export function createSettingsMenu({
  applyGraphicsProfile,
  autoGraphicsTier,
  compositor,
  preferences,
  reducedMotion,
  resetRenderQuality,
  soundscape,
  view,
}) {
  const byId = (id) => document.getElementById(id);
  const menuPanel = byId("menuPanel");
  const newGameConfirm = byId("newGameConfirm");
  const menuOptions = () => document.querySelector("#menuPanel .menu-options");
  const graphicsQualitySelect = byId("graphicsQuality");
  const adaptiveResolutionToggle = byId("adaptiveResolution");
  const webglEffectsToggle = byId("webglEffects");
  const tiltShiftToggle = byId("tiltShift");
  const fpsCounterToggle = byId("fpsCounterToggle");
  const fpsCounter = byId("fpsCounter");
  const graphicsStatus = byId("graphicsStatus");
  const audioEnabledToggle = byId("audioEnabled");
  const audioSliders = AUDIO_CHANNELS.map((channel) => [
    channel,
    byId(`audio${channel[0].toUpperCase()}${channel.slice(1)}`),
  ]);

  // The menu sits over the toast's usual spot, so toasts move up while it
  // shows.
  function setMenuOpen(open) {
    menuPanel.style.display = open ? "grid" : "none";
    document.body.classList.toggle("menu-open", open);
  }

  function setNewGameConfirm(open) {
    newGameConfirm.hidden = !open;
    menuOptions().hidden = open;
    byId(open ? "cancelNewGame" : "newGameButton").focus();
  }

  function setGraphicsSetting(next) {
    preferences.setGraphics(next);
    autoGraphicsTier.reset();
    applyGraphicsProfile();
  }

  function updateGraphicsStatus() {
    if (!graphicsQualitySelect || !graphicsStatus) return;
    updateElementProperty(graphicsQualitySelect, "value", preferences.graphics);
    updateElementProperty(
      adaptiveResolutionToggle,
      "checked",
      preferences.adaptiveResolution,
    );
    updateElementProperty(
      webglEffectsToggle,
      "checked",
      preferences.webglEffects,
    );
    updateElementProperty(tiltShiftToggle, "checked", preferences.tiltShift);
    updateElementProperty(
      graphicsStatus,
      "textContent",
      graphicsStatusText({
        setting: preferences.graphics,
        tierLabel: TIER_LABELS[view.graphics.tier],
        ambientEffects: view.graphics.ambientEffects,
        webglEffects: preferences.webglEffects,
        webglSupported: compositor.supported,
        reducedMotion: reducedMotion.matches,
      }),
    );
  }

  function renderFpsCounter() {
    updateElementProperty(fpsCounterToggle, "checked", preferences.fpsCounter);
    updateElementProperty(fpsCounter, "hidden", !preferences.fpsCounter);
  }

  function renderAudioSettings() {
    const audio = preferences.audio;
    updateElementProperty(audioEnabledToggle, "checked", audio.enabled);
    for (const [channel, slider] of audioSliders) {
      updateElementProperty(
        slider,
        "value",
        String(Math.round(audio[channel] * 100)),
      );
      slider.disabled = !audio.enabled;
    }
  }

  function setAudioSettings(next) {
    preferences.setAudio(
      soundscape.setSettings({ ...preferences.audio, ...next }),
    );
    if (preferences.audio.enabled) soundscape.unlock();
    renderAudioSettings();
  }

  // Opening and closing the menu, the new-voyage confirmation, and every
  // settings control. Run once at startup.
  function wireSettingsMenu() {
    byId("menuButton").addEventListener("click", () => {
      newGameConfirm.hidden = true;
      menuOptions().hidden = false;
      setMenuOpen(true);
      // Reduced motion can flip outside the session; read it fresh each open.
      updateGraphicsStatus();
    });
    byId("closeMenu").addEventListener("click", () => setMenuOpen(false));
    menuPanel.addEventListener("click", (event) => {
      if (event.target === menuPanel) setMenuOpen(false);
    });
    byId("newGameButton").addEventListener("click", () =>
      setNewGameConfirm(true),
    );
    byId("cancelNewGame").addEventListener("click", () =>
      setNewGameConfirm(false),
    );
    graphicsQualitySelect.addEventListener("change", () => {
      setGraphicsSetting(graphicsQualitySelect.value);
    });
    adaptiveResolutionToggle.addEventListener("change", () => {
      preferences.setAdaptiveResolution(adaptiveResolutionToggle.checked);
      resetRenderQuality();
      autoGraphicsTier.reset();
      applyGraphicsProfile();
    });
    webglEffectsToggle.addEventListener("change", () => {
      preferences.setWebglEffects(webglEffectsToggle.checked);
      compositor.setEnabled(preferences.webglEffects);
      updateGraphicsStatus();
    });
    tiltShiftToggle.addEventListener("change", () => {
      preferences.setTiltShift(tiltShiftToggle.checked);
    });
    fpsCounterToggle.addEventListener("change", () => {
      preferences.setFpsCounter(fpsCounterToggle.checked);
      renderFpsCounter();
    });
    renderFpsCounter();
    updateGraphicsStatus();
    audioEnabledToggle.addEventListener("change", () =>
      setAudioSettings({ enabled: audioEnabledToggle.checked }),
    );
    for (const [channel, slider] of audioSliders)
      slider.addEventListener("input", () =>
        setAudioSettings({ [channel]: Number(slider.value) / 100 }),
      );
    renderAudioSettings();
  }

  return {
    setMenuOpen,
    setNewGameConfirm,
    updateGraphicsStatus,
    wireSettingsMenu,
  };
}
