import { beginEncounter } from "../core/encounters.js";

export function createEncounterIntro(ctx) {
  const {
    camera,
    cancelTap,
    encounterAudio,
    encounterOverlay,
    encounters,
    keys,
    openCombatEncounter,
    reducedMotion,
    releaseHelm,
    restingZoom,
    session,
    ship,
  } = ctx;
  let encounterFocus = null;

  let encounterInertElements = [];

  let debugPreviewPanels = [];

  function startEncounterIntro(encounter) {
    if (!beginEncounter(encounters, encounter, camera)) return false;
    if (encounter.preview) {
      debugPreviewPanels = [
        ...document.querySelectorAll(
          "body > div:not(#hud):not(#mapOpening):not(#encounterIntro):not(#debugMenu):not(#message)",
        ),
      ]
        .filter((panel) => panel.getClientRects().length > 0)
        .map((panel) => ({
          panel,
          display: panel.style.display,
        }));
      for (const { panel } of debugPreviewPanels) panel.style.display = "none";
    }
    if (encounterOverlay.hidden) {
      encounterFocus = document.activeElement;
      encounterInertElements = [...document.body.children].filter(
        (element) => element !== encounterOverlay && !element.inert,
      );
      for (const element of encounterInertElements) element.inert = true;
    }
    releaseHelm();
    cancelTap();
    encounterOverlay.dataset.kind = encounter.kind;
    document.getElementById("encounterEyebrow").textContent = {
      raider: "Hostile sails · encounter",
      monster: "From the depths · sea monster",
    }[encounter.kind];
    document.getElementById("encounterName").textContent = encounter.name;
    encounterOverlay.style.setProperty(
      "--encounter-bars",
      reducedMotion.matches ? 1 : 0,
    );
    encounterOverlay.style.setProperty(
      "--encounter-banner",
      reducedMotion.matches ? 1 : 0,
    );
    encounterOverlay.hidden = false;
    document.body.classList.add("encounter-active");
    document.getElementById("skipEncounter").focus({ preventScroll: true });
    encounterAudio.play();
    return true;
  }

  function finishEncounterIntro(active = encounters.active) {
    encounters.active = null;
    encounterAudio.stop();
    encounterOverlay.hidden = true;
    document.body.classList.remove("encounter-active");
    for (const element of encounterInertElements) element.inert = false;
    encounterInertElements = [];
    for (const { panel, display } of debugPreviewPanels)
      panel.style.display = display;
    debugPreviewPanels = [];
    if (active?.kind !== "raider" || !session.pendingEncounterCombat) {
      camera.x = ship.x;
      camera.y = ship.y;
      camera.zoom = restingZoom();
    }
    keys.clear();
    if (session.pendingEncounterCombat) {
      const { encounter, stats } = session.pendingEncounterCombat;
      session.pendingEncounterCombat = null;
      // Opening the encounter focuses its heading, not a choice.
      openCombatEncounter(encounter, stats);
    } else if (encounterFocus?.isConnected)
      encounterFocus.focus({ preventScroll: true });
    encounterFocus = null;
  }

  // Where focus returns after an encounter's title card.
  function encounterReturnFocus() {
    return encounterFocus;
  }

  return { encounterReturnFocus, finishEncounterIntro, startEncounterIntro };
}
