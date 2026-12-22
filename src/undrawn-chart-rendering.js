import { MAP_TILT_COS } from "./core/projection.js";
import {
  paperTooth,
  placeSheet,
  planPencilCoast,
  soakStep,
  undrawnColors,
} from "./core/undrawn-chart.js";

// CSS pixels painted beyond each screen edge, so the sheet can follow the
// camera between paints.
const PADDING = 96;
const TOOTH_SIZE = 256;
// Charted area is copied at least this often while paint soaks in, and is
// taken to have dried after this long without a change.
const SOAK_INTERVAL = 100;
const DRY_AFTER = 6000;

function canvasOf(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toothTile() {
  const tile = canvasOf(TOOTH_SIZE, TOOTH_SIZE);
  const context = tile.getContext("2d");
  const image = context.createImageData(TOOTH_SIZE, TOOTH_SIZE);
  paperTooth(TOOTH_SIZE).forEach((value, index) => {
    image.data[index * 4 + 3] = Math.round(value * 255);
  });
  context.putImageData(image, 0, 0);
  return tile;
}

// Joins planned strokes into one path, so a whole coast costs one stroke call.
export function strokesPath(strokes) {
  const path = new Path2D();
  for (const stroke of strokes)
    stroke.forEach(([x, y], index) =>
      index ? path.lineTo(x, y) : path.moveTo(x, y),
    );
  return path;
}

// Pencil lines for `coasts` in the current (world) transform. `unit` is the
// world length of one CSS pixel.
export function drawPencilCoasts(c, coasts, unit, [r, g, b]) {
  c.lineCap = c.lineJoin = "round";
  for (const [part, width, alpha] of [
    ["shade", 0.85, 0.36],
    ["echo", 0.8, 0.32],
    ["outline", 1.35, 0.76],
  ]) {
    c.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
    c.lineWidth = width * unit;
    for (const coast of coasts) c.stroke(coast[part]);
  }
}

// Draws the unexplored chart as bare parchment with penciled coasts, and lets
// the painted chart soak through it with a ragged edge as waters are charted.
export function createUndrawnChartRendering({
  WORLD,
  exploredMask,
  explorationSampler,
  lands,
  shorePlans,
  worldCopiesNear,
}) {
  const coasts = shorePlans.map((segments, index) => {
    const plan = planPencilCoast(segments, 401 + index * 73);
    const ground = strokesPath([lands[index].poly]);
    ground.closePath();
    const xs = lands[index].poly.map(([x]) => x),
      ys = lands[index].poly.map(([, y]) => y);
    return {
      left: Math.min(...xs) - 20,
      right: Math.max(...xs) + 20,
      top: Math.min(...ys) - 20,
      bottom: Math.max(...ys) + 20,
      ground,
      outline: strokesPath(plan.outline),
      echo: strokesPath(plan.echo),
      shade: strokesPath(plan.shade),
    };
  });
  const tooth = toothTile();
  // The tile repeats a whole number of times around the world.
  const toothSpan = WORLD.w / Math.max(1, Math.round(WORLD.w / 330));
  const soaked = canvasOf(exploredMask.width, exploredMask.height);
  const soakedCtx = soaked.getContext("2d");
  const [sheet, front, core, rim, inland, image] = Array.from(
    { length: 6 },
    () => canvasOf(1, 1),
  );
  // Shrinking the mask softens it without a canvas filter, which some browsers
  // lack: enlarged again, its edge gives the tooth a band to tear.
  const soft = canvasOf(
    Math.ceil(exploredMask.width / 2),
    Math.ceil(exploredMask.height / 2),
  );
  // A few pixels per island: how near each place lies to charted water.
  const near = canvasOf(
    Math.ceil(exploredMask.width / 8),
    Math.ceil(exploredMask.height / 8),
  );
  let soakedAt = null;
  let revision = null;
  let changedAt = -Infinity;
  let dry = false;
  let sheetKey = "";
  let lastZoom = null;
  let painted = null;

  function copyMask() {
    soakedCtx.globalAlpha = 1;
    soakedCtx.globalCompositeOperation = "copy";
    soakedCtx.drawImage(exploredMask, 0, 0);
    dry = true;
  }

  // Moves the painted area toward the charted area. Returns whether it moved.
  function soak(time, reducedMotion) {
    if (revision !== explorationSampler.revision) {
      revision = explorationSampler.revision;
      changedAt = time;
      dry = false;
    }
    if (dry) return false;
    const first = soakedAt === null;
    const elapsed = time - soakedAt;
    if (first || reducedMotion || elapsed < 0 || time - changedAt > DRY_AFTER) {
      copyMask();
      soakedAt = time;
      return true;
    }
    if (elapsed < SOAK_INTERVAL) return false;
    soakedAt = time;
    const step = soakStep(Math.min(elapsed, 250));
    soakedCtx.globalAlpha = step;
    soakedCtx.globalCompositeOperation = "destination-out";
    soakedCtx.fillRect(0, 0, soaked.width, soaked.height);
    soakedCtx.globalCompositeOperation = "lighter";
    soakedCtx.drawImage(exploredMask, 0, 0);
    return true;
  }

  function size(canvas, width, height) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const c = canvas.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, width, height);
    return c;
  }

  function toWorld(c, scale, { camera, vw, vh }) {
    c.setTransform(
      camera.zoom * scale,
      0,
      0,
      camera.zoom * MAP_TILT_COS * scale,
      (vw / 2 + PADDING - camera.x * camera.zoom) * scale,
      (vh / 2 + PADDING - camera.y * camera.zoom * MAP_TILT_COS) * scale,
    );
  }

  // `finer` shrinks the grain by a whole number, which keeps it tiling.
  function toothFill(c, finer = 1) {
    const pattern = c.createPattern(tooth, "repeat");
    const unit = toothSpan / TOOTH_SIZE / finer;
    pattern.setTransform({ a: unit, b: 0, c: 0, d: unit, e: 0, f: 0 });
    return pattern;
  }

  function bounds({ camera, vw, vh }) {
    const halfW = (vw / 2 + PADDING) / camera.zoom,
      halfH = (vh / 2 + PADDING) / (camera.zoom * MAP_TILT_COS);
    return {
      left: camera.x - halfW,
      right: camera.x + halfW,
      top: camera.y - halfH,
      bottom: camera.y + halfH,
    };
  }

  function coastsInView(view, offset) {
    return coasts.filter(
      (coast) =>
        coast.right + offset > view.left &&
        coast.left + offset < view.right &&
        coast.bottom > view.top &&
        coast.top < view.bottom,
    );
  }

  // Bare paper and pencil over `view` in the current (world) transform.
  function paintPaper(c, colors, view, unit, copies) {
    const width = view.right - view.left,
      height = view.bottom - view.top;
    // Pencil first: rubbing it back with the paper's tooth breaks the line the
    // way graphite skips over rough paper, before the sheet goes beneath it.
    const grid = WORLD.w / 16;
    c.strokeStyle = `rgba(${colors.pencil.join(",")},.15)`;
    c.lineWidth = 0.8 * unit;
    c.beginPath();
    for (
      let x = Math.ceil(view.left / grid) * grid;
      x < view.right;
      x += grid
    ) {
      c.moveTo(x, view.top);
      c.lineTo(x, view.bottom);
    }
    for (
      let y = Math.ceil(view.top / grid) * grid;
      y < view.bottom;
      y += grid
    ) {
      c.moveTo(view.left, y);
      c.lineTo(view.right, y);
    }
    c.stroke();
    for (const offset of copies) {
      c.save();
      c.translate(offset, 0);
      drawPencilCoasts(c, coastsInView(view, offset), unit, colors.pencil);
      c.restore();
    }
    c.fillStyle = toothFill(c, 4);
    c.globalCompositeOperation = "destination-out";
    c.globalAlpha = 0.4;
    c.fillRect(view.left, view.top, width, height);
    c.globalCompositeOperation = "destination-over";
    c.fillStyle = toothFill(c);
    c.globalAlpha = 0.03;
    c.fillRect(view.left, view.top, width, height);
    c.globalAlpha = 0.965;
    c.fillStyle = `rgb(${colors.paper.join(",")})`;
    c.fillRect(view.left, view.top, width, height);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }

  function paintSheet(options, scale, daylight) {
    const { camera, vw, vh } = options;
    const c = size(
      sheet,
      Math.ceil((vw + PADDING * 2) * scale),
      Math.ceil((vh + PADDING * 2) * scale),
    );
    const colors = undrawnColors(daylight);
    const view = bounds(options);
    toWorld(c, scale, options);
    paintPaper(c, colors, view, 1 / camera.zoom, worldCopiesNear(camera.x));
  }

  // Steepens an image's alpha: faint parts vanish, strong parts turn solid.
  function steepen(c, canvas) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "destination-in";
    c.drawImage(canvas, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.drawImage(canvas, 0, 0);
  }

  // The country behind a charted shore, as far as it can be made out from the
  // water: there the hazy painted land shows instead of bare paper.
  function paintInland(options, maskScale, w, h) {
    const { camera } = options;
    const n = size(near, near.width, near.height);
    n.imageSmoothingQuality = "high";
    // Nine shifted copies spread the charted water over its surroundings. They
    // add up to more than one, so the falloff reaches well inland.
    n.globalCompositeOperation = "lighter";
    n.globalAlpha = 1 / 3;
    for (const offset of [-near.width, 0, near.width])
      for (const dy of [-4, 0, 4])
        for (const dx of [-4, 0, 4])
          n.drawImage(soft, offset + dx, dy, near.width, near.height);
    const c = size(inland, w, h);
    toWorld(c, maskScale, options);
    const view = bounds(options);
    c.fillStyle = "#000";
    for (const offset of worldCopiesNear(camera.x)) {
      c.save();
      c.translate(offset, 0);
      for (const coast of coastsInView(view, offset)) c.fill(coast.ground);
      c.restore();
    }
    c.globalCompositeOperation = "destination-in";
    // One call: each further `destination-in` copy would erase the last.
    c.fillStyle = c.createPattern(near, "repeat-x");
    c.fillStyle.setTransform({
      a: WORLD.w / near.width,
      b: 0,
      c: 0,
      d: WORLD.h / near.height,
      e: 0,
      f: 0,
    });
    c.fillRect(
      view.left,
      view.top,
      view.right - view.left,
      view.bottom - view.top,
    );
  }

  function paintImage(options, maskScale) {
    const { camera, vw, vh } = options;
    const w = Math.ceil((vw + PADDING * 2) * maskScale),
      h = Math.ceil((vh + PADDING * 2) * maskScale);
    // `core` is where paint covers the sheet outright; `front` also holds the
    // zone where it is still soaking in, held back by the paper's tooth.
    const s = size(core, w, h);
    toWorld(s, maskScale, options);
    s.imageSmoothingQuality = "high";
    const shrunk = size(soft, soft.width, soft.height);
    shrunk.imageSmoothingQuality = "high";
    shrunk.drawImage(soaked, 0, 0, soft.width, soft.height);
    for (const offset of worldCopiesNear(camera.x))
      s.drawImage(soft, offset, 0, WORLD.w, WORLD.h);
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalCompositeOperation = "lighter";
    s.globalAlpha = 0.12;
    s.drawImage(core, 0, 0);
    s.globalAlpha = 1;
    const f = size(front, w, h);
    f.drawImage(core, 0, 0);
    toWorld(f, maskScale, options);
    f.globalCompositeOperation = "destination-out";
    f.globalAlpha = 0.72;
    f.fillStyle = toothFill(f);
    f.fillRect(
      camera.x - vw / camera.zoom,
      camera.y - vh / camera.zoom / MAP_TILT_COS,
      (vw * 2) / camera.zoom,
      (vh * 2) / camera.zoom / MAP_TILT_COS,
    );
    steepen(f, front);
    steepen(f, front);
    for (let pass = 0; pass < 3; pass++) {
      s.globalCompositeOperation = "destination-in";
      s.drawImage(core, 0, 0);
    }
    f.drawImage(core, 0, 0);
    // Pigment gathers where the wash stops, leaving a darker rim.
    const r = size(rim, w, h);
    r.drawImage(front, 0, 0);
    r.globalCompositeOperation = "destination-out";
    r.drawImage(core, 0, 0);
    r.globalCompositeOperation = "source-in";
    r.fillStyle = "rgb(74,92,78)";
    r.fillRect(0, 0, w, h);

    paintInland(options, maskScale, w, h);

    const c = size(image, sheet.width, sheet.height);
    c.drawImage(sheet, 0, 0);
    c.imageSmoothingQuality = "high";
    c.globalCompositeOperation = "destination-out";
    c.globalAlpha = 0.9;
    c.drawImage(inland, 0, 0, image.width, image.height);
    c.globalAlpha = 1;
    c.drawImage(front, 0, 0, image.width, image.height);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 0.3;
    c.drawImage(rim, 0, 0, image.width, image.height);
  }

  return {
    // The whole world as bare paper, for the chart screen. `c` must be in CSS
    // pixels with `scale` of them to a world unit.
    paintWorld(c, scale) {
      c.save();
      c.scale(scale, scale);
      paintPaper(
        c,
        undrawnColors(1),
        { left: 0, top: 0, right: WORLD.w, bottom: WORLD.h },
        0.8 / scale,
        [-WORLD.w, 0, WORLD.w],
      );
      c.restore();
    },
    draw(c, options) {
      const { camera, vw, vh, time, lighting, graphics } = options;
      const scale = options.pixelRatio * (graphics.maskScale < 0.4 ? 0.7 : 1);
      const daylight = Math.round(lighting.daylight * 24) / 24;
      const key = `${vw}:${vh}:${scale}:${daylight}`;
      const frame = {
        width: vw,
        height: vh,
        padding: PADDING,
        tilt: MAP_TILT_COS,
      };
      const soaking = soak(time, options.reducedMotion);
      // A zoom in progress stretches the last sheet; the pencil is drawn afresh
      // once it settles.
      const zooming = camera.zoom !== lastZoom;
      lastZoom = camera.zoom;
      let place = painted && placeSheet(painted, camera, frame);
      const fresh =
        key !== sheetKey ||
        !place.covers ||
        (!zooming && camera.zoom !== painted.zoom);
      if (fresh) {
        painted = { x: camera.x, y: camera.y, zoom: camera.zoom };
        sheetKey = key;
        paintSheet(options, scale, daylight);
        place = placeSheet(painted, camera, frame);
      }
      // The mask is painted for the camera the sheet was painted for, so both
      // move together until the next sheet.
      if (fresh || soaking)
        paintImage({ ...options, camera: painted }, graphics.maskScale);
      c.drawImage(image, place.x, place.y, place.width, place.height);
    },
  };
}
