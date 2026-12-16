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
// `opacity` fades the composite without a repaint, so artwork that only
// crossfades (such as two sun phases) keeps its image while the mix moves.
//
// Sparse artwork can name a `tile` size in device pixels. Its paint then
// reports the world rectangles it draws in through `cover`, and at device
// resolution only the tiles those touch are copied: whole-pixel copies of the
// same pixels, so the result matches copying the whole, mostly empty image.
// Nothing reported, nothing is copied.
//
// A layer with many shapes can paint progressively: its paint is a generator
// that yields between portions of its work, and a repaint is then built in a
// spare image, a portion per draw, while the image on show stands in for it.
const COVER_FRINGE = 2;
export function createWorldLayerCache({ padding = 96, tile = 0 } = {}) {
  // The image on show, and the spare that a progressive paint builds until
  // it takes the shown image's place.
  let shown = createImage();
  let spare = null;
  // A progressive paint under way: its steps, the image they paint and the
  // draws it has taken; and how many draws the latest build took.
  let build = null;
  let buildDraws = 9;
  // The target's transform at the latest draw, for the speed of a pan.
  let previous = null;
  function createImage() {
    const image = {
      canvas: null,
      context: null,
      painted: null,
      // One flag per tile of the image, or null when every pixel is copied.
      covered: null,
      columns: 0,
      rows: 0,
      // The world-to-image transform of the latest paint, for `cover`.
      toImage: null,
    };
    image.cover = (left, top, right, bottom) =>
      cover(image, left, top, right, bottom);
    return image;
  }
  // Marks the tiles under a world rectangle, widened for antialiasing.
  function cover(image, left, top, right, bottom) {
    if (!image.covered) return;
    const { a, b, c, d, e, f } = image.toImage;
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
      image.covered = null;
      return;
    }
    const { columns, rows } = image;
    const first = Math.max(0, Math.floor(minX / tile)),
      last = Math.min(columns - 1, Math.floor(maxX / tile)),
      firstRow = Math.max(0, Math.floor(minY / tile)),
      lastRow = Math.min(rows - 1, Math.floor(maxY / tile));
    for (let row = firstRow; row <= lastRow; row++)
      image.covered.fill(1, row * columns + first, row * columns + last + 1);
  }
  // Copies the covered tiles: runs along each row, stacked into one
  // rectangle while the rows below repeat them.
  function copyCovered(c, image, x, y, width, height) {
    const { canvas, covered, columns, rows } = image;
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
    for (let row = 0; row <= rows; row++) {
      const next = new Map();
      for (let column = 0; row < rows && column < columns; column++) {
        if (!covered[row * columns + column]) continue;
        let last = column;
        while (last + 1 < columns && covered[row * columns + last + 1]) last++;
        const id = column * columns + last;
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
  // Clears an image and sets it to paint the world through the target's
  // transform `m`, offset by the margin.
  function begin(image, c, m, { width, height, scale, margin, alpha, key }) {
    image.canvas ||= document.createElement("canvas");
    image.context ||= image.canvas.getContext("2d");
    const { canvas, context } = image;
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
    const toImage = {
      a: m.a * scale,
      b: m.b * scale,
      c: m.c * scale,
      d: m.d * scale,
      e: (m.e + margin) * scale,
      f: (m.f + margin) * scale,
    };
    image.toImage = toImage;
    context.setTransform(
      toImage.a,
      toImage.b,
      toImage.c,
      toImage.d,
      toImage.e,
      toImage.f,
    );
    // Tiles copy whole pixels only while the image is at device scale.
    image.covered = null;
    if (tile > 0 && scale === 1) {
      image.columns = Math.ceil(width / tile);
      image.rows = Math.ceil(height / tile);
      image.covered = new Uint8Array(image.columns * image.rows);
    }
    image.painted = {
      complete: false,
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
  return {
    // Forgets the image; the next draw paints again.
    invalidate() {
      shown.painted = null;
      build = null;
    },
    // `zoom` is the world-to-CSS scale in the target's transform, from which
    // the device pixel ratio follows. `resolution` is "device", or image
    // pixels per CSS pixel for soft artwork that does not need full detail.
    // `paint(context, view, cover)` draws in world units; `view` widens the
    // viewport by the padding for culling. A paint that returns false drew
    // only part of its artwork (a budgeted bake is still under way), so the
    // next draw paints again.
    //
    // `progressive` is for a paint written as a generator. It is true, or a
    // test `(shownKey, key)` of whether the image on show may stand in for a
    // new key. While it may, and the image still lines up with the view, the
    // repaint is built behind it a portion per draw and then shown whole. A
    // build also starts ahead of a pan: once what is left of the padding
    // would last less than one and a half builds at the pan's speed, and at
    // the latest once three quarters of it is used. A pan past the padding
    // finishes the build at once, and a change of projection, size or the
    // target's alpha, a key the shown image may not stand in for, or a
    // cadence repaints at once as before. The paint must snapshot what it reads from
    // outside before its first yield, and hold no saved context state across
    // a yield, because a build may be dropped for a newer one.
    //
    // Returns true when the image on show was repainted or replaced.
    draw(
      c,
      {
        zoom,
        opacity = 1,
        vw,
        vh,
        resolution = "device",
        key = "",
        paint,
        cadence,
        time = 0,
        tick,
        drift,
        progressive = false,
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
      // Whether an image's paint still lines up with the target's view.
      const fits = (p) =>
        !!p &&
        p.width === width &&
        p.height === height &&
        p.alpha === alpha &&
        p.a === m.a &&
        p.b === m.b &&
        p.c === m.c &&
        p.d === m.d &&
        Math.abs(m.e - p.e) <= margin &&
        Math.abs(m.f - p.f) <= margin;
      const { painted } = shown;
      const placed = fits(painted);
      const stale = !placed || !painted.complete || painted.key !== key;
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
      const setup = { width, height, scale, margin, alpha, key };
      const area = {
        vw: vw + (margin * 2) / pixelRatio,
        vh: vh + (margin * 2) / pixelRatio,
      };
      // A build for another key, or one the view has left, is dropped.
      if (
        build &&
        (cadence ||
          !fits(build.image.painted) ||
          build.image.painted.key !== key)
      )
        build = null;
      const standIn =
        !!progressive &&
        !cadence &&
        placed &&
        painted.complete &&
        (painted.key === key ||
          progressive === true ||
          progressive(painted.key, key));
      // Device pixels the view moved since the latest draw. A change of
      // projection repaints, so only a pan at one projection is measured.
      const speed = previous
        ? Math.max(Math.abs(m.e - previous.e), Math.abs(m.f - previous.f))
        : 0;
      previous = m;
      const drifted =
        placed &&
        margin -
          Math.max(Math.abs(m.e - painted.e), Math.abs(m.f - painted.f)) <
          Math.max(margin / 4, speed * buildDraws * 1.5);
      if (standIn && !build && (stale || drifted)) {
        spare ||= createImage();
        begin(spare, c, m, setup);
        build = {
          image: spare,
          steps: paint(spare.context, area, spare.cover),
          draws: 0,
        };
      }
      let replaced = false;
      if (build && (standIn || refresh)) {
        // While the shown image stands in, one portion; otherwise the rest.
        let step;
        do step = build.steps.next();
        while (!standIn && !step.done);
        build.draws++;
        if (step.done) {
          if (standIn) buildDraws = build.draws;
          build.image.painted.complete = step.value !== false;
          spare = shown;
          shown = build.image;
          build = null;
          replaced = true;
        }
        refresh = false;
      }
      if (refresh) {
        begin(shown, c, m, setup);
        const result = paint(shown.context, area, shown.cover);
        let done = { value: result };
        if (typeof result?.next === "function")
          do done = result.next();
          while (!done.done);
        shown.painted.complete = done.value !== false;
      }
      const image = shown;
      let x = m.e - image.painted.e - margin;
      let y = m.f - image.painted.f - margin;
      // A device-resolution image lands on whole pixels, so a still image is
      // copied rather than resampled; a pan moves it in whole-pixel steps.
      if (scale === 1) {
        x = Math.round(x);
        y = Math.round(y);
      }
      if (image.covered && !image.covered.includes(1))
        return refresh || replaced;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = opacity;
      if (image.covered) copyCovered(c, image, x, y, width, height);
      else c.drawImage(image.canvas, x, y, width / scale, height / scale);
      c.restore();
      return refresh || replaced;
    },
  };
}
