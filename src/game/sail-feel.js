// How sailing feels from the helm: the camera's weight (leading the bow,
// swinging into turns, pulling back in heavy weather), screen shake and
// hit-stop on hits and groundings, and a word from the crew on tacks and
// gybes. Presentation state only; nothing here is saved.
import { clamp } from "../core/math.js";
import {
  addImpact,
  createImpactState,
  impactShake,
  sailPresentation,
  tickImpact,
  updateCameraFeel,
} from "../core/sail-trim.js";
import { fireNoticeGate, tickNoticeGate } from "../core/notices.js";

// Seconds before a teaching line may show again.
const IRONS_REARM = 90;
const TACK_REARM = 240;

export function createSailFeel(ctx) {
  const {
    camera,
    currentStormArc,
    currentWeather,
    encounterTitleShowing,
    playCue,
    reducedMotion,
    restingZoom,
    session,
    ship,
    showMessage,
  } = ctx;
  let cameraFeel = null;
  let impact = createImpactState();
  // Teaching lines show once per incident and then rest a while.
  let gates = {
    irons: { armed: true, quietFor: 0 },
    tack: { armed: true, quietFor: 0 },
  };

  function stormLevel() {
    const arc = currentStormArc();
    const roughness = currentWeather().roughness ?? 0;
    return clamp(Math.max(arc.build ?? 0, (roughness - 0.35) / 0.55), 0, 1);
  }

  /** The camera's lead offset for this frame; also settles the zoom. */
  function followCamera(turnRate, dt) {
    cameraFeel = updateCameraFeel(cameraFeel, {
      heading: ship.angle,
      turnRate,
      speedRatio: ship.maxSpeed > 0 ? ship.speed / ship.maxSpeed : 0,
      storm: stormLevel(),
      dt,
      reducedMotion: reducedMotion.matches,
    });
    camera.zoom = restingZoom() * cameraFeel.zoom;
    return cameraFeel;
  }

  /** The share of the captain's zoom the weather currently allows. */
  function zoomFactor() {
    return cameraFeel?.zoom ?? 1;
  }

  function onImpact(trauma, hitstop = 0, kind = "hit") {
    if (session.automation) return;
    impact = addImpact(impact, trauma, {
      hitstop: reducedMotion.matches ? 0 : hitstop,
    });
    if (kind === "grounding") playCue("aground");
  }

  function onSailEvent(event) {
    if (session.automation) return;
    if (event.type === "tack" || event.type === "gybe") playCue("sails");
    if (event.type === "gybe" && event.hard) impact = addImpact(impact, 0.22);
    const titleShowing = encounterTitleShowing();
    if (event.type === "caught") {
      const notice = fireNoticeGate(gates.irons, !titleShowing);
      gates.irons = notice.gate;
      if (notice.show)
        showMessage(
          "IN IRONS · the sails are shaking empty. Bear away off the wind to fill them.",
          3,
        );
    } else if (event.type === "tack" && event.clean) {
      const notice = fireNoticeGate(gates.tack, !titleShowing);
      gates.tack = notice.gate;
      if (notice.show)
        showMessage(
          "Smartly tacked · she carried her way through the wind.",
          2,
        );
    }
  }

  /**
   * Called once per animation frame with real seconds. Returns true while a
   * hit-stop holds the action still.
   */
  function tick(realDt) {
    const result = tickImpact(impact, realDt);
    impact = result.state;
    // Notice gates rearm with real time, held or not.
    gates = {
      irons: tickNoticeGate(gates.irons, realDt, IRONS_REARM),
      tack: tickNoticeGate(gates.tack, realDt, TACK_REARM),
    };
    return result.held;
  }

  function shakeOffset(time) {
    return impactShake(impact, time, { reducedMotion: reducedMotion.matches });
  }

  /** Heel, strain, luff and spray for the player's hull this frame. */
  function presentation(moving) {
    const trim = session.sailTrim;
    if (!trim || !moving) return null;
    return sailPresentation(
      trim,
      ship.maxSpeed > 0 ? ship.speed / ship.maxSpeed : 0,
    );
  }

  return {
    followCamera,
    onImpact,
    onSailEvent,
    presentation,
    shakeOffset,
    tick,
    zoomFactor,
  };
}
