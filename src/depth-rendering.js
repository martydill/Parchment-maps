import { createRenderCadence, RENDER_LANES } from "./core/render-quality.js";
import { lightingHierarchy } from "./core/lighting.js";
import { MAP_TILT_COS } from "./core/projection.js";

// Downsampling pools fine ink into broad pigment shapes. Only the distant
// scene is replaced; the transparent center preserves the original coast.
export function createDepthRendering() {
  // `base` holds the blurred, tinted scene; `wash` is the copy shown each frame,
  // shifted with the camera and cut open around the ship.
  const baseLayer = document.createElement("canvas");
  const base = baseLayer.getContext("2d");
  const layer = document.createElement("canvas");
  const wash = layer.getContext("2d");
  // Shares the sea surface's frames at 60 Hz (see RENDER_LANES).
  const cadence = createRenderCadence(1000 / 30, 0, RENDER_LANES.depthWash);
  // Screen pixels the camera may pan before the wash is painted again at once.
  // Between paints the image is shifted to stay on the chart, and the strip a
  // shift uncovers at the screen edge is filled from the unshifted image.
  const maxDrift = 32;
  let painted = null;
  let focusGradient = null;
  function paint(c, { width, height, lighting, scale, profile }) {
    const w = Math.ceil(width * scale);
    const h = Math.ceil(height * scale);
    if (baseLayer.width !== w || baseLayer.height !== h) {
      baseLayer.width = w;
      baseLayer.height = h;
    }
    base.setTransform(1, 0, 0, 1, 0, 0);
    base.clearRect(0, 0, w, h);
    base.imageSmoothingEnabled = true;
    base.imageSmoothingQuality = "high";
    base.filter = "blur(1px)";
    base.drawImage(c.canvas, 0, 0, w, h);
    base.filter = "none";
    // Cool the pigment continuously through twilight, avoiding a palette
    // switch as daylight gives way to the moonlit scene.
    base.fillStyle = `rgb(${Math.round(198 - lighting.night * 85)},${Math.round(201 - lighting.night * 62)},${Math.round(177 - lighting.night * 25)})`;
    base.globalAlpha = profile.pigmentOpacity;
    base.fillRect(0, 0, w, h);
    base.globalAlpha = 1;
  }
  // Copies the painted wash, shifted by the camera's pan since it was painted,
  // then removes the ship's surroundings at its current place on screen.
  function compose({ ship, scale, profile }, shiftX, shiftY) {
    const w = baseLayer.width;
    const h = baseLayer.height;
    if (layer.width !== w || layer.height !== h) {
      layer.width = w;
      layer.height = h;
    }
    wash.setTransform(1, 0, 0, 1, 0, 0);
    wash.clearRect(0, 0, w, h);
    wash.drawImage(baseLayer, shiftX, shiftY);
    const edgeX = Math.min(w, Math.ceil(Math.abs(shiftX)));
    const edgeY = Math.min(h, Math.ceil(Math.abs(shiftY)));
    if (edgeX > 0) {
      const x = shiftX > 0 ? 0 : w - edgeX;
      wash.drawImage(baseLayer, x, 0, edgeX, h, x, 0, edgeX, h);
    }
    if (edgeY > 0) {
      const y = shiftY > 0 ? 0 : h - edgeY;
      wash.drawImage(baseLayer, 0, y, w, edgeY, 0, y, w, edgeY);
    }
    wash.setTransform(
      scale,
      0,
      0,
      scale * MAP_TILT_COS,
      ship.x * scale,
      ship.y * scale,
    );
    wash.globalCompositeOperation = "destination-out";
    if (
      focusGradient?.sharp !== profile.sharpRadius ||
      focusGradient.radius !== profile.washRadius
    ) {
      const gradient = wash.createRadialGradient(
        0,
        0,
        profile.sharpRadius,
        0,
        0,
        profile.washRadius,
      );
      gradient.addColorStop(0, "rgba(0,0,0,1)");
      gradient.addColorStop(0.35, "rgba(0,0,0,0.86)");
      gradient.addColorStop(0.72, "rgba(0,0,0,0.3)");
      gradient.addColorStop(1, "rgba(0,0,0,0)");
      focusGradient = {
        gradient,
        sharp: profile.sharpRadius,
        radius: profile.washRadius,
      };
    }
    wash.fillStyle = focusGradient.gradient;
    wash.fillRect(
      -profile.washRadius,
      -profile.washRadius,
      profile.washRadius * 2,
      profile.washRadius * 2,
    );
    wash.globalCompositeOperation = "source-over";
  }
  return {
    draw(c, options) {
      const {
        width,
        height,
        zoom,
        lighting,
        maskScale = 0.5,
        time,
        camera = { x: 0, y: 0 },
      } = options;
      const scale = Math.min(0.3, maskScale);
      const profile = lightingHierarchy(zoom, lighting);
      const x = camera.x * zoom;
      const y = camera.y * zoom * MAP_TILT_COS;
      // Copying the scene forces queued canvas work to finish, so the distant
      // wash refreshes at 30 Hz while nearby scenery and controls stay live.
      // A jump, resize, zoom, or light change still repaints at once.
      if (
        !painted ||
        Math.abs(x - painted.x) > maxDrift ||
        Math.abs(y - painted.y) > maxDrift
      )
        cadence.reset();
      if (
        cadence.shouldRender(time, {
          width,
          height,
          x: 0,
          y: 0,
          key: `${zoom}:${maskScale}`,
          drift: `${lighting.night}:${lighting.storm}`,
          tick: options.tick,
        })
      ) {
        paint(c, { width, height, lighting, scale, profile });
        painted = { x, y };
      }
      compose(
        { ship: options.ship, scale, profile },
        (painted.x - x) * scale,
        (painted.y - y) * scale,
      );
      c.save();
      c.globalAlpha = profile.washOpacity;
      c.imageSmoothingEnabled = true;
      // This image is already blurred. Bilinear upscaling preserves its soft
      // pigment while avoiding a costly full-viewport high-quality filter.
      c.imageSmoothingQuality = "low";
      c.drawImage(layer, 0, 0, width, height);
      c.restore();
    },
  };
}
