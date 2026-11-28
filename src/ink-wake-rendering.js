import { inkWakeStrokes } from "./core/ink-wake.js";

const ALPHA_BUCKETS = 10;

// Sepia pen strokes for lingering wakes. Strokes are batched by quantized
// alpha so a long trail costs a handful of canvas state changes, not one per
// segment. Drawn in the caller's world transform.
export function drawInkWake(
  c,
  points,
  time,
  { worldWidth, camera, lifetime, reducedMotion = false, night = 0 },
) {
  const strokes = inkWakeStrokes(points, time, worldWidth, camera.x, {
    lifetime,
    reducedMotion,
  });
  if (!strokes.length) return;
  const buckets = new Map();
  for (const stroke of strokes) {
    const bucket = Math.min(
      ALPHA_BUCKETS,
      Math.max(1, Math.round(stroke.alpha * ALPHA_BUCKETS * 1.6)),
    );
    const key = `${stroke.kind}:${bucket}`;
    if (!buckets.has(key)) buckets.set(key, { stroke, bucket, list: [] });
    buckets.get(key).list.push(stroke);
  }
  // Ink lightens slightly at night so it still reads on the darkened sea.
  const ink = night > 0.5 ? "196,176,138" : "58,42,24";
  c.save();
  c.lineCap = "round";
  for (const { stroke, bucket, list } of buckets.values()) {
    c.strokeStyle = `rgba(${ink},${(bucket / ALPHA_BUCKETS / 1.6).toFixed(3)})`;
    const width = list.reduce((sum, item) => sum + item.width, 0) / list.length;
    c.lineWidth = width / Math.max(0.35, camera.zoom);
    c.setLineDash(
      stroke.kind === "track"
        ? [1.5 / Math.max(0.35, camera.zoom), 5 / Math.max(0.35, camera.zoom)]
        : [],
    );
    c.beginPath();
    for (const item of list) {
      c.moveTo(item.from.x, item.from.y);
      c.lineTo(item.to.x, item.to.y);
    }
    c.stroke();
  }
  c.restore();
}
