// Caches world-anchored artwork in one padded image, so a layer built from
// many per-island plates or strips costs a single composite on most frames.
//
// The image is painted through the target's own transform, offset by a whole
// number of device pixels of padding. A still camera therefore reproduces the
// direct drawing exactly, and a pan only moves the image: it is drawn shifted
// by the change in the transform's translation until the pan uses up the
// padding, the projection or key changes, or an optional cadence asks for a
// fresh paint of moving artwork.
//
// Sparse artwork can name a `tile` size in device pixels. Its paint then
// reports the world rectangles it draws in through `cover`, and at device
// resolution only the tiles those touch are copied: whole-pixel copies of the
// same pixels, so the result matches copying the whole, mostly empty image.
// Nothing reported, nothing is copied.
const COVER_FRINGE = 2;
export function createWorldLayerCache({ padding = 96, tile = 0 } = {}) {
  let canvas;
  let context;
  let painted = null;
  // One flag per tile of the image, or null when every pixel is copied.
  let covered = null;
  let tileColumns = 0;
  let tileRows = 0;
  // The world-to-image transform of the latest paint, for `cover`.
  let toImage = null;
  // Marks the tiles under a world rectangle, widened for antialiasing.
  function cover(left, top, right, bottom) {
    if (!covered) return;
    const { a, b, c, d, e, f } = toImage;
    const xs = [
      a * left + c * top,
      a * right + c * top,
      a * left + c * bottom,
      a * right + c * bottom,
    ];
    const ys = [
      b * left + d * top,
      b * right + d * top,
      b * left + d * bottom,
      b * right + d * bottom,
    ];
    const minX = Math.min(...xs) + e - COVER_FRINGE,
      maxX = Math.max(...xs) + e + COVER_FRINGE,
      minY = Math.min(...ys) + f - COVER_FRINGE,
      maxY = Math.max(...ys) + f + COVER_FRINGE;
    if (![minX, maxX, minY, maxY].every(Number.isFinite)) {
      // An unbounded rectangle may cover anything: copy the whole image.
      covered = null;
      return;
    }
    const first = Math.max(0, Math.floor(minX / tile)),
      last = Math.min(tileColumns - 1, Math.floor(maxX / tile)),
      firstRow = Math.max(0, Math.floor(minY / tile)),
      lastRow = Math.min(tileRows - 1, Math.floor(maxY / tile));
    for (let row = firstRow; row <= lastRow; row++)
      covered.fill(1, row * tileColumns + first, row * tileColumns + last + 1);
  }
  // Copies the covered tiles: runs along each row, stacked into one
  // rectangle while the rows below repeat them.
  function copyCovered(c, x, y, width, height) {
    let open = new Map();
    const flush = (runs) => {
      for (const run of runs.values()) {
        const sx = run.first * tile,
          sy = run.top * tile;
        const sw = Math.min(width, (run.last + 1) * tile) - sx,
          sh = Math.min(height, run.bottom * tile) - sy;
        c.drawImage(canvas, sx, sy, sw, sh, x + sx, y + sy, sw, sh);
      }
    };
    for (let row = 0; row <= tileRows; row++) {
      const next = new Map();
      for (let column = 0; row < tileRows && column < tileColumns; column++) {
        if (!covered[row * tileColumns + column]) continue;
        let last = column;
        while (last + 1 < tileColumns && covered[row * tileColumns + last + 1])
          last++;
        const id = column * tileColumns + last;
        const run = open.get(id) ?? { first: column, last, top: row };
        open.delete(id);
        run.bottom = row + 1;
        next.set(id, run);
        column = last;
      }
      flush(open);
      open = next;
    }
  }
  return {
    // Forgets the image; the next draw paints again.
    invalidate() {
      painted = null;
    },
    // `zoom` is the world-to-CSS scale in the target's transform, from which
    // the device pixel ratio follows. `resolution` is "device", or image
    // pixels per CSS pixel for soft artwork that does not need full detail.
    // `paint(context, view)` draws in world units; `view` widens the viewport
    // by the padding for culling. A paint that returns false drew only part
    // of its artwork (a budgeted bake is still under way), so the next draw
    // paints again. Returns true when the image was repainted.
    draw(
      c,
      {
        zoom,
        vw,
        vh,
        resolution = "device",
        key = "",
        paint,
        cadence,
        time = 0,
        tick,
        drift,
      },
    ) {
      const m = c.getTransform();
      const pixelRatio = Math.hypot(m.a, m.b) / zoom || 1;
      const scale =
        resolution === "device" ? 1 : Math.min(1, resolution / pixelRatio);
      const margin = Math.round(padding * pixelRatio);
      const width = Math.ceil((vw * pixelRatio + margin * 2) * scale);
      const height = Math.ceil((vh * pixelRatio + margin * 2) * scale);
      const alpha = c.globalAlpha;
      const shiftX = painted ? m.e - painted.e : 0;
      const shiftY = painted ? m.f - painted.f : 0;
      const stale =
        !painted ||
        !painted.complete ||
        painted.key !== key ||
        painted.width !== width ||
        painted.height !== height ||
        painted.alpha !== alpha ||
        painted.a !== m.a ||
        painted.b !== m.b ||
        painted.c !== m.c ||
        painted.d !== m.d ||
        Math.abs(shiftX) > margin ||
        Math.abs(shiftY) > margin;
      let refresh = stale;
      if (cadence) {
        if (stale) cadence.reset();
        refresh = cadence.shouldRender(time, {
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          key: "",
          drift,
          tick,
        });
      }
      if (refresh) {
        canvas ||= document.createElement("canvas");
        context ||= canvas.getContext("2d");
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, width, height);
        context.globalAlpha = alpha;
        context.globalCompositeOperation = "source-over";
        context.imageSmoothingEnabled = c.imageSmoothingEnabled;
        context.imageSmoothingQuality = c.imageSmoothingQuality;
        toImage = {
          a: m.a * scale,
          b: m.b * scale,
          c: m.c * scale,
          d: m.d * scale,
          e: (m.e + margin) * scale,
          f: (m.f + margin) * scale,
        };
        context.setTransform(
          toImage.a,
          toImage.b,
          toImage.c,
          toImage.d,
          toImage.e,
          toImage.f,
        );
        // Tiles copy whole pixels only while the image is at device scale.
        covered = null;
        if (tile > 0 && scale === 1) {
          tileColumns = Math.ceil(width / tile);
          tileRows = Math.ceil(height / tile);
          covered = new Uint8Array(tileColumns * tileRows);
        }
        const complete =
          paint(
            context,
            {
              vw: vw + (margin * 2) / pixelRatio,
              vh: vh + (margin * 2) / pixelRatio,
            },
            cover,
          ) !== false;
        painted = {
          complete,
          key,
          width,
          height,
          alpha,
          a: m.a,
          b: m.b,
          c: m.c,
          d: m.d,
          e: m.e,
          f: m.f,
        };
      }
      let x = m.e - painted.e - margin;
      let y = m.f - painted.f - margin;
      // A device-resolution image lands on whole pixels, so a still image is
      // copied rather than resampled; a pan moves it in whole-pixel steps.
      if (scale === 1) {
        x = Math.round(x);
        y = Math.round(y);
      }
      if (covered && !covered.includes(1)) return refresh;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      if (covered) copyCovered(c, x, y, width, height);
      else c.drawImage(canvas, x, y, width / scale, height / scale);
      c.restore();
      return refresh;
    },
  };
}
