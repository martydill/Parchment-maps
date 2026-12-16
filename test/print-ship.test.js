import test from "node:test";
import assert from "node:assert/strict";
import {
  PRINT_HEADING_STEPS,
  PRINT_RISE,
  boundsOf,
  bucketHeading,
  flagRibbon,
  headingBucket,
  insidePolygon,
  hullPatchSpots,
  hullStarSpots,
  printFlagDirection,
  printPaletteKey,
  printScaleBucket,
  printShipPalette,
  printShipShapes,
  sailPatchCells,
  sailTearHoles,
} from "../src/core/print-ship.js";
import {
  getShipModelProfile,
  SHIP_MODEL_IDS,
} from "../src/core/ship-models.js";

const headings = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2);

// Every point a drawing produces, wherever it is kept in the shapes.
function allPoints(shapes) {
  const points = [];
  const visit = (value) => {
    if (Array.isArray(value)) {
      if (value.length === 2 && value.every((v) => typeof v === "number"))
        points.push(value);
      else value.forEach(visit);
    } else if (value && typeof value === "object" && value !== shapes.profile)
      Object.values(value).forEach(visit);
  };
  // The ensign's fly is drawn live with the flags, outside the cached print.
  for (const [key, value] of Object.entries(shapes))
    if (!["profile", "T", "bounds", "ensign"].includes(key)) visit(value);
  return points;
}

test("every class draws a finite print at every heading and boom side", () => {
  for (const id of SHIP_MODEL_IDS) {
    const profile = getShipModelProfile(id);
    for (const heading of headings)
      for (const boomSide of [-1, 0, 1]) {
        const shapes = printShipShapes(profile, heading, { boomSide });
        const points = allPoints(shapes);
        assert.ok(points.length > 100, id);
        const [x0, y0, x1, y1] = shapes.bounds;
        for (const [x, y] of points) {
          assert.ok(Number.isFinite(x) && Number.isFinite(y), id);
          // Hatching may run a hair past the outline, inside the margin.
          assert.ok(x >= x0 - 1 && x <= x1 + 1, `${id} x`);
          assert.ok(y >= y0 - 1 && y <= y1 + 1, `${id} y`);
        }
        assert.equal(shapes.items.length > 0, true);
        assert.equal(shapes.masts.length, profile.masts.length);
        assert.equal(shapes.mastheads.length, profile.masts.length);
      }
  }
});

test("the transom shows only when the stern swings toward the viewer", () => {
  const profile = getShipModelProfile("galleon");
  const facing = headings.map(
    (heading) => printShipShapes(profile, heading).transomFacing,
  );
  assert.ok(facing.some(Boolean));
  assert.ok(facing.some((value) => !value));
  // Opposite headings show opposite ends of the ship.
  for (let i = 1; i < 12; i++)
    if (i !== 6) assert.notEqual(facing[i], facing[i + 12], `${i}`);
});

test("a ship seen from the other side mirrors its near side", () => {
  const profile = getShipModelProfile("brig");
  const east = printShipShapes(profile, 0);
  const west = printShipShapes(profile, Math.PI);
  assert.notEqual(east.near, west.near);
  const [ex0, , ex1] = east.bounds;
  const [wx0, , wx1] = west.bounds;
  assert.ok(Math.abs(ex1 - ex0 - (wx1 - wx0)) < 2);
});

test("only ships of the line or gun-carrying classes show gun ports", () => {
  for (const id of SHIP_MODEL_IDS) {
    const profile = getShipModelProfile(id);
    const ports = printShipShapes(profile, 0.3).ports;
    if (profile.guns || profile.length >= 36) assert.ok(ports.length > 0, id);
    else assert.equal(ports.length, 0, id);
  }
});

test("lateen rigs carry no bowsprit and swing their yards with the boom", () => {
  const lateen = SHIP_MODEL_IDS.map(getShipModelProfile).find(
    (profile) => profile.rig === "lateen",
  );
  assert.ok(lateen);
  const port = printShipShapes(lateen, 0.4, { boomSide: -1 });
  const starboard = printShipShapes(lateen, 0.4, { boomSide: 1 });
  assert.equal(port.bowsprit, null);
  assert.notDeepEqual(port.items[0].points, starboard.items[0].points);
  const square = printShipShapes(getShipModelProfile("brig"), 0.4);
  assert.ok(square.bowsprit);
  assert.ok(square.items.some((item) => item.kind === "square"));
});

test("profiles without optional parts still draw", () => {
  const plain = { ...getShipModelProfile("carrack") };
  delete plain.livery;
  delete plain.bulwark;
  delete plain.castles;
  delete plain.cabin;
  delete plain.guns;
  const shapes = printShipShapes(plain, 1);
  assert.ok(allPoints(shapes).every(([x, y]) => Number.isFinite(x + y)));
  assert.ok(printShipShapes(plain, NaN).bounds.every(Number.isFinite));
});

test("bounds enclose every point and survive empty input", () => {
  assert.deepEqual(
    boundsOf([
      [1, 2],
      [-3, 5],
      [4, -1],
    ]),
    [-3, -1, 4, 5],
  );
  assert.deepEqual(boundsOf([]), [0, 0, 0, 0]);
});

test("class liveries give each vessel its own wash colours", () => {
  const palettes = SHIP_MODEL_IDS.map((id) =>
    printShipPalette(getShipModelProfile(id)),
  );
  const keys = new Set(palettes.map(printPaletteKey));
  assert.equal(keys.size, SHIP_MODEL_IDS.length);
  for (const palette of palettes)
    for (const name of ["sail", "hull", "bottom", "castle", "rail", "cap"])
      assert.ok(
        palette[name].length === 3 &&
          palette[name].every((v) => Number.isInteger(v) && v >= 0 && v <= 255),
        name,
      );
  // The brig's black topsides wash darker than the dhow's teak.
  const sum = (rgb) => rgb[0] + rgb[1] + rgb[2];
  const brig = printShipPalette(getShipModelProfile("brig"));
  const dhow = printShipPalette(getShipModelProfile("dhow"));
  assert.ok(sum(brig.hull) < sum(dhow.hull));
});

test("house colours, player livery and gilding repaint the palette", () => {
  const profile = getShipModelProfile("barque");
  const plain = printShipPalette(profile);
  const house = printShipPalette(profile, { color: "#2f5f9a" });
  assert.notDeepEqual(house.rail, plain.rail);
  assert.notDeepEqual(house.flag, plain.flag);
  assert.deepEqual(house.hull, plain.hull);
  const painted = printShipPalette(profile, {
    livery: { hull: "#1d3557", sails: "#8c2f27", bordered: true },
    honors: { gilded: true },
  });
  assert.notDeepEqual(painted.hull, plain.hull);
  assert.notDeepEqual(painted.sail, plain.sail);
  assert.notDeepEqual(painted.cap, plain.cap);
  assert.equal(painted.bordered, true);
  assert.notEqual(printPaletteKey(painted), printPaletteKey(plain));
  assert.notEqual(
    printPaletteKey({ ...plain, bordered: true }),
    printPaletteKey(plain),
  );
});

test("unreadable colours and missing liveries fall back to defaults", () => {
  const plain = { ...getShipModelProfile("brig") };
  delete plain.livery;
  const fallback = printShipPalette(plain, { color: "not a colour" });
  const reference = printShipPalette(plain);
  assert.deepEqual(fallback.rail, reference.rail);
  const shorthand = printShipPalette(plain, { color: "#a32" });
  const rgba = printShipPalette(plain, { color: "rgba(170,51,34,0.5)" });
  assert.deepEqual(shorthand.rail, rgba.rail);
  assert.deepEqual(
    printShipPalette(plain, { livery: { hull: "bogus" } }).hull,
    reference.hull,
  );
});

test("heading buckets wrap and round-trip", () => {
  assert.equal(headingBucket(0), 0);
  assert.equal(headingBucket(Math.PI * 2), 0);
  assert.equal(headingBucket(-Math.PI / 60), PRINT_HEADING_STEPS - 1);
  assert.equal(headingBucket(NaN), 0);
  assert.equal(headingBucket(Math.PI, 8), 4);
  for (let bucket = 0; bucket < PRINT_HEADING_STEPS; bucket += 7)
    assert.equal(headingBucket(bucketHeading(bucket)), bucket);
  assert.equal(bucketHeading(2, 8), Math.PI / 2);
});

test("scale buckets round up to quarter octaves within bounds", () => {
  assert.equal(printScaleBucket(1), 1);
  assert.equal(printScaleBucket(2), 2);
  assert.ok(printScaleBucket(1.1) >= 1.1);
  assert.ok(printScaleBucket(1.1) < 1.25);
  assert.equal(printScaleBucket(1000), 16);
  assert.equal(printScaleBucket(0.001), 1 / 8);
  for (const bad of [0, -1, NaN, Infinity, undefined])
    assert.equal(printScaleBucket(bad), 1);
});

test("shot holes grow with the tear and stay inside the sail", () => {
  assert.deepEqual(sailTearHoles(4, 0, 0), []);
  assert.deepEqual(sailTearHoles(4, "x", 0), []);
  const light = sailTearHoles(4, 0.3, 1);
  const heavy = sailTearHoles(4, 1, 1);
  assert.ok(heavy.length > light.length);
  assert.equal(sailTearHoles(4, 5, 1).length, heavy.length);
  assert.deepEqual(sailTearHoles(4, 1, 1), heavy);
  assert.notDeepEqual(sailTearHoles(4, 1, 2), heavy);
  for (const hole of heavy) {
    assert.ok(hole.u > 0.1 && hole.u < 0.9);
    assert.ok(hole.v > 0.1 && hole.v < 0.9);
    assert.ok(hole.r > 0 && hole.r < 0.25);
  }
});

test("storm patches choose cells of a three by three sail grid", () => {
  assert.deepEqual(sailPatchCells(0, 0), []);
  const cells = [0, 1, 2, 3].flatMap((sail) => sailPatchCells(6, sail));
  assert.ok(cells.length > 0);
  for (const cell of cells) {
    assert.equal(cell.size, 1 / 3);
    assert.ok([0, 1 / 3, 2 / 3].includes(cell.u));
    assert.ok([0, 1 / 3, 2 / 3].includes(cell.v));
  }
});

test("hull repair patches and victory stars sit on the hull side", () => {
  const profile = getShipModelProfile("galleon");
  const patches = hullPatchSpots(profile, 9);
  assert.equal(patches.length, 3);
  assert.deepEqual(hullPatchSpots(profile, 9), patches);
  for (const patch of patches) {
    assert.ok(Math.abs(patch.x) <= profile.length * 0.4 + 1e-9);
    assert.ok(patch.z > 0 && patch.z < profile.deckHeight);
    assert.ok(patch.halfLength > 0 && patch.halfHeight > 0);
  }
  assert.deepEqual(hullStarSpots(profile, 0), []);
  assert.deepEqual(hullStarSpots(profile, "many"), []);
  const stars = hullStarSpots(profile, 5.7);
  assert.equal(stars.length, 5);
  for (let i = 1; i < stars.length; i++) assert.ok(stars[i].x < stars[i - 1].x);
});

test("flags stream downwind on screen and never point at the viewer", () => {
  assert.deepEqual(printFlagDirection(0, 0, 0), [-1, 0]);
  assert.deepEqual(printFlagDirection(0, NaN, 1), [-1, 0]);
  for (const heading of headings)
    for (let w = 0; w < 16; w++) {
      const wind = (w / 16) * Math.PI * 2;
      // Wind in model axes, so that rotating by the heading recovers it.
      const windX = Math.cos(wind - heading);
      const windY = Math.sin(wind - heading);
      const [dx, dy] = printFlagDirection(heading, windX, windY);
      assert.ok(Math.abs(Math.hypot(dx, dy) - 1) < 1e-9);
      assert.ok(Math.abs(dx) >= 0.5);
      if (Math.abs(Math.cos(wind)) > 0.2)
        assert.equal(Math.sign(dx), Math.sign(Math.cos(wind)));
      if (Math.abs(Math.sin(wind)) > 0.2)
        assert.equal(Math.sign(dy), Math.sign(Math.sin(wind)));
      // Never steeper than the flag can show its face.
      assert.ok(Math.abs(dy) <= Math.sin(1) + 1e-9);
    }
});

test("flag ribbons taper from the hoist and can be swallow-tailed", () => {
  const plain = flagRibbon([0, 0], [1, 0], { length: 10, width: 2 });
  assert.equal(plain.length, 22);
  const hoist = Math.hypot(
    plain[0][0] - plain.at(-1)[0],
    plain[0][1] - plain.at(-1)[1],
  );
  assert.ok(Math.abs(hoist - 2) < 1e-9);
  assert.ok(Math.max(...plain.map(([x]) => x)) > 9);
  const tailed = flagRibbon([0, 0], [1, 0], {
    length: 10,
    width: 2,
    swallowtail: true,
    steps: 6,
  });
  assert.ok(tailed.length > 14);
  // The notch cuts back toward the hoist between the two tails.
  const tip = Math.max(...tailed.map(([x]) => x));
  assert.ok(tailed.some(([x], i) => i > 0 && x < tip - 1 && x > 5));
  const waved = flagRibbon([0, 0], [1, 0], {
    length: 10,
    width: 2,
    phase: 1.3,
  });
  assert.notDeepEqual(waved, plain);
});

test("points inside a polygon are found, including concave ones", () => {
  const notch = [
    [0, 0],
    [10, 0],
    [10, 10],
    [5, 4],
    [0, 10],
  ];
  assert.equal(insidePolygon([2, 2], notch), true);
  assert.equal(insidePolygon([5, 8], notch), false);
  assert.equal(insidePolygon([12, 2], notch), false);
  assert.equal(insidePolygon([1, 1], []), false);
});

test("flags hoisted behind a nearer sail are hidden; mastheads never are", () => {
  const profile = getShipModelProfile("galleon");
  let hiddenSeen = false;
  for (const heading of headings) {
    const shapes = printShipShapes(profile, heading);
    for (const flag of [...shapes.mastheads, shapes.ensign]) {
      const covered = shapes.items.some(
        (item) =>
          item.depth > flag.depth + 0.5 && insidePolygon(flag.top, item.points),
      );
      assert.equal(flag.hidden, covered);
      hiddenSeen ||= flag.hidden;
    }
    assert.ok(shapes.mastheads.some((head) => head.main && !head.hidden));
  }
  // Seen from above the chart, the mastheads are her highest points, so no
  // sail stands between them and the viewer.
  assert.equal(hiddenSeen, false);
});

test("ships are drawn through the chart's camera", () => {
  const profile = getShipModelProfile("brig");
  const shapes = printShipShapes(profile, 0);
  // Heights rise at the chart's tilt; the beam is seen full on.
  const [, base] = shapes.T([0, 0, 0]);
  const [, top] = shapes.T([0, 10, 0]);
  assert.ok(Math.abs(base - top - 10 * PRINT_RISE) < 1e-9);
  const [, side] = shapes.T([0, 0, 3]);
  assert.ok(Math.abs(side - base - 3) < 1e-9);
  // The open deck carries its hatches.
  assert.ok(shapes.hatches.length > 0);
  for (const hatch of shapes.hatches)
    for (const point of hatch) assert.ok(insidePolygon(point, shapes.deck));
});

test("square sails are braced to show the camera their cloth", () => {
  const profile = getShipModelProfile("brig");
  const width = (heading, boomSide = 0) => {
    const sail = printShipShapes(profile, heading, { boomSide }).items.find(
      (item) => item.kind === "square",
    );
    const [x0, , x1] = boundsOf(sail.points);
    return x1 - x0;
  };
  // Side on, the yard swings across the line of sight; quartering either
  // way, it is braced the way that opens the sail.
  assert.ok(width(0) > 3);
  assert.ok(width(0.6) > 3 && width(-0.6) > 3);
  assert.ok(width(Math.PI - 0.6) > 3);
  // Dead ahead or astern the wind chooses the brace.
  assert.notDeepEqual(
    printShipShapes(profile, Math.PI / 2, { boomSide: 1 }).items[0].points,
    printShipShapes(profile, Math.PI / 2, { boomSide: -1 }).items[0].points,
  );
  // Upper sails are nearer the viewer above, so they are drawn later.
  const tiers = printShipShapes(profile, 0.3).items.filter(
    (item) => item.kind === "square" && item.mast === 0,
  );
  const tops = tiers.map((item) => Math.min(...item.points.map((p) => p[1])));
  for (let i = 1; i < tops.length; i++) assert.ok(tops[i] < tops[i - 1]);
});

test("upright flag ribbons rise across their width", () => {
  const ribbon = flagRibbon([0, 0], [1, 0], {
    length: 10,
    width: 2,
    wave: 0,
    across: [0, -PRINT_RISE],
  });
  const hoist = [ribbon[0], ribbon.at(-1)];
  assert.equal(hoist[0][0], hoist[1][0]);
  assert.ok(
    Math.abs(Math.abs(hoist[0][1] - hoist[1][1]) - 2 * PRINT_RISE) < 1e-9,
  );
});
