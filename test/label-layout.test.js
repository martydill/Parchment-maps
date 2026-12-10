import assert from "node:assert/strict";
import test from "node:test";
import {
  CALLOUT_OFFSETS,
  boxInside,
  layoutMapLabels,
  layoutWrappedMapLabels,
  placeCaption,
  withSeamCopies,
  wrapIntoWindow,
  wrappedLabelCopies,
  placeCallout,
} from "../src/core/label-layout.js";

test("important labels claim space first and avoid the ship", () => {
  const labels = [
    { id: "minor", x: 100, y: 100, width: 80, height: 20, priority: 1 },
    { id: "major", x: 100, y: 100, width: 80, height: 20, priority: 2 },
  ];
  const blockers = [{ x: 55, y: 116, width: 90, height: 22 }];
  const placed = layoutMapLabels(labels, blockers, 250, 250);
  assert.equal(placed[0].id, "major");
  assert.equal(placed[0].y, 60);
  assert.equal(placed[1].id, "minor");
  assert.equal(placed[1].x, 119);
});

test("labels stay in the viewport and are kept even when all sides are blocked", () => {
  const edge = { id: "edge", x: 14, y: 20, width: 35, height: 18, priority: 1 };
  assert.deepEqual(layoutMapLabels([edge], [], 120, 100), [
    { ...edge, x: 33, y: 11 },
  ]);
  const blocked = { id: "blocked", x: 50, y: 50, width: 60, height: 20 };
  assert.deepEqual(
    layoutMapLabels(
      [{ ...blocked, priority: 1 }],
      [{ x: 0, y: 0, width: 120, height: 120 }],
      120,
      120,
    ),
    [{ ...blocked, priority: 1, x: 20, y: 68 }],
  );
});

test("a crowded label takes the least-covered spot instead of vanishing", () => {
  const label = { id: "port", x: 100, y: 100, width: 40, height: 20 };
  // Every position is covered; the diagonal above and right least of all.
  const blockers = [
    { x: 0, y: 95, width: 200, height: 105 },
    { x: 0, y: 0, width: 200, height: 70 },
  ];
  const [placed] = layoutMapLabels(
    [{ ...label, priority: 1 }],
    blockers,
    200,
    200,
  );
  assert.equal(placed.id, "port");
  assert.deepEqual([placed.x, placed.y], [112, 66]);
});

test("a label next to a neighbouring marker moves to a diagonal", () => {
  const label = { id: "port", x: 100, y: 100, width: 40, height: 20 };
  const blockers = [
    { x: 88, y: 115, width: 24, height: 30 },
    { x: 88, y: 55, width: 24, height: 30 },
    { x: 115, y: 88, width: 60, height: 24 },
    { x: 25, y: 88, width: 60, height: 24 },
  ];
  const [placed] = layoutMapLabels(
    [{ ...label, priority: 1 }],
    blockers,
    300,
    300,
  );
  assert.deepEqual([placed.x, placed.y], [112, 114]);
});

test("a label whose every position leaves the view is left out", () => {
  assert.deepEqual(
    layoutMapLabels(
      [{ id: "wide", x: 50, y: 50, width: 200, height: 20, priority: 1 }],
      [],
      100,
      100,
    ),
    [],
  );
});

test("a nearby ship can push a port label farther without hiding it", () => {
  const port = {
    id: "port",
    x: 100,
    y: 100,
    width: 110,
    height: 27,
    priority: 1,
  };
  const ship = { x: 60, y: 54, width: 80, height: 94 };
  assert.deepEqual(layoutMapLabels([port], [ship], 220, 220), [
    { ...port, x: 45, y: 154 },
  ]);
});

test("callouts sit beside their pennant when the space is clear", () => {
  const box = placeCallout({ x: 100, y: 100 }, { width: 60, height: 15 }, []);
  assert.deepEqual(box, { x: 113, y: 85, width: 60, height: 15 });
});

test("callouts move clear of port markers and earlier callouts", () => {
  const marker = { x: 100, y: 80, width: 60, height: 22 };
  const box = placeCallout({ x: 100, y: 100 }, { width: 60, height: 15 }, [
    marker,
  ]);
  assert.deepEqual(box, { x: 113, y: 104, width: 60, height: 15 });
  // A leftward offset places the box's right edge beside the anchor.
  const left = placeCallout(
    { x: 100, y: 100 },
    { width: 60, height: 15 },
    [],
    [[-13, -15]],
  );
  assert.deepEqual(left, { x: 27, y: 85, width: 60, height: 15 });
});

test("a crowded neighborhood falls back to the first callout position", () => {
  const everything = { x: -1000, y: -1000, width: 3000, height: 3000 };
  assert.equal(CALLOUT_OFFSETS.length, 6);
  assert.deepEqual(
    placeCallout({ x: 0, y: 0 }, { width: 10, height: 10 }, [everything]),
    { x: 13, y: -15, width: 10, height: 10 },
  );
});

test("bounded callouts stay on the chart when an edge would clip them", () => {
  const bounds = { width: 200, height: 200 };
  // Near the right edge the default rightward box would run off the chart.
  const right = placeCallout(
    { x: 180, y: 100 },
    { width: 60, height: 15 },
    [],
    CALLOUT_OFFSETS,
    bounds,
  );
  assert.deepEqual(right, { x: 107, y: 85, width: 60, height: 15 });
  // Near the top edge the box drops below the pennant instead.
  const top = placeCallout(
    { x: 20, y: 5 },
    { width: 60, height: 15 },
    [],
    CALLOUT_OFFSETS,
    bounds,
  );
  assert.deepEqual(top, { x: 33, y: 9, width: 60, height: 15 });
});

test("bounded callouts prefer a clear spot to an on-chart collision", () => {
  const bounds = { width: 100, height: 100 };
  const blocker = { x: 0, y: 0, width: 100, height: 100 };
  // Everything on the chart is blocked, so the clear off-chart box wins.
  const box = placeCallout(
    { x: 90, y: 50 },
    { width: 30, height: 15 },
    [blocker],
    [
      [13, -15],
      [13, 60],
    ],
    bounds,
  );
  assert.deepEqual(box, { x: 103, y: 35, width: 30, height: 15 });
  // When nothing is clear, an on-chart position beats one off the edge.
  const crowded = placeCallout(
    { x: 90, y: 50 },
    { width: 30, height: 15 },
    [{ x: -500, y: -500, width: 2000, height: 2000 }],
    [
      [13, -15],
      [-13, -15],
    ],
    bounds,
  );
  assert.deepEqual(crowded, { x: 47, y: 35, width: 30, height: 15 });
});

test("boxInside honours bounds that start away from the origin", () => {
  const box = { x: 110, y: 10, width: 20, height: 10 };
  assert.equal(boxInside(box, null), true);
  assert.equal(boxInside(box, { width: 120, height: 50 }), false);
  assert.equal(boxInside(box, { x: 100, width: 40, height: 50 }), true);
  assert.equal(boxInside(box, { x: 100, y: 15, width: 40, height: 50 }), false);
});

test("a callout prefers the spot inside offset bounds", () => {
  const box = placeCallout(
    { x: 100, y: 100 },
    { width: 60, height: 15 },
    [],
    CALLOUT_OFFSETS,
    { x: 0, width: 150, height: 300 },
  );
  // The default right-hand spot would run past x = 150, so it sits left.
  assert.deepEqual(box, { x: 27, y: 85, width: 60, height: 15 });
});

test("a view that starts inside the sheet bounds labels by its own edges", () => {
  const label = { id: "port", x: 195, y: 100, width: 40, height: 20 };
  // From 0 to 200 the label below its port would cross the right edge, so
  // it moves beside the port; a view from 100 to 300 has room beneath it.
  assert.equal(layoutMapLabels([label], [], 200, 200)[0].x, 136);
  assert.equal(layoutMapLabels([label], [], 200, 200, 100)[0].x, 175);
  // From 190 the spot beneath crosses the left edge, so it moves right.
  assert.deepEqual(
    layoutMapLabels([label], [], 200, 200, 190).map(({ x, y }) => [x, y]),
    [[214, 90]],
  );
});

test("labels on a turned chart stay whole inside the frame, across the seam", () => {
  // A 400-wide sheet seen from x 300: the frame shows 300..400 then 0..300.
  // A port at x 395 sits mid-frame; its name may run past the sheet's seam.
  const port = {
    id: "seam",
    x: 395,
    y: 100,
    width: 60,
    height: 20,
    priority: 1,
  };
  const [placed] = layoutWrappedMapLabels([port], [], 400, 200, 300);
  assert.deepEqual([placed.x, placed.y], [365, 118]);
  assert.deepEqual(wrappedLabelCopies(placed, 400), [-35, 365]);
  // A port at x 5 is moved to its copy at 405, inside the frame.
  const [early] = layoutWrappedMapLabels(
    [{ ...port, id: "early", x: 5 }],
    [],
    400,
    200,
    300,
  );
  assert.equal(early.x, 375);
  // The frame's own edge, at sheet x 300, is never crossed.
  const edge = { ...port, id: "edge", x: 300 };
  const [kept] = layoutWrappedMapLabels([edge], [], 400, 200, 300);
  assert.ok(kept.x >= 308 && kept.x + kept.width <= 692);
});

test("blockers count from either side of the sheet's seam", () => {
  const port = {
    id: "port",
    x: 395,
    y: 100,
    width: 60,
    height: 20,
    priority: 1,
  };
  // A marker drawn at sheet x 0..20 stands just past the seam, under the
  // label's preferred spot at 365..425 (that is, -35..25 on the sheet).
  const marker = { x: 0, y: 110, width: 20, height: 40 };
  const [placed] = layoutWrappedMapLabels([port], [marker], 400, 200, 300);
  assert.notDeepEqual([placed.x, placed.y], [365, 118]);
});

test("a wrapped layout without a sheet places nothing", () => {
  const port = { id: "port", x: 5, y: 5, width: 10, height: 10, priority: 1 };
  assert.deepEqual(layoutWrappedMapLabels([port], [], 0, 100), []);
  assert.deepEqual(wrappedLabelCopies(port, 0), [5]);
  assert.deepEqual(wrappedLabelCopies({ ...port, x: 50 }, 400), [50]);
});

test("a caption takes the first spot clear of port names, or none", () => {
  const above = { x: 0, y: 0, width: 50, height: 10 };
  const below = { x: 0, y: 40, width: 50, height: 10 };
  const label = { x: 10, y: 5, width: 60, height: 20 };
  assert.equal(placeCaption([above, below], []), above);
  assert.equal(placeCaption([above, below], [label]), below);
  assert.equal(
    placeCaption([above, below], [label, { ...label, y: 45 }]),
    null,
  );
});

test("points and boxes are carried across a repeating sheet's seam", () => {
  assert.equal(wrapIntoWindow(5, 300, 400), 405);
  assert.equal(wrapIntoWindow(350, 300, 400), 350);
  assert.equal(wrapIntoWindow(-10, 0, 400), 390);
  assert.equal(wrapIntoWindow(7, 0, 0), 7);
  const box = { x: 10, y: 2, width: 5, height: 5 };
  assert.deepEqual(
    withSeamCopies([box], 100).map(({ x }) => x),
    [-90, 10, 110],
  );
  assert.deepEqual(withSeamCopies([box], 0), [box]);
});
