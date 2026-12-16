// The season worker (see season-sheet-baker.js): rebuilds the seeded world and
// the chart's drawing plans from the page's inputs, then paints a whole world
// sheet for each season asked of it on an OffscreenCanvas and sends it back
// as an ImageBitmap.
import { createMapTransform } from "./core/map-generation.js";
import { transformWorldData } from "./game/world-setup.js";
import { createMapRendering } from "./rendering.js";

// The chart's drawing code makes its canvases with document.createElement,
// only when it draws; a worker has no document but has OffscreenCanvas.
globalThis.document ??= {
  createElement: () => new OffscreenCanvas(300, 150),
};

let chart = null;
let game = null;
let setup = null;

async function bake({ id, day, regionalEconomy }) {
  try {
    if (!setup) throw new Error("The season worker was not set up");
    game.day = day;
    game.regionalEconomy = regionalEconomy ?? {};
    // The first bake builds the chart, which paints the sheet for game.day.
    if (chart) chart.bakeSheet(day);
    else chart = await createMapRendering({ ...setup, game });
    const sheet = chart.mapLayer.transferToImageBitmap();
    postMessage({ id, sheet }, [sheet]);
  } catch (error) {
    postMessage({ id, error: String(error?.message || error) });
  }
}

// Bakes run one at a time, in the order they were asked for.
let queue = Promise.resolve();
addEventListener("message", ({ data }) => {
  if (data?.type === "init") {
    const transform = createMapTransform(data.seed);
    transformWorldData(transform);
    game = { day: 1, regionalEconomy: {} };
    setup = {
      WORLD: { w: transform.width, h: transform.height },
      merchantRoutePaths: data.merchantRoutePaths,
      portMiniaturePlacements: new Map(data.portMiniaturePlacements),
      parchmentTexture: data.parchmentTexture ?? null,
      titleCartouche: data.titleCartouche ?? null,
      chartScale: data.chartScale,
    };
  } else if (data?.type === "bake") queue = queue.then(() => bake(data));
});
