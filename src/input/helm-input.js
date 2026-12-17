// The helm's controls: keyboard steering and zoom, the mouse wheel, and the
// touch joystick. They fill the shared key set and input vector that the
// sailing model reads each frame.
import { isHelmKey } from "../core/sailing.js";
import {
  joystickVector,
  keyBelongsToFocus,
  zoomKeyDirection,
} from "../core/gestures.js";

// Open panels, dialogs and tab lists keep the helm keys for their own controls.
const HELM_KEY_FOCUS_TRAPS = [
  "[role='dialog']",
  "[aria-modal='true']",
  "[role='tablist']",
  "#minimapWrap",
  "#discoveryPanel",
  "#vesselPanel",
  "#ledgerPanel",
  "#shipPanel",
  "#menuPanel",
].join(", ");

const SCROLL_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "];

export function wireHelmInput({
  canvas,
  changeZoom,
  encounters,
  input,
  joystick,
  keys,
  stick,
  target = globalThis,
}) {
  target.addEventListener("keydown", (event) => {
    if (encounters.active || event.defaultPrevented) return;
    const focus = event.target;
    if (
      keyBelongsToFocus({
        inTextField: Boolean(
          focus.closest?.("input, textarea, select, [contenteditable='true']"),
        ),
        onControl: Boolean(focus.closest?.("button, summary, a")),
        helmKey: isHelmKey(event.key),
        inFocusTrap: Boolean(focus.closest?.(HELM_KEY_FOCUS_TRAPS)),
      })
    )
      return;
    const zoom = zoomKeyDirection(event);
    if (zoom) {
      changeZoom(zoom);
      event.preventDefault();
      return;
    }
    keys.add(event.key.toLowerCase());
    if (SCROLL_KEYS.includes(event.key)) event.preventDefault();
  });
  target.addEventListener("keyup", (event) =>
    keys.delete(event.key.toLowerCase()),
  );
  // A key held while the window loses focus never sends its keyup, so release
  // the helm rather than letting the ship sail on unattended.
  target.addEventListener("blur", () => keys.clear());

  canvas.addEventListener(
    "wheel",
    (event) => {
      changeZoom(event.deltaY < 0 ? 1 : -1);
      event.preventDefault();
    },
    { passive: false },
  );

  let joyPointer = null;
  function moveJoy(event) {
    const ring = joystick.getBoundingClientRect();
    const push = joystickVector(
      event.clientX - (ring.left + ring.width / 2),
      event.clientY - (ring.top + ring.height / 2),
    );
    stick.style.transform = `translate(${push.knobX}px,${push.knobY}px)`;
    input.x = push.x;
    input.y = push.y;
    input.power = push.power;
  }
  function endJoy(event) {
    if (event.pointerId !== joyPointer) return;
    joyPointer = null;
    input.x = 0;
    input.y = 0;
    input.power = 0;
    stick.style.transform = "translate(0,0)";
  }
  joystick.addEventListener("pointerdown", (event) => {
    joyPointer = event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    moveJoy(event);
  });
  joystick.addEventListener("pointermove", (event) => {
    if (event.pointerId === joyPointer) moveJoy(event);
  });
  joystick.addEventListener("pointerup", endJoy);
  joystick.addEventListener("pointercancel", endJoy);

  return {
    // Lets go of the helm: no key held, the joystick centred.
    releaseHelm() {
      keys.clear();
      input.x = input.y = input.power = 0;
      joyPointer = null;
      stick.style.transform = "translate(0,0)";
    },
  };
}
