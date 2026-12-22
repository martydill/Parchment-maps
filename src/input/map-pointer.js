// Taps on the sea and on the chart: a short press picks the fleet ship,
// merchant, discovery or port under it; a longer drag pans the chart. Two
// fingers on the sea pinch the zoom.
import {
  CHART_DRAG_SLOP,
  chartPanStep,
  chartPanStepY,
  isTap,
  pinchZoom,
  tapReach,
  touchSpan,
  zoomKeyDirection,
} from "../core/gestures.js";
import { CHART_ZOOM_STEP } from "../core/chart.js";
import {
  chartIsPannable,
  chartWorldPoint,
  panChart,
  zoomChart,
} from "../ui/chart-panel.js";

// How long the chart's zoom must rest before the sheet is drawn again.
const CHART_ZOOM_SETTLE_MS = 140;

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
    pinch = { span: touchSpan(a, b), zoom: camera.zoom };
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

  // The chart zooms about the pointer (the wheel), a pinch's midpoint or
  // its centre (the + and - keys). Each step stretches the drawn sheet at
  // once; the whole sheet is drawn again, sharp, once the steps pause.
  let zoomRedraw = 0;
  function zoomChartBy(factor, clientX, clientY) {
    const rect = minimap.getBoundingClientRect();
    const zoomed = zoomChart(
      factor,
      Number.isFinite(clientX) ? clientX - rect.left : undefined,
      Number.isFinite(clientY) ? clientY - rect.top : undefined,
    );
    if (zoomed) {
      clearTimeout(zoomRedraw);
      zoomRedraw = setTimeout(renderChart, CHART_ZOOM_SETTLE_MS);
    }
    return zoomed;
  }
  minimap.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      if (!event.deltaY) return;
      zoomChartBy(
        event.deltaY < 0 ? CHART_ZOOM_STEP : 1 / CHART_ZOOM_STEP,
        event.clientX,
        event.clientY,
      );
    },
    { passive: false },
  );

  // A chart larger than its view pans by dragging; a short press is a tap,
  // and two fingers pinch its zoom. A finger may land on a harbor's marker
  // or name above the chart, so the pinch is followed on the chart's whole
  // frame, ahead of the marker's own handlers.
  let chartDrag = null;
  const chartTouches = new Map();
  let chartPinch = null;
  // Set from a pinch's start until its last finger lifts, so the finger
  // that lifts last is not taken for a tap; and when that was, so a marker
  // under it does not take the pinch's end for a click.
  let chartPinched = false;
  let pinchEndedAt = -Infinity;
  const PINCH_CLICK_GUARD_MS = 400;
  const onChart = (event) =>
    event.target === minimap ||
    Boolean(event.target?.closest?.("#chartedCities"));
  minimapWrap.addEventListener(
    "pointerdown",
    (event) => {
      if (!onChart(event)) return;
      chartTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (chartTouches.size !== 2) return;
      const [a, b] = [...chartTouches.values()];
      chartPinch = { span: touchSpan(a, b) };
      chartPinched = true;
      // A pinch is never a tap or a drag.
      chartDrag = null;
    },
    true,
  );
  minimapWrap.addEventListener(
    "pointermove",
    (event) => {
      if (!chartTouches.has(event.pointerId)) return;
      chartTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (!chartPinch || chartTouches.size !== 2) return;
      const [a, b] = [...chartTouches.values()];
      const span = touchSpan(a, b);
      if (chartPinch.span > 0 && span > 0) {
        zoomChartBy(span / chartPinch.span, (a.x + b.x) / 2, (a.y + b.y) / 2);
        chartPinch.span = span;
      }
    },
    true,
  );
  function releaseChartTouch(event) {
    if (!chartTouches.delete(event.pointerId)) return;
    if (chartTouches.size < 2) chartPinch = null;
    if (chartPinched) pinchEndedAt = performance.now();
    if (!chartTouches.size) chartPinched = false;
  }
  for (const type of ["pointerup", "pointercancel"])
    minimapWrap.addEventListener(
      type,
      (event) => {
        // The chart's own pointerup reads whether this finger ended a pinch.
        event.chartPinch = chartPinched;
        releaseChartTouch(event);
      },
      true,
    );
  minimapWrap.addEventListener(
    "click",
    (event) => {
      if (
        onChart(event) &&
        performance.now() - pinchEndedAt < PINCH_CLICK_GUARD_MS
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );
  minimap.addEventListener("pointerdown", (event) => {
    if (chartPinched) return;
    minimap.setPointerCapture?.(event.pointerId);
    chartDrag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      moved: 0,
    };
  });
  minimap.addEventListener("pointermove", (event) => {
    if (chartPinched || !chartDrag || chartDrag.id !== event.pointerId) return;
    const dx = event.clientX - chartDrag.x;
    const dy = event.clientY - chartDrag.y;
    chartDrag.x = event.clientX;
    chartDrag.y = event.clientY;
    chartDrag.moved += Math.hypot(dx, dy);
    if (chartDrag.moved > CHART_DRAG_SLOP && chartIsPannable())
      panChart(-dx, -dy);
  });
  minimap.addEventListener("pointercancel", () => (chartDrag = null));
  minimapWrap.addEventListener("keydown", (event) => {
    if (event.defaultPrevented) return;
    const zoom = zoomKeyDirection(event);
    if (zoom) {
      event.preventDefault();
      zoomChartBy(zoom > 0 ? CHART_ZOOM_STEP : 1 / CHART_ZOOM_STEP);
      return;
    }
    const step = chartPanStep(event, minimap.clientWidth);
    const stepY = chartPanStepY(event, minimap.clientHeight);
    if ((step || stepY) && panChart(step, stepY)) {
      event.preventDefault();
      renderChart();
    }
  });
  minimap.addEventListener("pointerup", (event) => {
    if (event.chartPinch) {
      chartDrag = null;
      return;
    }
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
