import assert from "node:assert/strict";
import test from "node:test";

import {
  choosePlateHeading,
  opaqueBounds,
  planPortIllustration,
} from "../src/core/port-illustrations.js";
import { pointInWrappedPolygon } from "../src/core/geometry.js";

const island = {
  name: "Island",
  poly: [
    [20, 20],
    [160, 20],
    [160, 160],
    [20, 160],
  ],
};

test("port city stays on its named land with room for the footprint", () => {
  const port = { name: "Harbor", land: "Island", x: 170, y: 90 };
  const placement = planPortIllustration(port, [island], 200);
  assert.equal(placement.scale, 0.44);
  assert.ok(placement.distance > 0);
  assert.ok(placement.x < port.x);
  for (let index = 0; index < 16; index++) {
    const angle = (index / 16) * Math.PI * 2;
    assert.equal(
      pointInWrappedPolygon(
        placement.x + 36 * Math.cos(angle),
        placement.y + 36 * Math.sin(angle),
        island.poly,
        200,
      ),
      true,
    );
  }
  assert.deepEqual(planPortIllustration(port, [island], 200), placement);
});

test("city frontage turns toward the nearest generated shoreline", () => {
  for (const [x, y, expectedHeading] of [
    [170, 90, -Math.PI / 2],
    [10, 90, Math.PI / 2],
    [90, 10, Math.PI],
    [90, 170, 0],
  ]) {
    const placement = planPortIllustration(
      { land: "Island", x, y },
      [island],
      200,
    );
    assert.ok(Math.cos(placement.heading - expectedHeading) > 0.999);
  }
});

test("city placement respects a land polygon crossing the world seam", () => {
  const seamLand = {
    name: "Keys",
    poly: [
      [-55, 20],
      [45, 20],
      [45, 130],
      [-55, 130],
    ],
  };
  const placement = planPortIllustration(
    { land: "Keys", x: 85, y: 75 },
    [seamLand],
    200,
  );
  assert.ok(placement.distance > 0);
  assert.equal(
    pointInWrappedPolygon(placement.x, placement.y, seamLand.poly, 200),
    true,
  );
  assert.ok(Math.cos(placement.heading + Math.PI / 2) > 0.999);
});

test("small islands use a smaller city and impossible placements are omitted", () => {
  const small = {
    name: "Small",
    poly: [
      [50, 50],
      [105, 50],
      [105, 105],
      [50, 105],
    ],
  };
  const placement = planPortIllustration(
    { land: "Small", x: 78, y: 78 },
    [small],
    200,
  );
  assert.ok(placement.scale < 0.44);
  assert.equal(
    planPortIllustration(
      { land: "Tiny", x: 20, y: 20 },
      [
        {
          name: "Tiny",
          poly: [
            [10, 10],
            [20, 10],
            [10, 20],
          ],
        },
      ],
      200,
    ),
    null,
  );
});

test("invalid ports and missing land have no placement", () => {
  assert.equal(planPortIllustration(null, [island], 200), null);
  assert.equal(planPortIllustration({ x: NaN, y: 0 }, [island], 200), null);
  assert.equal(planPortIllustration({ x: 0, y: 0 }, [island], 0), null);
  assert.equal(
    planPortIllustration({ x: 0, y: 0, land: "Missing" }, [island], 200),
    null,
  );
});

test("opaqueBounds finds the drawn pixels of an image", () => {
  const width = 6;
  const height = 5;
  const data = new Uint8ClampedArray(width * height * 4);
  const paint = (x, y, alpha = 255) => (data[(y * width + x) * 4 + 3] = alpha);
  assert.equal(opaqueBounds({ width, height, data }), null);
  paint(1, 1);
  paint(4, 3);
  paint(5, 4, 10); // too faint to count
  assert.deepEqual(opaqueBounds({ width, height, data }), {
    x: 1,
    y: 1,
    width: 4,
    height: 3,
  });
});

test("an atlas plate turns a town only when it would stand on end", () => {
  const box = (width, height) => ({ x: 0, y: 0, width, height });
  const wide = { heading: 0, bounds: box(120, 60) };
  const tall = { heading: 0, bounds: box(50, 120) };
  const turned = { heading: 1, bounds: box(120, 50) };
  const alsoTall = { heading: 2, bounds: box(55, 118) };
  assert.equal(choosePlateHeading([]), null);
  assert.equal(choosePlateHeading([wide, turned]), wide);
  assert.equal(choosePlateHeading([tall, alsoTall, turned]), turned);
  assert.equal(choosePlateHeading([tall, alsoTall]), tall);
  assert.equal(choosePlateHeading([tall]), tall);
});
