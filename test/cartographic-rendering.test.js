import assert from "node:assert/strict";
import test from "node:test";
import { createCartographicRendering } from "../src/cartographic-rendering.js";
import { pointInWrappedPolygon } from "../src/core/geometry.js";

function recording() {
  const draws = [];
  const swashes = [];
  const transforms = [];
  let measures = 0;
  let depth = 0;
  const states = [];
  const c = {
    globalAlpha: 1,
    save() {
      depth++;
      states.push({ globalAlpha: this.globalAlpha, font: this.font });
    },
    restore() {
      assert.ok(--depth >= 0);
      Object.assign(this, states.pop());
    },
    translate(x, y) {
      transforms.push([x, y]);
    },
    rotate(angle) {
      assert.ok(Number.isFinite(angle));
    },
    measureText() {
      measures++;
      return { width: 12 };
    },
    strokeText() {},
    beginPath() {},
    moveTo() {},
    bezierCurveTo(...points) {
      assert.ok(points.every(Number.isFinite));
      swashes.push(points);
    },
    stroke() {},
    fillText(text) {
      draws.push({ text, alpha: this.globalAlpha });
    },
  };
  return {
    c,
    draws,
    swashes,
    transforms,
    measures: () => measures,
    depth: () => depth,
  };
}

const options = {
  worldWidth: 1000,
  lands: [
    {
      name: "Isle",
      poly: [
        [800, 100],
        [1000, 100],
        [1000, 300],
        [800, 300],
      ],
    },
  ],
  seas: [["BLUE SEA", 0, 400, 30]],
};

test("geographic lettering caches glyph metrics and resets after font loading", () => {
  const renderer = createCartographicRendering(options);
  const r = recording();
  renderer.draw(r.c, { zoom: 1.5 });
  assert.equal(r.draws.map((draw) => draw.text).join(""), "ISLEBlue Sea");
  assert.ok(r.transforms.flat().every(Number.isFinite));
  assert.equal(r.depth(), 0);
  const measured = r.measures();
  renderer.draw(r.c, { zoom: 1.5 });
  assert.equal(r.measures(), measured);
  renderer.invalidate();
  renderer.draw(r.c);
  assert.equal(r.measures(), measured * 2);
});

test("wrapped ribbons repeat consistently and offscreen copies skip drawing", () => {
  const renderer = createCartographicRendering({ ...options, lands: [] });
  const r = recording();
  renderer.draw(r.c, { copies: [0, 1000] });
  const count = r.transforms.length / 2;
  for (let index = 0; index < count; index++) {
    assert.ok(
      Math.abs(r.transforms[index + count][0] - r.transforms[index][0] - 1000) <
        1e-8,
    );
    assert.equal(r.transforms[index + count][1], r.transforms[index][1]);
  }
  const offscreen = recording();
  renderer.draw(offscreen.c, {
    bounds: { left: 4000, right: 5000, top: 0, bottom: 800 },
  });
  assert.deepEqual(offscreen.draws, []);
  renderer.draw(offscreen.c, {
    bounds: { left: -300, right: 300, top: 200, bottom: 600 },
  });
  assert.equal(offscreen.draws.length, count);
});

test("overview lettering ignores zoom reveal while sailing fades each tier", () => {
  const renderer = createCartographicRendering(options);
  const hidden = recording();
  renderer.draw(hidden.c, { zoom: 0 });
  assert.deepEqual(hidden.draws, []);
  renderer.draw(hidden.c, { zoom: 0, overview: true });
  assert.equal(hidden.draws.length, 12);
  const seaOnly = recording();
  renderer.draw(seaOnly.c, { zoom: 0.7 });
  assert.equal(seaOnly.draws.map((draw) => draw.text).join(""), "Blue Sea");
});

test("basin lettering shifts away from an island across the first meridian", () => {
  const poly = [
    [950, 340],
    [1050, 340],
    [1050, 460],
    [950, 460],
  ];
  const renderer = createCartographicRendering({
    ...options,
    lands: [{ poly }],
  });
  const r = recording();
  renderer.draw(r.c);
  assert.equal(r.transforms.length, 8);
  for (const [x, y] of r.transforms)
    assert.equal(pointInWrappedPolygon(x, y, poly, 1000), false);
});

test("lettering inherits opacity and restores canvas state for the next layer", () => {
  const renderer = createCartographicRendering(options);
  const r = recording();
  r.c.globalAlpha = 0.5;
  r.c.font = "12px serif";
  renderer.draw(r.c, { overview: true });
  assert.ok(r.draws.every((draw) => draw.alpha > 0 && draw.alpha < 0.5));
  assert.equal(r.c.globalAlpha, 0.5);
  assert.equal(r.c.font, "12px serif");
});

test("raised ink draws shadow and highlight edges in world space under each glyph", () => {
  const renderer = createCartographicRendering({ ...options, lands: [] });
  const fills = [];
  let angle = 0;
  const c = {
    ...recording().c,
    fillStyle: "",
    rotate(value) {
      angle = value;
    },
    fillText(text, x, y) {
      fills.push({ text, x, y, style: this.fillStyle, angle });
    },
  };
  const relief = {
    shadow: { dx: -1, dy: 0, color: "shadow" },
    highlight: { dx: 1, dy: 0, color: "highlight" },
  };
  renderer.draw(c, { relief });
  assert.equal(fills.length % 3, 0);
  for (let index = 0; index < fills.length; index += 3) {
    const [shadow, highlight, ink] = fills.slice(index, index + 3);
    assert.equal(shadow.style, "shadow");
    assert.equal(highlight.style, "highlight");
    assert.notEqual(ink.style, "highlight");
    assert.deepEqual([ink.x, ink.y], [0, 0]);
    // Rotating the glyph-frame offset back by the glyph angle recovers the
    // requested world-space offset.
    const worldX =
      highlight.x * Math.cos(highlight.angle) -
      highlight.y * Math.sin(highlight.angle);
    const worldY =
      highlight.x * Math.sin(highlight.angle) +
      highlight.y * Math.cos(highlight.angle);
    assert.ok(Math.abs(worldX - 1) < 1e-9);
    assert.ok(Math.abs(worldY) < 1e-9);
  }
  const plain = [];
  renderer.draw({ ...c, fillText: (text) => plain.push(text) });
  assert.equal(plain.length * 3, fills.length);
});

test("sailing lettering is kept in a cached image that repaints only for visible changes", (t) => {
  const previous = globalThis.document;
  const images = [];
  globalThis.document = {
    createElement() {
      const image = recording();
      Object.assign(image.c, {
        canvas: null,
        setTransform() {},
        clearRect() {},
        drawImage() {},
      });
      const canvas = { width: 0, height: 0, getContext: () => image.c };
      images.push(image);
      return canvas;
    },
  };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  const renderer = createCartographicRendering(options);
  const composites = [];
  const view = {
    ...recording().c,
    transform: { a: 1, b: 0, c: 0, d: 0.8, e: 0, f: 0 },
    getTransform() {
      return this.transform;
    },
    setTransform() {},
    drawImage(image, x, y) {
      composites.push([x, y]);
    },
  };
  const camera = { x: 500, y: 300, zoom: 1 };
  const frame = (zoom = 1.5, relief = null) =>
    renderer.drawCached(view, {
      zoom,
      camera,
      vw: 1000,
      vh: 600,
      relief,
    });
  frame();
  assert.equal(images.length, 1);
  const glyphs = images[0].draws.length;
  assert.equal(
    images[0].draws.map((draw) => draw.text).join(""),
    "ISLEBlue Sea",
    "the padded view paints every name once",
  );
  frame();
  frame(1.5 + 1e-6);
  assert.equal(images[0].draws.length, glyphs, "a still view reuses it");
  assert.equal(composites.length, 3, "and composites it every frame");
  view.transform = { ...view.transform, e: -40 };
  frame();
  assert.equal(images[0].draws.length, glyphs, "a short pan shifts it");
  assert.deepEqual(composites.at(-1), [-136, -96]);
  frame(0.7);
  assert.equal(
    images[0].draws
      .slice(glyphs)
      .map((draw) => draw.text)
      .join(""),
    "Blue Sea",
    "a new zoom fade repaints it",
  );
  const painted = images[0].draws.length;
  frame(0.7, {
    shadow: { dx: -1, dy: 0, color: "rgba(62,38,18,0.300)" },
    highlight: { dx: 1, dy: 0, color: "rgba(255,246,222,0.400)" },
  });
  assert.ok(images[0].draws.length > painted, "so does a new emboss");
  const embossed = images[0].draws.length;
  renderer.invalidate();
  frame(0.7, {
    shadow: { dx: -1, dy: 0, color: "rgba(62,38,18,0.300)" },
    highlight: { dx: 1, dy: 0, color: "rgba(255,246,222,0.400)" },
  });
  assert.ok(images[0].draws.length > embossed, "and loading a font");
  assert.equal(images.length, 1, "with one image throughout");
});

test("great seas take a vermilion capital and swashes; land takes roman capitals", () => {
  const renderer = createCartographicRendering({
    ...options,
    seas: [
      ["BLUE SEA", 0, 400, 30],
      ["THE NARROWS", 400, 600, 20],
    ],
  });
  const fills = [];
  const fonts = [];
  const r = recording();
  const c = {
    ...r.c,
    fillStyle: "",
    fillText(text) {
      fills.push({ text, style: this.fillStyle, alpha: this.globalAlpha });
      fonts.push(this.font);
    },
  };
  renderer.draw(c, { overview: true });
  const initials = fills.filter((fill) => fill.style === "#a8381f");
  assert.deepEqual(
    initials.map((fill) => fill.text),
    ["I", "B"],
  );
  // Only the great sea flourishes: two ends, a sweep and a curl each.
  assert.equal(r.swashes.length, 4);
  assert.ok(fonts[0].startsWith("600 "));
  assert.ok(fonts.slice(4).every((font) => font.startsWith("italic")));
  // The quill thins across a name: not every glyph is equally dark.
  const sea = fills.slice(5, 12).map((fill) => fill.alpha);
  assert.ok(Math.max(...sea) > Math.min(...sea));
});
