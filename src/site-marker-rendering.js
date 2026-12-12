import { MAP_TILT_COS } from "./core/projection.js";
import { washWatercolor } from "./core/watercolor.js";
import {
  drawDiscoverySite,
  drawExplorationSite,
} from "./exploration-rendering.js";

// Survey art and its shadows are static. Bake at the display's actual transform
// so Chrome never filters shadows on the large game canvas every frame, and
// wash each plate in watercolour once, when it is baked.
export function createSiteMarkerRendering() {
  const markers = new Map();
  return {
    draw(
      c,
      site,
      {
        kind = "exploration",
        size = 48,
        surveyed = false,
        active = false,
        secret = false,
        pixelRatio = 1,
        tilt = MAP_TILT_COS,
      } = {},
    ) {
      const id = `${kind}:${site.id}`;
      const key = [
        size,
        surveyed,
        active,
        secret,
        pixelRatio,
        tilt,
        c.globalAlpha,
        site.name,
        site.type,
      ].join(":");
      let marker = markers.get(id);
      if (!marker || marker.key !== key || marker.site !== site) {
        const canvas = marker?.canvas ?? document.createElement("canvas");
        const extent = size * 2 + 64;
        canvas.width = Math.ceil(extent * pixelRatio);
        canvas.height = Math.ceil(extent * pixelRatio * tilt);
        const art = canvas.getContext("2d", { willReadFrequently: true });
        art.globalAlpha = c.globalAlpha;
        art.setTransform(
          pixelRatio,
          0,
          0,
          pixelRatio * tilt,
          canvas.width / 2,
          canvas.height / 2,
        );
        if (kind === "discovery")
          drawDiscoverySite(art, site, 0, 0, size, active, secret);
        else drawExplorationSite(art, site, 0, 0, size, surveyed, active);
        // Only the middle of the plate holds art and its bloom.
        const span = (size * 1.4 + 40) * pixelRatio;
        const w = Math.min(canvas.width, Math.ceil(span));
        const h = Math.min(canvas.height, Math.ceil(span * tilt));
        const left = Math.floor((canvas.width - w) / 2);
        const top = Math.floor((canvas.height - h) / 2);
        art.setTransform(1, 0, 0, 1, 0, 0);
        const image = art.getImageData(left, top, w, h);
        washWatercolor(image.data, w, h, { unit: (pixelRatio * size) / 48 });
        art.putImageData(image, left, top);
        marker = { key, canvas, site };
        markers.set(id, marker);
      }
      const { canvas } = marker;
      const width = canvas.width / pixelRatio;
      const height = canvas.height / (pixelRatio * tilt);
      c.save();
      c.globalAlpha = 1;
      c.drawImage(canvas, -width / 2, -height / 2, width, height);
      c.restore();
    },
  };
}
