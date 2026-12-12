// Canvas 2D tilt-shift pass over the finished world frame. Two blurred,
// downscaled copies of the frame are masked with vertical gradients (clear in
// the focus band, opaque toward the screen edges) and drawn back over it;
// the bilinear upscale softens them further. See src/core/tilt-shift.js for
// the band layout.

// Downscale per blur layer, in layer pixels per CSS pixel.
const NEAR_SCALE = 0.5;
const FAR_SCALE = 0.25;

function surface(doc) {
  const canvas = doc.createElement("canvas");
  return { canvas, ctx: canvas.getContext("2d") };
}

function fit(target, width, height) {
  if (target.canvas.width !== width) target.canvas.width = width;
  if (target.canvas.height !== height) target.canvas.height = height;
}

export function createTiltShiftRendering({ document: doc = document } = {}) {
  const graded = surface(doc);
  const padded = surface(doc);
  const layers = { near: surface(doc), far: surface(doc) };

  // Blurs `source` into `target` at `scale`, then keeps it only where the
  // layer's gradient says. Returns the padding drawn around the frame.
  function blurLayer(target, source, layer, scale, vw, vh) {
    const lw = Math.max(1, Math.ceil(vw * scale));
    const lh = Math.max(1, Math.ceil(vh * scale));
    const radius = layer.blur * scale;
    const pad = Math.ceil(radius * 3) + 1;
    const w = lw + pad * 2;
    const h = lh + pad * 2;
    // Pad with a stretched copy so the blur does not pull in transparency
    // (which would leave a sharp strip along the screen edges).
    fit(padded, w, h);
    const p = padded.ctx;
    p.globalCompositeOperation = "copy";
    p.filter = "none";
    p.drawImage(source, 0, 0, w, h);
    p.globalCompositeOperation = "source-over";
    p.drawImage(source, pad, pad, lw, lh);

    fit(target, w, h);
    const t = target.ctx;
    t.globalCompositeOperation = "copy";
    t.filter = radius > 0.05 ? `blur(${radius.toFixed(2)}px)` : "none";
    t.drawImage(padded.canvas, 0, 0);
    t.filter = "none";
    t.globalCompositeOperation = "destination-in";
    const gradient = t.createLinearGradient(0, pad, 0, pad + lh);
    for (const [offset, alpha] of layer.stops)
      gradient.addColorStop(offset, `rgba(0,0,0,${alpha.toFixed(3)})`);
    t.fillStyle = gradient;
    t.fillRect(0, 0, w, h);
    t.globalCompositeOperation = "source-over";
    return { pad, lw, lh };
  }

  // `ctx` draws onto `canvas`, the device-pixel frame of a vw × vh viewport.
  function apply(ctx, canvas, layout, { vw, vh }) {
    if (!layout || canvas.width < 2 || canvas.height < 2) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = "none";
    ctx.globalAlpha = 1;
    let source = canvas;
    if (layout.saturation !== 1 || layout.contrast !== 1) {
      fit(graded, canvas.width, canvas.height);
      const g = graded.ctx;
      g.globalCompositeOperation = "copy";
      g.filter = `saturate(${layout.saturation.toFixed(3)}) contrast(${layout.contrast.toFixed(3)})`;
      g.drawImage(canvas, 0, 0);
      g.filter = "none";
      g.globalCompositeOperation = "source-over";
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(graded.canvas, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      source = graded.canvas;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    for (const [name, scale] of [
      ["near", NEAR_SCALE],
      ["far", FAR_SCALE],
    ]) {
      const target = layers[name];
      const { pad, lw, lh } = blurLayer(
        target,
        source,
        layout[name],
        scale,
        vw,
        vh,
      );
      ctx.drawImage(
        target.canvas,
        pad,
        pad,
        lw,
        lh,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    }
    ctx.restore();
  }

  return { apply };
}
