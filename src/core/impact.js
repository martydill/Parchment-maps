import { clamp } from "./math.js";

// Moments of impact and celebration: a jolt of the view when the hull
// strikes a shoal or a hazard tears at her, and a title card when the
// captain's deliveries reach a milestone. The browser only reads the numbers
// these return, so the feel of each moment stays testable here.

// How quickly a jolt settles, per second. At 2.6 a full jolt is a tenth of
// its strength within a second.
export const IMPACT_DECAY_PER_SECOND = 2.6;
// The farthest a full jolt throws the view, in screen pixels.
export const IMPACT_MAX_OFFSET = 9;
// Running onto a shoal at full way; slower contact jolts less.
export const GROUNDING_IMPACT = 0.55;

export function createImpact() {
  return { strength: 0, atMs: 0 };
}

// The jolt left at a moment, after it has decayed since it struck.
export function impactStrengthAt(impact, timeMs) {
  if (!impact || !(impact.strength > 0)) return 0;
  const seconds = Math.max(0, (Number(timeMs) - impact.atMs) / 1000);
  const strength =
    impact.strength * Math.exp(-IMPACT_DECAY_PER_SECOND * seconds);
  return strength < 0.01 ? 0 : strength;
}

// A new blow never softens a jolt already under way: the stronger wins.
export function kickImpact(impact, strength, atMs) {
  const blow = clamp(Number(strength) || 0, 0, 1);
  const current = impactStrengthAt(impact, atMs);
  if (blow <= current) return impact;
  return { strength: blow, atMs: Number(atMs) || 0 };
}

// The view's offset for a jolt. Reduced motion keeps the view still; the
// notice and sound still mark the moment.
export function impactOffset(impact, timeMs, reducedMotion = false) {
  if (reducedMotion) return { x: 0, y: 0 };
  const strength = impactStrengthAt(impact, timeMs);
  if (!strength) return { x: 0, y: 0 };
  const reach = strength * strength * IMPACT_MAX_OFFSET;
  const t = Number(timeMs) - impact.atMs;
  return {
    x: Math.sin(t * 0.083) * reach,
    y: Math.cos(t * 0.067) * reach * 0.7,
  };
}

// A hazard's jolt grows with the damage it did.
export function hazardImpactStrength(componentDamage = {}) {
  const total = Object.values(componentDamage).reduce(
    (sum, amount) => sum + Math.max(0, Number(amount) || 0),
    0,
  );
  return clamp(0.35 + total * 0.04, 0.35, 1);
}

// A grounding's jolt grows with the way the ship carried onto the shoal.
export function groundingImpactStrength(speed, maxSpeed) {
  const way = clamp(
    (Number(speed) || 0) / Math.max(1, Number(maxSpeed) || 0),
    0,
    1,
  );
  return GROUNDING_IMPACT * (0.4 + way * 0.6);
}

const DELIVERY_MILESTONES = [
  {
    count: 1,
    title: "First Delivery",
    detail:
      "Your first commission is paid. The harbors will remember the name.",
  },
  {
    count: 5,
    title: "Trusted Carrier",
    detail: "Five commissions delivered. Factors ask for you by name.",
  },
  {
    count: 10,
    title: "Merchant of Note",
    detail: "Ten commissions delivered. Your flag is known on every quay.",
  },
  {
    count: 25,
    title: "Master of the Trade",
    detail: "Twenty-five commissions delivered.",
  },
  {
    count: 50,
    title: "Legend of the Sea Lanes",
    detail: "Fifty commissions delivered.",
  },
];

export const DELIVERY_MILESTONE_COUNTS = DELIVERY_MILESTONES.map(
  (milestone) => milestone.count,
);

// The highest milestone crossed between two delivery counts, or null. A
// single call at a port can deliver several commissions at once.
export function deliveryMilestone(before, after) {
  const from = Math.max(0, Math.floor(Number(before) || 0));
  const to = Math.max(0, Math.floor(Number(after) || 0));
  let reached = null;
  for (const milestone of DELIVERY_MILESTONES)
    if (milestone.count > from && milestone.count <= to) reached = milestone;
  return reached ? { ...reached } : null;
}
