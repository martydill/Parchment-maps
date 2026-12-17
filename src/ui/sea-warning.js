import { hazardAhead } from "../core/maritime-hazards.js";
import { roughSeas, worldShoals } from "../world-data.js";
import { stormWarningCue } from "../core/soundscape.js";
import { weatherLightning } from "../core/weather.js";

export function createSeaWarning(ctx) {
  const {
    HULL_CRITICAL,
    WORLD,
    currentStormArc,
    currentWeather,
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

  // Each standing condition is a card in the notice stack, styled like a
  // passing notice. A card already showing is kept, so only a new
  // condition plays the arrival animation.
  function renderConditions(warning, lines) {
    const cards = new Map(
      [...warning.children].map((card) => [card.textContent, card]),
    );
    const next = lines.map(({ text, kind }) => {
      const card = cards.get(text) ?? document.createElement("p");
      card.className = "notice event show condition";
      card.dataset.kind = kind;
      card.textContent = text;
      return card;
    });
    if (
      next.length !== warning.children.length ||
      next.some((card, index) => warning.children[index] !== card)
    )
      warning.replaceChildren(...next);
  }

  function updateSeaWarning() {
    const warning = document.getElementById("seaWarning");
    // Sea notices wait until a cinematic has finished.
    if (!encounterOverlay.hidden) {
      warning.hidden = true;
      return;
    }
    const lines = [];
    const warn = (text, kind = "warning") => lines.push({ text, kind });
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
    if (arcWarning && arc.grade >= 1)
      warn(arcWarning, arc.stage === "tempest" ? "danger" : "warning");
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
    const close = ahead && ahead.distance < 60;
    const closeKind = close ? "danger" : "warning";
    if (ahead?.type === "ice")
      warn(
        `SEA ICE ${close ? "UNDER KEEL" : "AHEAD"} · floes slow the ship; steer for open water`,
        closeKind,
      );
    else if (ahead?.type === "shoal")
      warn(
        `${ahead.name.toUpperCase()} ${close ? "UNDER KEEL" : "AHEAD"} · ${hazardSpeedAdvice(45)}`,
        closeKind,
      );
    const squallAhead = ahead?.type === "storm";
    // Thunder rolls only while lightning is on screen, as strikes or as sheet
    // lightning flickering in the brewing cloud; otherwise only bells toll.
    const thunder =
      weatherLightning(currentWeather()) > 0.01 || arc.flicker > 0.01;
    if (stormCue)
      playCue(stormCue.cue, { severity: stormCue.severity, thunder });
    else if (squallAhead && !lastSquallAhead && !ship.anchored)
      playCue("storm", { severity: 1, thunder });
    lastSquallAhead = squallAhead;
    if (ahead?.type === "storm")
      warn(
        `SQUALL ${close ? "AROUND YOU" : "AHEAD"} · ${hazardSpeedAdvice(95)}`,
        closeKind,
      );
    const stores = seaProvisionStatus();
    if (stores?.shortage)
      // Morale cannot fall below nothing, so a penalty past what the crew has
      // left is named for what it does rather than as an impossible figure.
      warn(
        stores.moralePenalty >= game.operations.morale
          ? "STORES EXHAUSTED · short rations will leave the crew with no morale at landfall; make port"
          : `STORES EXHAUSTED · short rations cost about ${stores.moralePenalty} morale at landfall; make port`,
        "danger",
      );
    else if (stores && stores.watchesLeft <= 1)
      warn(
        `STORES RUNNING LOW · rations for about ${stores.watchesLeft} more watch${stores.watchesLeft === 1 ? "" : "es"}`,
      );
    const hullReading = hullConditionReadout();
    if (!session.currentPort && hullReading <= HULL_CRITICAL)
      warn(
        hullReading > 0
          ? `HULL CRITICAL · ${hullReading}% · she will founder if the hull gives out; make port for repairs`
          : "HULL CRITICAL · 0% · one more blow will sink her; make port for repairs",
        "danger",
      );
    const raider = game.seaRaid.raider;
    if (raider) {
      const distance = Math.round(
        wrappedDistance(ship.x, ship.y, raider.x, raider.y),
      );
      if (distance < 850)
        warn(
          raider.mode === "chase"
            ? "RAIDER PURSUING · turn or outrun them"
            : "UNKNOWN SAIL AHEAD · alter course to avoid",
          raider.mode === "chase" ? "danger" : "warning",
        );
    }
    warning.hidden = lines.length === 0 || ship.anchored;
    renderConditions(warning, lines);
  }

  return { updateSeaWarning };
}
