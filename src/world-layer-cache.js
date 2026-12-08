// Caches world-anchored artwork in one padded image, so a layer built from
// many per-island plates or strips costs a single composite on most frames.
//
// The image is painted through the target's own transform, offset by a whole
// number of device pixels of padding. A still camera therefore reproduces the
// direct drawing exactly, and a pan only moves the image: it is drawn shifted
// by the change in the transform's translation until the pan uses up the
// padding, the projection or key changes, or an optional cadence asks for a
// fresh paint of moving artwork.
export function createWorldLayerCache({ padding = 96 } = {}) {
  let canvas;
  let context;
  let painted = null;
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
        context.setTransform(
          m.a * scale,
          m.b * scale,
          m.c * scale,
          m.d * scale,
          (m.e + margin) * scale,
          (m.f + margin) * scale,
        );
        const complete =
          paint(context, {
            vw: vw + (margin * 2) / pixelRatio,
            vh: vh + (margin * 2) / pixelRatio,
          }) !== false;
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
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.drawImage(canvas, x, y, width / scale, height / scale);
      c.restore();
      return refresh;
    },
  };
}
