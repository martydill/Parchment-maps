import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_SKY_FLASH,
  planLightningBolt,
  skyFlashAlpha,
  taperedOutline,
} from "../src/core/lightning.js";

const view = { x: 400, width: 1200, height: 800 };

test("a strike never washes the whole view beyond its cap", () => {
  assert.ok(MAX_SKY_FLASH <= 0.15);
  assert.equal(skyFlashAlpha(1, 1), MAX_SKY_FLASH);
  assert.equal(skyFlashAlpha(9, 9), MAX_SKY_FLASH);
  assert.equal(skyFlashAlpha(1), MAX_SKY_FLASH);
  assert.ok(skyFlashAlpha(1, 0) < MAX_SKY_FLASH);
  assert.equal(skyFlashAlpha(-1, 1), 0);
  assert.ok(skyFlashAlpha(0.3, 1) < skyFlashAlpha(0.6, 1));
});

test("a bolt is deterministic, falls from the cloud, and lands on the water", () => {
  for (let seed = 1; seed < 40; seed++) {
    const bolt = planLightningBolt({ ...view, seed });
    assert.deepEqual(bolt, planLightningBolt({ ...view, seed }));
    const [main, ...branches] = bolt.channels;
    assert.equal(main.points.length, 10);
    assert.equal(main.points[0], bolt.start);
    assert.equal(main.points.at(-1), bolt.end);
    assert.ok(bolt.start.y < 0);
    assert.ok(bolt.end.y > view.height * 0.4 && bolt.end.y < view.height);
    assert.equal(branches.length, 4);
    for (const branch of branches) {
      assert.ok(main.points.includes(branch.points[0]), "forks off the bolt");
      const fork = main.points.indexOf(branch.points[0]) / 9;
      assert.ok(branch.width < 1 + (main.tip - 1) * fork);
      assert.ok(branch.tip < main.tip);
      assert.ok(branch.points.at(-1).y > branch.points[0].y);
      assert.ok(branch.points.every(({ x, y }) => Number.isFinite(x + y)));
    }
  }
  assert.notDeepEqual(
    planLightningBolt({ ...view, seed: 1 }),
    planLightningBolt({ ...view, seed: 2 }),
  );
});

test("simpler bolts drop their branches", () => {
  const plain = planLightningBolt({ ...view, segments: 4, branches: 0 });
  assert.equal(plain.channels.length, 1);
  assert.equal(plain.channels[0].points.length, 5);
  const straight = planLightningBolt({ ...view, segments: 0, branches: 3 });
  assert.equal(straight.channels.length, 1);
  assert.equal(straight.channels[0].points.length, 2);
});

test("a channel tapers from its root to a point", () => {
  const outline = taperedOutline(
    [
      { x: 0, y: 0 },
      { x: 0, y: 50 },
      { x: 0, y: 100 },
    ],
    10,
  );
  assert.equal(outline.length, 6);
  const width = (i) =>
    Math.abs(outline[i].x - outline[outline.length - 1 - i].x);
  assert.ok(Math.abs(width(0) - 10) < 1e-9);
  assert.ok(width(1) < width(0) && width(2) < width(1));
  assert.equal(width(2), 0);
  const bold = taperedOutline(
    [
      { x: 0, y: 0 },
      { x: 0, y: 9 },
    ],
    10,
    4,
  );
  assert.ok(Math.abs(Math.abs(bold[1].x - bold[2].x) - 4) < 1e-9);
  assert.deepEqual(taperedOutline([{ x: 1, y: 1 }], 10), []);
  // Repeated points have no direction but still yield finite corners.
  assert.ok(
    taperedOutline(
      [
        { x: 1, y: 1 },
        { x: 1, y: 1 },
      ],
      4,
    ).every(({ x, y }) => Number.isFinite(x + y)),
  );
});
