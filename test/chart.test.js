import test from "node:test";
import assert from "node:assert/strict";

import {
  visibleSheetBounds,
  centeredPan,
  chartPointToWorld,
  chartScreenXs,
  chartViewport,
  wrapPan,
} from "../src/core/chart.js";

const world = { w: 4800, h: 3200 };

test("a wide chart keeps the world's proportions and centers it", () => {
  const view = chartViewport({ viewWidth: 1400, viewHeight: 816, world });
  assert.equal(view.scale, 816 / 3200);
  assert.equal(view.sheetWidth, 4800 * (816 / 3200));
  assert.equal(view.pannable, false);
  assert.equal(view.originX, (1400 - view.sheetWidth) / 2);
  // Horizontal and vertical scales are the same: no stretching.
  assert.equal(view.sheetWidth / world.w, view.height / world.h);
});

test("a narrow chart pans across the wrapping world", () => {
  const view = chartViewport({
    viewWidth: 354,
    viewHeight: 740,
    world,
    pan: 100,
  });
  assert.equal(view.pannable, true);
  assert.equal(view.originX, -100);
  // A pan past the end of the world wraps back to its start.
  const wrapped = chartViewport({
    viewWidth: 354,
    viewHeight: 740,
    world,
    pan: view.sheetWidth + 100,
  });
  assert.ok(Math.abs(wrapped.originX + 100) < 1e-9);
  const unset = chartViewport({ viewWidth: 354, viewHeight: 740, world });
  assert.equal(unset.originX, -0);
});

test("degenerate sizes still give a usable viewport", () => {
  const view = chartViewport({ viewWidth: 0, viewHeight: "x", world });
  assert.equal(view.width, 1);
  assert.equal(view.height, 1);
  assert.ok(view.scale > 0);
});

test("pans wrap within one sheet width", () => {
  assert.equal(wrapPan(-10, 100), 90);
  assert.equal(wrapPan(250, 100), 50);
  assert.equal(wrapPan(5, 0), 0);
});

test("centering puts a world point in the middle of the view", () => {
  const view = chartViewport({ viewWidth: 300, viewHeight: 640, world });
  const pan = centeredPan(2400, view);
  const centered = chartViewport({
    viewWidth: 300,
    viewHeight: 640,
    world,
    pan,
  });
  assert.deepEqual(chartScreenXs(2400, centered), [150]);
  // Near the world's left edge the pan wraps to the far side of the sheet.
  assert.ok(centeredPan(0, view) > view.sheetWidth / 2);
});

test("markers near the wrap seam appear on both edges of a panned chart", () => {
  const view = chartViewport({ viewWidth: 300, viewHeight: 640, world });
  // pan 0: the sheet starts at screen x 0, so world x 0 sits on the left
  // edge and its next copy is a full sheet width away, off screen.
  assert.deepEqual(chartScreenXs(0, view), [0]);
  const seam = chartViewport({
    viewWidth: 300,
    viewHeight: 640,
    world,
    pan: view.sheetWidth - 150,
  });
  // World x 0 is now mid-screen; the world's last column sits just left.
  assert.deepEqual(chartScreenXs(0, seam), [150]);
  const last = chartScreenXs(world.w - 10, seam);
  assert.equal(last.length, 1);
  assert.ok(Math.abs(last[0] - (150 - 10 * seam.scale)) < 1e-9);
  // A margin keeps markers whose centers sit just past the edge.
  assert.deepEqual(chartScreenXs(0, view, 0).length, 1);
  assert.deepEqual(
    chartScreenXs(world.w, view, 0).filter((x) => x <= 300),
    [0],
  );
});

test("a centered chart shows a single copy of each point", () => {
  const view = chartViewport({ viewWidth: 1400, viewHeight: 816, world });
  assert.deepEqual(chartScreenXs(0, view), [view.originX]);
  assert.deepEqual(chartScreenXs(0, view, 0).length, 1);
});

test("screen positions map back to world points", () => {
  const wide = chartViewport({ viewWidth: 1400, viewHeight: 816, world });
  const point = chartPointToWorld(
    wide.originX + 1200 * wide.scale,
    800 * wide.scale,
    wide,
    world,
  );
  assert.ok(Math.abs(point.x - 1200) < 1e-9);
  assert.ok(Math.abs(point.y - 800) < 1e-9);
  // The margins beside a centered chart are not part of the world.
  assert.equal(chartPointToWorld(1, 10, wide, world), null);
  assert.equal(chartPointToWorld(1399, 10, wide, world), null);
  assert.equal(chartPointToWorld(700, -1, wide, world), null);
  assert.equal(chartPointToWorld(700, 900, wide, world), null);
  // A panned chart wraps: a point left of the sheet origin is at the far end.
  const narrow = chartViewport({
    viewWidth: 300,
    viewHeight: 640,
    world,
    pan: 0,
  });
  const wrapped = chartPointToWorld(-10, 10, narrow, world);
  assert.ok(Math.abs(wrapped.x - (world.w - 10 / narrow.scale)) < 1e-9);
});

test("a framed chart turns the wrapping world to put the ship mid-frame", () => {
  const view = chartViewport({
    viewWidth: 1400,
    viewHeight: 816,
    world,
    center: 300,
  });
  const middle = view.frameX + view.frameWidth / 2;
  assert.equal(view.frameWidth, view.sheetWidth);
  assert.deepEqual(chartScreenXs(300, view), [middle]);
  // Points east and west of the ship land on either side of it, one copy
  // each, and always inside the frame.
  for (const x of [0, 2700, 2800, 4799]) {
    const [screen] = chartScreenXs(x, view);
    assert.equal(chartScreenXs(x, view).length, 1);
    assert.ok(screen >= view.frameX);
    assert.ok(screen < view.frameX + view.frameWidth);
    const back = chartPointToWorld(screen, 10, view, world);
    assert.ok(Math.abs(back.x - x) < 1e-6);
  }
  // The margins beside the frame are not part of the chart.
  assert.equal(chartPointToWorld(view.frameX - 1, 10, view, world), null);
  assert.equal(
    chartPointToWorld(view.frameX + view.frameWidth + 1, 10, view, world),
    null,
  );
  // A missing or invalid centre leaves the sheet unturned.
  for (const center of [null, Number.NaN, "x"])
    assert.equal(
      chartViewport({ viewWidth: 1400, viewHeight: 816, world, center })
        .originX,
      view.frameX,
    );
  // A pannable chart ignores the centre; its pan places the ship.
  assert.equal(
    chartViewport({ viewWidth: 354, viewHeight: 740, world, center: 300 })
      .originX,
    -0,
  );
});

test("visibleSheetBounds gives the stretch of a panned sheet in view", () => {
  // A 1000px sheet seen through a 300px view panned 100px in.
  assert.deepEqual(visibleSheetBounds(250, 100, 300, 1000, 500), {
    x: 100,
    width: 300,
    height: 500,
  });
  // Panned past the seam: the view shows 850..1000 then 0..150.
  assert.deepEqual(visibleSheetBounds(50, 850, 300, 1000, 500), {
    x: -150,
    width: 300,
    height: 500,
  });
  // Out of view: the whole sheet.
  assert.deepEqual(visibleSheetBounds(600, 100, 300, 1000, 500), {
    width: 1000,
    height: 500,
  });
});
