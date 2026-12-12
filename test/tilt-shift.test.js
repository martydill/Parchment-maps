import assert from "node:assert/strict";
import test from "node:test";
import {
  TILT_SHIFT_DEFAULTS,
  tiltShiftLayout,
  tiltShiftOptions,
} from "../src/core/tilt-shift.js";

test("the effect stays off unless the query asks for it", () => {
  for (const search of [
    undefined,
    null,
    "",
    "?debug",
    "?tiltshift=0",
    "?tiltshift=off",
    "?tiltshift=-1",
    "?tiltshift=soft",
  ])
    assert.equal(tiltShiftOptions(search), null, String(search));
});

test("a bare flag, 1 or on gives the defaults; numbers scale and clamp", () => {
  for (const search of ["?tiltshift", "?tiltshift=1", "?tiltshift=ON"])
    assert.deepEqual(tiltShiftOptions(search), { ...TILT_SHIFT_DEFAULTS });
  assert.equal(tiltShiftOptions("?tiltshift=0.6").strength, 0.6);
  assert.equal(tiltShiftOptions("?x=1&tiltshift=5").strength, 2);
});

test("no layout without options, a viewport or any strength", () => {
  assert.equal(tiltShiftLayout(null, { focusY: 100, vh: 800 }), null);
  assert.equal(
    tiltShiftLayout(TILT_SHIFT_DEFAULTS, { focusY: 100, vh: 0 }),
    null,
  );
  assert.equal(
    tiltShiftLayout(
      { ...TILT_SHIFT_DEFAULTS, strength: 0 },
      { focusY: 1, vh: 800 },
    ),
    null,
  );
});

test("a centred band is clear around the ship and opaque at both edges", () => {
  const layout = tiltShiftLayout(TILT_SHIFT_DEFAULTS, { focusY: 400, vh: 800 });
  const near = layout.near.stops;
  assert.deepEqual(near[0], [0, 1]);
  assert.deepEqual(near.at(-1), [1, 1]);
  assert.ok(near.some(([o, a]) => a === 0 && o < 0.5));
  assert.ok(near.some(([o, a]) => a === 0 && o > 0.5));
  // The far layer starts clearing further from the focus line.
  const firstClear = (stops) => stops.find(([, a]) => a === 0)[0];
  assert.ok(firstClear(layout.far.stops) < firstClear(near));
  assert.ok(layout.far.blur > layout.near.blur);
  assert.ok(layout.saturation > 1 && layout.contrast > 1);
  for (const stops of [near, layout.far.stops])
    for (let i = 1; i < stops.length; i++)
      assert.ok(stops[i][0] >= stops[i - 1][0]);
});

test("a band near the top edge keeps its slope instead of jumping", () => {
  const layout = tiltShiftLayout(TILT_SHIFT_DEFAULTS, { focusY: 60, vh: 600 });
  const [first] = layout.near.stops;
  assert.equal(first[0], 0);
  assert.equal(first[1], 0, "the focus band covers the top edge");
  const far = layout.far.stops[0];
  assert.ok(far[1] === 0);
  const low = tiltShiftLayout(TILT_SHIFT_DEFAULTS, { focusY: 590, vh: 600 });
  const last = low.far.stops.at(-1);
  assert.equal(last[0], 1);
  assert.ok(last[1] < 1 && last[1] >= 0, "bottom edge is mid-ramp");
  const partial = tiltShiftLayout(TILT_SHIFT_DEFAULTS, {
    focusY: 120,
    vh: 600,
  }).near.stops[0];
  assert.ok(partial[1] > 0 && partial[1] < 1, "top edge is mid-ramp");
});

test("strength scales blur and grade, and a missing focus centres the band", () => {
  const soft = tiltShiftLayout(
    { ...TILT_SHIFT_DEFAULTS, strength: 0.5 },
    { focusY: Number.NaN, vh: 500 },
  );
  const strong = tiltShiftLayout(
    { ...TILT_SHIFT_DEFAULTS, strength: 2 },
    { focusY: 250, vh: 500 },
  );
  assert.ok(strong.far.blur > soft.far.blur);
  assert.ok(strong.saturation > soft.saturation);
  const clearSpan = (stops) => {
    const clear = stops.filter(([, a]) => a === 0).map(([o]) => o);
    return clear.at(-1) - clear[0];
  };
  assert.ok(clearSpan(strong.near.stops) < clearSpan(soft.near.stops));
  assert.ok(Math.abs(clearSpan(soft.near.stops) / 2 - 0.2) < 1e-9);
  assert.deepEqual(
    tiltShiftLayout(
      { ...TILT_SHIFT_DEFAULTS, strength: undefined },
      { focusY: 250, vh: 500 },
    ),
    tiltShiftLayout(TILT_SHIFT_DEFAULTS, { focusY: 250, vh: 500 }),
  );
});
