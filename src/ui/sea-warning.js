import { hazardAhead } from "../core/maritime-hazards.js?v=2";
import { roughSeas, worldShoals } from "../world-data.js";
import { stormWarningCue } from "../core/soundscape.js";

export function createSeaWarning(ctx) {
  const {
    HULL_CRITICAL,
    WORLD,
    currentStormArc,
    encounterOverlay,
    game,
    hazardSpeedAdvice,
    hullConditionReadout,
    localSeaIce,
    playCue,
    seaProvisionStatus,
    session,
    ship,
    wrappedDistance,
  } = ctx;
  let lastStormStage = null;

  let lastSquallAhead = false;

  function updateSeaWarning() {
    const warning = document.getElementById("seaWarning");
    // Sea notices wait until a cinematic has finished.
    if (!encounterOverlay.hidden) {
      warning.hidden = true;
      return;
    }
    const lines = [];
    // The storm arc keeps its own line in the warning rail so the build-up is
    // readable even before any squall zone is actually ahead of the bow. Only
    // the stages that call for seamanship get a line; the break and afterglow
    // are scenery, not warnings.
    const arc = currentStormArc();
    const arcWarnings = {
      gathering: "WEATHER BUILDING · sky darkening to the windward",
      brewing: "STORM TELEGRAPH · swell rising, seabirds gone silent",
      tempest: "SQUALL OVERHEAD · all hands, shorten sail",
    };
    const arcWarning = arcWarnings[arc.stage];
    if (arcWarning && arc.grade >= 1) lines.push(arcWarning);
    const stormCue = stormWarningCue(lastStormStage, arc.stage);
    lastStormStage = arc.stage;
    const ahead = hazardAhead({
      position: ship,
      heading: ship.angle,
      distance: Math.max(230, ship.speed * 2),
      shoals: worldShoals,
      roughSeas,
      worldWidth: WORLD.w,
      iceAt: localSeaIce,
    });
    if (ahead?.type === "ice")
      lines.push(
        `SEA ICE ${ahead.distance < 60 ? "UNDER KEEL" : "AHEAD"} · floes slow the ship; steer for open water`,
      );
    else if (ahead?.type === "shoal")
      lines.push(
        `${ahead.name.toUpperCase()} ${ahead.distance < 60 ? "UNDER KEEL" : "AHEAD"} · ${hazardSpeedAdvice(45)}`,
      );
    const squallAhead = ahead?.type === "storm";
    if (stormCue) playCue(stormCue.cue, { severity: stormCue.severity });
    else if (squallAhead && !lastSquallAhead && !ship.anchored)
      playCue("storm", { severity: 1 });
    lastSquallAhead = squallAhead;
    if (ahead?.type === "storm")
      lines.push(
        `SQUALL ${ahead.distance < 60 ? "AROUND YOU" : "AHEAD"} · ${hazardSpeedAdvice(95)}`,
      );
    const stores = seaProvisionStatus();
    if (stores?.shortage)
      lines.push(
        `STORES EXHAUSTED · short rations cost about ${stores.moralePenalty} morale at landfall; make port`,
      );
    else if (stores && stores.watchesLeft <= 1)
      lines.push(
        `STORES RUNNING LOW · rations for about ${stores.watchesLeft} more watch${stores.watchesLeft === 1 ? "" : "es"}`,
      );
    const hullReading = hullConditionReadout();
    if (!session.currentPort && hullReading <= HULL_CRITICAL)
      lines.push(
        `HULL CRITICAL · ${hullReading}% · she will founder if the hull gives out; make port for repairs`,
      );
    const raider = game.seaRaid.raider;
    if (raider) {
      const distance = Math.round(
        wrappedDistance(ship.x, ship.y, raider.x, raider.y),
      );
      if (distance < 850)
        lines.push(
          raider.mode === "chase"
            ? "RAIDER PURSUING · turn or outrun them"
            : "UNKNOWN SAIL AHEAD · alter course to avoid",
        );
    }
    warning.hidden = lines.length === 0 || ship.anchored;
    const text = lines.join("  ·  ");
    if (warning.textContent !== text) warning.textContent = text;
  }

  return { updateSeaWarning };
}
