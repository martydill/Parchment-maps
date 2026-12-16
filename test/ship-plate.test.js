import test from "node:test";
import assert from "node:assert/strict";
import {
  PLATE_HEIGHT,
  PLATE_WIDTH,
  bezierPoints,
  hexRGB,
  plateColours,
  plateFit,
  plateGeometry,
  plateGunPorts,
  platePins,
  plateRig,
  plateToPixels,
  sampleCurve,
} from "../src/core/ship-plate.js";
import {
  SHIP_MODEL_IDS,
  getShipModelProfile,
} from "../src/core/ship-models.js";

const finite = (value) => {
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(finite);
  if (value && typeof value === "object")
    return Object.values(value).every(finite);
  return true;
};

test("bezier and sampled curves run end to end", () => {
  const curve = bezierPoints([0, 0], [1, 2], [2, 2], [3, 0], 4);
  assert.equal(curve.length, 5);
  assert.deepEqual(curve[0], [0, 0]);
  assert.deepEqual(curve[4], [3, 0]);
  assert.ok(curve[2][1] > 1);
  const line = sampleCurve((x) => x * 2, 1, 3, 2);
  assert.deepEqual(line, [
    [1, 2],
    [2, 4],
    [3, 6],
  ]);
});

test("hex colours parse, and bad ones fall back", () => {
  assert.deepEqual(hexRGB("#a83F2f", null), [168, 63, 47]);
  const fallback = [1, 2, 3];
  for (const bad of ["#abc", "red", "", null, undefined, 42, "#gggggg"])
    assert.equal(hexRGB(bad, fallback), fallback);
});

test("plate colours carry the livery, honours and the house colour", () => {
  const profile = getShipModelProfile("brig");
  const plain = plateColours(profile);
  const custom = plateColours(profile, {
    color: "#102030",
    livery: { hull: "#000000", sails: "#ffffff" },
    honors: { gilded: true },
  });
  for (const key of ["hull", "bottom", "castle", "rail", "cap", "sail", "wale"])
    assert.ok(finite(plain[key]) && plain[key].length === 3, key);
  // Lifted toward the paper, but still close to the livery.
  assert.ok(custom.hull.every((v) => v < 40));
  assert.ok(custom.sail.every((v) => v > 240));
  assert.ok(custom.rail[2] > custom.rail[0]);
  assert.notDeepEqual(custom.cap, plain.cap);
  // A profile without a livery uses the chart palette.
  const bare = plateColours({ ...profile, livery: undefined });
  assert.ok(finite(bare.hull));
});

test("every class has finite geometry and rig inside the plate", () => {
  for (const id of SHIP_MODEL_IDS) {
    const profile = getShipModelProfile(id);
    const geo = plateGeometry(profile);
    const rig = plateRig(profile, geo);
    assert.ok(finite(geo.hull), id);
    assert.ok(geo.bowX > 0 && geo.sternX < 0, id);
    assert.ok(geo.draft > 0 && geo.D > geo.draft, id);
    assert.equal(geo.masts.length, profile.masts.length, id);
    for (let i = 1; i < geo.masts.length; i++)
      assert.ok(geo.masts[i - 1].x >= geo.masts[i].x, `${id} masts bow-first`);
    assert.ok(finite(rig.sails.map((s) => s.points ?? [s.x, s.zTop])), id);
    assert.ok(finite(rig.lines.map((l) => [l.from, l.to])), id);
    const fit = plateFit(profile, geo, rig);
    assert.ok(fit.scale > 0, id);
    const points = [
      ...geo.hull,
      ...rig.masts.map((m) => [m.x, m.top]),
      ...(rig.bowsprit ? [rig.bowsprit.tip] : []),
    ];
    for (const point of points) {
      const [px, py] = plateToPixels(fit, point);
      assert.ok(px >= 0 && px <= PLATE_WIDTH, `${id} x ${px}`);
      assert.ok(py >= 0 && py <= PLATE_HEIGHT, `${id} y ${py}`);
    }
    const pins = platePins(profile);
    for (const [key, [px, py]] of Object.entries(pins)) {
      assert.ok(Number.isInteger(px) && Number.isInteger(py), `${id} ${key}`);
      assert.ok(px > 0 && px < PLATE_WIDTH, `${id} ${key} x`);
      assert.ok(py > 0 && py < PLATE_HEIGHT, `${id} ${key} y`);
    }
    // Sails behind the others come first so nearer cloth hides them.
    const firstNear = rig.sails.findIndex((s) => !s.behind);
    assert.ok(
      rig.sails.slice(firstNear).every((s) => !s.behind),
      id,
    );
  }
});

test("the rig follows the profile's rig type", () => {
  const kinds = (id) => {
    const profile = getShipModelProfile(id);
    const geo = plateGeometry(profile);
    return { profile, rig: plateRig(profile, geo) };
  };
  const dhow = kinds("dhow");
  assert.equal(dhow.profile.rig, "lateen");
  assert.equal(dhow.rig.bowsprit, null);
  assert.ok(dhow.rig.masts.every((m) => m.kind === "lateen"));
  assert.ok(dhow.rig.sails.every((s) => s.kind === "lateen"));

  const cutter = kinds("cutter");
  assert.equal(cutter.profile.rig, "gaff");
  assert.equal(cutter.rig.bowsprit.jibBoom, false);
  assert.ok(cutter.rig.sails.some((s) => s.kind === "gaff"));

  const barque = kinds("barque");
  assert.equal(barque.profile.rig, "barque");
  assert.equal(barque.rig.masts.at(-1).kind, "gaff");
  assert.equal(barque.rig.masts[0].kind, "square");
  assert.equal(barque.rig.bowsprit.jibBoom, true);

  const square = SHIP_MODEL_IDS.map(kinds).find(
    ({ profile }) => profile.rig === "square" && profile.masts.length > 1,
  );
  assert.ok(square);
  const tiers = square.rig.sails.filter((s) => s.kind === "square");
  assert.ok(tiers.some((s) => s.tier > 0));
  assert.ok(tiers.every((s) => s.zTop > s.zFoot && s.halfWidth > 0));
  // The spanker abaft the aftermost square-rigged mast.
  assert.ok(square.rig.sails.some((s) => s.kind === "gaff" && s.behind));
});

test("single-masted square rigs still set a jib to the bowsprit", () => {
  const profile = {
    ...getShipModelProfile("brig"),
    rig: "square",
    masts: [getShipModelProfile("brig").masts[0]],
  };
  const geo = plateGeometry(profile);
  const rig = plateRig(profile, geo);
  assert.equal(rig.masts.length, 1);
  assert.ok(rig.sails.some((s) => s.kind === "jib"));
  assert.ok(rig.sails.some((s) => s.kind === "square"));
});

test("hulls without a forecastle, high cabin or bulwark still close", () => {
  const profile = {
    ...getShipModelProfile("carrack"),
    forecastle: false,
    cabin: "low",
    bulwark: undefined,
  };
  const geo = plateGeometry(profile);
  assert.equal(geo.bulwark, 1.15);
  assert.ok(finite(geo.hull));
  assert.ok(geo.rail(geo.half * 0.9) - geo.sheer(geo.half * 0.9) < 1.2);
  // keelZ: along the stem, the flat run, and up the counter.
  assert.equal(geo.keelZ(0), -geo.draft);
  assert.ok(geo.keelZ(geo.half) > -geo.draft);
  assert.ok(geo.keelZ(geo.sternX) > -geo.draft);
});

test("gun ports for armed or large vessels, none for small craft", () => {
  for (const id of SHIP_MODEL_IDS) {
    const profile = getShipModelProfile(id);
    const geo = plateGeometry(profile);
    const ports = plateGunPorts(profile, geo);
    if (profile.guns || profile.length >= 36) {
      assert.ok(ports.length >= 4, id);
      assert.ok(
        ports.every((p) => p.open === Boolean(profile.guns)),
        id,
      );
      assert.ok(
        ports.every((p) => p.z < geo.sheer(p.x)),
        id,
      );
    } else assert.deepEqual(ports, [], id);
  }
  const big = { ...getShipModelProfile("cutter"), guns: false, length: 40 };
  const ports = plateGunPorts(big, plateGeometry(big));
  assert.ok(ports.length > 0 && ports.every((p) => !p.open));
});

test("the fit centres and scales to a smaller plate", () => {
  const profile = getShipModelProfile("sloop");
  const geo = plateGeometry(profile);
  const rig = plateRig(profile, geo);
  const full = plateFit(profile, geo, rig);
  const small = plateFit(profile, geo, rig, 768, 512);
  assert.ok(Math.abs(small.scale * 2 - full.scale) < 1e-9);
  assert.deepEqual(
    plateToPixels({ originX: 10, originY: 20, scale: 2 }, [3, 4]),
    [16, 12],
  );
});
