import assert from "node:assert/strict";
import test from "node:test";

import {
  WIND_GUST_MS,
  WIND_VEER_PER_DISTANCE,
  WIND_VEER_PER_SECOND,
  WIND_VEER_PER_WATCH,
  windStrengthAt,
  windVeer,
} from "../src/core/wind.js";

test("the wind veers slowly with time and distance sailed", () => {
  assert.equal(windVeer(0, 0), 0);
  assert.equal(windVeer(10, 0), 10 * WIND_VEER_PER_SECOND);
  assert.equal(windVeer(0, 620), 620 * WIND_VEER_PER_DISTANCE);
  // A watch of cruising (12 s, ~87 world units a second) turns it under
  // 0.3 radians (about 17°), change of watch included: a third of the old
  // swing of more than 50°.
  const watch = windVeer(12, 12 * 87) + WIND_VEER_PER_WATCH;
  assert.ok(watch < 0.3, `${watch}`);
  // Negative or malformed inputs never back the wind.
  assert.equal(windVeer(-5, -100), 0);
  assert.equal(windVeer("x", undefined), 0);
});

test("wind strength stays in its band and changes over minutes", () => {
  for (let ms = 0; ms < 400000; ms += 7919) {
    const strength = windStrengthAt({
      day: 3,
      voyageDistance: 500,
      timeMs: ms,
    });
    assert.ok(strength >= 0.08 - 1e-12 && strength <= 0.22 + 1e-12);
  }
  // Four seconds at anchor barely move it.
  const now = windStrengthAt({ day: 1, voyageDistance: 0, timeMs: 0 });
  const soon = windStrengthAt({ day: 1, voyageDistance: 0, timeMs: 4000 });
  assert.ok(Math.abs(soon - now) < 0.015);
  assert.ok(WIND_GUST_MS >= 30000);
  // Defaults read day one; malformed values read as zero.
  assert.equal(
    windStrengthAt({}),
    windStrengthAt({ day: 1, voyageDistance: 0, timeMs: 0 }),
  );
  assert.equal(
    windStrengthAt({ day: "x", voyageDistance: "y", timeMs: "z" }),
    windStrengthAt({ day: 0 }),
  );
});
