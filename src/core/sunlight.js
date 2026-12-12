import { clamp01 } from "./math.js";
import { sceneLighting } from "./lighting.js";

// Sparse cloud patches drift in world space, with long, overlapping clear
// intervals. Their identities never depend on the camera or frame rate.
export function cloudShadowSamples({
  world,
  time = 0,
  lighting = sceneLighting(),
  cloud = 0,
  detail = 1,
  reducedMotion = false,
}) {
  if (world.w <= 0 || world.h <= 0 || detail <= 0 || reducedMotion) return [];
  const strength = (lighting.shadow ?? sceneLighting().shadow).strength;
  if (strength <= 0.001) return [];
  const seconds = Math.max(0, Number.isFinite(time) ? time : 0) / 1000;
  const count = Math.ceil(
    Math.min(24, (world.w * world.h) / 650_000) * clamp01(detail),
  );
  const wrap = (value, span) => ((value % span) + span) % span;
  return Array.from({ length: count }, (_, index) => {
    const phase = index * 2.39996;
    const angle = -0.12 + (index % 3) * 0.12;
    const speed = 7 + (index % 4) * 1.7;
    const envelope =
      Math.max(0, Math.sin((seconds * Math.PI * 2) / 140 + phase)) ** 2;
    return {
      x: wrap(
        world.w * wrap(index * 0.618 + 0.19, 1) +
          Math.cos(angle) * seconds * speed,
        world.w,
      ),
      y: wrap(
        world.h * wrap(index * 0.381 + 0.37, 1) +
          Math.sin(angle) * seconds * speed,
        world.h,
      ),
      radius: 150 + (index % 5) * 27,
      aspect: 0.55 + (index % 3) * 0.12,
      alpha: envelope * strength * (0.09 + clamp01(cloud) * 0.12),
    };
  });
}
