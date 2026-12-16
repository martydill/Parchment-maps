import assert from "node:assert/strict";
import test from "node:test";
import {
  italicLettering,
  labelZoomOpacity,
  penInkDensity,
  swashFlourishes,
  layoutPathGlyphs,
  letteringKey,
  letteringPoint,
  regionalLettering,
} from "../src/core/cartography.js";

const path = { x: 100, y: 80, span: 200, bend: -30, angle: 0 };

test("label tiers reveal progressively with smooth bounded zoom bands", () => {
  for (const tier of ["sea", "region", "port", "detail"]) {
    assert.equal(labelZoomOpacity(0, tier), 0);
    assert.equal(labelZoomOpacity(2, tier), 1);
    let previous = 0;
    for (let zoom = 0; zoom < 2; zoom += 0.01) {
      const opacity = labelZoomOpacity(zoom, tier);
      assert.ok(opacity >= previous && opacity <= 1);
      assert.ok(opacity - previous < 0.075);
      previous = opacity;
    }
  }
  assert.equal(labelZoomOpacity(0.65, "region"), 0);
  assert.ok(labelZoomOpacity(0.65, "sea") > 0);
  assert.equal(labelZoomOpacity(1, "detail"), 0);
  assert.ok(labelZoomOpacity(1, "port") > 0);
  assert.equal(labelZoomOpacity((1.15 + 1.46) / 2, "detail"), 0.5);
});

test("curved lettering follows tangent angles and keeps a stable midpoint", () => {
  assert.deepEqual(letteringPoint(path, 0.5), { x: 100, y: 80, angle: 0 });
  const first = letteringPoint(path, 0);
  const last = letteringPoint(path, 1);
  assert.equal(first.x, 0);
  assert.equal(last.x, 200);
  assert.equal(first.y, 50);
  assert.equal(last.y, 50);
  assert.equal(first.angle, -last.angle);
  const rotated = letteringPoint({ ...path, angle: Math.PI / 2 }, 0);
  assert.ok(Math.abs(rotated.x - 130) < 1e-10);
  assert.ok(Math.abs(rotated.y + 20) < 1e-10);
});

test("glyph spacing respects measured widths, single letters, and overflowing text", () => {
  const flat = { ...path, bend: 0 };
  assert.deepEqual(layoutPathGlyphs([], path), []);
  assert.deepEqual(layoutPathGlyphs([2], { ...path, span: 0 }), []);
  assert.deepEqual(layoutPathGlyphs([201], flat), []);
  assert.deepEqual(layoutPathGlyphs([10], flat), [{ x: 100, y: 80, angle: 0 }]);
  const glyphs = layoutPathGlyphs([10, 30, 10], flat);
  assert.deepEqual(
    glyphs.map((glyph) => glyph.x),
    [5, 100, 195],
  );
  const curved = layoutPathGlyphs([10, 30, 10], path);
  assert.ok(curved[0].angle > 0 && curved[2].angle < 0);
  assert.ok(Math.abs(curved[1].x - path.x) < 1e-8);
  assert.ok(
    curved.every((glyph) => Object.values(glyph).every(Number.isFinite)),
  );
});

test("regional lettering tracks landform direction and limits extreme angles and sizes", () => {
  const poly = [
    [-200, -50],
    [200, -50],
    [200, 50],
    [-200, 50],
  ];
  assert.deepEqual(regionalLettering(poly, { x: 0, y: 0 }), {
    x: 0,
    y: 0,
    angle: 0,
    span: 400 * 0.58,
    bend: -8,
  });
  const diagonal = poly.map(([x, y]) => [
    x * Math.cos(0.3) - y * Math.sin(0.3),
    x * Math.sin(0.3) + y * Math.cos(0.3),
  ]);
  assert.ok(
    Math.abs(regionalLettering(diagonal, { x: 0, y: 0 }).angle - 0.3) < 1e-10,
  );
  assert.equal(
    regionalLettering(
      [
        [0, -500],
        [0, 500],
      ],
      { x: 0, y: 0 },
    ).angle,
    0.5,
  );
  assert.equal(
    regionalLettering(
      [
        [0, 0],
        [1, 0],
      ],
      { x: 0, y: 0 },
    ).span,
    100,
  );
  assert.equal(
    regionalLettering(
      [
        [-1000, 0],
        [1000, 0],
      ],
      { x: 0, y: 0 },
    ).span,
    620,
  );
});

test("the lettering key moves only with visible changes of fade and emboss", () => {
  const relief = (dx, highlight = 0.4, rgb = "255,246,222") => ({
    highlight: { dx, dy: -dx, color: `rgba(${rgb},${highlight.toFixed(3)})` },
    shadow: { dx: -dx, dy: dx, color: "rgba(62,38,18,0.300)" },
  });
  // A fully revealed chart, or one revealed past each tier's fade band.
  assert.equal(letteringKey(1.5), letteringKey(2));
  assert.equal(letteringKey(0.2), "0:0");
  assert.notEqual(letteringKey(0.8), letteringKey(0.9));
  // The eased lettering zoom creeps toward its target forever.
  assert.equal(letteringKey(0.8), letteringKey(0.8 + 1e-6));
  // An emboss nudged by a few hundredths of a pixel keeps the key.
  assert.equal(
    letteringKey(1.5, relief(1), 2),
    letteringKey(1.5, relief(1.02), 2),
  );
  assert.notEqual(
    letteringKey(1.5, relief(1), 2),
    letteringKey(1.5, relief(1.2), 2),
  );
  // Offsets are world units, so the same offset moves further zoomed in.
  assert.equal(
    letteringKey(1.5, relief(1), 0.5),
    letteringKey(1.5, relief(1.2), 0.5),
  );
  // Opacity in 1/32 steps; color in fours of a channel.
  assert.equal(
    letteringKey(1.5, relief(1, 0.4)),
    letteringKey(1.5, relief(1, 0.405)),
  );
  assert.notEqual(
    letteringKey(1.5, relief(1, 0.4)),
    letteringKey(1.5, relief(1, 0.45)),
  );
  assert.equal(
    letteringKey(1.5, relief(1, 0.4, "255,246,222")),
    letteringKey(1.5, relief(1, 0.4, "255,247,223")),
  );
  assert.notEqual(
    letteringKey(1.5, relief(1, 0.4, "255,246,222")),
    letteringKey(1.5, relief(1, 0.4, "255,236,212")),
  );
  assert.notEqual(letteringKey(1.5, relief(1)), letteringKey(1.5));
});

test("pen ink fades between dips, stays in range and repeats per seed", () => {
  const ink = penInkDensity(40, 7);
  assert.equal(ink.length, 40);
  assert.ok(ink.every((value) => value >= 0.55 && value <= 1));
  assert.deepEqual(penInkDensity(40, 7), ink);
  assert.notDeepEqual(penInkDensity(40, 8), ink);
  // A fresh dip starts near full strength.
  assert.ok(ink[0] > 0.95);
  // Somewhere the quill runs noticeably dry, then is dipped again.
  const dry = ink.findIndex((value) => value < 0.85);
  assert.ok(dry > 0);
  assert.ok(ink.slice(dry).some((value) => value > 0.95));
  assert.deepEqual(penInkDensity(0, 3), []);
  // A zero seed still yields a usable stream.
  assert.equal(penInkDensity(5, 0).length, 5);
});

test("sea names take italic title case with minor words in lower case", () => {
  assert.equal(italicLettering("THE SEA OF WHISPERS"), "The Sea of Whispers");
  assert.equal(italicLettering("OF THE DEEP"), "Of the Deep");
  assert.equal(
    italicLettering("THE  SOUTHERN ENCIRCLING SEA"),
    "The  Southern Encircling Sea",
  );
  assert.equal(italicLettering(""), "");
});

test("swashes leave both ends of a ribbon, outward and finite", () => {
  const path = { x: 100, y: 200, span: 300, angle: 0.2, bend: 30 };
  const [start, end] = swashFlourishes(path, 20);
  const points = (swash) => [
    swash.from,
    swash.c1,
    swash.c2,
    swash.to,
    swash.tail.c1,
    swash.tail.c2,
    swash.tail.to,
  ];
  for (const point of [...points(start), ...points(end)]) {
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
  }
  // Along the ribbon direction, each sweep reaches beyond its own end.
  const along = (point) =>
    (point.x - path.x) * Math.cos(path.angle) +
    (point.y - path.y) * Math.sin(path.angle);
  assert.ok(along(start.c2) < -path.span / 2);
  assert.ok(along(end.c2) > path.span / 2);
});
