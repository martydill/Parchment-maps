import {
  MAP_TILT_COS,
  pixelAlignedMapOrigin,
  visibleWorldCopies,
} from "./core/projection.js";
import { MAX_LIGHTHOUSE_REACH } from "./core/seascape.js";
import { chartView } from "./core/sheet-window.js";
import { bioluminescentSeas, lands, ports } from "./world-data.js";
import { compositorGrade, vignetteShape } from "./core/post-grade.js";
import { createWorldLayerCache } from "./world-layer-cache.js";
import {
  drawNightAtmosphere,
  drawShipLanterns,
} from "./atmosphere-rendering.js";
import { fleetRenderObject } from "./core/fleet.js";
import { inkRelief, paperLight } from "./core/paper-relief.js";
import { sceneLighting } from "./core/lighting.js";
import { coastalFogSites } from "./core/weather-light.js";
import { vesselBioluminescence } from "./core/bioluminescence.js";
import { tiltShiftLayout } from "./core/tilt-shift.js";

// Main-thread time a frame may spend on each deferred bake: the next season's
// chart, and island detail plates that are missing or out of date.
const BAKE_BUDGET_MS = 4;
// How far ahead of the view, in world units, unpainted sea starts to be painted.
const SHEET_LEAD = 170;
// Main-thread time a frame may spend on it: more than on a season, since the
// ship is on its way there.
const SHEET_BUDGET_MS = 8;
// How much further towards the ship's heading each new stretch reaches.
const SHEET_STRETCH = 400;
// CSS pixels of chart kept around the view in the cached world layer.
const CHART_PADDING = 96;

export function createWorldRendering(deps) {
  const {
    WORLD,
    activeLighthouses,
    automationConfig,
    broadsideShakeOffset,
    cachedShoals,
    camera,
    chartSpray,
    cloudShadows,
    compositor,
    ctx,
    currentStormArc,
    currentWeather,
    depthRendering,
    drawAnimatedRoughSeas,
    drawBroadsideLayer,
    drawDynamicTradeWorld,
    drawHarborLights,
    drawMerchantShip,
    drawNavigationalHazards,
    drawPortLabels,
    drawSceneLightWash,
    drawShip,
    drawTerrainDetails,
    updateTerrainDetails,
    drawWeatherEffects,
    effectDetail,
    encounters,
    game,
    harborBeacon,
    lightningFlashLevel,
    mapLayer,
    mapLayerScale,
    mapTypography,
    merchantShips,
    merchantVisible,
    minimap,
    minimapCtx,
    minimapWrap,
    mountainShadows,
    nearestWrappedX,
    paperRelief,
    playerShipLook,
    pointCurrentlyVisible,
    polygonPath,
    reducedMotion,
    renderChart,
    renderFog,
    sceneTimeOfDay,
    seaIce,
    seaRendering,
    seasonalWorldRendering,
    session,
    ship,
    shipDamageState,
    tiltShift,
    shipScreen,
    updateSeason,
    extendSheet,
    startupChartView,
    view,
    visibility,
    wakeSystem,
    worldCopiesNear,
  } = deps;
  // The baked chart and its sculpted relief are static between season bakes,
  // so they share one padded image instead of a blit plus two plates an island.
  const chartCache = createWorldLayerCache({ padding: CHART_PADDING });
  // Coastal fog sites in world units, rebuilt when a new map replaces the
  // land outlines, and a reused list of the ones on screen in CSS pixels.
  let coastalPolys = [];
  let coastalSites = [];
  const coastalOnScreen = [];
  function visibleCoastalFog(z) {
    if (
      coastalPolys.length !== lands.length ||
      lands.some((land, index) => land.poly !== coastalPolys[index])
    ) {
      coastalPolys = lands.map((land) => land.poly);
      coastalSites = coastalFogSites(coastalPolys);
    }
    let count = 0;
    for (const site of coastalSites) {
      const radius = site.radius * z;
      const x =
        view.vw / 2 + (nearestWrappedX(site.x, camera.x) - camera.x) * z;
      const y = view.vh / 2 + (site.y - camera.y) * z * MAP_TILT_COS;
      if (
        x + radius < 0 ||
        x - radius > view.vw ||
        y + radius < 0 ||
        y - radius > view.vh
      )
        continue;
      const entry = (coastalOnScreen[count++] ||= {});
      entry.x = x;
      entry.y = y;
      entry.radius = radius;
      entry.phase = site.phase;
      entry.density = site.density;
    }
    coastalOnScreen.length = count;
    return coastalOnScreen;
  }

  // Blits the baked chart's visible slice of each nearby world copy.
  function drawChartSlice(c, viewWidth, viewHeight) {
    const halfW = viewWidth / (2 * camera.zoom);
    const halfH = viewHeight / (2 * camera.zoom * MAP_TILT_COS);
    for (const offset of visibleWorldCopies(
      camera.x,
      viewWidth,
      camera.zoom,
      WORLD.w,
    )) {
      const margin = 2;
      const sx = Math.max(0, Math.floor(camera.x - halfW - offset - margin));
      const sy = Math.max(0, Math.floor(camera.y - halfH - margin));
      const right = Math.min(
        WORLD.w,
        Math.ceil(camera.x + halfW - offset + margin),
      );
      const bottom = Math.min(WORLD.h, Math.ceil(camera.y + halfH + margin));
      const sw = right - sx;
      const sh = bottom - sy;
      if (sw > 0 && sh > 0) {
        // A phone's sheet is baked below world resolution; read the same
        // world rectangle out of it and let drawImage scale it back up.
        c.drawImage(
          mapLayer,
          sx * mapLayerScale,
          sy * mapLayerScale,
          sw * mapLayerScale,
          sh * mapLayerScale,
          offset + sx,
          sy,
          sw,
          sh,
        );
      }
    }
  }

  // Large bakes are spread over frames a few milliseconds at a time. Step
  // automation bakes at once, so a screenshot taken after render() is whole.
  const bakeBudgetMs = () =>
    automationConfig?.mode === "step" ? Infinity : BAKE_BUDGET_MS;

  // A new season's chart is painted onto a spare sheet and swapped in whole.
  // Frames whose world is out of sight (behind the harbor screen) draw
  // nothing but still call this, so a bake under way keeps moving and the
  // chart shows the current season as soon as the world is drawn again.
  function advanceSeason() {
    if (
      updateSeason(session.debugSeasonDay ?? game.day, {
        budgetMs: bakeBudgetMs(),
      })
    ) {
      chartCache.invalidate();
      if (minimapWrap.style.display === "grid") renderChart();
      else minimapCtx.drawImage(mapLayer, 0, 0, minimap.width, minimap.height);
    }
  }

  // Startup paints only the waters around the ship. Until the whole sheet is
  // swapped in (see advanceSeason), more is painted as the ship nears the edge.
  function extendChart(zoom) {
    const { vw, vh } = view;
    const cached = CHART_PADDING / zoom + 4;
    return extendSheet({
      visible: chartView({ camera, vw, vh, zoom, margin: cached }),
      near: chartView({ camera, vw, vh, zoom, margin: cached + SHEET_LEAD }),
      ahead: [
        // A little more on every side, so drifting never adds slivers.
        chartView({ camera, vw, vh, zoom, margin: cached + SHEET_LEAD + 80 }),
        startupChartView({
          x: camera.x + Math.cos(ship.angle) * SHEET_STRETCH,
          y: camera.y + Math.sin(ship.angle) * SHEET_STRETCH,
        }),
      ],
      budgetMs: SHEET_BUDGET_MS,
    });
  }

  function render() {
    view.renderTick++;
    ctx.setTransform(view.DPR, 0, 0, view.DPR, 0, 0);
    ctx.clearRect(0, 0, view.vw, view.vh);
    const bakeBudget = bakeBudgetMs();
    const z = camera.zoom;
    advanceSeason();
    if (extendChart(z)) chartCache.invalidate();
    // Automated runs animate on simulation time, including the part of the
    // next fixed tick that demo playback has already covered.
    const time = automationConfig
      ? (session.automation?.elapsed() ?? view.automationTime) * 1000
      : performance.now();
    const labelElapsed =
      view.typographyFrameTime === null
        ? 0
        : Math.min(100, time - view.typographyFrameTime);
    view.typographyFrameTime = time;
    view.typographyZoom = reducedMotion.matches
      ? z
      : view.typographyZoom +
        (z - view.typographyZoom) * (1 - Math.exp(-labelElapsed / 140));
    const visualTime = reducedMotion.matches ? 0 : time;
    const weather = currentWeather();
    const lighting = sceneLighting(
      sceneTimeOfDay(),
      weather.roughness,
      game.day,
    );
    const arc = currentStormArc();
    const moving =
      !ship.anchored &&
      !session.currentPort &&
      !session.selectedTown &&
      (!session.pendingCombat || Boolean(session.broadside));
    const shake = broadsideShakeOffset(time);
    // The world's origin sits on a whole device pixel, so a drifting camera
    // moves the chart in whole-pixel steps and its lettering never shimmers.
    const origin = pixelAlignedMapOrigin(
      camera.x,
      camera.y,
      z,
      view.vw,
      view.vh,
      view.DPR,
      shake.x,
      shake.y,
    );
    const worldTransform = () => {
      ctx.save();
      ctx.translate(origin.x, origin.y);
      ctx.scale(z, z * MAP_TILT_COS);
    };

    // World layer rendering: blit only visible slice of each world copy
    worldTransform();
    const halfW = view.vw / (2 * z);
    const halfH = view.vh / (2 * z * MAP_TILT_COS);
    const terrainOptions = {
      camera,
      vw: view.vw,
      vh: view.vh,
      detail: effectDetail(),
      time,
      reducedMotion: reducedMotion.matches,
    };
    const terrainLevels = updateTerrainDetails(terrainOptions);
    chartCache.draw(ctx, {
      zoom: z,
      vw: view.vw,
      vh: view.vh,
      // The fade eases toward its target forever; 1/256 steps settle it.
      key: [
        terrainOptions.detail,
        Math.round(terrainLevels.sculpting * 256),
        Math.round(terrainLevels.engraving * 256),
      ].join(":"),
      // Until every visible island's detail plate is painted, the cache
      // paints again on the next frame (see createWorldLayerCache).
      paint: (layer, area) => {
        drawChartSlice(layer, area.vw, area.vh);
        return drawTerrainDetails(
          layer,
          { ...terrainOptions, ...area, budgetMs: bakeBudget },
          terrainLevels,
        );
      },
    });
    if (view.graphics.ambientEffects)
      seaRendering.drawUnderwater(ctx, {
        cached: true,
        tick: view.renderTick,
        camera,
        vw: view.vw,
        vh: view.vh,
        time: visualTime,
        roughness: weather.roughness,
        lighting,
        reducedMotion: reducedMotion.matches,
        detail: effectDetail(),
      });
    seaRendering.drawSurface(ctx, {
      tick: view.renderTick,
      bufferSurface: !encounters.active,
      surfaceScale: view.graphics.surfaceScale,
      deferLighting: true,
      cacheLightBands: true,
      detail: effectDetail(),
      focus: { x: ship.x, y: ship.y, radius: 480 * effectDetail() },
      camera,
      vw: view.vw,
      vh: view.vh,
      time: visualTime,
      day: session.debugSeasonDay ?? game.day,
      roughness: weather.roughness,
      windAngle: game.windAngle,
      reducedMotion: reducedMotion.matches,
      lighting,
      front: weather.front,
      arc,
    });
    drawAnimatedRoughSeas(ctx, visualTime, z, view.graphics.particleScale);
    drawNavigationalHazards(ctx, z);
    if (view.graphics.ambientEffects)
      seaRendering.drawCaustics(ctx, {
        tick: view.renderTick,
        focus: { x: ship.x, y: ship.y, radius: 480 },
        camera,
        vw: view.vw,
        vh: view.vh,
        time: visualTime,
        lighting,
        shoals: cachedShoals,
        reducedMotion: reducedMotion.matches,
        detail: effectDetail(),
      });
    if (view.graphics.ambientEffects)
      mountainShadows.draw(ctx, { camera, vw: view.vw, vh: view.vh, lighting });
    seaIce.draw(ctx, {
      camera,
      vw: view.vw,
      vh: view.vh,
      day: session.debugSeasonDay ?? game.day,
      time: view.seaIceTime,
    });
    const reflectedVessels = merchantShips.filter(
      (vessel) =>
        merchantVisible(vessel) && pointCurrentlyVisible(vessel.x, vessel.y),
    );
    for (const vessel of game.fleet?.ships || []) {
      if (vessel.status !== "laidUp")
        reflectedVessels.push(fleetRenderObject(vessel));
    }
    const raider = game.seaRaid.raider;
    if (raider && pointCurrentlyVisible(raider.x, raider.y))
      reflectedVessels.push({
        ...raider,
        vesselClass: raider.attackStrength > 1 ? "brig" : "cutter",
      });
    wakeSystem.update(
      [
        {
          ...ship,
          id: "player",
          stern: 24,
          active:
            moving &&
            ship.speed > 3 &&
            !session.debugPaused &&
            !encounters.active?.preview,
        },
        ...reflectedVessels.map((vessel) => ({
          ...vessel,
          id: vessel.damageKey ?? vessel.id ?? "raider",
          active:
            !session.debugPaused &&
            !encounters.active?.preview &&
            (!vessel.damageKey || vessel.damageKey.status === "sailing"),
        })),
      ],
      time,
    );
    const wakeEnvironment = {
      lighting,
      bioluminescentSeas,
      reducedMotion: reducedMotion.matches,
      roughness: weather.roughness,
      detail: effectDetail(),
      crossings: wakeSystem.crossings,
    };
    for (const trail of wakeSystem.trails.values())
      seaRendering.drawWake(
        ctx,
        trail.points,
        time,
        camera,
        view.vw,
        view.vh,
        wakeEnvironment,
      );
    seaRendering.drawWakeCrossings(
      ctx,
      wakeSystem.crossings,
      time,
      camera,
      view.vw,
      view.vh,
      wakeEnvironment,
    );
    seaRendering.drawReflections(ctx, {
      camera,
      vw: view.vw,
      vh: view.vh,
      time: visualTime,
      roughness: weather.roughness,
      lighting,
      reducedMotion: reducedMotion.matches,
      vessels: reflectedVessels,
    });
    drawDynamicTradeWorld(ctx, z, time, lighting);
    seasonalWorldRendering.draw(ctx, {
      camera,
      vw: view.vw,
      vh: view.vh,
      day: session.debugSeasonDay ?? game.day,
      time: visualTime,
      reducedMotion: reducedMotion.matches,
      windAngle: game.windAngle,
    });
    cloudShadows.draw(ctx, {
      camera,
      vw: view.vw,
      vh: view.vh,
      time: visualTime,
      lighting,
      cloud: weather.front?.cloud ?? 0,
      detail: effectDetail(),
      reducedMotion: reducedMotion.matches,
    });

    // Batch trail and wind rendering
    ctx.save();
    // wind streaks
    ctx.strokeStyle = "rgba(244,231,190,.28)";
    ctx.lineWidth = 1.5 / z;
    const windLeft = camera.x - view.vw / (2 * z) - 60,
      windSpan = view.vw / z + 120;
    const windCos = Math.cos(game.windAngle) * 30;
    const windSin = Math.sin(game.windAngle) * 30;

    const windStreaks = Math.round(14 * view.graphics.particleScale);
    for (let i = 0; i < windStreaks; i++) {
      const x = windLeft + ((i * 173 + visualTime * 0.025) % windSpan),
        y = (i * 197 + Math.floor(camera.y)) % WORLD.h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + windCos, y + windSin);
      ctx.stroke();
    }
    ctx.restore();
    // The sheet itself answers the scene light: raised lettering, then fiber
    // relief, fold creases, and gold-leaf glints over the finished chart.
    const sheetLight =
      view.graphics.paperRelief > 0 ? paperLight(lighting) : null;
    const viewBounds = {
      left: camera.x - halfW,
      right: camera.x + halfW,
      top: camera.y - halfH,
      bottom: camera.y + halfH,
    };
    mapTypography.drawCached(ctx, {
      zoom: view.typographyZoom,
      camera,
      vw: view.vw,
      vh: view.vh,
      copies: worldCopiesNear(camera.x),
      relief: sheetLight ? inkRelief(sheetLight, z) : null,
    });
    if (sheetLight)
      paperRelief.draw(ctx, {
        light: sheetLight,
        bounds: viewBounds,
        copies: worldCopiesNear(camera.x),
        zoom: z,
        relief: view.graphics.paperRelief,
        eye: { x: camera.x, y: camera.y, z: (view.vh * 1.2) / z },
      });
    ctx.restore(); // Restore world transform

    // Measured from the chart's pixel-aligned origin, so screen-space
    // effects on the hull (lanterns, sight) stay in register with it.
    shipScreen.x = origin.x - shake.x + nearestWrappedX(ship.x, camera.x) * z;
    shipScreen.y = origin.y - shake.y + ship.y * z * MAP_TILT_COS;
    shipScreen.angle = ship.angle;
    if (view.graphics.ambientEffects)
      depthRendering.draw(ctx, {
        tick: view.renderTick,
        time,
        camera,
        width: view.vw,
        height: view.vh,
        ship: shipScreen,
        zoom: z,
        lighting,
        maskScale: view.graphics.maskScale,
      });
    renderFog(visualTime, lighting);
    drawSceneLightWash(ctx, lighting, view.vw, view.vh);
    activeLighthouses.length = 0;
    if (lighting.night >= 0.015) {
      const beaconCopies = visibleWorldCopies(
        camera.x,
        view.vw + MAX_LIGHTHOUSE_REACH * 2,
        z,
        WORLD.w,
      );
      for (let index = 0; index < ports.length; index++) {
        const port = ports[index];
        const y = view.vh / 2 + (port.y - camera.y) * z * MAP_TILT_COS;
        if (y < -MAX_LIGHTHOUSE_REACH || y > view.vh + MAX_LIGHTHOUSE_REACH)
          continue;
        // An unresolved crisis leaves the beacon guttering or dark, unless the
        // captain paid to relight it.
        const { lit, beacon } = harborBeacon(port);
        if (!lit || beacon.strength <= 0) continue;
        for (const copy of beaconCopies) {
          const x = view.vw / 2 + (port.x + copy - camera.x) * z;
          if (x > -MAX_LIGHTHOUSE_REACH && x < view.vw + MAX_LIGHTHOUSE_REACH)
            activeLighthouses.push({
              x,
              y,
              index,
              strength: beacon.strength,
              beams: beacon.beams,
            });
        }
      }
    }
    drawNightAtmosphere(ctx, {
      lighting,
      width: view.vw,
      height: view.vh,
      ship: shipScreen,
      lighthouses: activeLighthouses,
      time: visualTime,
      reducedMotion: reducedMotion.matches,
      particleScale: view.graphics.particleScale,
      maskScale: view.graphics.maskScale,
      zoom: z,
    });

    // The ship and immediate docking cue remain readable above the fog layer.
    worldTransform();
    // Specular light sits above the night wash, within the current sight area.
    if (view.graphics.ambientEffects) {
      ctx.save();
      polygonPath(
        ctx,
        visibility.polygon,
        1,
        1,
        nearestWrappedX(ship.x, camera.x) - ship.x,
      );
      ctx.clip();
      seaRendering.drawLighting(ctx, {
        tick: view.renderTick,
        camera,
        vw: view.vw,
        vh: view.vh,
        time: visualTime,
        lighting,
        windAngle: game.windAngle,
        roughness: weather.roughness,
        detail: effectDetail(),
        reducedMotion: reducedMotion.matches,
      });
      ctx.restore();
    }
    if (
      (session.broadside && game.seaRaid.raider) ||
      (encounters.active?.kind === "raider" &&
        (encounters.active.preview || game.seaRaid.raider))
    ) {
      const raider = encounters.active?.preview
        ? encounters.active
        : game.seaRaid.raider;
      drawMerchantShip(
        ctx,
        {
          ...raider,
          vesselClass:
            raider.vesselClass ||
            (raider.attackStrength > 1 ? "brig" : "cutter"),
        },
        z,
        nearestWrappedX(raider.x, camera.x),
        {
          time: reducedMotion.matches ? 0 : time / 1000,
          sailKey: raider,
          roughness: weather.roughness,
          windAngle: game.windAngle,
          windStrength: game.windStrength,
          reducedMotion: reducedMotion.matches,
          lighting,
          bioluminescence: vesselBioluminescence(
            raider,
            bioluminescentSeas,
            WORLD.w,
            lighting,
          ),
        },
      );
    }
    if (encounters.active?.preview && encounters.active.kind !== "raider") {
      seaRendering.drawEncounterCreature(ctx, {
        ...encounters.active,
        x: nearestWrappedX(encounters.active.x, camera.x),
      });
    }
    const playerDamage = shipDamageState();
    seaRendering.drawReflections(ctx, {
      camera,
      vw: view.vw,
      vh: view.vh,
      time: visualTime,
      roughness: weather.roughness,
      lighting,
      reducedMotion: reducedMotion.matches,
      vessels: [
        {
          x: ship.x,
          y: ship.y,
          angle: ship.angle,
          vesselClass: game.shipUpgrades.activeClass,
          scale: 1.82,
          speed: moving ? ship.speed : 0,
          anchored: ship.anchored,
          heel: playerDamage?.heel ?? 0,
          settle: playerDamage?.settle ?? 0,
        },
      ],
    });
    drawShip(
      ctx,
      ship.x,
      ship.y,
      ship.angle,
      game.windAngle,
      game.windStrength,
      game.shipUpgrades.activeClass,
      z,
      {
        sailKey: ship,
        time: visualTime / 1000,
        roughness: weather.roughness,
        swell: arc.swell,
        crew: arc.crew,
        speed: moving ? ship.speed : 0,
        anchored: ship.anchored,
        reducedMotion: reducedMotion.matches,
        lighting,
        worldWidth: WORLD.w,
        damage: playerDamage,
        damageKey: game,
        ...playerShipLook(),
        bioluminescence: vesselBioluminescence(
          ship,
          bioluminescentSeas,
          WORLD.w,
          lighting,
        ),
      },
    );
    drawBroadsideLayer(ctx, z);
    if (session.nearPort) {
      const px = nearestWrappedX(session.nearPort.x, ship.x);
      ctx.strokeStyle = "rgba(182,115,61,.75)";
      ctx.lineWidth = 1.7 / z;
      ctx.setLineDash([5 / z, 6 / z]);
      ctx.beginPath();
      ctx.arc(px, session.nearPort.y, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    if (session.edgeRecoveryActive) {
      ctx.save();
      ctx.strokeStyle = "rgba(225,176,86,.55)";
      ctx.lineWidth = 7;
      ctx.shadowColor = "rgba(225,176,86,.5)";
      ctx.shadowBlur = 14;
      ctx.strokeRect(5, 5, view.vw - 10, view.vh - 10);
      ctx.restore();
    }
    // Atmospheric weather — clouds, fog, rain, and storms are drawn over the
    // ship so they read as something the vessel is sailing through.
    {
      drawWeatherEffects(ctx, {
        name: weather.name,
        softLayerScale: view.graphics.maskScale,
        particleScale: view.graphics.particleScale,
        lightning: view.graphics.lightning,
        front: weather.front,
        arc,
        daylight: lighting.daylight,
        lighting,
        ship: shipScreen,
        sightRadius: visibility.radius * z,
        coastalFog: visibleCoastalFog(z),
        fogAnchor: `${Math.round(camera.x * z)}:${Math.round(camera.y * z)}`,
        roughness: weather.roughness,
        visibilityKm: weather.visibilityKm,
        aheadVisibilityKm: currentWeather(ship.angle).visibilityKm,
        asternVisibilityKm: currentWeather(ship.angle + Math.PI).visibilityKm,
        headingAngle: ship.angle,
        windAngle: game.windAngle,
        windStrength: game.windStrength,
        vw: view.vw,
        vh: view.vh,
        time: visualTime,
        tick: view.renderTick,
        reducedMotion: reducedMotion.matches,
      });
    }
    drawShipLanterns(ctx, shipScreen, lighting);
    chartSpray.draw(ctx, {
      vw: view.vw,
      vh: view.vh,
      particleScale: view.graphics.particleScale,
    });

    // Lamps and the docking ring sit above the weather wash, so ports and the
    // immediate approach remain discoverable as the scene darkens.
    worldTransform();
    drawHarborLights(ctx, lighting, z, visualTime, weather.roughness);
    if (session.nearPort) {
      const px = nearestWrappedX(session.nearPort.x, ship.x);
      ctx.strokeStyle = "rgba(255,231,172,.82)";
      ctx.lineWidth = 0.9 / z;
      ctx.beginPath();
      ctx.arc(px, session.nearPort.y, 29, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Tilt-shift focus (Graphics menu): blurs the world above and below the
    // ship's row; port labels are drawn after it so they stay legible.
    if (tiltShift?.options)
      tiltShift.apply(
        ctx,
        ctx.canvas,
        tiltShiftLayout(tiltShift.options, {
          focusY: shipScreen.y,
          vh: view.vh,
        }),
        { vw: view.vw, vh: view.vh },
      );
    drawPortLabels(ctx, z, view.typographyZoom);

    compositor.present(
      compositorGrade(lighting, {
        flash: lightningFlashLevel(visualTime),
        reducedMotion: reducedMotion.matches,
      }),
      {
        time: visualTime / 1000,
        pixelRatio: view.DPR,
        cssWidth: view.vw,
        cssHeight: view.vh,
        vignette: vignetteShape(view.vw, view.vh),
      },
    );
  }

  return { render, advanceHidden: advanceSeason };
}
