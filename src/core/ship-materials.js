// Cut evenly spaced cloth seams through a bowed triangle in model space.
// Adjacent triangles share the same seam stations, including torn sail cells.
export function sailStitchLines(vertices) {
  const left = Math.min(...vertices.map(([x]) => x));
  const right = Math.max(...vertices.map(([x]) => x));
  const lines = [];
  for (let across = Math.ceil(left / 3) * 3; across < right; across += 3) {
    const points = [];
    for (let index = 0; index < vertices.length; index++) {
      const a = vertices[index];
      const b = vertices[(index + 1) % vertices.length];
      if (
        (a[0] <= across && b[0] > across) ||
        (b[0] <= across && a[0] > across)
      ) {
        const ratio = (across - a[0]) / (b[0] - a[0]);
        points.push(a.map((value, axis) => value + (b[axis] - value) * ratio));
      }
    }
    if (
      points.length === 2 &&
      Math.hypot(...points[0].map((value, axis) => value - points[1][axis])) >
        0.001
    )
      lines.push(points);
  }
  return lines;
}

// Ship pigments are washed into the chart's printed palette: partly
// desaturated, toned toward sepia, and lifted slightly toward the paper so
// lit timber and canvas sit in the map instead of floating above it.
export const PARCHMENT_PAPER = Object.freeze([233, 221, 190]);
const GRADE_CACHE_LIMIT = 2048;
const gradeCache = new Map();

function parseColor(color) {
  if (typeof color !== "string") return null;
  if (/^#[0-9a-f]{6}$/i.test(color))
    return [1, 3, 5].map((offset) =>
      Number.parseInt(color.slice(offset, offset + 2), 16),
    );
  const match = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color);
  return match ? match.slice(1).map(Number) : null;
}

export function parchmentGrade(
  color,
  { desaturate = 0.32, sepia = 0.22, paper = 0.12 } = {},
) {
  const key = `${color}|${desaturate}|${sepia}|${paper}`;
  const cached = gradeCache.get(key);
  if (cached) return cached;
  const channels = parseColor(color);
  if (!channels) return color;
  const luminance = channels[0] * 0.3 + channels[1] * 0.59 + channels[2] * 0.11;
  const toned = [luminance * 1.08, luminance * 0.97, luminance * 0.78];
  const graded = channels.map((value, axis) => {
    const grey = value + (luminance - value) * desaturate;
    const sepiaTone = grey + (toned[axis] - grey) * sepia;
    const lifted = sepiaTone + (PARCHMENT_PAPER[axis] - sepiaTone) * paper;
    return Math.max(0, Math.min(255, Math.round(lifted)));
  });
  const result = `rgb(${graded.join(",")})`;
  if (gradeCache.size >= GRADE_CACHE_LIMIT) gradeCache.clear();
  gradeCache.set(key, result);
  return result;
}
