import test from "node:test";
import assert from "node:assert/strict";
import { sceneLighting } from "../src/core/lighting.js";
import {
  coastalFogSites,
  fogBankThinning,
  fogClearing,
  weatherLight,
} from "../src/core/weather-light.js";

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("weather keeps daylight pigments at noon and without lighting", () => {
  const noon = weatherLight(sceneLighting(0.5));
  assert.deepEqual(noon.fog, [224, 228, 232]);
  assert.equal(noon.fogAlpha, 1);
  assert.equal(noon.cloudValue, 1);
  assert.equal(noon.shadow, 1);
  assert.deepEqual(noon.cloudTint, [0, 0, 0]);
  for (const missing of [undefined, null, "dusk", 7])
    assert.deepEqual(weatherLight(missing), weatherLight({}));
  assert.deepEqual(weatherLight({}).fog, noon.fog);
});

test("night fog and clouds darken toward moonlit blue instead of grey-white", () => {
  const noon = weatherLight(sceneLighting(0.5));
  const night = weatherLight(sceneLighting(0, 0, 5));
  assert.ok(luminance(night.fog) < luminance(noon.fog) * 0.45);
  assert.ok(night.fog[2] > night.fog[0], "moonlit fog is blue");
  assert.ok(night.cloudValue < 0.5);
  assert.ok(night.cloudTint[2] > 0 && night.cloudTint[0] < 0);
  assert.equal(night.shadow, 0, "no sun, no cloud shadows");
  assert.ok(night.fogAlpha < 1 && night.fogAlpha > 0.4);
  // A bright moon lifts the clouds and fog a little.
  const fullMoon = weatherLight(sceneLighting(0, 0, 1));
  assert.ok(fullMoon.cloudValue > night.cloudValue);
  assert.ok(fullMoon.fogAlpha > night.fogAlpha);
  assert.notEqual(fullMoon.key, night.key);
});

test("golden hour warms the weather and outranks twilight", () => {
  const sunset = weatherLight(sceneLighting(0.74));
  assert.ok(sunset.fog[0] > sunset.fog[2], "dusk fog is warm");
  assert.ok(sunset.cloudTint[0] > 0 && sunset.cloudTint[2] < 0);
  assert.ok(sunset.cloudValue > 0.8);
});

test("light is quantized so stamps retint a bounded number of times", () => {
  const keys = new Set();
  for (let index = 0; index <= 1000; index++)
    keys.add(weatherLight(sceneLighting(index / 1000, 0, 1)).key);
  assert.ok(keys.size <= 64, `${keys.size} distinct tints`);
  assert.equal(
    weatherLight({ night: 0.5, dusk: 0 }).key,
    weatherLight({ night: 0.51, dusk: 0 }).key,
  );
});

test("edge fog stays at the screen edges in thin air and closes in with fog", () => {
  const size = { width: 1280, height: 800 };
  const clear = fogClearing({ fog: 0, sightRadius: 200, ...size });
  assert.equal(clear.outer, 1280 * 0.6);
  assert.equal(clear.inner, clear.outer * 0.4);
  assert.equal(clear.edgeAlpha, 0.06);
  assert.equal(clear.washAlpha, 0);
  const thick = fogClearing({ fog: 1, sightRadius: 200, ...size });
  assert.equal(thick.outer, 270, "1.35 x sight");
  assert.ok(thick.edgeAlpha > clear.edgeAlpha);
  assert.ok(thick.washAlpha > 0);
  const half = fogClearing({ fog: 0.5, sightRadius: 200, ...size });
  assert.ok(half.outer < clear.outer && half.outer > thick.outer);
  // Short sight never closes the ring tighter than a third of the short side.
  assert.equal(fogClearing({ fog: 1, sightRadius: 10, ...size }).outer, 240);
  // Long sight cannot push the ring beyond the screen-edge falloff.
  assert.equal(
    fogClearing({ fog: 1, sightRadius: 5000, ...size }).outer,
    1280 * 0.6,
  );
});

test("edge fog without a sight radius keeps the screen proportions", () => {
  for (const sightRadius of [undefined, NaN, 0, -5]) {
    const ring = fogClearing({ fog: 1, sightRadius, width: 800, height: 600 });
    assert.equal(ring.outer, 480);
  }
  assert.equal(fogClearing({ fog: "x" }).edgeAlpha, 0.06);
  assert.equal(fogClearing({ fog: 3 }).edgeAlpha, 0.46);
  assert.equal(fogClearing({}).outer, 1, "empty screens stay finite");
});

test("fog banks thin around the vessel and recover beyond sight", () => {
  assert.equal(fogBankThinning(0, 200), 0.2);
  assert.equal(fogBankThinning(-10, 200), 0.2);
  assert.equal(fogBankThinning(400, 200), 1);
  const mid = fogBankThinning(120, 200);
  assert.ok(mid > 0.2 && mid < 1);
  assert.equal(fogBankThinning(0, undefined), 1);
  assert.equal(fogBankThinning(0, 0), 1);
  assert.equal(fogBankThinning("near", 200), 0.2);
});

test("coastal fog sites sit offshore along every coast, either winding", () => {
  const square = [
    [0, 0],
    [1000, 0],
    [1000, 1000],
    [0, 1000],
  ];
  const reversed = [...square].reverse();
  for (const poly of [square, reversed]) {
    const sites = coastalFogSites([poly], { spacing: 250, offset: 40 });
    assert.equal(sites.length, 16, "4000 perimeter / 250 spacing");
    for (const site of sites) {
      const outside =
        site.x < 0 || site.x > 1000 || site.y < 0 || site.y > 1000;
      assert.ok(outside, `site ${site.x},${site.y} is out at sea`);
      const gap = Math.min(
        Math.abs(site.x + 40),
        Math.abs(site.x - 1040),
        Math.abs(site.y + 40),
        Math.abs(site.y - 1040),
      );
      assert.ok(gap < 1e-9, "offset straight out from the edge");
      assert.ok(site.radius >= 90 && site.radius <= 150);
      assert.ok(site.density >= 0.55 && site.density <= 1);
      assert.ok(site.phase >= 0 && site.phase < Math.PI * 2);
    }
  }
  // Deterministic, and longer coasts gather more fog.
  assert.deepEqual(coastalFogSites([square]), coastalFogSites([square]));
  const islet = [
    [0, 0],
    [200, 0],
    [200, 200],
    [0, 200],
  ];
  assert.ok(coastalFogSites([islet]).length < coastalFogSites([square]).length);
});

test("coastal fog sites skip degenerate outlines and bad spacing", () => {
  assert.deepEqual(coastalFogSites(null), []);
  assert.deepEqual(coastalFogSites([[[0, 0]]], {}), []);
  assert.deepEqual(coastalFogSites(["ring"]), []);
  const flat = [
    [0, 0],
    [100, 0],
    [200, 0],
  ];
  assert.deepEqual(coastalFogSites([flat]), [], "no area, no coast");
  const repeated = [
    [0, 0],
    [0, 0],
    [400, 0],
    [400, 400],
    [0, 400],
  ];
  assert.equal(coastalFogSites([repeated], { spacing: 400 }).length, 4);
  assert.deepEqual(coastalFogSites([repeated], { spacing: 0 }), []);
});
