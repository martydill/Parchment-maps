import assert from "node:assert/strict";
import test from "node:test";
import { anchorMapLabels } from "../src/core/label-layout.js";

const town = {
  id: "town",
  x: 100,
  y: 100,
  width: 80,
  height: 26,
  priority: 1,
};

test("sailing labels keep the same offset as the camera moves", () => {
  const [before] = anchorMapLabels([town], 250, 250);
  const moved = { ...town, x: town.x - 35, y: town.y + 12 };
  const [after] = anchorMapLabels([moved], 250, 250);
  assert.deepEqual(before, { ...town, x: 60, y: 118 });
  assert.equal(after.x - before.x, moved.x - town.x);
  assert.equal(after.y - before.y, moved.y - town.y);
  assert.equal(town.x, 100);
  assert.equal(town.y, 100);
});

test("overlapping labels and changing priorities never move a town's name", () => {
  const neighbor = { ...town, id: "neighbor", x: 110, priority: 100 };
  const [alone] = anchorMapLabels([town], 250, 250);
  const [withNeighbor] = anchorMapLabels([town, neighbor], 250, 250);
  const [selected] = anchorMapLabels([{ ...town, priority: 100 }], 250, 250);
  assert.deepEqual(withNeighbor, alone);
  assert.deepEqual(selected, { ...alone, priority: 100 });
});

test("labels of on-screen towns slide inside the side edges instead of clipping", () => {
  const labels = [
    { ...town, id: "left", x: 10 },
    { ...town, id: "right", x: 245 },
    { ...town, id: "top", y: -30 },
    { ...town, id: "bottom", y: 225 },
  ];
  const placed = anchorMapLabels(labels, 250, 250);
  assert.deepEqual(
    placed.map((label) => [label.id, label.x, label.y]),
    [
      ["left", 8, 118],
      ["right", 162, 118],
      ["top", 60, -12],
      ["bottom", 60, 243],
    ],
  );
  // A town off screen keeps its label anchored, clipped at the edge.
  assert.deepEqual(
    anchorMapLabels([{ ...town, x: -5 }], 250, 250).map((label) => label.x),
    [-45],
  );
  // A viewport narrower than the label leaves it centred on its town.
  assert.equal(anchorMapLabels([{ ...town, x: 30 }], 90, 250)[0].x, -10);
});

test("a label that would cover the player's ship moves above its town", () => {
  const ship = { x: 90, y: 115, width: 30, height: 20 };
  const [moved] = anchorMapLabels([town], 250, 250, [ship]);
  assert.equal(moved.y, 100 - 26 - 20);
  const [clear] = anchorMapLabels([town], 250, 250, [
    { x: 0, y: 0, width: 10, height: 10 },
  ]);
  assert.equal(clear.y, 118);
  // With both spots covered it stays below.
  const [stays] = anchorMapLabels([town], 250, 250, [
    ship,
    { x: 90, y: 60, width: 30, height: 20 },
  ]);
  assert.equal(stays.y, 118);
});

test("only labels fully outside the viewport are culled", () => {
  assert.deepEqual(anchorMapLabels([], 250, 250), []);
  for (const position of [{ x: -40 }, { x: 290 }, { y: -44 }, { y: 232 }]) {
    assert.deepEqual(anchorMapLabels([{ ...town, ...position }], 250, 250), []);
  }
});
