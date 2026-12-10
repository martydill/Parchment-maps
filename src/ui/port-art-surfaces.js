import { PORT_ARRIVAL_DURATION, portArrivalFrame } from "../core/port-scene.js";
import { PORT_NAMES } from "../names.js";
import {
  cityAnchorPoints,
  cityScreenBounds,
  drawCityPlate,
} from "../city-plan-rendering.js";
import { drawHarborPlate } from "../harbor-plate.js";
import { hasPortMiniature } from "../port-miniatures.js";
import { layoutCityLabels } from "../core/city-plan.js";
import { sceneLighting } from "../core/lighting.js";

export function createPortArtSurfaces(ctx) {
  const {
    cityCallouts,
    cityPlanFor,
    cityPlanLabels,
    cityPlateResize,
    currentWeather,
    drawShip,
    game,
    harborEvolution,
    menuPortArt,
    playerShipLook,
    portScenePointers,
    portSeason,
    reducedMotion,
    sceneTimeOfDay,
    session,
  } = ctx;
  function drawMenuPort(surface, port, time) {
    const pointer = portScenePointers.get(surface);
    const lighting = sceneLighting(
      sceneTimeOfDay(),
      currentWeather().roughness,
      game.day,
    );
    const resources = port.resources.join(" ").toLowerCase();
    const name = hasPortMiniature(port.name)
      ? port.name
      : /iron|coal|ore|mine/.test(resources)
        ? PORT_NAMES.drazhOvek
        : /timber|grain|field/.test(resources)
          ? PORT_NAMES.vesperport
          : /pearl|fish|glass/.test(resources)
            ? PORT_NAMES.mirravel
            : PORT_NAMES.heliovar;
    const options = {
      width: surface.width,
      height: surface.height,
      name,
      time,
      lighting,
      season: portSeason(port),
      evolution: harborEvolution(port),
      windAngle: game.windAngle,
      pointer,
      reducedMotion: reducedMotion.matches,
      architecture: menuPortArt,
      ship:
        session.currentPort === port
          ? portArrivalFrame(PORT_ARRIVAL_DURATION).ship
          : undefined,
      drawPlayerShip(c, pose, light, clock) {
        c.save();
        c.translate(pose.x, pose.y);
        c.scale(pose.scale, pose.scale);
        drawShip(
          c,
          0,
          0,
          pose.angle,
          game.windAngle,
          game.windStrength,
          game.shipUpgrades.activeClass,
          2,
          {
            sailKey: surface,
            time: clock / 1000,
            roughness: currentWeather().roughness * 0.2,
            speed: pose.speed,
            anchored: pose.speed === 0,
            reducedMotion: reducedMotion.matches,
            lighting: light,
            ...playerShipLook(),
          },
        );
        c.restore();
      },
    };
    drawHarborPlate(surface, port, { ...options, art: menuPortArt });
  }

  let cityPlanHighlight = null;

  function drawPortCityPlan(surface, port, time) {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(surface.clientWidth * ratio);
    const height = Math.round(surface.clientHeight * ratio);
    if (!width || !height) return;
    if (surface.width !== width || surface.height !== height) {
      // Re-engraving the plate takes a few hundred milliseconds, so wait for
      // a resize to settle; CSS stretches the old plate meanwhile.
      const pending = cityPlateResize.get(surface);
      const size = `${width}x${height}`;
      if (pending?.size !== size) {
        cityPlateResize.set(surface, { size, since: performance.now() });
        if (surface.width > 1) return;
      } else if (performance.now() - pending.since < 180 && surface.width > 1)
        return;
      surface.width = width;
      surface.height = height;
    }
    const plan = cityPlanFor(port);
    drawCityPlate(surface, plan, {
      time,
      reducedMotion: reducedMotion.matches,
      highlight: cityPlanHighlight,
      callouts: cityCallouts.get(surface) ?? [],
    });
    placeCityLabels(surface, plan, ratio);
  }

  function placeCityLabels(surface, plan, ratio) {
    const key = `${plan.name}|${plan.seed}|${surface.width}x${surface.height}`;
    if (cityPlanLabels.get(surface) === key) return;
    const scene = surface.parentElement;
    const buttons = [
      ...scene.querySelectorAll(".city-location[data-landmark]"),
    ];
    const sizes = {};
    for (const button of buttons)
      sizes[button.dataset.landmark] = {
        width: button.offsetWidth,
        height: button.offsetHeight,
      };
    if (buttons.some((button) => !button.offsetWidth)) return;
    const width = surface.clientWidth;
    const height = surface.clientHeight;
    const anchors = cityAnchorPoints(plan, surface.width, surface.height).map(
      (anchor) => ({ ...anchor, x: anchor.x / ratio, y: anchor.y / ratio }),
    );
    const heading = scene.querySelector(".city-scene-heading");
    const note = scene.querySelector(".city-map-note");
    const reserved = [heading, note].filter(Boolean).map((element) => ({
      left: element.offsetLeft - 6,
      top: element.offsetTop - 6,
      width: element.offsetWidth + 12,
      height: element.offsetHeight + 12,
    }));
    reserved.push(
      { left: width - 125, top: 0, width: 125, height: 130 },
      { left: width - 235, top: height - 70, width: 235, height: 70 },
    );
    const city = cityScreenBounds(plan, surface.width, surface.height);
    const avoid = [
      {
        left: city.left / ratio,
        top: city.top / ratio,
        width: city.width / ratio,
        height: city.height / ratio,
      },
    ];
    const layout = layoutCityLabels(anchors, {
      width,
      height,
      sizes,
      reserved,
      avoid,
    });
    const callouts = [];
    for (const button of buttons) {
      const spot = layout[button.dataset.landmark];
      if (!spot) continue;
      button.style.left = `${spot.left}px`;
      button.style.top = `${spot.top}px`;
      callouts.push({
        id: button.dataset.landmark,
        anchor: { x: spot.anchor.x * ratio, y: spot.anchor.y * ratio },
        end: { x: spot.end.x * ratio, y: spot.end.y * ratio },
      });
    }
    cityCallouts.set(surface, callouts);
    cityPlanLabels.set(surface, key);
  }

  // Landmark buttons and the city plan light the place under the pointer.
  function wireCityPlanHighlights() {
    const surface = document.getElementById("portCityIllustration");
    const scene = surface.parentElement;
    for (const button of scene.querySelectorAll(".city-location")) {
      const show = () => (cityPlanHighlight = button.dataset.landmark);
      const hide = () => {
        if (cityPlanHighlight === button.dataset.landmark)
          cityPlanHighlight = null;
      };
      button.addEventListener("pointerenter", show);
      button.addEventListener("focus", show);
      button.addEventListener("pointerleave", hide);
      button.addEventListener("blur", hide);
    }
    const nearestLandmark = (event) => {
      if (!session.currentPort) return null;
      const rect = surface.getBoundingClientRect();
      const ratio = surface.width / rect.width;
      const x = (event.clientX - rect.left) * ratio;
      const y = (event.clientY - rect.top) * ratio;
      let best = null;
      for (const anchor of cityAnchorPoints(
        cityPlanFor(session.currentPort),
        surface.width,
        surface.height,
      )) {
        const distance = Math.hypot(anchor.x - x, anchor.y - y) / ratio;
        if (distance < 28 && (!best || distance < best.distance))
          best = { id: anchor.id, distance };
      }
      return best?.id ?? null;
    };
    surface.addEventListener("pointermove", (event) => {
      const id = nearestLandmark(event);
      surface.style.cursor = id ? "pointer" : "";
      cityPlanHighlight = id;
    });
    surface.addEventListener("pointerleave", () => {
      cityPlanHighlight = null;
    });
    surface.addEventListener("click", (event) => {
      const id = nearestLandmark(event);
      if (id)
        scene.querySelector(`.city-location[data-landmark="${id}"]`).click();
    });
  }

  let lastPortPanelFrame = 0;

  // `now` is the real frame clock, which paces redraws; `sceneTime` drives
  // the plates' animation. An automated voyage passes its own simulated
  // clock, which stands still between steps, so it cannot pace the redraws.
  function animatePortPanels(now, sceneTime = now) {
    if (now - lastPortPanelFrame < (reducedMotion.matches ? 250 : 33)) return;
    const elapsed = Math.min(100, now - lastPortPanelFrame);
    lastPortPanelFrame = now;
    for (const [id, port] of [
      ["portCityIllustration", session.currentPort],
      ["townIllustration", session.selectedTown],
    ]) {
      const surface = document.getElementById(id);
      if (
        !port ||
        !surface.closest(".port-panel").classList.contains("active") ||
        !surface.getClientRects().length
      )
        continue;
      if (id === "portCityIllustration") {
        drawPortCityPlan(surface, port, sceneTime);
        continue;
      }
      const pointer = portScenePointers.get(surface);
      const mix = 1 - Math.exp(-elapsed / 110);
      pointer.x += (pointer.targetX - pointer.x) * mix;
      pointer.y += (pointer.targetY - pointer.y) * mix;
      drawMenuPort(surface, port, sceneTime);
    }
  }

  return {
    wireCityPlanHighlights,
    animatePortPanels,
    drawMenuPort,
    drawPortCityPlan,
  };
}
