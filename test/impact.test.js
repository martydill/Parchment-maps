import assert from "node:assert/strict";
import test from "node:test";
import {
  createImpact,
  DELIVERY_MILESTONE_COUNTS,
  deliveryMilestone,
  GROUNDING_IMPACT,
  groundingImpactStrength,
  hazardImpactStrength,
  IMPACT_MAX_OFFSET,
  impactOffset,
  impactStrengthAt,
  kickImpact,
} from "../src/core/impact.js";

test("a fresh or missing impact is still", () => {
  assert.equal(impactStrengthAt(createImpact(), 500), 0);
  assert.equal(impactStrengthAt(null, 500), 0);
  assert.deepEqual(impactOffset(createImpact(), 500), { x: 0, y: 0 });
});

test("a jolt decays and settles to nothing", () => {
  const impact = kickImpact(createImpact(), 1, 1000);
  assert.equal(impactStrengthAt(impact, 1000), 1);
  // Time before the blow reads as the blow itself.
  assert.equal(impactStrengthAt(impact, 900), 1);
  const after = impactStrengthAt(impact, 1500);
  assert.ok(after > 0 && after < 1);
  assert.ok(impactStrengthAt(impact, 2000) < 0.1);
  assert.equal(impactStrengthAt(impact, 4000), 0);
});

test("a weaker blow never softens a stronger jolt", () => {
  const strong = kickImpact(createImpact(), 0.9, 0);
  assert.equal(kickImpact(strong, 0.3, 100), strong);
  const stronger = kickImpact(strong, 1, 100);
  assert.deepEqual(stronger, { strength: 1, atMs: 100 });
  // Once the first has decayed, the new blow takes over.
  const later = kickImpact(strong, 0.3, 2000);
  assert.deepEqual(later, { strength: 0.3, atMs: 2000 });
});

test("kicks clamp their strength and time", () => {
  assert.deepEqual(kickImpact(createImpact(), 5, "x"), {
    strength: 1,
    atMs: 0,
  });
  const none = createImpact();
  assert.equal(kickImpact(none, -1, 10), none);
  assert.equal(kickImpact(none, "bad", 10), none);
});

test("the view jolts within its reach, and not under reduced motion", () => {
  const impact = kickImpact(createImpact(), 1, 0);
  const offsets = [10, 40, 90, 150].map((t) => impactOffset(impact, t));
  assert.ok(offsets.some((offset) => offset.x !== 0 || offset.y !== 0));
  for (const offset of offsets) {
    assert.ok(Math.abs(offset.x) <= IMPACT_MAX_OFFSET);
    assert.ok(Math.abs(offset.y) <= IMPACT_MAX_OFFSET);
  }
  assert.deepEqual(impactOffset(impact, 40, true), { x: 0, y: 0 });
  assert.deepEqual(impactOffset(impact, 10000), { x: 0, y: 0 });
});

test("hazard jolts grow with the damage done", () => {
  assert.equal(hazardImpactStrength(), 0.35);
  assert.equal(hazardImpactStrength({ hull: -4, sails: "x" }), 0.35);
  assert.ok(
    hazardImpactStrength({ hull: 6, rigging: 4 }) >
      hazardImpactStrength({ hull: 2 }),
  );
  assert.equal(hazardImpactStrength({ hull: 40 }), 1);
});

test("grounding jolts grow with the way the ship carried", () => {
  assert.equal(groundingImpactStrength(0, 100), GROUNDING_IMPACT * 0.4);
  assert.equal(groundingImpactStrength(100, 100), GROUNDING_IMPACT);
  assert.equal(groundingImpactStrength(500, 100), GROUNDING_IMPACT);
  assert.equal(groundingImpactStrength("bad", 0), GROUNDING_IMPACT * 0.4);
  assert.ok(groundingImpactStrength(50, 100) < GROUNDING_IMPACT);
});

test("delivery milestones mark the first and later commissions", () => {
  assert.deepEqual(DELIVERY_MILESTONE_COUNTS, [1, 5, 10, 25, 50]);
  assert.equal(deliveryMilestone(0, 1).title, "First Delivery");
  assert.equal(deliveryMilestone(4, 5).count, 5);
  assert.equal(deliveryMilestone(1, 2), null);
  assert.equal(deliveryMilestone(5, 5), null);
  assert.equal(deliveryMilestone(3, 2), null);
});

test("several deliveries at once announce the highest milestone crossed", () => {
  assert.equal(deliveryMilestone(0, 6).count, 5);
  assert.equal(deliveryMilestone(9, 60).count, 50);
  assert.equal(deliveryMilestone("bad", 1).count, 1);
  assert.equal(deliveryMilestone(undefined, null), null);
});

test("a milestone is a copy the caller may change", () => {
  const first = deliveryMilestone(0, 1);
  first.title = "Changed";
  assert.equal(deliveryMilestone(0, 1).title, "First Delivery");
});
