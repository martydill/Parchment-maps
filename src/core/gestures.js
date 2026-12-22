// The arithmetic behind the helm and chart controls: when a press is a tap
// rather than a drag, how far the touch joystick is pushed, the zoom steps,
// and which keys belong to the helm rather than the focused control.

// A press that moves further than this is a drag, not a tap (CSS pixels).
export const TAP_SLOP = 12;
// The chart starts panning once a drag has covered this much.
export const CHART_DRAG_SLOP = 6;
// How far the joystick's knob travels from its centre.
export const JOYSTICK_RADIUS = 42;

export function isTap(start, end, slop = TAP_SLOP) {
  return Math.hypot(end.x - start.x, end.y - start.y) <= slop;
}

/**
 * The knob's offset from the joystick's centre, held inside its ring, and
 * the steering vector and power it gives (each within -1..1 and 0..1).
 */
export function joystickVector(dx, dy, radius = JOYSTICK_RADIUS) {
  const reach = Math.hypot(dx, dy);
  const length = reach || 1;
  const scale = reach > radius ? radius / length : 1;
  const knobX = dx * scale;
  const knobY = dy * scale;
  return {
    knobX,
    knobY,
    x: knobX / radius,
    y: knobY / radius,
    power: Math.min(1, reach / radius),
  };
}

/** One zoom step in or out, kept within the chart's limits. */
export function steppedZoom(zoom, direction, { min, max, step }) {
  return Math.max(min, Math.min(max, zoom * (direction > 0 ? step : 1 / step)));
}

/** The distance between two touch points (CSS pixels). */
export function touchSpan(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * The zoom a pinch gives: the zoom it began at, scaled by how far the
 * fingers have spread or closed since, kept within the chart's limits.
 * A pinch that began with both fingers on one spot keeps the zoom.
 */
export function pinchZoom(startZoom, startSpan, span, { min, max }) {
  if (!(startSpan > 0) || !(span > 0)) return startZoom;
  return Math.max(min, Math.min(max, startZoom * (span / startSpan)));
}

/** 1 for a zoom-in key, -1 for zoom-out, 0 for any other key. */
export function zoomKeyDirection({ key, code }) {
  if (key === "+" || key === "=" || code === "NumpadAdd") return 1;
  if (key === "-" || key === "_" || code === "NumpadSubtract") return -1;
  return 0;
}

// HUD shortcuts: M opens or closes the world chart and L the captain's
// ledger. Browser shortcuts (with a modifier) and held-key repeats are left
// alone.
export function hudShortcut({ key, altKey, ctrlKey, metaKey, repeat }) {
  if (altKey || ctrlKey || metaKey || repeat || typeof key !== "string")
    return null;
  const lower = key.toLowerCase();
  if (lower === "m") return "chart";
  if (lower === "l") return "ledger";
  return null;
}

/** How far the arrow keys pan the open chart, by its width; 0 otherwise. */
export function chartPanStep({ key, altKey, ctrlKey, metaKey }, width) {
  if (altKey || ctrlKey || metaKey) return 0;
  const direction = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
  return direction * Math.max(40, width / 4);
}

/** How far the up and down arrows pan a zoomed chart, by its height. */
export function chartPanStepY({ key, altKey, ctrlKey, metaKey }, height) {
  if (altKey || ctrlKey || metaKey) return 0;
  const direction = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
  return direction * Math.max(40, height / 4);
}

/**
 * Whether a key press belongs to the focused control rather than the helm.
 * Text fields keep every key. Closing a panel returns focus to its HUD
 * button; buttons do nothing with the helm keys, so those steer unless the
 * button sits inside an open dialog or tab list, where they belong to it.
 */
export function keyBelongsToFocus({
  inTextField,
  onControl,
  helmKey,
  inFocusTrap,
}) {
  if (inTextField) return true;
  return onControl && (!helmKey || inFocusTrap);
}

/**
 * How near, in world units, a tap on the sea chart must land to pick a ship,
 * a discovery or a port. Zoomed out, the same finger covers more sea.
 */
export function tapReach(zoom) {
  return {
    ship: Math.max(34, 26 / zoom),
    discovery: Math.max(30, 18 / zoom),
    port: Math.max(45, 34 / zoom),
  };
}

/**
 * The tab a tab list's arrow, Home and End keys move to, wrapping at either
 * end; -1 for any other key or when no tab has focus.
 */
export function tabKeyIndex(key, index, count) {
  if (index < 0 || count <= 0) return -1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  return -1;
}
