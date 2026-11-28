import assert from "node:assert/strict";
import test from "node:test";

import { sceneLighting } from "../src/core/lighting.js";
import {
  PAPER_TILE_SIZE,
  domeGlint,
  foldRelief,
  inkRelief,
  leafMirrorPoint,
  leafSheen,
  nearestOnRectOutline,
  paperHeightField,
  paperLight,
  paperLightKey,
  paperTileWorldSize,
  primaryFold,
  shadePaperTile,
} from "../src/core/paper-relief.js";

const noon = paperLight(sceneLighting(0.5, 0, 1));
const sunrise = paperLight(sceneLighting(0.25, 0, 1));
const sunset = paperLight(sceneLighting(0.73, 0, 1));
const night = paperLight(sceneLighting(0, 0, 1));
const storm = paperLight(sceneLighting(0.5, 0.6, 1));

test("tile footprint divides the world width so the fibers wrap seamlessly", () => {
  const size = paperTileWorldSize(4800, 72);
  assert.ok(Math.abs(4800 / size - Math.round(4800 / size)) < 1e-9);
  assert.ok(Math.abs(size - 72) < 2);
  assert.equal(paperTileWorldSize(50, 72), 50);
  assert.equal(paperTileWorldSize(Number.NaN, 72), 72);
  assert.equal(paperTileWorldSize(0, 80), 80);
  assert.equal(paperTileWorldSize(4800, -1), 4800 / 50);
  assert.equal(paperTileWorldSize(4800), 4800 / 50);
});

test("paper height field is deterministic, normalized, and seed dependent", () => {
  const a = paperHeightField(32, 9);
  const b = paperHeightField(32, 9);
  const c = paperHeightField(32, 10);
  assert.equal(a.length, 32 * 32);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(Math.min(...a), 0);
  assert.equal(Math.max(...a), 1);
  assert.equal(paperHeightField(2, 1).length, 16);
  assert.equal(
    paperHeightField(undefined, undefined).length,
    PAPER_TILE_SIZE ** 2,
  );
});

test("the sheet is lit by the sun by day and dimly and coolly by the moon", () => {
  assert.equal(noon.intensity, 1);
  assert.equal(noon.moonlit, 0);
  assert.ok(night.intensity > 0 && night.intensity < 0.35);
  assert.equal(night.moonlit, 1);
  // Moonlight is bluer than sunlight.
  assert.ok(night.highlight[2] > night.highlight[0] - 40);
  assert.ok(noon.highlight[0] > noon.highlight[2]);
  // Low sun grazes the sheet; dusk warms it; a storm flattens it.
  assert.ok(sunrise.grazing > noon.grazing);
  assert.ok(sunset.warmth > 0.3 && noon.warmth === 0);
  assert.ok(storm.intensity < noon.intensity);
  const light = Math.hypot(
    noon.direction.x,
    noon.direction.y,
    noon.direction.z,
  );
  assert.ok(Math.abs(light - 1) < 1e-9);
});

test("paper light tolerates missing and malformed lighting", () => {
  const fallback = paperLight();
  assert.equal(fallback.intensity, 1);
  assert.ok(fallback.direction.z > 0.5);
  const dark = paperLight({ daylight: 0, night: 0, moon: 0 });
  assert.equal(dark.intensity, 0);
  assert.equal(dark.moonlit, 0);
  const odd = paperLight({ sunDirection: { x: Number.NaN, y: 0, z: -1 } });
  assert.ok(odd.direction.z > 0);
  assert.ok(Number.isFinite(odd.direction.x));
});

test("light keys change with the hour but not with tiny drifts", () => {
  assert.notEqual(paperLightKey(noon), paperLightKey(sunset));
  assert.notEqual(paperLightKey(noon), paperLightKey(night));
  const drift = paperLight(sceneLighting(0.5005, 0, 1));
  assert.equal(paperLightKey(noon), paperLightKey(drift));
  assert.equal(paperLightKey(noon, 1), paperLightKey(noon, 4));
  assert.equal(paperLightKey(noon, Number.NaN), paperLightKey(noon));
});

test("shaded tiles brighten slopes facing the light and darken the others", () => {
  const n = 16;
  // A ridge: height rises then falls along x, so one flank faces west.
  const ridge = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) ridge[y * n + x] = 1 - Math.abs(x - 8) / 8;
  const west = { ...noon, direction: { x: -0.6, y: 0, z: 0.8 }, grazing: 0.2 };
  const pixels = shadePaperTile(ridge, n, west);
  const at = (x, y) => (y * n + x) * 4;
  // West-facing flank (x < 8) uses highlight color; east flank uses shadow.
  assert.equal(pixels[at(4, 4)], west.highlight[0]);
  assert.equal(pixels[at(12, 4)], west.shadow[0]);
  assert.ok(pixels[at(4, 4) + 3] > 0);
  assert.ok(pixels[at(12, 4) + 3] > 0);
  // Alpha is capped so the chart beneath stays legible.
  assert.ok(Math.max(...pixels.filter((_, i) => i % 4 === 3)) <= 26);
  // Flat paper is invisible; relief 0 and missing heights draw nothing.
  const flat = shadePaperTile(new Float32Array(n * n), n, west);
  assert.ok(flat.every((value, i) => i % 4 !== 3 || value === 0));
  assert.ok(
    shadePaperTile(ridge, n, west, { relief: 0 }).every((v) => v === 0),
  );
  assert.ok(shadePaperTile(null, n, west).every((v) => v === 0));
  assert.ok(shadePaperTile(new Float32Array(4), n, west).every((v) => v === 0));
  assert.ok(
    shadePaperTile(ridge, n, west, { relief: Number.NaN }).some((v) => v > 0),
  );
});

test("the storage fold matches the baked sheet and rejects bad sizes", () => {
  const fold = primaryFold(4800, 3200);
  assert.equal(fold.kind, "cubic");
  assert.deepEqual(fold.points[0], [4800 * 0.49, 0]);
  assert.deepEqual(fold.points[1], [4800 * 0.5, 320]);
  assert.deepEqual(fold.points[2], [4800 * 0.47, 760]);
  assert.deepEqual(fold.points[3], [4800 * 0.5, 3200]);
  assert.equal(primaryFold(0, 10), null);
  assert.equal(primaryFold(10, Number.NaN), null);
  assert.equal(primaryFold(10, -1), null);
  assert.equal(primaryFold(Infinity, 10), null);
});

test("fold faces swap light and shadow as the sun crosses the sky", () => {
  const fold = primaryFold(4800, 3200);
  const morning = foldRelief(fold, sunrise);
  const evening = foldRelief(fold, sunset);
  assert.equal(morning.length, 18);
  const mean = (segments, key) =>
    segments.reduce((sum, segment) => sum + segment[key], 0) / segments.length;
  assert.ok(
    Math.sign(mean(morning, "right")) !== Math.sign(mean(evening, "right")),
  );
  assert.ok(mean(morning, "right") * mean(morning, "left") < 0);
  // Segments join end to end and carry unit perpendiculars.
  for (let index = 1; index < morning.length; index++) {
    assert.equal(morning[index].x0, morning[index - 1].x1);
    assert.equal(morning[index].y0, morning[index - 1].y1);
  }
  for (const segment of morning)
    assert.ok(Math.abs(Math.hypot(segment.nx, segment.ny) - 1) < 1e-9);
  // Quadratic creases are sampled too; shallower creases shade less.
  const quad = {
    points: [
      [0, 0],
      [10, 50],
      [0, 100],
    ],
    depth: 1,
  };
  const shallow = { ...quad, depth: 0.2 };
  const deep = foldRelief(quad, sunrise, 4);
  assert.equal(deep.length, 4);
  assert.ok(
    Math.abs(foldRelief(shallow, sunrise, 4)[0].right) <
      Math.abs(deep[0].right),
  );
  assert.equal(foldRelief(quad, sunrise, 1).length, 2);
  assert.equal(
    foldRelief(
      {
        points: [
          [0, 0],
          [0, 0],
          [0, 0],
        ],
      },
      sunrise,
    ).length,
    0,
  );
  assert.equal(foldRelief({ points: [[0, 0]] }, sunrise).length, 0);
  assert.equal(foldRelief(null, sunrise).length, 0);
  assert.equal(
    foldRelief({ ...quad, depth: undefined }, sunrise, Number.NaN).length,
    18,
  );
});

test("ink relief stays a pixel or two on screen and points at the light", () => {
  const near = inkRelief(noon, 4);
  const far = inkRelief(noon, 0.5);
  assert.ok(Math.hypot(near.highlight.dx, near.highlight.dy) * 4 < 2.2);
  assert.ok(
    Math.abs(
      Math.hypot(far.highlight.dx, far.highlight.dy) * 0.5 -
        Math.hypot(near.highlight.dx, near.highlight.dy) * 4,
    ) < 1e-9,
  );
  assert.ok(near.highlight.dx * noon.direction.x > 0);
  assert.equal(near.shadow.dx, -near.highlight.dx);
  assert.match(near.highlight.color, /^rgba\(\d+,\d+,\d+,0\.\d{3}\)$/);
  assert.deepEqual(inkRelief(noon, 0), inkRelief(noon, 1));
  assert.deepEqual(inkRelief(noon, Number.NaN), inkRelief(noon, 1));
  assert.equal(inkRelief({ ...noon, intensity: 0.01 }), null);
  const overhead = { ...noon, direction: { x: 0, y: 0, z: 1 } };
  assert.equal(inkRelief(overhead).highlight.dx, 0);
});

test("domed gilt glints toward the light and fades at night", () => {
  const hub = { x: 100, y: 100 };
  const eye = { x: 100, y: 100, z: 800 };
  const day = domeGlint(hub, 8, noon, eye);
  assert.ok(day.intensity > 0.4);
  assert.ok((day.x - hub.x) * noon.direction.x > 0);
  assert.ok(Math.hypot(day.x - hub.x, day.y - hub.y) <= 8 * 0.82 + 1e-9);
  const moon = domeGlint(hub, 8, night, eye);
  assert.ok(moon.intensity < day.intensity * 0.3);
  // Panning the camera moves the highlight across the boss.
  const panned = domeGlint(hub, 8, noon, { x: 900, y: 100, z: 800 });
  assert.notEqual(panned.x, day.x);
  const overhead = { ...noon, direction: { x: 0, y: 0, z: 1 } };
  const centred = domeGlint(hub, 8, overhead, eye);
  assert.equal(centred.x, hub.x);
  assert.equal(centred.radius, 8 * Math.max(0.18, 1.6 / Math.sqrt(24)));
  assert.equal(domeGlint(hub, 0, noon, eye), null);
  assert.equal(domeGlint(hub, 8, { ...noon, intensity: 0 }, eye), null);
  assert.equal(domeGlint(hub, 8, noon, { x: 100, y: 100, z: 0 }), null);
  assert.ok(domeGlint(hub, 8, noon, eye, 0).radius > 0);
});

test("gold leaf mirrors the light at one spot and sheens softly around it", () => {
  const eye = { x: 0, y: 0, z: 500 };
  const mirror = leafMirrorPoint(noon, eye);
  assert.ok(mirror.x * noon.direction.x > 0);
  const low = leafMirrorPoint(sunrise, eye);
  assert.ok(Math.hypot(low.x, low.y) > Math.hypot(mirror.x, mirror.y));
  assert.equal(
    leafMirrorPoint({ ...noon, direction: { x: 0, y: 0, z: 0 } }, eye),
    null,
  );
  assert.equal(leafMirrorPoint(noon, { x: 0, y: 0, z: 0 }), null);
  assert.ok(Math.abs(leafSheen(mirror, mirror, noon, 100) - 1) < 1e-9);
  const off = { x: mirror.x + 100, y: mirror.y };
  assert.ok(leafSheen(off, mirror, noon, 100) < 0.5);
  assert.ok(leafSheen(mirror, mirror, night, 100) < 0.2);
  assert.equal(leafSheen(mirror, null, noon, 100), 0);
  assert.equal(leafSheen(mirror, mirror, noon, 0), 0);
});

test("sheen is placed on the nearest point of a gilt border", () => {
  const rect = { x: 0, y: 0, width: 100, height: 40 };
  assert.deepEqual(nearestOnRectOutline({ x: -20, y: 10 }, rect), {
    x: 0,
    y: 10,
  });
  assert.deepEqual(nearestOnRectOutline({ x: 150, y: 90 }, rect), {
    x: 100,
    y: 40,
  });
  assert.deepEqual(nearestOnRectOutline({ x: 5, y: 20 }, rect), {
    x: 0,
    y: 20,
  });
  assert.deepEqual(nearestOnRectOutline({ x: 97, y: 20 }, rect), {
    x: 100,
    y: 20,
  });
  assert.deepEqual(nearestOnRectOutline({ x: 50, y: 3 }, rect), {
    x: 50,
    y: 0,
  });
  assert.deepEqual(nearestOnRectOutline({ x: 50, y: 38 }, rect), {
    x: 50,
    y: 40,
  });
});
