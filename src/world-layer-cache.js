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
// With a `scaleTolerance`, a gentle zoom (such as the camera breathing with
// the ship's speed) scales the image instead of repainting it every step, as
// long as it still covers the view. Once the zoom has held still for
// `settleDraws` draws, one fresh paint restores full sharpness.
export function createWorldLayerCache({
  padding = 96,
  scaleTolerance = 0,
  settleDraws = 20,
} = {}) {
  let canvas;
  let context;
  let painted = null;
  let lastScale = null;
  let steadyDraws = 0;
  return {
    // Forgets the image; the next draw paints again.
    invalidate() {
      painted = null;
    },
    // `zoom` is the world-to-CSS scale in the target's transform, from which
    // the device pixel ratio follows. `resolution` is "device", or image
    // pixels per CSS pixel for soft artwork that does not need full detail.
    // `paint(context, view)` draws in world units; `view` widens the viewport
    // by the padding for culling. Returns true when the image was repainted.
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
      if (lastScale && lastScale.a === m.a && lastScale.d === m.d)
        steadyDraws++;
      else steadyDraws = 0;
      lastScale = { a: m.a, d: m.d };
      const same =
        painted &&
        painted.key === key &&
        painted.width === width &&
        painted.height === height &&
        painted.alpha === alpha &&
        painted.b === m.b &&
        painted.c === m.c;
      const exact = same && painted.a === m.a && painted.d === m.d;
      const sx = painted ? m.a / painted.a : 1;
      const sy = painted ? m.d / painted.d : 1;
      // Scaling only applies to an axis-aligned transform whose zoom moved
      // a little, and only until it settles.
      const scaled =
        same &&
        !exact &&
        scaleTolerance > 0 &&
        m.b === 0 &&
        m.c === 0 &&
        Math.abs(sx - 1) <= scaleTolerance &&
        Math.abs(sy - 1) <= scaleTolerance &&
        steadyDraws < settleDraws;
      // Where the painted image lands in device pixels under the current
      // transform: scaled about the world origin, then moved by the pan.
      const left = painted ? m.e - (painted.e + margin) * sx : 0;
      const top = painted ? m.f - (painted.f + margin) * sy : 0;
      const covers =
        scaled &&
        left <= 0 &&
        top <= 0 &&
        left + (width / scale) * sx >= vw * pixelRatio &&
        top + (height / scale) * sy >= vh * pixelRatio;
      const stale =
        !(exact || covers) ||
        (exact &&
          (Math.abs(m.e - painted.e) > margin ||
            Math.abs(m.f - painted.f) > margin));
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
        context.setTransform(
          m.a * scale,
          m.b * scale,
          m.c * scale,
          m.d * scale,
          (m.e + margin) * scale,
          (m.f + margin) * scale,
        );
        paint(context, {
          vw: vw + (margin * 2) / pixelRatio,
          vh: vh + (margin * 2) / pixelRatio,
        });
        painted = {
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
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = opacity;
      if (!refresh && covers) {
        c.drawImage(
          canvas,
          left,
          top,
          (width / scale) * sx,
          (height / scale) * sy,
        );
      } else {
        let x = m.e - painted.e - margin;
        let y = m.f - painted.f - margin;
        // A device-resolution image lands on whole pixels, so a still image
        // is copied rather than resampled; a pan moves it in whole steps.
        if (scale === 1) {
          x = Math.round(x);
          y = Math.round(y);
        }
        c.drawImage(canvas, x, y, width / scale, height / scale);
      }
      c.restore();
      return refresh;
    },
  };
}
