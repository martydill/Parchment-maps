import test from "node:test";
import assert from "node:assert/strict";
import { createWorldLayerCache } from "../src/world-layer-cache.js";
import { createRenderCadence } from "../src/core/render-quality.js";

function recordingContext(transform) {
  const calls = [];
  const states = [];
  const context = {
    calls,
    canvas: null,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    imageSmoothingEnabled: true,
    imageSmoothingQuality: "low",
    transform,
    getTransform() {
      return this.transform;
    },
    setTransform(...args) {
      calls.push(["setTransform", ...args]);
    },
    clearRect(...args) {
      calls.push(["clearRect", ...args]);
    },
    drawImage(image, ...args) {
      calls.push(["drawImage", image, ...args, this.globalAlpha]);
    },
    save() {
      states.push(this.globalAlpha);
    },
    restore() {
      this.globalAlpha = states.pop();
    },
  };
  return context;
}

function setup(t, cacheOptions = { padding: 50 }) {
  const previous = globalThis.document;
  const canvases = [];
  globalThis.document = {
    createElement() {
      const canvas = { width: 0, height: 0 };
      canvas.context = recordingContext();
      canvas.getContext = () => canvas.context;
      canvases.push(canvas);
      return canvas;
    },
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  const cache = createWorldLayerCache(cacheOptions);
  const target = recordingContext({ a: 2, b: 0, c: 0, d: 1.5, e: 400, f: 300 });
  const views = [];
  const draw = (options = {}) => {
    const repainted = cache.draw(target, {
      zoom: 1,
      vw: 800,
      vh: 600,
      paint: (layer, view) => {
        views.push(view);
        layer.drawImage("art", 0, 0);
      },
      ...options,
    });
    return { repainted, blit: target.calls.at(-1) };
  };
  return { cache, target, canvases, views, draw };
}

test("a cached layer paints once through the target transform and copies on whole pixels", (t) => {
  const env = setup(t);
  env.target.globalAlpha = 0.6;
  const first = env.draw();
  assert.equal(first.repainted, true);
  const [canvas] = env.canvases;
  // Device pixels: an 800×600 CSS view at a pixel ratio of two, plus margins.
  assert.equal(canvas.width, 1800);
  assert.equal(canvas.height, 1400);
  assert.deepEqual(canvas.context.calls[0], ["setTransform", 1, 0, 0, 1, 0, 0]);
  assert.deepEqual(canvas.context.calls[1], ["clearRect", 0, 0, 1800, 1400]);
  assert.deepEqual(
    canvas.context.calls[2],
    ["setTransform", 2, 0, 0, 1.5, 500, 400],
    "the world is painted where the target would put it, plus the margin",
  );
  assert.deepEqual(canvas.context.calls[3], ["drawImage", "art", 0, 0, 0.6]);
  assert.deepEqual(env.views[0], { vw: 900, vh: 700 }, "culling covers it");
  assert.deepEqual(first.blit, [
    "drawImage",
    canvas,
    -100,
    -100,
    1800,
    1400,
    1,
  ]);
  assert.deepEqual(env.target.calls.at(-2), ["setTransform", 1, 0, 0, 1, 0, 0]);
  assert.equal(env.target.globalAlpha, 0.6, "the target's alpha is restored");

  assert.equal(env.draw().repainted, false, "a still view reuses the image");
  env.target.transform = { ...env.target.transform, e: 410.4, f: 290.6 };
  const panned = env.draw();
  assert.equal(panned.repainted, false);
  assert.deepEqual(panned.blit.slice(2, 4), [-90, -109]);
  assert.equal(env.canvases.length, 1);
});

test("a cached layer repaints for pans past its margin and for any change of projection", (t) => {
  const env = setup(t);
  env.draw();
  const base = env.target.transform;
  const changes = [
    () => (env.target.transform = { ...base, e: base.e + 101 }),
    () => (env.target.transform = { ...base, f: base.f - 101 }),
    () => (env.target.transform = { ...base, a: 2.2 }),
    () => (env.target.transform = { ...base, d: 1.2 }),
    () => (env.target.transform = { ...base, b: 0.1 }),
    () => (env.target.transform = { ...base, c: 0.1 }),
    () => (env.target.globalAlpha = 0.5),
  ];
  for (const change of changes) {
    env.target.transform = base;
    env.target.globalAlpha = 1;
    env.draw();
    change();
    assert.equal(env.draw().repainted, true);
  }
  env.target.transform = base;
  env.target.globalAlpha = 1;
  env.draw();
  assert.equal(env.draw({ vw: 801 }).repainted, true, "a resize repaints");
  assert.equal(env.draw({ key: "dusk" }).repainted, true, "a key repaints");
  assert.equal(env.draw({ key: "dusk" }).repainted, false);
  env.cache.invalidate();
  assert.equal(env.draw({ key: "dusk" }).repainted, true);
  assert.equal(env.canvases.length, 1, "the canvas is reused");
});

test("opacity fades the composite without repainting the image", (t) => {
  const env = setup(t);
  env.target.globalAlpha = 0.6;
  env.draw({ opacity: 0.25 });
  const faded = env.draw({ opacity: 0.75 });
  assert.equal(faded.repainted, false);
  assert.equal(faded.blit.at(-1), 0.75);
  assert.equal(env.target.globalAlpha, 0.6, "the target's alpha is restored");
});

test("soft layers use fewer pixels and scale up without snapping", (t) => {
  const env = setup(t);
  env.target.transform = { a: 2, b: 0, c: 0, d: 1.5, e: 400.25, f: 300 };
  const { blit } = env.draw({ resolution: 1 });
  const [canvas] = env.canvases;
  assert.equal(canvas.width, 900);
  assert.equal(canvas.height, 700);
  assert.deepEqual(canvas.context.calls[2], [
    "setTransform",
    1,
    0,
    0,
    0.75,
    250.125,
    200,
  ]);
  env.target.transform = { ...env.target.transform, e: 410.5 };
  const panned = env.draw({ resolution: 1 });
  assert.equal(panned.repainted, false);
  assert.deepEqual(panned.blit.slice(2, 6), [-89.75, -100, 1800, 1400]);
  assert.deepEqual(blit.slice(2, 6), [-100, -100, 1800, 1400]);
  // A resolution above the device's is no sharper than the device.
  env.draw({ resolution: 3 });
  assert.equal(canvas.width, 1800);
});

test("a cadence refreshes moving artwork, and changes reset it at once", (t) => {
  const env = setup(t);
  const cadence = createRenderCadence(1000 / 30, Infinity);
  const frame = (time, options = {}) =>
    env.draw({ cadence, time, drift: "calm", ...options }).repainted;
  assert.equal(frame(1000), true);
  assert.equal(frame(1016), false, "between refreshes the image is reused");
  assert.equal(frame(1034), true, "the interval repaints it");
  assert.equal(frame(1040, { key: "dusk" }), true, "a key change repaints");
  env.target.transform = { ...env.target.transform, e: 600 };
  assert.equal(frame(1045, { key: "dusk" }), true, "so does a long pan");
  // On a frozen clock, only a change of the drifting inputs repaints.
  assert.equal(frame(0, { key: "dusk" }), true);
  assert.equal(frame(0, { key: "dusk" }), false);
  assert.equal(frame(0, { key: "dusk", drift: "squall" }), true);
});

test("a cached layer whose paint is unfinished paints again until it completes", (t) => {
  const env = setup(t);
  let pending = 2;
  const paint = (layer) => {
    layer.drawImage("art", 0, 0);
    return pending-- <= 0;
  };
  assert.equal(env.draw({ paint }).repainted, true);
  assert.equal(env.draw({ paint }).repainted, true, "still waiting");
  assert.equal(env.draw({ paint }).repainted, true, "finished now");
  assert.equal(env.draw({ paint }).repainted, false, "complete images keep");
  assert.equal(env.canvases.length, 1);
});

test("sparse layers copy only the tiles their paint covers, in whole-pixel rectangles", (t) => {
  const env = setup(t, { padding: 50, tile: 64 });
  const copies = (paint, options = {}) => {
    const before = env.target.calls.length;
    env.cache.invalidate();
    env.draw({ paint, ...options });
    return env.target.calls
      .slice(before)
      .filter(([method]) => method === "drawImage")
      .map(([, , ...args]) => args.slice(0, -1));
  };
  // World (0, 0)-(10, 10) lands on image pixels (500, 400)-(520, 415): the
  // target maps x by 2 and y by 1.5, plus its offset and the 100-pixel
  // margin. With two pixels for antialiasing that is tiles 7-8 of row 6.
  assert.deepEqual(
    copies((layer, view, cover) => cover(0, 0, 10, 10)),
    [[448, 384, 128, 64, 348, 284, 128, 64]],
  );
  // Rows that repeat a run stack into one rectangle; other runs stand alone.
  assert.deepEqual(
    copies((layer, view, cover) => {
      cover(0, 0, 10, 60);
      cover(200, 0, 210, 10);
    }),
    [
      [896, 384, 64, 64, 796, 284, 64, 64],
      [448, 384, 128, 128, 348, 284, 128, 128],
    ],
  );
  // The last column is only as wide as the image.
  const [edge] = copies((layer, view, cover) => cover(640, 0, 700, 10));
  assert.equal(edge[0] + edge[2], 1800);
  // Off the image, nothing; nothing reported, nothing copied at all.
  assert.deepEqual(
    copies((layer, view, cover) => cover(5000, 5000, 5010, 5010)),
    [],
  );
  assert.deepEqual(
    copies(() => {}),
    [],
  );
  // An unbounded rectangle, or an image that is not at device scale, copies
  // the whole image as before.
  assert.deepEqual(
    copies((layer, view, cover) => cover(0, NaN, 10, 10)),
    [[-100, -100, 1800, 1400]],
  );
  assert.deepEqual(
    copies((layer, view, cover) => cover(0, 0, 10, 10), { resolution: 1 }),
    [[-100, -100, 1800, 1400]],
  );
  // A pan reuses the covered tiles, moved with the image.
  env.cache.invalidate();
  env.draw({ paint: (layer, view, cover) => cover(0, 0, 10, 10) });
  env.target.transform = { ...env.target.transform, e: 410 };
  env.draw({ paint: (layer, view, cover) => cover(0, 0, 10, 10) });
  assert.deepEqual(
    env.target.calls
      .findLast(([method]) => method === "drawImage")
      .slice(2, 10),
    [448, 384, 128, 64, 358, 284, 128, 64],
  );
});

// A generator paint that draws `count` portions, logging each one.
function portions(log, label, count = 3, value = undefined) {
  return function* (layer) {
    for (let i = 0; i < count; i++) {
      layer.drawImage(`${label}${i}`, 0, 0);
      log.push(`${label}${i}`);
      if (i < count - 1) yield;
    }
    return value;
  };
}

test("a progressive paint builds a new key behind the image on show, a portion per draw", (t) => {
  const env = setup(t);
  const log = [];
  const draw = (key, label) =>
    env.draw({ key, progressive: true, paint: portions(log, label) });
  const first = draw(1, "a");
  assert.equal(first.repainted, true);
  assert.deepEqual(log, ["a0", "a1", "a2"], "with nothing shown, at once");
  const [front] = env.canvases;
  assert.equal(first.blit[1], front);

  log.length = 0;
  let frame = draw(2, "b");
  assert.equal(frame.repainted, false);
  assert.deepEqual(log, ["b0"]);
  assert.equal(frame.blit[1], front, "the old image stands in");
  const back = env.canvases[1];
  assert.deepEqual(
    back.context.calls.slice(0, 3),
    [
      ["setTransform", 1, 0, 0, 1, 0, 0],
      ["clearRect", 0, 0, 1800, 1400],
      ["setTransform", 2, 0, 0, 1.5, 500, 400],
    ],
    "the spare is painted through the same transform",
  );
  frame = draw(2, "ignored");
  assert.equal(frame.repainted, false);
  assert.deepEqual(log, ["b0", "b1"], "the build resumes, not restarts");
  frame = draw(2, "ignored");
  assert.equal(frame.repainted, true, "the finished build is shown");
  assert.deepEqual(log, ["b0", "b1", "b2"]);
  assert.equal(frame.blit[1], back);
  assert.deepEqual(frame.blit.slice(2, 6), [-100, -100, 1800, 1400]);
  assert.equal(draw(2, "c").repainted, false);
  assert.deepEqual(log, ["b0", "b1", "b2"], "a current image keeps");

  // The next key is built in the image that was on show before.
  draw(3, "d");
  assert.deepEqual(front.context.calls.at(-1), ["drawImage", "d0", 0, 0, 1]);
  assert.equal(env.canvases.length, 2);
});

test("a progressive paint repaints at once for a key the shown image may not stand in for", (t) => {
  const env = setup(t);
  const log = [];
  const near = (shown, key) => Math.abs(shown - key) <= 1;
  const draw = (key, label) =>
    env.draw({ key, progressive: near, paint: portions(log, label) });
  draw(1, "a");
  log.length = 0;
  assert.equal(draw(5, "b").repainted, true);
  assert.deepEqual(log, ["b0", "b1", "b2"], "a jump paints in one draw");
  assert.equal(env.canvases.length, 1);

  // A build for a key that is passed by is dropped, never resumed.
  log.length = 0;
  assert.equal(draw(6, "c").repainted, false);
  assert.equal(draw(7, "d").repainted, true, "two steps on, at once");
  assert.deepEqual(log, ["c0", "d0", "d1", "d2"]);
  log.length = 0;
  draw(8, "e");
  assert.equal(draw(7, "f").repainted, false, "back to the shown key");
  assert.equal(draw(7, "g").repainted, false);
  assert.deepEqual(log, ["e0"]);
  assert.equal(draw(8, "h").repainted, false, "a fresh build starts");
  assert.deepEqual(log, ["e0", "h0"]);
});

test("a progressive paint builds ahead of a pan, sooner the faster it pans, and finishes when the pan needs it", (t) => {
  const env = setup(t);
  const log = [];
  const base = env.target.transform;
  const draw = (e, label = "x") => {
    env.target.transform = { ...base, e };
    return env.draw({ key: 1, progressive: true, paint: portions(log, label) });
  };
  draw(400, "a");
  log.length = 0;
  // The margin is 100 device pixels. A slow pan, a pixel a draw, starts a
  // build once three quarters of it is used.
  for (let e = 401; e <= 475; e++) draw(e);
  assert.deepEqual(log, []);
  const [front] = env.canvases;
  let frame = draw(476, "b");
  assert.equal(frame.repainted, false);
  assert.deepEqual(log, ["b0"]);
  assert.equal(frame.blit[1], front);
  const back = env.canvases[1];
  assert.deepEqual(back.context.calls[2], [
    "setTransform",
    2,
    0,
    0,
    1.5,
    576,
    400,
  ]);
  draw(477);
  frame = draw(478);
  assert.equal(frame.repainted, true, "three portions, three draws");
  assert.deepEqual(log, ["b0", "b1", "b2"]);
  assert.equal(frame.blit[1], back);
  assert.deepEqual(frame.blit.slice(2, 4), [-98, -100]);

  // At 20 pixels a draw, one and a half builds of three draws need 90 of
  // the margin's pixels, so the next build starts after only 22.
  log.length = 0;
  frame = draw(498, "c");
  assert.deepEqual(log, ["c0"]);
  draw(518);
  assert.equal(draw(538).repainted, true);
  assert.deepEqual(log, ["c0", "c1", "c2"]);

  // Past the shown image's margin a build is finished, not started over.
  log.length = 0;
  draw(560, "d");
  assert.deepEqual(log, ["d0"]);
  frame = draw(640);
  assert.equal(frame.repainted, true);
  assert.deepEqual(log, ["d0", "d1", "d2"]);
  assert.equal(frame.blit[1], back);
  assert.deepEqual(frame.blit.slice(2, 4), [-20, -100]);
});

test("a progressive build is dropped for projection changes, cadences and invalidation", (t) => {
  const env = setup(t);
  const log = [];
  const draw = (key, label, options = {}) =>
    env.draw({
      key,
      progressive: true,
      paint: portions(log, label),
      ...options,
    });
  const base = env.target.transform;
  draw(1, "a");
  log.length = 0;
  draw(2, "b");
  env.target.transform = { ...base, a: 2.2 };
  const zoomed = draw(2, "c");
  assert.equal(zoomed.repainted, true);
  assert.deepEqual(log, ["b0", "c0", "c1", "c2"]);
  assert.equal(zoomed.blit[1], env.canvases[0]);

  log.length = 0;
  draw(3, "d");
  env.cache.invalidate();
  assert.equal(draw(3, "e").repainted, true);
  assert.deepEqual(log, ["d0", "e0", "e1", "e2"]);

  // A cadence refreshes moving artwork, so it never lets an image stand in.
  log.length = 0;
  const cadence = createRenderCadence(1000 / 30, Infinity);
  draw(4, "f");
  assert.equal(draw(4, "g", { cadence, time: 1000 }).repainted, true);
  assert.equal(draw(5, "h", { cadence, time: 1010 }).repainted, true);
  assert.deepEqual(log, ["f0", "g0", "g1", "g2", "h0", "h1", "h2"]);
});

test("unfinished generator paints are painted again, and plain draws run them whole", (t) => {
  const env = setup(t);
  const log = [];
  env.draw({ key: 1, paint: portions(log, "a") });
  assert.deepEqual(log, ["a0", "a1", "a2"], "without progressive, at once");
  assert.equal(
    env.draw({ key: 1, paint: portions(log, "b", 2, false) }).repainted,
    false,
  );
  assert.equal(
    env.draw({ key: 2, paint: portions(log, "b", 2, false) }).repainted,
    true,
  );
  assert.equal(
    env.draw({ key: 2, paint: portions(log, "c") }).repainted,
    true,
    "an unfinished paint is painted again",
  );
  assert.deepEqual(log, ["a0", "a1", "a2", "b0", "b1", "c0", "c1", "c2"]);

  // An unfinished build is shown, then painted again at once.
  log.length = 0;
  const draw = (key, label, value) =>
    env.draw({
      key,
      progressive: true,
      paint: portions(log, label, 2, value),
    });
  draw(3, "d", false);
  assert.equal(draw(3, "x").repainted, true);
  assert.equal(draw(3, "e").repainted, true);
  assert.deepEqual(log, ["d0", "d1", "e0", "e1"]);
  assert.equal(draw(3, "f").repainted, false);
});
