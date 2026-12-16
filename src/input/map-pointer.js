// Taps on the sea and on the chart: a short press picks the fleet ship,
// merchant, discovery or port under it; a longer drag pans the chart. Two
// fingers on the sea pinch the zoom.
import {
  CHART_DRAG_SLOP,
  chartPanStep,
  isTap,
  pinchZoom,
  tapReach,
  touchSpan,
} from "../core/gestures.js";
import {
  chartIsPannable,
  chartWorldPoint,
  panChart,
} from "../ui/chart-panel.js";

export function wireMapPointer(deps) {
  const {
    WORLD,
    camera,
    canvas,
    claimDiscovery,
    discoveryAtPoint,
    minimap,
    minimapWrap,
    nearestFleetShip,
    nearestKnownPort,
    nearestVisibleMerchant,
    nearestWrappedX,
    openDiscoveryDetails,
    openFleetLedger,
    openTownDetails,
    openVesselDetails,
    renderChart,
    // The captain's chosen zoom, without speed framing's lean.
    restingZoom = () => camera.zoom,
    screenToWorld,
    session,
    setZoom,
    zoomLimits,
    matchMedia = globalThis.matchMedia,
  } = deps;

  // Taps reach the sea only on the open chart, not under a harbor or town.
  const seaTakesTaps = () =>
    session.gameStarted && !session.selectedTown && !session.currentPort;

  // Every finger or pointer pressed on the sea, by id, and the pinch the
  // first two of them make: the span and zoom it began at.
  const presses = new Map();
  let pinch = null;
  const pressPoints = () => [...presses.values()].slice(0, 2);
  function beginPinch() {
    const [a, b] = pressPoints();
    pinch = { span: touchSpan(a, b), zoom: restingZoom() };
  }
  function release(event) {
    if (!presses.delete(event.pointerId)) return;
    // A finger lifted mid-pinch hands the pinch to the two still down, if any.
    pinch = null;
    if (presses.size >= 2) beginPinch();
  }

  let tapStart = null;
  canvas.addEventListener("pointerdown", (event) => {
    presses.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (presses.size === 1) {
      if (seaTakesTaps()) tapStart = { x: event.clientX, y: event.clientY };
      return;
    }
    // A second finger makes the press a pinch, never a tap.
    tapStart = null;
    if (presses.size === 2) beginPinch();
  });
  canvas.addEventListener("pointercancel", (event) => {
    release(event);
    tapStart = null;
  });
  canvas.addEventListener("pointerup", (event) => {
    release(event);
    const start = tapStart;
    tapStart = null;
    if (!start || !seaTakesTaps()) return;
    if (!isTap(start, { x: event.clientX, y: event.clientY })) return;
    const world = screenToWorld(event.clientX, event.clientY);
    const reach = tapReach(camera.zoom);
    if (nearestFleetShip(world.x, world.y, reach.ship)) {
      openFleetLedger();
      return;
    }
    const merchant = nearestVisibleMerchant(world.x, world.y, reach.ship);
    if (merchant) {
      openVesselDetails(merchant);
      return;
    }
    const near = session.nearDiscovery;
    if (near) {
      const dx = nearestWrappedX(near.x, world.x) - world.x;
      if (Math.hypot(dx, near.y - world.y) < reach.discovery) {
        claimDiscovery(near);
        return;
      }
    }
    const discovery = discoveryAtPoint(world.x, world.y, reach.discovery);
    if (discovery) {
      openDiscoveryDetails(discovery);
      return;
    }
    const port = nearestKnownPort(world.x, world.y, reach.port);
    if (port) openTownDetails(port);
  });
  // A fine pointer shows when it is over something a tap would open.
  canvas.addEventListener("pointermove", (event) => {
    const press = presses.get(event.pointerId);
    if (press) {
      press.x = event.clientX;
      press.y = event.clientY;
      if (pinch) {
        const [a, b] = pressPoints();
        setZoom(pinchZoom(pinch.zoom, pinch.span, touchSpan(a, b), zoomLimits));
        return;
      }
    }
    if (!matchMedia("(pointer:fine)").matches || !seaTakesTaps()) return;
    const world = screenToWorld(event.clientX, event.clientY);
    const reach = tapReach(camera.zoom);
    canvas.style.cursor =
      nearestFleetShip(world.x, world.y, reach.ship) ||
      nearestVisibleMerchant(world.x, world.y, reach.ship) ||
      discoveryAtPoint(world.x, world.y, reach.discovery) ||
      nearestKnownPort(world.x, world.y, reach.port)
        ? "pointer"
        : "default";
  });

  // A chart narrower than the world pans by dragging; a short press is a tap.
  let chartDrag = null;
  minimap.addEventListener("pointerdown", (event) => {
    chartDrag = { id: event.pointerId, x: event.clientX, moved: 0 };
    if (chartIsPannable()) minimap.setPointerCapture?.(event.pointerId);
  });
  minimap.addEventListener("pointermove", (event) => {
    if (!chartDrag || chartDrag.id !== event.pointerId) return;
    const dx = event.clientX - chartDrag.x;
    chartDrag.x = event.clientX;
    chartDrag.moved += Math.abs(dx);
    if (chartDrag.moved > CHART_DRAG_SLOP) panChart(-dx);
  });
  minimap.addEventListener("pointercancel", () => (chartDrag = null));
  minimapWrap.addEventListener("keydown", (event) => {
    if (event.defaultPrevented) return;
    const step = chartPanStep(event, minimap.clientWidth);
    if (step && panChart(step)) {
      event.preventDefault();
      renderChart();
    }
  });
  minimap.addEventListener("pointerup", (event) => {
    const dragged =
      chartDrag?.id === event.pointerId && chartDrag.moved > CHART_DRAG_SLOP;
    chartDrag = null;
    // Lay the callouts out again for the part of the chart now in view.
    if (dragged) return renderChart();
    const point = chartWorldPoint(
      event.clientX,
      event.clientY,
      minimap.getBoundingClientRect(),
      WORLD,
    );
    if (!point) return;
    const { x, y } = point;
    if (nearestFleetShip(x, y, 58)) {
      openFleetLedger();
      return;
    }
    const merchant = nearestVisibleMerchant(x, y, 58);
    if (merchant) {
      openVesselDetails(merchant);
      return;
    }
    const port = nearestKnownPort(x, y, 72);
    if (port) openTownDetails(port);
  });

  return {
    // An encounter's cinematic cancels a press begun before it.
    cancelTap() {
      tapStart = null;
      presses.clear();
      pinch = null;
    },
  };
}
