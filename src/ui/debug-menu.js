// The developer menu, shown only with ?debug: its controls, their stored
// choices, and the buttons that stage encounters. The scenarios themselves
// are in game/debug-scenarios.js.
import {
  DEBUG_TOOLS_KEY,
  parseDebugSettings,
  resolveDebugToolsAccess,
  setDebugShipClass,
} from "../core/debug-settings.js";
import {
  DEBUG_DAMAGE_PRESETS,
  debugWeatherPatterns,
} from "../data/debug-presets.js";
import { SHIP_CLASSES } from "../core/upgrades.js";
import { DEBUG_SETTINGS_KEY } from "../storage-keys.js";

function addOptions(select, entries) {
  for (const [value, label] of entries) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    select.append(option);
  }
}

export function createDebugMenu(deps) {
  const {
    afterShipClassChange,
    applyDebugSettings,
    automationConfig,
    cargoCount,
    game,
    location = globalThis.location,
    refreshDebugScene,
    releaseHelm,
    resetDebugScene,
    runDebugEncounter,
    saveGameState,
    session,
    showMessage,
    storage,
  } = deps;
  const byId = (id) => document.getElementById(id);
  const button = byId("debugButton");
  const menu = byId("debugMenu");
  const shipType = byId("debugShipType");
  const pause = byId("debugPause");
  const selects = {
    raiderStrength: byId("debugRaiderStrength"),
    weather: byId("debugWeather"),
    arc: byId("debugArc"),
    time: byId("debugTime"),
    season: byId("debugSeason"),
    damage: byId("debugDamage"),
  };

  function readDebugSettings() {
    return {
      ...Object.fromEntries(
        Object.entries(selects).map(([field, select]) => [field, select.value]),
      ),
      paused: pause.checked,
    };
  }

  function saveDebugSettings() {
    if (automationConfig) return;
    try {
      storage.setItem(DEBUG_SETTINGS_KEY, JSON.stringify(readDebugSettings()));
    } catch {
      // Keep the controls usable if preference storage is unavailable or full.
    }
  }

  function debugToolsEnabled() {
    try {
      const access = resolveDebugToolsAccess(
        location.search,
        storage.getItem(DEBUG_TOOLS_KEY),
      );
      if (access.store) storage.setItem(DEBUG_TOOLS_KEY, access.store);
      return access.enabled;
    } catch {
      return new URLSearchParams(location.search).has("debug");
    }
  }

  // The stored choices, kept to the options each control still offers.
  function restoreDebugSettings(enabled) {
    let stored = null;
    try {
      stored =
        automationConfig || !enabled
          ? null
          : storage.getItem(DEBUG_SETTINGS_KEY);
    } catch {
      // Fall back to defaults when preference storage cannot be read.
    }
    const restored = parseDebugSettings(
      stored,
      Object.fromEntries(
        Object.entries(selects).map(([field, select]) => [
          field,
          [...select.options].map((option) => option.value),
        ]),
      ),
    );
    for (const [field, select] of Object.entries(selects))
      select.value = restored[field];
    pause.checked = restored.paused;
  }

  function closeDebugMenu(restoreFocus = true) {
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (restoreFocus) button.focus({ preventScroll: true });
  }

  function openOrCloseMenu() {
    if (!menu.hidden) {
      closeDebugMenu();
      return;
    }
    shipType.value = game.shipUpgrades.activeClass;
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    byId("closeDebug").focus({ preventScroll: true });
  }

  // Tab and Shift+Tab cycle within the open menu.
  function trapFocus(event) {
    if (event.key !== "Tab") return;
    const controls = [...menu.querySelectorAll("button, select, input")];
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function changeShipClass() {
    const result = setDebugShipClass(game, shipType.value, cargoCount());
    if (!result.ok) {
      shipType.value = game.shipUpgrades.activeClass;
      showMessage(result.reason);
      return;
    }
    afterShipClassChange();
    refreshDebugScene();
    saveGameState();
    showMessage(`Now sailing ${result.shipClass.name}.`);
  }

  function resetControls() {
    resetDebugScene();
    for (const field of ["weather", "arc", "time", "season", "damage"])
      selects[field].value = "auto";
    pause.checked = false;
    saveDebugSettings();
    refreshDebugScene();
  }

  /**
   * Fills the controls, restores their stored choices and applies them,
   * and wires the menu. Players never see the developer menu, and its scene
   * overrides only apply while the tools are switched on.
   */
  function wireDebugMenu() {
    addOptions(
      shipType,
      Object.values(SHIP_CLASSES).map((shipClass) => [
        shipClass.id,
        shipClass.name,
      ]),
    );
    addOptions(
      selects.weather,
      debugWeatherPatterns.map((weather) => [weather.name, weather.name]),
    );
    addOptions(
      selects.damage,
      Object.entries(DEBUG_DAMAGE_PRESETS).map(([id, preset]) => [
        id,
        preset.label,
      ]),
    );
    const enabled = debugToolsEnabled();
    button.hidden = !enabled;
    restoreDebugSettings(enabled);
    applyDebugSettings(readDebugSettings());

    button.addEventListener("click", openOrCloseMenu);
    byId("closeDebug").addEventListener("click", () => closeDebugMenu());
    document.addEventListener("pointerdown", (event) => {
      if (
        !menu.hidden &&
        !menu.contains(event.target) &&
        !button.contains(event.target)
      )
        closeDebugMenu(false);
    });
    menu.addEventListener("keydown", trapFocus);
    shipType.addEventListener("change", changeShipClass);
    for (const select of Object.values(selects))
      select.addEventListener("change", () => {
        applyDebugSettings(readDebugSettings());
        saveDebugSettings();
        refreshDebugScene();
      });
    pause.addEventListener("change", () => {
      session.debugPaused = pause.checked;
      saveDebugSettings();
      releaseHelm();
    });
    byId("resetDebug").addEventListener("click", resetControls);
    menu.addEventListener("click", (event) => {
      const trigger = event.target.closest("[data-debug-encounter]");
      if (trigger)
        runDebugEncounter(trigger.dataset.debugEncounter, {
          startCombat: trigger.dataset.debugCombat === "true",
          strength: Number(selects.raiderStrength.value),
          beforeIntro: () => closeDebugMenu(),
        });
    });
  }

  return { closeDebugMenu, wireDebugMenu };
}
